const simpleGit = require('simple-git');
const path = require('path');
const fs = require('fs').promises;
const os = require('os');

/**
 * Git Handler Utility
 * Clones public GitHub repositories to a temporary directory
 */

/**
 * Extract repository information from GitHub URL
 * Supports formats:
 * - https://github.com/owner/repo
 * - https://github.com/owner/repo.git
 * - git@github.com:owner/repo.git
 */
function parseGitHubUrl(url) {
  let cleanUrl = url.trim();
  
  // Remove .git suffix if present
  if (cleanUrl.endsWith('.git')) {
    cleanUrl = cleanUrl.slice(0, -4);
  }

  // Handle SSH format
  if (cleanUrl.startsWith('git@github.com:')) {
    cleanUrl = cleanUrl.replace('git@github.com:', 'https://github.com/');
  }

  // Ensure it's a GitHub URL
  if (!cleanUrl.includes('github.com')) {
    throw new Error('Invalid GitHub URL. Only GitHub repositories are supported.');
  }

  // Extract owner and repo
  const match = cleanUrl.match(/github\.com[/:]([^/]+)\/([^/]+)/);
  if (!match) {
    throw new Error('Could not parse GitHub URL. Expected format: https://github.com/owner/repo');
  }

  return {
    url: cleanUrl.endsWith('.git') ? cleanUrl : `${cleanUrl}.git`,
    owner: match[1],
    repo: match[2].replace('.git', ''),
    fullUrl: cleanUrl
  };
}

/**
 * Clone a GitHub repository to a temporary directory
 * @param {string} repoUrl - GitHub repository URL
 * @returns {Promise<string>} - Path to the cloned directory
 */
async function cloneRepository(repoUrl) {
  try {
    // Parse the URL
    const repoInfo = parseGitHubUrl(repoUrl);
    
    // Create temporary directory
    const tmpDir = path.join(os.tmpdir(), `evalyn-${repoInfo.owner}-${repoInfo.repo}-${Date.now()}`);
    
    // Ensure the directory exists
    await fs.mkdir(tmpDir, { recursive: true });

    console.log(`Cloning ${repoInfo.fullUrl} to ${tmpDir}...`);

    // Clone the repository
    const git = simpleGit();
    await git.clone(repoInfo.url, tmpDir, [
      '--depth', '1', // Shallow clone (only latest commit)
      '--single-branch' // Only clone default branch
    ]);

    console.log(`Successfully cloned repository to ${tmpDir}`);

    return tmpDir;
  } catch (error) {
    // Clean up on error
    if (error.message.includes('Repository not found') || error.message.includes('not found')) {
      throw new Error('Repository not found or is private. Only public repositories are supported.');
    }
    
    if (error.message.includes('Authentication failed')) {
      throw new Error('Authentication failed. Repository may be private.');
    }

    throw new Error(`Failed to clone repository: ${error.message}`);
  }
}

/**
 * Validate that a URL is a valid GitHub repository URL
 * @param {string} url - URL to validate
 * @returns {boolean}
 */
function isValidGitHubUrl(url) {
  try {
    parseGitHubUrl(url);
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  cloneRepository,
  parseGitHubUrl,
  isValidGitHubUrl
};

