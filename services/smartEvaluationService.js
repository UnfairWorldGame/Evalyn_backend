const path = require('path');
const { flattenCodebaseSmart } = require('../utils/fileFlattener');
const { detectStack } = require('../utils/stackDetector');
const { detectFeatures } = require('../utils/featureDetector');
const { parseRubric, mapSubCriterionToChunk } = require('../utils/rubricParser');
const { runRubricAwareScoring } = require('./rubricScoringService');
const AIJudge = require('./aiJudge');

/**
 * Smart Evaluation Service
 * Orchestrates chunked evaluation with:
 * - Pre-filtering, ranking, stack detection, feature detection
 * - Chunked evaluation (5 chunks)
 * - Partial evaluation disclosure
 * - Confidence scoring
 * - Failure behavior: Smart Evaluation Mode (no truncation, no guessing)
 */

// Chunk definitions for evaluation
const EVALUATION_CHUNKS = [
  {
    id: 'architecture',
    name: 'Architecture & Project Structure',
    description: 'Project organization, separation of concerns, folder structure',
    filePatterns: [/\/src\//, /\/app\//, /\/lib\//, /package\.json/, /requirements\.txt/, /pom\.xml/, /go\.mod/, /config/, /dockerfile/i]
  },
  {
    id: 'coreLogic',
    name: 'Core Business Logic',
    description: 'Main application logic, algorithms, data flow',
    filePatterns: [/\/controllers?\//, /\/services?\//, /\/routes?\//, /\/models?\//, /\/api\//, /\/core\//, /\/utils?\//, /\/lib\//]
  },
  {
    id: 'errorHandling',
    name: 'Error Handling & Validation',
    description: 'Error handling, input validation, edge cases',
    filePatterns: [/\/middleware\//, /\/utils?\//, /\/services?\//, /\/controllers?\//, /\/routes?\//, /validation/, /validator/]
  },
  {
    id: 'uiUx',
    name: 'UI / UX',
    description: 'User interface, components, styling (only if frontend exists)',
    filePatterns: [/\/components?\//, /\/pages?\//, /\/views?\//, /\.jsx$/, /\.tsx$/, /\.vue$/, /\.svelte$/, /\/styles?\//, /\/assets\//]
  },
  {
    id: 'innovation',
    name: 'Innovation & Design Decisions',
    description: 'Creative solutions, design patterns, architectural decisions',
    filePatterns: [/\/src\//, /\/app\//, /\/lib\//, /\/core\//, /\/services?\//]
  }
];

// Rubric weight defaults (can be overridden)
const DEFAULT_CHUNK_WEIGHTS = {
  architecture: 0.2,
  coreLogic: 0.35,
  errorHandling: 0.2,
  uiUx: 0.15,
  innovation: 0.1
};

/**
 * Get files relevant to a chunk
 * @param {Array} files - Selected files
 * @param {Object} chunk - Chunk definition
 * @param {Object} stack - Detected stack (for uiUx - skip if no frontend)
 * @returns {Array}
 */
function getChunkFiles(files, chunk, stack) {
  if (chunk.id === 'uiUx') {
    const hasFrontend = stack.frameworks.some(f =>
      ['react', 'next.js', 'vue', 'angular', 'svelte', 'flutter', 'react native'].includes(f.toLowerCase())
    );
    if (!hasFrontend) {
      return [];
    }
  }

  const matched = files.filter(file => {
    const filePath = file.path.toLowerCase();
    return chunk.filePatterns.some(p => p.test(filePath));
  });

  if (matched.length > 0) return matched;

  const sourceExt = /\.(js|ts|jsx|tsx|py|java|go|rs|c|cpp|vue|svelte)$/;
  if (['architecture', 'coreLogic', 'errorHandling', 'innovation'].includes(chunk.id)) {
    return files.filter(f => sourceExt.test(f.path));
  }
  return matched;
}

/**
 * Calculate confidence score (0-1)
 * Reduce when: files skipped, docs missing, feature detection incomplete, stack ambiguous
 */
function calculateConfidence(metadata, stack, featureResults, chunkResults) {
  let confidence = 1.0;

  // Files skipped
  if (metadata.isPartial) {
    const coverageRatio = metadata.coverage / 100;
    confidence *= 0.5 + 0.5 * coverageRatio;
  }

  // Stack ambiguous
  if (stack.languages.includes('Unknown') || stack.frameworks.includes('Unknown')) {
    confidence *= 0.9;
  }

  // Feature detection incomplete (many not detected)
  const notDetected = Object.values(featureResults).filter(f => f.status === 'not_detected').length;
  if (notDetected >= 4) {
    confidence *= 0.95;
  }

  // Chunks with no files
  const emptyChunks = chunkResults.filter(c => c.filesCount === 0).length;
  if (emptyChunks > 0) {
    confidence *= 1 - (emptyChunks * 0.05);
  }

  return Math.max(0.1, Math.min(1.0, Math.round(confidence * 100) / 100));
}

/**
 * Run Smart Evaluation
 * @param {string} dirPath - Path to codebase
 * @param {string} rubricText - Evaluation rubric
 * @param {string} modelChoice - AI model
 * @param {Object} options - Additional options
 */
async function runSmartEvaluation(dirPath, rubricText, modelChoice, options = {}) {
  const maxChars = options.maxChars || 800000;

  // 1. Smart flatten (filter -> rank -> select)
  const { flattenedCode, metadata, files } = await flattenCodebaseSmart(dirPath, { maxChars });

  if (files.length === 0 && metadata.totalFiles > 0) {
    // Repository too large even after filtering - trigger Smart Evaluation Mode
    return {
      success: false,
      smartEvaluationMode: true,
      error: 'Repository size exceeded safe evaluation limits.',
      metadata: {
        totalFiles: metadata.totalFiles,
        evaluatedFiles: 0,
        coverage: 0,
        isPartial: true,
        disclaimer: 'Evaluation Coverage: 0%. Reason: Repository size exceeded safe evaluation limits. Confidence adjusted accordingly.'
      }
    };
  }

  // 2. Detect stack (early)
  const stack = await detectStack(dirPath, files);

  // 3. Detect features
  const featureResults = detectFeatures(files);

  // 4. Parse rubric for rubric-aware scoring
  const parsedRubric = parseRubric(rubricText);

  // 5. Prepare chunk files and map rubric sub-criteria to chunks
  const chunkFileMap = {};
  const chunkSubCriteriaMap = {};
  for (const chunk of EVALUATION_CHUNKS) {
    chunkFileMap[chunk.id] = getChunkFiles(files, chunk, stack);
    chunkSubCriteriaMap[chunk.id] = [];
    for (const category of parsedRubric.categories) {
      for (const sub of category.subCriteria) {
        if ((sub.chunkId || mapSubCriterionToChunk(sub.name)) === chunk.id) {
          chunkSubCriteriaMap[chunk.id].push(sub);
        }
      }
    }
  }

  // 6. Run chunked evaluation via AI Judge (rubric-aware, evidence-based)
  const aiJudge = new AIJudge(modelChoice.toLowerCase(), {
    baseURL: options.baseURL,
    model: options.model,
    maxTokens: options.maxTokens
  });

  const chunkResults = [];
  const weights = options.chunkWeights || DEFAULT_CHUNK_WEIGHTS;

  for (const chunk of EVALUATION_CHUNKS) {
    const chunkFiles = chunkFileMap[chunk.id];
    const subCriteria = chunkSubCriteriaMap[chunk.id] || [];
    const chunkContent = chunkFiles.length > 0
      ? chunkFiles.map(f => `--- FILE: ${f.path} ---\n${f.content}`).join('\n\n')
      : '';

    let score = 0;
    let confidence = 0;
    let feedback = 'No relevant files found for this chunk.';
    let subCriteriaResult = [];
    let evidence = [];

    if (chunkContent.length > 0) {
      try {
        const result = await aiJudge.evaluateChunk(rubricText, chunkContent, chunk, subCriteria);
        score = result.score ?? 0;
        confidence = result.confidence ?? 0.8;
        feedback = result.feedback ?? feedback;
        subCriteriaResult = result.subCriteria || [];
        evidence = result.evidence || [];
      } catch (err) {
        feedback = `Evaluation skipped: ${err.message}`;
        confidence = 0;
      }
    }

    chunkResults.push({
      id: chunk.id,
      name: chunk.name,
      score,
      confidence,
      feedback,
      subCriteria: subCriteriaResult,
      evidence,
      filesCount: chunkFiles.length,
      weight: weights[chunk.id] ?? 0.2
    });
  }

  // 7. Run rubric-aware scoring (deterministic aggregation, penalties)
  const rubricScoring = runRubricAwareScoring({
    rubricText,
    chunkResults,
    featureResults,
    files,
    metadata
  });

  // 8. Use rubric-aware score if available, else fallback to chunk-weighted
  const finalScore = rubricScoring.rubricAware
    ? rubricScoring.finalScorePercent
    : (() => {
        let aggregatedScore = 0;
        let totalWeight = 0;
        for (const chunk of chunkResults) {
          if (chunk.filesCount > 0) {
            aggregatedScore += chunk.score * chunk.weight;
            totalWeight += chunk.weight;
          }
        }
        return totalWeight > 0 ? Math.round((aggregatedScore / totalWeight) * 100) / 100 : 0;
      })();

  // 9. Calculate overall confidence (rubric-aware adjusts for coverage)
  const overallConfidence = rubricScoring.rubricAware
    ? rubricScoring.overallConfidence
    : calculateConfidence(metadata, stack, featureResults, chunkResults);

  // 10. Generate strengths/weaknesses for judges (evidence-based)
  let strengths = [];
  let weaknesses = [];
  try {
    const swContext = {
      chunkScores: chunkResults.map(c => ({
        name: c.name,
        score: c.score,
        feedback: c.feedback,
        evidence: c.evidence,
        subCriteria: c.subCriteria?.map(s => ({ name: s.name, score: s.score, evidence: s.evidence }))
      })),
      categories: rubricScoring.categories?.map(c => ({
        name: c.name,
        scoreAwarded: c.scoreAwarded,
        maxScore: c.maxScore,
        subCriteria: c.subCriteria?.map(s => ({ name: s.name, scoreAwarded: s.scoreAwarded, maxPoints: s.maxPoints, evidence: s.evidence, explanation: s.explanation }))
      })),
      featurePresence: Object.fromEntries(
        Object.entries(featureResults).map(([k, v]) => [k, v.symbol])
      ),
      penalties: rubricScoring.penalties || [],
      filePaths: files.map(f => f.path)
    };
    const sw = await aiJudge.generateStrengthsWeaknesses(swContext);
    strengths = sw.strengths || [];
    weaknesses = sw.weaknesses || [];
  } catch (err) {
    // Non-fatal: evaluation continues without strengths/weaknesses
  }

  // 11. Build output (strict rubric-aware format)
  const output = {
    // Required outputs (rubric-aware)
    detectedLanguages: stack.languages,
    detectedFrameworks: stack.frameworks,
    featurePresence: Object.fromEntries(
      Object.entries(featureResults).map(([k, v]) => [k, v.symbol])
    ),
    chunkScores: chunkResults.map(c => ({
      name: c.name,
      score: c.score,
      confidence: c.confidence,
      feedback: c.feedback,
      subCriteria: c.subCriteria,
      evidence: c.evidence
    })),
    aggregatedScore: finalScore,
    evaluationCoverage: metadata.coverage,
    confidenceScore: overallConfidence,
    justifications: chunkResults.map(c => `${c.name}: ${c.feedback}`),

    // Rubric-aware scoring (strict format)
    rubricAware: rubricScoring.rubricAware ?? false,
    categories: rubricScoring.categories || [],
    totalScore: rubricScoring.totalScore,
    totalMaxPoints: rubricScoring.totalMaxPoints ?? 100,
    rubricVersion: rubricScoring.rubricVersion,
    penalties: rubricScoring.penalties || [],
    transparentExplanation: rubricScoring.transparentExplanation,

    // Legacy compatibility
    overallScore: finalScore,
    criteria: (rubricScoring.categories && rubricScoring.categories.length > 0)
      ? rubricScoring.categories.flatMap(cat =>
          cat.subCriteria.map(sub => ({
            criterion: sub.name,
            score: sub.scoreAwarded,
            maxPoints: sub.maxPoints,
            feedback: sub.explanation,
            evidence: sub.evidence
          }))
        )
      : chunkResults.map(c => ({ criterion: c.name, score: c.score, feedback: c.feedback })),
    strengths,
    weaknesses,
    summary: ''
  };

  // Partial evaluation disclosure (NON-NEGOTIABLE)
  if (metadata.isPartial) {
    output.partialEvaluationDisclaimer = {
      evaluationCoverage: `${metadata.coverage}%`,
      reason: 'Repository size exceeded safe evaluation limits.',
      confidenceAdjusted: true
    };
  }

  return {
    success: true,
    evaluation: output,
    metadata: {
      ...metadata,
      stack,
      featureResults
    }
  };
}

module.exports = {
  runSmartEvaluation,
  EVALUATION_CHUNKS,
  calculateConfidence
};
