const { GoogleGenerativeAI } = require('@google/generative-ai');
const OpenAI = require('openai');

/**
 * AI Judge Service
 * Handles AI model interactions for code evaluation
 * Supports: Gemini, OpenAI, DeepSeek
 */

class AIJudge {
  constructor(provider, options = {}) {
    this.provider = provider.toLowerCase();
    this.options = options;
    this.client = null;
    this.geminiKeys = [];
    this.currentGeminiKeyIndex = 0;

    this.initializeClient();
  }

  /**
   * Get all available Gemini API keys
   * @returns {string[]} Array of API keys
   */
  getGeminiKeys() {
    const keys = [];
    if (process.env.GEMINI_API_KEY) keys.push(process.env.GEMINI_API_KEY);
    if (process.env.GEMINI_API_KEY_1) keys.push(process.env.GEMINI_API_KEY_1);
    if (process.env.GEMINI_API_KEY_2) keys.push(process.env.GEMINI_API_KEY_2);
    if (process.env.GEMINI_API_KEY_3) keys.push(process.env.GEMINI_API_KEY_3);
    return keys;
  }

  /**
   * Get next Gemini API key (round-robin)
   * @returns {string} API key
   */
  getNextGeminiKey() {
    const keys = this.getGeminiKeys();
    if (keys.length === 0) {
      throw new Error('No Gemini API keys found. Please set GEMINI_API_KEY or GEMINI_API_KEY_1/2/3');
    }
    const key = keys[this.currentGeminiKeyIndex % keys.length];
    this.currentGeminiKeyIndex = (this.currentGeminiKeyIndex + 1) % keys.length;
    return key;
  }

  /**
   * Initialize the appropriate AI client based on provider
   */
  initializeClient() {
    switch (this.provider) {
      case 'gemini':
        this.geminiKeys = this.getGeminiKeys();
        if (this.geminiKeys.length === 0) {
          throw new Error('No Gemini API keys found. Please set GEMINI_API_KEY or GEMINI_API_KEY_1/2/3');
        }
        // Initialize with first key, but we'll use rotation in callGemini
        const firstKey = this.geminiKeys[0];
        const genAI = new GoogleGenerativeAI(firstKey);
        this.client = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
        break;

      case 'openai':
        if (!process.env.OPENAI_API_KEY) {
          throw new Error('OPENAI_API_KEY environment variable is required');
        }
        this.client = new OpenAI({
          apiKey: process.env.OPENAI_API_KEY,
          baseURL: this.options.baseURL || 'https://api.openai.com/v1'
        });
        break;

      case 'deepseek':
        if (!process.env.DEEPSEEK_API_KEY) {
          throw new Error('DEEPSEEK_API_KEY environment variable is required');
        }
        this.client = new OpenAI({
          apiKey: process.env.DEEPSEEK_API_KEY,
          baseURL: this.options.baseURL || 'https://api.deepseek.com/v1'
        });
        break;

      default:
        throw new Error(`Unsupported provider: ${this.provider}. Supported providers: gemini, openai, deepseek`);
    }
  }

  /**
   * Construct the evaluation prompt (legacy full evaluation)
   * Rubric-aware: The rubric defines what matters. The AI only measures what exists.
   * @param {string} rubricText - User's rubric text
   * @param {string} flattenedCode - Flattened codebase string
   * @returns {string} - Formatted prompt
   */
  constructPrompt(rubricText, flattenedCode) {
    return `You are a RUBRIC-AWARE code evaluator. Your task is evidence-based scoring.
The rubric defines what matters. You only measure what EXISTS in the code.
RUBRIC > Model opinion. No free-form opinions. No assumptions. No inferring intent.

RUBRIC:
${rubricText}

CODEBASE:
${flattenedCode}

SCORING RULES (MANDATORY):
1. Evidence-Based Only: Every awarded point MUST reference file path, function, class, or module
2. No Assumptions: If evidence is missing for a criterion, score MUST be 0
3. Do NOT reward "planned but missing" features. If not found in code, mark as NOT IMPLEMENTED
4. Partial credit: Award proportional points and clearly explain what is missing

Your response MUST be valid JSON only - no markdown, no code blocks, no explanations outside the JSON.

EXAMPLE JSON FORMAT:
{
  "overallScore": 85,
  "criteria": [
    {
      "criterion": "Code Quality",
      "score": 90,
      "feedback": "Evidence: path/to/file.js - functionName() demonstrates...",
      "evidence": ["path/to/file.js: functionName()"]
    }
  ],
  "strengths": ["Well-structured code (src/app.js)"],
  "weaknesses": ["Missing tests - no test files detected"],
  "summary": "Evidence-based assessment..."
}

Return ONLY valid JSON. No markdown formatting, no code blocks, no additional text.`;
  }

  /**
   * Construct chunk evaluation prompt (Rubric-Aware, Evidence-Based)
   * Converts human-defined rubric into deterministic, explainable scores.
   * The rubric defines what matters. The AI only measures what exists.
   * @param {string} rubricText - User's rubric text
   * @param {string} chunkContent - Code content for this chunk
   * @param {Object} chunk - Chunk definition { id, name, description }
   * @param {Array} subCriteria - Rubric sub-criteria mapped to this chunk (optional)
   * @returns {string} - Formatted prompt
   */
  constructChunkPrompt(rubricText, chunkContent, chunk, subCriteria = []) {
    const subCriteriaSection = subCriteria.length > 0
      ? `\nEVALUATE THESE SUB-CRITERIA (each requires evidence):\n${subCriteria.map(s => `- ${s.name} (max ${s.maxPoints} pts): ${s.description || 'See rubric'}`).join('\n')}\n`
      : '';

    return `You are a RUBRIC-AWARE code evaluator. Your task is deterministic, evidence-based scoring.
The rubric defines what matters. You only measure what EXISTS in the code.
RUBRIC > Model opinion. No free-form opinions. No assumptions. No inferring intent.

CHUNK: ${chunk.name}
DESCRIPTION: ${chunk.description}
${subCriteriaSection}
FULL RUBRIC:
${rubricText}

CODE FOR THIS CHUNK:
${chunkContent}

SCORING RULES (MANDATORY):
1. Evidence-Based: Reference file path, function, or module when awarding points
2. Partial Credit: Award proportional points when code demonstrates the criterion. Be generous with partial credit for working code
3. Score 0 only when no relevant code exists for that sub-criterion
4. If code partially satisfies a criterion, award 50-90% of max points based on implementation quality
5. Flag for Penalties: Note hardcoded secrets, missing validation, no error handling only if clearly absent

PENALTY AWARENESS (report in evidence if detected):
- Hardcoded secrets (API keys, passwords, tokens in code)
- Missing input validation
- No error handling
- Dead or unused code

REQUIRED JSON FORMAT:
{
  "score": 85,
  "confidence": 0.9,
  "feedback": "Brief overall justification with file/function references",
  "subCriteria": [
    {
      "name": "Sub-criterion name",
      "score": 8,
      "evidence": ["path/to/file.js: functionName()", "path/to/other.js: ClassName"],
      "explanation": "What was found or NOT IMPLEMENTED - be specific"
    }
  ]
}

If no sub-criteria match this chunk, use simplified format:
{
  "score": 85,
  "confidence": 0.9,
  "feedback": "Evidence-based justification with file/function references",
  "evidence": ["path/to/file.js: relevant code location"]
}

Score 0 only when no relevant code exists. Award partial credit for working implementations.
GUIDING PRINCIPLE: The rubric defines what matters. Measure what exists and award points accordingly.`;
  }

  /**
   * Evaluate a single chunk (Rubric-Aware, Evidence-Based)
   * @param {string} rubricText - User's rubric text
   * @param {string} chunkContent - Code content for this chunk
   * @param {Object} chunk - Chunk definition
   * @param {Array} subCriteria - Rubric sub-criteria for this chunk (optional)
   * @returns {Promise<{score: number, confidence: number, feedback: string, subCriteria?: Array, evidence?: Array}>}
   */
  async evaluateChunk(rubricText, chunkContent, chunk, subCriteria = []) {
    const prompt = this.constructChunkPrompt(rubricText, chunkContent, chunk, subCriteria);

    let result;
    try {
      if (this.provider === 'gemini') {
        result = await this.callGemini(prompt);
      } else {
        result = await this.callOpenAI(prompt);
      }
    } catch (error) {
      throw new Error(`Chunk evaluation failed: ${error.message}`);
    }

    const score = typeof result.score === 'number' ? Math.max(0, Math.min(100, result.score)) : 0;
    const confidence = typeof result.confidence === 'number' ? Math.max(0, Math.min(1, result.confidence)) : 0.8;
    const feedback = typeof result.feedback === 'string' ? result.feedback : 'No feedback provided.';

    const output = { score, confidence, feedback };
    if (result.subCriteria && Array.isArray(result.subCriteria)) {
      output.subCriteria = result.subCriteria;
    }
    if (result.evidence && Array.isArray(result.evidence)) {
      output.evidence = result.evidence;
    }
    return output;
  }

  /**
   * Generate strengths and weaknesses for judges (evidence-based, no fluff)
   * @param {Object} context - { chunkResults, categories, featurePresence, penalties, files }
   * @returns {Promise<{strengths: string[], weaknesses: string[]}>}
   */
  async generateStrengthsWeaknesses(context) {
    const prompt = `ROLE: You are an AI judge assistant for Evalyn.
TASK: Give TRUE strengths and weaknesses of a project to help judges decide.
RULES: Use ONLY code evidence (file paths / modules). No generic praise or soft language. No assumptions or guesses.

EVALUATION CONTEXT:
${JSON.stringify(context, null, 2)}

OUTPUT: Return ONLY valid JSON:
{
  "strengths": ["What is done well + evidence (file path)", ...],
  "weaknesses": ["What is missing or wrong + evidence + impact", ...]
}

CONSTRAINTS: Max 6 strengths, max 6 weaknesses. If not provable from code, do NOT include it. No execution. No hallucination.
GOAL: Help judges make better, faster decisions.`;

    try {
      let result;
      if (this.provider === 'gemini') {
        result = await this.callGemini(prompt);
      } else {
        result = await this.callOpenAI(prompt);
      }
      const strengths = Array.isArray(result.strengths) ? result.strengths.slice(0, 6) : [];
      const weaknesses = Array.isArray(result.weaknesses) ? result.weaknesses.slice(0, 6) : [];
      return { strengths, weaknesses };
    } catch (err) {
      return { strengths: [], weaknesses: [] };
    }
  }

  /**
   * Call Gemini API with key rotation and fallback
   * @param {string} prompt - The prompt to send
   * @returns {Promise<Object>} - Parsed JSON response
   */
  async callGemini(prompt) {
    const keys = this.getGeminiKeys();
    const maxRetries = keys.length;
    let lastError = null;

    // Try each key in order (round-robin starting from current index)
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      const apiKey = this.getNextGeminiKey();
      
      try {
        // Create a new client instance with the current key
        const genAI = new GoogleGenerativeAI(apiKey);
        const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
        
        const result = await model.generateContent(prompt);
        const response = await result.response;
        let text = response.text();

        // Clean up the response - remove markdown code blocks if present
        text = text.trim();
        if (text.startsWith('```json')) {
          text = text.replace(/^```json\s*/, '').replace(/\s*```$/, '');
        } else if (text.startsWith('```')) {
          text = text.replace(/^```\s*/, '').replace(/\s*```$/, '');
        }

        // Parse JSON
        const jsonResponse = JSON.parse(text);
        
        // Success - update the client for future use
        this.client = model;
        return jsonResponse;
      } catch (error) {
        lastError = error;
        
        // Check if it's a rate limit or quota error - try next key
        const errorMessage = error.message?.toLowerCase() || '';
        const isRateLimit = errorMessage.includes('quota') || 
                           errorMessage.includes('rate limit') ||
                           errorMessage.includes('429') ||
                           errorMessage.includes('resource exhausted');
        
        if (isRateLimit && attempt < maxRetries - 1) {
          console.log(`Gemini API key ${attempt + 1} rate limited, trying next key...`);
          continue; // Try next key
        }
        
        // If it's a JSON parsing error, don't retry
        if (error instanceof SyntaxError) {
          throw new Error(`Failed to parse Gemini response as JSON: ${error.message}`);
        }
        
        // If it's the last attempt or not a rate limit, throw
        if (attempt === maxRetries - 1 || !isRateLimit) {
          throw new Error(`Gemini API error: ${error.message}`);
        }
      }
    }

    // If we get here, all keys failed
    throw new Error(`All Gemini API keys failed. Last error: ${lastError?.message || 'Unknown error'}`);
  }

  /**
   * Call OpenAI/DeepSeek API
   * @param {string} prompt - The prompt to send
   * @returns {Promise<Object>} - Parsed JSON response
   */
  async callOpenAI(prompt) {
    try {
      const model = this.provider === 'deepseek' 
        ? (this.options.model || 'deepseek-chat')
        : (this.options.model || 'gpt-4');

      const response = await this.client.chat.completions.create({
        model: model,
        messages: [
          {
            role: 'system',
            content: 'You are a RUBRIC-AWARE code evaluator. The rubric defines what matters. You only measure what EXISTS in the code. Evidence-based scoring only - every point must reference file path, function, or module. No assumptions. No free-form opinions. Always respond with valid JSON only - no markdown, no code blocks.'
          },
          {
            role: 'user',
            content: prompt
          }
        ],
        response_format: { type: 'json_object' }, // Force JSON response
        temperature: 0.3, // Lower temperature for more consistent evaluation
        max_tokens: this.options.maxTokens || 4000
      });

      const content = response.choices[0].message.content.trim();
      
      // Clean up the response - remove markdown code blocks if present
      let text = content;
      if (text.startsWith('```json')) {
        text = text.replace(/^```json\s*/, '').replace(/\s*```$/, '');
      } else if (text.startsWith('```')) {
        text = text.replace(/^```\s*/, '').replace(/\s*```$/, '');
      }

      // Parse JSON
      const jsonResponse = JSON.parse(text);
      return jsonResponse;
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new Error(`Failed to parse ${this.provider} response as JSON: ${error.message}`);
      }
      if (error.response) {
        throw new Error(`${this.provider} API error: ${error.response.status} - ${error.response.data?.error?.message || error.message}`);
      }
      throw new Error(`${this.provider} API error: ${error.message}`);
    }
  }

  /**
   * Evaluate codebase against rubric
   * @param {string} rubricText - User's rubric text
   * @param {string} flattenedCode - Flattened codebase string
   * @returns {Promise<Object>} - Evaluation results as JSON
   */
  async evaluate(rubricText, flattenedCode) {
    // Check codebase size (rough estimate)
    const codeSize = flattenedCode.length;
    const maxSize = 1000000; // ~1MB of text
    
    if (codeSize > maxSize) {
      throw new Error(`Codebase too large (${(codeSize / 1024 / 1024).toFixed(2)}MB). Maximum size: ${(maxSize / 1024 / 1024).toFixed(2)}MB`);
    }

    // Construct prompt
    const prompt = this.constructPrompt(rubricText, flattenedCode);

    // Call appropriate API
    try {
      let result;
      if (this.provider === 'gemini') {
        result = await this.callGemini(prompt);
      } else {
        result = await this.callOpenAI(prompt);
      }

      // Validate result structure
      if (!result || typeof result !== 'object') {
        throw new Error('Invalid response format from AI model');
      }

      return result;
    } catch (error) {
      // Re-throw with more context
      if (error.message.includes('timeout') || error.message.includes('ETIMEDOUT')) {
        throw new Error(`AI API request timed out. The codebase may be too large. Try reducing the codebase size or using a different model.`);
      }
      throw error;
    }
  }
}

module.exports = AIJudge;

