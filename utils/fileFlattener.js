const fs = require('fs').promises;
const path = require('path');

/**
 * File Flattener Utility
 * Recursively reads all code files from a directory, ignoring:
 * - .git
 * - node_modules
 * - package-lock.json
 * - Image assets (jpg, jpeg, png, gif, svg, webp, ico)
 * Returns a single string with file headers
 */

const IGNORED_DIRS = ['.git', 'node_modules', '.next', '.nuxt', 'dist', 'build', '.cache'];
const IGNORED_FILES = ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', '.DS_Store'];
const IGNORED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.svg', '.webp', '.ico', '.bmp', '.tiff', '.woff', '.woff2', '.ttf', '.eot'];

/**
 * Check if a file should be ignored
 */
function shouldIgnoreFile(filePath, fileName) {
  // Check ignored files
  if (IGNORED_FILES.includes(fileName)) {
    return true;
  }

  // Check ignored extensions
  const ext = path.extname(fileName).toLowerCase();
  if (IGNORED_EXTENSIONS.includes(ext)) {
    return true;
  }

  return false;
}

/**
 * Check if a directory should be ignored
 */
function shouldIgnoreDir(dirName) {
  return IGNORED_DIRS.includes(dirName);
}

/**
 * Recursively flatten directory structure into a single string
 * @param {string} dirPath - Path to the directory to flatten
 * @param {string} basePath - Base path for relative file paths (defaults to dirPath)
 * @returns {Promise<string>} - Flattened code string with file headers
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

    // Skip ignored directories
    if (entry.isDirectory() && shouldIgnoreDir(entry.name)) {
      continue;
    }

    // Skip ignored files
    if (entry.isFile() && shouldIgnoreFile(fullPath, entry.name)) {
      continue;
    }

    if (entry.isDirectory()) {
      // Recursively process subdirectories
      const subFiles = await flattenDirectory(fullPath, basePath);
      files.push(...subFiles);
    } else if (entry.isFile()) {
      try {
        // Read file content
        const content = await fs.readFile(fullPath, 'utf-8');
        files.push({
          path: relativePath.replace(/\\/g, '/'), // Normalize to forward slashes
          content
        });
      } catch (error) {
        // Skip files that can't be read (binary files, permissions, etc.)
        console.warn(`Warning: Could not read file ${fullPath}: ${error.message}`);
        continue;
      }
    }
  }

  return files;
}

/**
 * Main function to flatten a directory
 * @param {string} dirPath - Path to the directory
 * @returns {Promise<string>} - Flattened code string
 */
async function flattenCodebase(dirPath) {
  try {
    // Verify directory exists
    const stats = await fs.stat(dirPath);
    if (!stats.isDirectory()) {
      throw new Error(`${dirPath} is not a directory`);
    }

    // Get all files
    const files = await flattenDirectory(dirPath);

    if (files.length === 0) {
      return '// No code files found in the directory';
    }

    // Build the flattened string with headers
    const flattened = files.map(file => {
      return `--- FILE: ${file.path} ---\n${file.content}`;
    }).join('\n\n');

    return flattened;
  } catch (error) {
    throw new Error(`Failed to flatten codebase: ${error.message}`);
  }
}

module.exports = {
  flattenCodebase,
  flattenDirectory
};

