/**
 * Rubric Parser
 * Converts human-defined rubric text into structured format:
 * - Categories with max scores
 * - Sub-criteria with max scores
 * Used for deterministic, rubric-aware scoring.
 */

/**
 * Extract point value from text
 * Matches: "(10 points)", "(10)", "10 points", "10 pts"
 * @param {string} text
 * @returns {number|null}
 */
function extractPoints(text) {
  if (!text || typeof text !== 'string') return null;
  const patterns = [
    /\((\d+)\s*(?:points?|pts?)\)/i,
    /(\d+)\s*(?:points?|pts?)(?:\s|$|\))/i,
    /\((\d+)\)/,
    /\*\*(\d+)\*\*/,
    /:\s*\((\d+)\)/
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return parseInt(match[1], 10);
  }
  return null;
}

/**
 * Extract category name and points from heading
 * e.g. "## Code Quality (30 points)" -> { name: "Code Quality", maxPoints: 30 }
 * @param {string} line
 * @returns {{ name: string, maxPoints: number }|null}
 */
function parseCategoryHeading(line) {
  const trimmed = line.trim();
  const match = trimmed.match(/^#+\s*(.+?)(?:\s*\((\d+)\s*(?:points?|pts?)?\))?\s*$/i);
  if (!match) return null;
  const name = match[1].replace(/^#+\s*/, '').trim();
  const maxPoints = match[2] ? parseInt(match[2], 10) : extractPoints(trimmed) ?? 0;
  return { name, maxPoints };
}

/**
 * Parse sub-criterion from list item
 * e.g. "- **Structure & Organization** (10 points): Code is well-organized"
 * @param {string} line
 * @returns {{ name: string, maxPoints: number, description: string }|null}
 */
function parseSubCriterion(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;

  // Remove list marker (-, *, •, 1., etc.)
  const withoutMarker = trimmed.replace(/^[-*•]\s*|\d+\.\s*/, '').trim();

  // Extract bold text and points: **Name** (points): description
  const boldMatch = withoutMarker.match(/\*\*(.+?)\*\*\s*(?:\((\d+)\s*(?:points?|pts?)?\))?(?::\s*(.+))?/);
  if (boldMatch) {
    const name = boldMatch[1].trim();
    const maxPoints = boldMatch[2] ? parseInt(boldMatch[2], 10) : extractPoints(withoutMarker) ?? 0;
    const description = (boldMatch[3] || withoutMarker.replace(/\*\*.+?\*\*.*/, '')).trim();
    return { name, maxPoints, description };
  }

  // Plain format: "Name (points): description"
  const plainMatch = withoutMarker.match(/^(.+?)\s*\((\d+)\s*(?:points?|pts?)?\)\s*:?\s*(.*)$/i);
  if (plainMatch) {
    return {
      name: plainMatch[1].trim(),
      maxPoints: parseInt(plainMatch[2], 10),
      description: plainMatch[3].trim()
    };
  }

  // Simple: "Name (points)"
  const simpleMatch = withoutMarker.match(/^(.+?)\s*\((\d+)\)\s*$/);
  if (simpleMatch) {
    return {
      name: simpleMatch[1].trim(),
      maxPoints: parseInt(simpleMatch[2], 10),
      description: ''
    };
  }

  return null;
}

/**
 * Map rubric sub-criteria to evaluation chunks
 * Used for evidence-based scoring alignment
 */
const SUB_CRITERIA_TO_CHUNK = {
  'structure': 'architecture',
  'organization': 'architecture',
  'separation of concerns': 'architecture',
  'naming': 'architecture',
  'folder structure': 'architecture',
  'project structure': 'architecture',
  'architecture': 'architecture',

  'correctness': 'coreLogic',
  'functionality': 'coreLogic',
  'performance': 'coreLogic',
  'business logic': 'coreLogic',
  'algorithms': 'coreLogic',
  'data flow': 'coreLogic',

  'error handling': 'errorHandling',
  'validation': 'errorHandling',
  'input validation': 'errorHandling',
  'edge case': 'errorHandling',

  'ui': 'uiUx',
  'ux': 'uiUx',
  'user interface': 'uiUx',
  'components': 'uiUx',

  'dry': 'innovation',
  'security': 'innovation',
  'testing': 'innovation',
  'documentation': 'innovation',
  'comments': 'innovation',
  'design': 'innovation',
  'innovation': 'innovation'
};

/**
 * Map sub-criterion name to evaluation chunk
 * @param {string} subCriterionName
 * @returns {string} chunk id
 */
function mapSubCriterionToChunk(subCriterionName) {
  const lower = subCriterionName.toLowerCase();
  for (const [keyword, chunkId] of Object.entries(SUB_CRITERIA_TO_CHUNK)) {
    if (lower.includes(keyword)) return chunkId;
  }
  return 'coreLogic'; // default
}

/**
 * Parse full rubric text into structured format
 * @param {string} rubricText - Raw rubric markdown/text
 * @returns {{ categories: Array, totalMaxPoints: number, version: string }}
 */
function parseRubric(rubricText) {
  if (!rubricText || typeof rubricText !== 'string') {
    return { categories: [], totalMaxPoints: 0, version: 'unknown' };
  }

  const lines = rubricText.split('\n');
  const categories = [];
  let currentCategory = null;
  let totalMaxPoints = 0;

  for (const line of lines) {
    // Skip scoring guidelines section
    if (/scoring guidelines|example|^\s*$/.test(line.toLowerCase())) continue;

    // Category heading (## or ###)
    if (line.match(/^#{2,3}\s+.+/)) {
      const parsed = parseCategoryHeading(line);
      if (parsed && parsed.name && !/guidelines|example/i.test(parsed.name)) {
        currentCategory = {
          id: categories.length,
          name: parsed.name,
          maxPoints: parsed.maxPoints,
          subCriteria: []
        };
        categories.push(currentCategory);
        totalMaxPoints += parsed.maxPoints;
      }
      continue;
    }

    // Sub-criterion (list item under category)
    if (currentCategory) {
      const subCriterion = parseSubCriterion(line);
      if (subCriterion && subCriterion.name) {
        subCriterion.chunkId = mapSubCriterionToChunk(subCriterion.name);
        currentCategory.subCriteria.push(subCriterion);
      }
    }
  }

  // If no categories with sub-criteria, try to infer from first-level structure
  if (categories.length === 0) {
    const fallback = parseRubricFallback(rubricText);
    return fallback;
  }

  const version = `parsed-${Date.now()}`;
  return { categories, totalMaxPoints, version };
}

/**
 * Fallback parser for non-standard rubric formats
 */
function parseRubricFallback(rubricText) {
  const categories = [];
  const lines = rubricText.split('\n');
  let totalMaxPoints = 0;

  for (const line of lines) {
    const subCriterion = parseSubCriterion(line);
    if (subCriterion && subCriterion.name) {
      const chunkId = mapSubCriterionToChunk(subCriterion.name);
      const existingCategory = categories.find(c => c.name === 'General');
      if (!existingCategory) {
        categories.push({
          id: 0,
          name: 'General',
          maxPoints: 0,
          subCriteria: []
        });
      }
      const cat = categories[categories.length - 1];
      cat.subCriteria.push({ ...subCriterion, chunkId });
      cat.maxPoints += subCriterion.maxPoints;
      totalMaxPoints += subCriterion.maxPoints;
    }
  }

  return { categories, totalMaxPoints, version: 'fallback' };
}

module.exports = {
  parseRubric,
  parseCategoryHeading,
  parseSubCriterion,
  mapSubCriterionToChunk,
  extractPoints,
  SUB_CRITERIA_TO_CHUNK
};
