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
   * Construct the evaluation prompt
   * @param {string} rubricText - User's rubric text
   * @param {string} flattenedCode - Flattened codebase string
   * @returns {string} - Formatted prompt
   */
  constructPrompt(rubricText, flattenedCode) {
    return `You are an expert code evaluator. Your task is to evaluate the provided codebase against the given rubric and return a strictly valid JSON response.

RUBRIC:
${rubricText}

CODEBASE:
${flattenedCode}

INSTRUCTIONS:
1. Analyze the codebase thoroughly against each criterion in the rubric
2. Assign scores and provide detailed feedback
3. Your response MUST be valid JSON only - no markdown, no code blocks, no explanations outside the JSON
4. The JSON structure should include:
   - An overall score (0-100)
   - Scores for each rubric criterion
   - Detailed feedback for each criterion
   - Summary of strengths and weaknesses

EXAMPLE JSON FORMAT:
{
  "overallScore": 85,
  "criteria": [
    {
      "criterion": "Code Quality",
      "score": 90,
      "feedback": "The code follows best practices..."
    }
  ],
  "strengths": ["Well-structured code", "Good error handling"],
  "weaknesses": ["Missing tests", "Incomplete documentation"],
  "summary": "Overall assessment..."
}

Remember: Return ONLY valid JSON. No markdown formatting, no code blocks, no additional text.`;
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
            content: 'You are an expert code evaluator. Always respond with valid JSON only - no markdown, no code blocks, no additional text outside the JSON.'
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

