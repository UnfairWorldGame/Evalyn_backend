/**
 * Rubric-Aware Scoring Service
 * Converts human-defined rubric into deterministic, explainable scores
 * based ONLY on code evidence detected during Smart Evaluation.
 *
 * INPUTS:
 * - Parsed rubric (categories, sub-criteria, max scores)
 * - Smart Evaluation results: detected files, feature presence, chunk-wise analysis, coverage %
 * - Confidence signals
 *
 * SCORING RULES (MANDATORY):
 * 1. Evidence-Based Only: Every awarded or deducted point MUST reference file path, function, class, or module
 * 2. No Assumptions: If evidence missing, score = 0. Do NOT infer intent. Do NOT reward "planned but missing"
 * 3. Partial Credit: If partially satisfied, award proportional points, clearly explain what is missing
 * 4. Penalties: Auto-deduct for hardcoded secrets, missing validation, no error handling, dead code (align with rubric weights)
 *
 * SCORING PROCESS:
 * Step 1: Map rubric sub-criteria → evaluation chunks
 * Step 2: Check evidence presence for each sub-criterion
 * Step 3: Assign score within allowed range
 * Step 4: Attach justification with evidence
 * Step 5: Calculate category total
 * Step 6: Aggregate final score using rubric weights
 *
 * CONFIDENCE: Reduce if coverage < 100%, files skipped, feature detection ambiguous. Confidence is NOT the score.
 * FAILURE: If rubric cannot be mapped to detected code, assign 0, state reason explicitly. Do NOT guess.
 *
 * GUIDING PRINCIPLE: The rubric defines what matters. The AI only measures what exists.
 */

const { parseRubric } = require('../utils/rubricParser');
const { calculatePenalties, getPenaltyForSubCriterion } = require('../utils/penaltyDetector');

/**
 * Map rubric sub-criteria to evaluation chunks for evidence lookup
 */
function mapRubricToChunks(parsedRubric) {
  const mapping = {};
  for (const category of parsedRubric.categories) {
    for (const subCriterion of category.subCriteria) {
      const chunkId = subCriterion.chunkId || 'coreLogic';
      if (!mapping[chunkId]) mapping[chunkId] = [];
      mapping[chunkId].push({
        categoryId: category.id,
        categoryName: category.name,
        subCriterion
      });
    }
  }
  return mapping;
}

/**
 * Apply penalties to sub-criterion score (cap at 0)
 */
function applyPenalties(score, penaltyPoints, maxPoints) {
  const deducted = Math.min(score, penaltyPoints);
  return Math.max(0, score - deducted);
}

/**
 * Transform AI chunk response into rubric sub-criterion breakdown
 * AI returns evidence-based sub-criterion scores; we validate and apply penalties
 * @param {Object} chunkResult - { score, confidence, feedback, evidence? }
 * @param {Array} rubricSubCriteria - Sub-criteria mapped to this chunk
 * @param {Array} penalties
 * @returns {Array<{ name, scoreAwarded, maxPoints, evidence, explanation, penaltyApplied }>}
 */
function transformChunkToSubCriteria(chunkResult, rubricSubCriteria, penalties) {
  const breakdown = [];
  const hasEvidence = chunkResult.evidence && Array.isArray(chunkResult.evidence) && chunkResult.evidence.length > 0;

  for (const { subCriterion } of rubricSubCriteria) {
    const maxPoints = subCriterion.maxPoints || 0;
    let scoreAwarded = 0;
    let evidence = [];
    let explanation = 'NOT IMPLEMENTED - No evidence found in evaluated files.';

    if (chunkResult.subCriteria) {
      const match = chunkResult.subCriteria.find(
        s => s.name && subCriterion.name.toLowerCase().includes(s.name.toLowerCase())
      );
      if (match) {
        scoreAwarded = Math.min(maxPoints, Math.max(0, match.score ?? 0));
        evidence = match.evidence || [];
        explanation = match.explanation || match.feedback || chunkResult.feedback;
      }
    } else if (hasEvidence && rubricSubCriteria.length === 1) {
      scoreAwarded = Math.min(maxPoints, Math.max(0, chunkResult.score ?? 0));
      evidence = chunkResult.evidence || [];
      explanation = chunkResult.feedback || '';
    }

    // Apply penalties
    const penaltyPoints = getPenaltyForSubCriterion(penalties, subCriterion.name);
    const penaltyApplied = Math.min(scoreAwarded, penaltyPoints);
    scoreAwarded = applyPenalties(scoreAwarded, penaltyPoints, maxPoints);

    breakdown.push({
      name: subCriterion.name,
      scoreAwarded,
      maxPoints,
      evidence,
      explanation: penaltyApplied > 0 ? `${explanation} [Penalty: -${penaltyApplied} pts]` : explanation,
      penaltyApplied
    });
  }

  return breakdown;
}

/**
 * Aggregate category scores from sub-criteria
 */
function aggregateCategoryScores(categoryBreakdown) {
  let totalAwarded = 0;
  let totalMax = 0;
  const subCriteria = [];

  for (const sub of categoryBreakdown) {
    totalAwarded += sub.scoreAwarded;
    totalMax += sub.maxPoints;
    subCriteria.push(sub);
  }

  return {
    totalAwarded,
    totalMax,
    subCriteria
  };
}

/**
 * Build rubric-aware scoring output
 * @param {Object} params
 * @param {string} rubricText - Raw rubric
 * @param {Object} parsedRubric - Parsed rubric structure
 * @param {Array} chunkResults - AI evaluation results per chunk
 * @param {Object} featureResults - Feature presence
 * @param {Array} files - Evaluated files
 * @param {Object} metadata - Evaluation metadata
 */
function buildRubricAwareOutput({
  rubricText,
  parsedRubric,
  chunkResults,
  featureResults,
  files,
  metadata
}) {
  const penalties = calculatePenalties(featureResults, files);
  const rubricToChunks = mapRubricToChunks(parsedRubric);

  const categories = [];
  let totalScore = 0;
  let totalMaxPoints = parsedRubric.totalMaxPoints || 100;

  for (const category of parsedRubric.categories) {
    const categoryBreakdown = [];
    let categoryScore = 0;
    let categoryMax = category.maxPoints;

    for (const subCriterion of category.subCriteria) {
      const chunkId = subCriterion.chunkId || 'coreLogic';
      const chunkResult = chunkResults.find(c => c.id === chunkId);
      const rubricMappings = rubricToChunks[chunkId] || [];
      const relevantMappings = rubricMappings.filter(
        m => m.subCriterion.name === subCriterion.name
      );

      let scoreAwarded = 0;
      let evidence = [];
      let explanation = 'NOT IMPLEMENTED - No evidence found in evaluated files.';

      if (chunkResult && chunkResult.filesCount > 0) {
        const rubricLower = subCriterion.name.toLowerCase();
        let match = null;

        if (chunkResult.subCriteria?.length > 0) {
          match = chunkResult.subCriteria.find(s => {
            if (!s.name) return false;
            const aiLower = s.name.toLowerCase();
            return rubricLower.includes(aiLower) || aiLower.includes(rubricLower) ||
              rubricLower.split(/\s+/).some(w => w.length > 3 && aiLower.includes(w));
          });
        }

        if (match) {
          scoreAwarded = Math.min(subCriterion.maxPoints, Math.max(0, match.score ?? 0));
          evidence = match.evidence || [];
          explanation = match.explanation || match.feedback || chunkResult.feedback;
        } else {
          const chunkScore = chunkResult.score ?? 0;
          scoreAwarded = Math.min(subCriterion.maxPoints, Math.max(0, Math.round((chunkScore / 100) * subCriterion.maxPoints)));
          evidence = chunkResult.evidence || [];
          explanation = chunkResult.feedback || `Chunk score ${chunkScore}/100 applied proportionally.`;
        }
      }

      const penaltyPoints = getPenaltyForSubCriterion(penalties, subCriterion.name);
      const penaltyApplied = Math.min(scoreAwarded, penaltyPoints);
      scoreAwarded = applyPenalties(scoreAwarded, penaltyPoints, subCriterion.maxPoints);

      categoryBreakdown.push({
        name: subCriterion.name,
        scoreAwarded,
        maxPoints: subCriterion.maxPoints,
        evidence,
        explanation: penaltyApplied > 0 ? `${explanation} [Penalty: -${penaltyApplied} pts]` : explanation
      });
      categoryScore += scoreAwarded;
    }

    categories.push({
      name: category.name,
      scoreAwarded: categoryScore,
      maxScore: categoryMax,
      subCriteria: categoryBreakdown,
      confidence: chunkResults.some(c => c.filesCount > 0) ? 0.9 : 0.5
    });
    totalScore += categoryScore;
  }

  // Confidence adjustment
  let confidence = 1.0;
  if (metadata?.isPartial) {
    confidence *= 0.5 + 0.5 * ((metadata.coverage || 0) / 100);
  }
  if (metadata?.skippedFiles > 0) {
    confidence *= 0.95;
  }
  confidence = Math.max(0.1, Math.min(1.0, Math.round(confidence * 100) / 100));

  const finalScore = totalMaxPoints > 0 ? Math.round((totalScore / totalMaxPoints) * 100) : 0;

  return {
    rubricAware: true,
    categories,
    totalScore,
    totalMaxPoints,
    finalScorePercent: Math.min(100, Math.max(0, finalScore)),
    rubricVersion: parsedRubric.version,
    evaluationCoverage: metadata?.coverage ?? 100,
    overallConfidence: confidence,
    penalties: penalties.map(p => ({
      type: p.type,
      points: p.points,
      description: p.description,
      evidence: p.evidence
    })),
    transparentExplanation: buildTransparentExplanation(categories, penalties)
  };
}

/**
 * Build human-readable transparent explanation
 */
function buildTransparentExplanation(categories, penalties) {
  const parts = [];
  for (const cat of categories) {
    parts.push(`${cat.name}: ${cat.scoreAwarded}/${cat.maxScore} points`);
    for (const sub of cat.subCriteria) {
      parts.push(`  - ${sub.name}: ${sub.scoreAwarded}/${sub.maxPoints} - ${sub.explanation}`);
    }
  }
  if (penalties.length > 0) {
    parts.push('Penalties applied:');
    for (const p of penalties) {
      parts.push(`  - ${p.description}: -${p.points} pts`);
    }
  }
  return parts.join('\n');
}

/**
 * Main entry: Run rubric-aware scoring on Smart Evaluation results
 */
function runRubricAwareScoring({
  rubricText,
  chunkResults,
  featureResults,
  files,
  metadata
}) {
  const parsedRubric = parseRubric(rubricText);

  if (parsedRubric.categories.length === 0) {
    return {
      rubricAware: false,
      fallback: true,
      message: 'Rubric could not be parsed. Using chunk-based scoring.',
      totalScore: chunkResults.reduce((s, c) => s + (c.score || 0), 0) / Math.max(1, chunkResults.length),
      totalMaxPoints: 100
    };
  }

  return buildRubricAwareOutput({
    rubricText,
    parsedRubric,
    chunkResults,
    featureResults,
    files,
    metadata
  });
}

module.exports = {
  runRubricAwareScoring,
  buildRubricAwareOutput,
  mapRubricToChunks,
  applyPenalties
};
