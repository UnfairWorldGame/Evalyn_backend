const path = require('path');

/**
 * Smart File Filter - Step A: Pre-filter files (MANDATORY)
 * Filters irrelevant files BEFORE size calculation.
 * Ignored files must NEVER be sent to the LLM.
 */

// Directories to auto-ignore (never traverse)
const IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  'build',
  'out',
  '.git',
  '.next',
  '.cache',
  'coverage',
  'venv',
  '__pycache__',
  '.nuxt',
  '.venv',
  'env',
  '.env'
]);

// File extensions to auto-ignore
const IGNORED_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.svg',
  '.mp4', '.mov', '.avi',
  '.zip', '.tar', '.gz',
  '.log', '.lock',
  '.ttf', '.woff', '.woff2',
  '.webp', '.ico', '.bmp', '.tiff', '.eot'
]);

// Specific files to ignore
const IGNORED_FILES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  '.DS_Store'
]);

/**
 * Check if a directory should be ignored
 * @param {string} dirName - Directory name (not full path)
 * @returns {boolean}
 */
function shouldIgnoreDir(dirName) {
  return IGNORED_DIRS.has(dirName.toLowerCase());
}

/**
 * Check if a file should be ignored based on extension and name
 * @param {string} fileName - File name
 * @returns {boolean}
 */
function shouldIgnoreFile(fileName) {
  if (IGNORED_FILES.has(fileName)) {
    return true;
  }

  const ext = path.extname(fileName).toLowerCase();
  if (IGNORED_EXTENSIONS.has(ext)) {
    return true;
  }

  return false;
}

/**
 * Filter file list - removes all ignored files
 * Must be called BEFORE size calculation
 * @param {Array<{path: string, content: string}>} files - Array of file objects
 * @returns {Array<{path: string, content: string}>} - Filtered files
 */
function filterFiles(files) {
  return files.filter(file => {
    const pathParts = file.path.replace(/\\/g, '/').split('/');
    const fileName = pathParts[pathParts.length - 1];

    // Check if any parent directory is ignored
    for (let i = 0; i < pathParts.length - 1; i++) {
      if (shouldIgnoreDir(pathParts[i])) {
        return false;
      }
    }

    // Check file name and extension
    return !shouldIgnoreFile(fileName);
  });
}

module.exports = {
  IGNORED_DIRS,
  IGNORED_EXTENSIONS,
  IGNORED_FILES,
  shouldIgnoreDir,
  shouldIgnoreFile,
  filterFiles
};
