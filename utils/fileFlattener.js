const fs = require('fs').promises;
const path = require('path');
const { shouldIgnoreDir, shouldIgnoreFile } = require('./smartFileFilter');
const { rankFiles, selectWithinLimit } = require('./fileRanker');

/**
 * File Flattener Utility
 * Recursively reads code files with Smart Evaluation:
 * - Step A: Pre-filter (smartFileFilter) - filtering BEFORE size calculation
 * - Step B: Rank by importance (fileRanker) - HIGH > MEDIUM > LOW
 * Ignored files are NEVER sent to the LLM.
 */

/**
 * Recursively collect files from directory (with pre-filtering)
 * @param {string} dirPath - Path to the directory
 * @param {string} basePath - Base path for relative paths
 * @returns {Promise<Array<{path: string, content: string}>>} - Filtered file list
 */
async function flattenDirectory(dirPath, basePath = null) {
  if (!basePath) {
    basePath = dirPath;
  }

  const files = [];
  const entries = await fs.readdir(dirPath, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    const relativePath = path.relative(basePath, fullPath);

    // Skip ignored directories (Step A - pre-filter)
    if (entry.isDirectory() && shouldIgnoreDir(entry.name)) {
      continue;
    }

    // Skip ignored files (Step A - pre-filter)
    if (entry.isFile() && shouldIgnoreFile(entry.name)) {
      continue;
    }

    if (entry.isDirectory()) {
      const subFiles = await flattenDirectory(fullPath, basePath);
      files.push(...subFiles);
    } else if (entry.isFile()) {
      try {
        const content = await fs.readFile(fullPath, 'utf-8');
        files.push({
          path: relativePath.replace(/\\/g, '/'),
          content
        });
      } catch (error) {
        console.warn(`Warning: Could not read file ${fullPath}: ${error.message}`);
      }
    }
  }

  return files;
}

/**
 * Flatten codebase (legacy - full evaluation, no size limit)
 * @param {string} dirPath - Path to the directory
 * @returns {Promise<string>} - Flattened code string
 */
async function flattenCodebase(dirPath) {
  try {
    const stats = await fs.stat(dirPath);
    if (!stats.isDirectory()) {
      throw new Error(`${dirPath} is not a directory`);
    }

    const files = await flattenDirectory(dirPath);

    if (files.length === 0) {
      return '// No code files found in the directory';
    }

    const flattened = files.map(file => {
      return `--- FILE: ${file.path} ---\n${file.content}`;
    }).join('\n\n');

    return flattened;
  } catch (error) {
    throw new Error(`Failed to flatten codebase: ${error.message}`);
  }
}

/**
 * Smart flatten: filter -> rank -> select within size limit
 * @param {string} dirPath - Path to the directory
 * @param {Object} options - { maxChars?: number }
 * @returns {Promise<{flattenedCode: string, metadata: Object, files: Array}>}
 */
async function flattenCodebaseSmart(dirPath, options = {}) {
  const maxChars = options.maxChars || 800000; // ~800KB default (safe for most LLMs)

  try {
    const stats = await fs.stat(dirPath);
    if (!stats.isDirectory()) {
      throw new Error(`${dirPath} is not a directory`);
    }

    // Step A: Collect files (pre-filtered during traversal)
    const files = await flattenDirectory(dirPath);

    if (files.length === 0) {
      return {
        flattenedCode: '// No code files found in the directory',
        metadata: {
          totalFiles: 0,
          evaluatedFiles: 0,
          skippedFiles: 0,
          coverage: 100,
          isPartial: false
        },
        files: []
      };
    }

    // Step B: Rank by importance
    const rankedFiles = rankFiles(files);

    // Step B: Select within size limit (HIGH priority wins)
    const { selected, skipped, totalChars, totalAvailable, coverage } = selectWithinLimit(rankedFiles, maxChars);

    const isPartial = skipped.length > 0;

    const flattenedCode = selected.length > 0
      ? selected.map(file => `--- FILE: ${file.path} ---\n${file.content}`).join('\n\n')
      : '// No files within size limit - repository too large';

    return {
      flattenedCode,
      metadata: {
        totalFiles: files.length,
        evaluatedFiles: selected.length,
        skippedFiles: skipped.length,
        totalChars,
        totalAvailable,
        coverage,
        isPartial
      },
      files: selected
    };
  } catch (error) {
    throw new Error(`Failed to flatten codebase: ${error.message}`);
  }
}

module.exports = {
  flattenCodebase,
  flattenCodebaseSmart,
  flattenDirectory
};
