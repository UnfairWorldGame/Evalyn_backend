const path = require('path');

/**
 * File Importance Ranking - Step B
 * Ranks files by importance for evaluation.
 * HIGH priority wins when size limit is hit; LOW may be skipped.
 */

// HIGH priority: deep evaluation required
const HIGH_PRIORITY_PATTERNS = [
  /^src\//,
  /\/src\//,
  /^app\//,
  /\/app\//,
  /^lib\//,
  /\/lib\//,
  /\/controllers?\//,
  /^controllers?\//,
  /\/services?\//,
  /^services?\//,
  /\/routes?\//,
  /^routes?\//,
  /\/models?\//,
  /^models?\//,
  /\/api\//,
  /^api\//,
  /\/core\//,
  /^core\//,
  /\/middleware\//,
  /^middleware\//,
  /\/utils?\//,
  /^utils?\//,
  /\/components?\//,
  /^components?\//
];

// MEDIUM priority: light evaluation
const MEDIUM_PRIORITY_FILES = new Set([
  'package.json',
  'requirements.txt',
  'pom.xml',
  'build.gradle',
  'go.mod',
  'cargo.toml',
  '.env.example',
  'env.example',
  'dockerfile',
  'docker-compose.yml',
  'docker-compose.yaml',
  'readme.md',
  'config.js',
  'config.ts',
  'config.json',
  'settings.py',
  'app.js',
  'app.ts',
  'main.js',
  'main.ts',
  'index.js',
  'index.ts'
]);

// LOW priority: scan only if size allows
const LOW_PRIORITY_PATTERNS = [
  /\/tests?\//,
  /^tests?\//,
  /\/test\//,
  /\/__tests__\//,
  /\.test\./,
  /\.spec\./,
  /\/docs?\//,
  /^docs?\//,
  /\/examples?\//,
  /^examples?\//,
  /\/doc\//,
  /\/example\//
];

/**
 * Get priority level for a file path
 * @param {string} filePath - Relative file path
 * @returns {'high'|'medium'|'low'}
 */
function getFilePriority(filePath) {
  const normalizedPath = filePath.replace(/\\/g, '/').toLowerCase();
  const fileName = path.basename(filePath).toLowerCase();

  // Check HIGH priority
  for (const pattern of HIGH_PRIORITY_PATTERNS) {
    if (pattern.test(normalizedPath)) {
      return 'high';
    }
  }

  // Check MEDIUM priority (root-level config files)
  if (MEDIUM_PRIORITY_FILES.has(fileName)) {
    return 'medium';
  }

  // Root-level source files
  const depth = normalizedPath.split('/').length;
  if (depth <= 2 && /\.(js|ts|jsx|tsx|py|java|go|rs|c|cpp)$/.test(fileName)) {
    return 'medium';
  }

  // Check LOW priority
  for (const pattern of LOW_PRIORITY_PATTERNS) {
    if (pattern.test(normalizedPath)) {
      return 'low';
    }
  }

  // Default: medium for other source files
  return /\.(js|ts|jsx|tsx|py|java|go|rs|c|cpp|vue|svelte)$/.test(fileName) ? 'medium' : 'low';
}

/**
 * Rank and sort files by importance (HIGH first, then MEDIUM, then LOW)
 * @param {Array<{path: string, content: string}>} files - Array of file objects
 * @returns {Array<{path: string, content: string, priority: string}>} - Ranked files
 */
function rankFiles(files) {
  const priorityOrder = { high: 0, medium: 1, low: 2 };

  return files
    .map(file => ({
      ...file,
      priority: getFilePriority(file.path)
    }))
    .sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);
}

/**
 * Select files within size limit, prioritizing HIGH over MEDIUM over LOW
 * @param {Array<{path: string, content: string, priority: string}>} rankedFiles
 * @param {number} maxChars - Maximum total character count
 * @returns {{selected: Array, skipped: Array, totalChars: number, coverage: number}}
 */
function selectWithinLimit(rankedFiles, maxChars) {
  const selected = [];
  const skipped = [];
  let totalChars = 0;

  for (const file of rankedFiles) {
    const fileSize = file.content.length;

    if (totalChars + fileSize <= maxChars) {
      selected.push(file);
      totalChars += fileSize;
    } else {
      skipped.push(file);
    }
  }

  const totalAvailable = rankedFiles.reduce((sum, f) => sum + f.content.length, 0);
  const coverage = totalAvailable > 0 ? Math.round((totalChars / totalAvailable) * 100) : 100;

  return {
    selected,
    skipped,
    totalChars,
    totalAvailable,
    coverage
  };
}

module.exports = {
  getFilePriority,
  rankFiles,
  selectWithinLimit
};
