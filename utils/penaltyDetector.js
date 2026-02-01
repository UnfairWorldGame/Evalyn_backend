/**
 * Penalty Detector
 * Statically detects code issues that warrant point deductions.
 * Used for rubric-aware scoring - penalties align with rubric weights.
 * No assumptions - only report what is found in code.
 */

/**
 * Patterns for hardcoded secrets (high severity)
 */
const HARDCODED_SECRET_PATTERNS = [
  /api[_-]?key\s*=\s*['"][^'"]+['"]/i,
  /secret\s*=\s*['"][^'"]+['"]/i,
  /password\s*=\s*['"][^'"]{6,}['"]/i,
  /token\s*=\s*['"][a-zA-Z0-9_-]{20,}['"]/i,
  /bearer\s+['"][a-zA-Z0-9_-]+['"]/i,
  /['"][a-zA-Z0-9_-]{32,}['"]\s*(?:;|,|\n)/,  // Long hex/base64 strings
  /sk-[a-zA-Z0-9]{20,}/i,  // OpenAI-style keys
  /ghp_[a-zA-Z0-9]{36}/i,   // GitHub PAT
  /AKIA[0-9A-Z]{16}/i       // AWS key prefix
];

/**
 * Check for hardcoded secrets in content
 * @param {string} content
 * @returns {{ detected: boolean, evidence: string[] }}
 */
function detectHardcodedSecrets(content) {
  if (!content || typeof content !== 'string') return { detected: false, evidence: [] };
  const evidence = [];
  for (const pattern of HARDCODED_SECRET_PATTERNS) {
    const match = content.match(pattern);
    if (match) {
      evidence.push(match[0].substring(0, 50) + (match[0].length > 50 ? '...' : ''));
    }
  }
  return { detected: evidence.length > 0, evidence };
}

/**
 * Penalty rules - map to rubric sub-criteria
 * Each penalty has: severity (points to deduct), rubricKeywords (which sub-criteria it affects)
 */
const PENALTY_RULES = {
  hardcodedSecrets: {
    severity: 10,
    rubricKeywords: ['security', 'validation', 'error handling'],
    description: 'Hardcoded secrets detected in code'
  },
  missingInputValidation: {
    severity: 2,
    rubricKeywords: ['validation', 'error handling', 'input'],
    description: 'Input validation not detected'
  },
  noErrorHandling: {
    severity: 2,
    rubricKeywords: ['error handling', 'validation'],
    description: 'Error handling not detected'
  },
  deadCode: {
    severity: 2,
    rubricKeywords: ['structure', 'dry', 'quality'],
    description: 'Potential dead/unused code detected'
  }
};

/**
 * Calculate penalties based on feature presence and content scan
 * @param {Object} featureResults - From featureDetector
 * @param {Array<{path: string, content: string}>} files
 * @returns {Array<{type: string, points: number, evidence: string[], description: string}>}
 */
function calculatePenalties(featureResults, files) {
  const penalties = [];
  const combinedContent = files.map(f => f.content).join('\n');

  // Hardcoded secrets
  const secrets = detectHardcodedSecrets(combinedContent);
  if (secrets.detected) {
    penalties.push({
      type: 'hardcodedSecrets',
      points: PENALTY_RULES.hardcodedSecrets.severity,
      evidence: secrets.evidence,
      description: PENALTY_RULES.hardcodedSecrets.description
    });
  }

  // Missing input validation (only if feature not detected)
  if (featureResults?.inputValidation?.status === 'not_detected') {
    penalties.push({
      type: 'missingInputValidation',
      points: PENALTY_RULES.missingInputValidation.severity,
      evidence: ['No validation patterns found in evaluated files'],
      description: PENALTY_RULES.missingInputValidation.description
    });
  }

  // No error handling (only if feature not detected)
  if (featureResults?.errorHandling?.status === 'not_detected') {
    penalties.push({
      type: 'noErrorHandling',
      points: PENALTY_RULES.noErrorHandling.severity,
      evidence: ['No error handling patterns found in evaluated files'],
      description: PENALTY_RULES.noErrorHandling.description
    });
  }

  return penalties;
}

/**
 * Get penalty points applicable to a rubric sub-criterion
 * @param {Array} penalties
 * @param {string} subCriterionName
 * @returns {number}
 */
function getPenaltyForSubCriterion(penalties, subCriterionName) {
  const lower = subCriterionName.toLowerCase();
  let total = 0;
  for (const penalty of penalties) {
    const rule = PENALTY_RULES[penalty.type];
    if (rule?.rubricKeywords?.some(kw => lower.includes(kw))) {
      total += penalty.points;
    }
  }
  return total;
}

module.exports = {
  detectHardcodedSecrets,
  calculatePenalties,
  getPenaltyForSubCriterion,
  PENALTY_RULES
};
