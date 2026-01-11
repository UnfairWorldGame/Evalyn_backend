const fs = require('fs').promises;
const path = require('path');

/**
 * Cleanup Utility
 * Rigorously deletes temporary directories and files
 * Prevents Google Cloud disk overflow
 */

/**
 * Recursively delete a directory and all its contents using fs.rm
 * @param {string} dirPath - Path to the directory to delete
 * @param {number} maxRetries - Maximum number of retry attempts (default: 3)
 * @returns {Promise<void>}
 */
async function deleteDirectory(dirPath, maxRetries = 3) {
  if (!dirPath) {
    return;
  }

  let retries = 0;
  
  while (retries < maxRetries) {
    try {
      // Check if path exists
      try {
        const stats = await fs.stat(dirPath);
        if (!stats.isDirectory()) {
          // If it's a file, use unlink
          console.warn(`Path ${dirPath} is not a directory, attempting to delete as file`);
          await fs.unlink(dirPath);
          return;
        }
      } catch (error) {
        if (error.code === 'ENOENT') {
          // Path doesn't exist, nothing to clean up
          return;
        }
        throw error;
      }

      // Use fs.rm with recursive option to rigorously delete directory
      // This is the modern, recommended way to delete directories in Node.js
      await fs.rm(dirPath, {
        recursive: true,
        force: true, // Continue even if path doesn't exist
        maxRetries: 3 // Built-in retry mechanism
      });
      
      console.log(`Successfully deleted directory: ${dirPath}`);
      return;
    } catch (error) {
      retries++;
      
      if (retries >= maxRetries) {
        console.error(`Failed to delete directory ${dirPath} after ${maxRetries} attempts:`, error);
        throw new Error(`Cleanup failed: Could not delete ${dirPath} - ${error.message}`);
      }

      // Wait before retrying (exponential backoff)
      const delay = Math.min(1000 * Math.pow(2, retries - 1), 5000);
      console.warn(`Retry ${retries}/${maxRetries} deleting ${dirPath} after ${delay}ms...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
}

/**
 * Cleanup with error handling (non-throwing)
 * Useful for cleanup in finally blocks
 * @param {string} dirPath - Path to the directory to delete
 * @returns {Promise<void>}
 */
async function safeCleanup(dirPath) {
  try {
    await deleteDirectory(dirPath);
  } catch (error) {
    console.error(`Warning: Cleanup failed for ${dirPath}:`, error.message);
    // Don't throw - this is a best-effort cleanup
  }
}

/**
 * Cleanup multiple directories
 * @param {string[]} dirPaths - Array of directory paths to delete
 * @returns {Promise<void>}
 */
async function cleanupMultiple(dirPaths) {
  await Promise.allSettled(
    dirPaths.map(dirPath => safeCleanup(dirPath))
  );
}

module.exports = {
  deleteDirectory,
  safeCleanup,
  cleanupMultiple
};

