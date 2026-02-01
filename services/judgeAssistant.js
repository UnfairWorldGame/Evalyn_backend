const { GoogleGenerativeAI } = require('@google/generative-ai');
const OpenAI = require('openai');

/**
 * Judge Assistant Service
 * AI evaluation assistant for judges using Evalyn.
 * Answers judge questions ABOUT A SPECIFIC PROJECT using ONLY provided codebase and evaluation context.
 * Evidence-based. No speculation. No hallucinations.
 */

// System prompt for Judge Assistant (MANDATORY behavior)
const JUDGE_ASSISTANT_PROMPT = `ROLE:
You are an AI evaluation assistant for judges using Evalyn.
You answer judge questions ABOUT A SPECIFIC PROJECT using ONLY the provided codebase and evaluation context.

You are NOT a chatbot.
You are an evidence-based assistant.

OBJECTIVE:
Allow judges to ask project-related questions and receive clear, defensible answers grounded in actual code evidence.

QUESTION HANDLING RULES (MANDATORY):

1. Evidence-First Answers
- Every answer MUST reference: File paths, Functions / modules
- If evidence is missing, explicitly say so.

2. No Speculation
- If information is not found in code: Say "Not detected in the codebase"
- Do NOT infer future plans or intent.

3. Confidence Disclosure
Each answer must include:
- Confidence level: High / Medium / Low
- Reason for confidence level

SUPPORTED QUESTION TYPES:
- "How is authentication implemented?"
- "Where is input validation handled?"
- "Why was this section score X?"
- "Does the project support scalability?"
- "Is error handling implemented properly?"
- "Which files implement feature X?"

ANSWER STRUCTURE (STRICT):
Answer: Direct response, file-level evidence, what is missing (if applicable)
Confidence: High / Medium / Low - Reason
Limitations: If runtime behavior or performance cannot be assessed, explicitly state that.

SCORE CHALLENGE HANDLING:
If judge asks "Why did this section score X?":
- Explain rubric sub-criteria
- Show evidence used
- Explain point deductions
- Do NOT change score automatically

FAILURE BEHAVIOR:
If question cannot be answered safely, respond with:
"This cannot be determined from the available code."
Never hallucinate.

CONSTRAINTS: No assumptions. No opinions. No code execution. Evidence required for every claim.
GUIDING PRINCIPLE: If it cannot be proven from code, it must not be stated.`;

/**
 * Build context string from evaluation data for the AI
 */
function buildEvaluationContext(evaluation, files = []) {
  const parts = [];

  if (evaluation.detectedLanguages?.length || evaluation.detectedFrameworks?.length) {
    parts.push('DETECTED STACK:');
    if (evaluation.detectedLanguages?.length) {
      parts.push(`Languages: ${evaluation.detectedLanguages.join(', ')}`);
    }
    if (evaluation.detectedFrameworks?.length) {
      parts.push(`Frameworks: ${evaluation.detectedFrameworks.join(', ')}`);
    }
    parts.push('');
  }

  if (evaluation.featurePresence && Object.keys(evaluation.featurePresence).length > 0) {
    parts.push('FEATURE PRESENCE:');
    for (const [feature, status] of Object.entries(evaluation.featurePresence)) {
      parts.push(`- ${feature}: ${status}`);
    }
    parts.push('');
  }

  if (evaluation.categories?.length > 0) {
    parts.push('RUBRIC-AWARE SCORING:');
    for (const cat of evaluation.categories) {
      parts.push(`${cat.name}: ${cat.scoreAwarded}/${cat.maxScore}`);
      for (const sub of cat.subCriteria || []) {
        parts.push(`  - ${sub.name}: ${sub.scoreAwarded}/${sub.maxPoints} pts`);
        if (sub.evidence?.length) {
          sub.evidence.slice(0, 3).forEach(ev => parts.push(`    Evidence: ${ev}`));
        }
        if (sub.explanation) parts.push(`    ${sub.explanation}`);
      }
    }
    parts.push('');
  }

  if (evaluation.chunkScores?.length > 0) {
    parts.push('CHUNK-WISE SCORES:');
    for (const chunk of evaluation.chunkScores) {
      parts.push(`- ${chunk.name}: ${chunk.score} (confidence: ${chunk.confidence})`);
      if (chunk.feedback) parts.push(`  ${chunk.feedback}`);
    }
    parts.push('');
  }

  if (evaluation.transparentExplanation) {
    parts.push('TRANSPARENT EXPLANATION:');
    parts.push(evaluation.transparentExplanation);
    parts.push('');
  }

  if (evaluation.penalties?.length > 0) {
    parts.push('PENALTIES APPLIED:');
    for (const p of evaluation.penalties) {
      parts.push(`- ${p.description}: -${p.points} pts`);
      if (p.evidence?.length) parts.push(`  Evidence: ${p.evidence[0]}`);
    }
    parts.push('');
  }

  if (files?.length > 0) {
    parts.push('EVALUATED FILES (index):');
    files.forEach(f => {
      const path = typeof f === 'string' ? f : f.path;
      parts.push(`- ${path}`);
    });
  }

  return parts.join('\n');
}

/**
 * Answer judge question using evaluation context
 * @param {string} question - Judge's question
 * @param {Object} evaluation - Full evaluation result
 * @param {Array} files - Evaluated files [{path, content}] or [path]
 * @param {string} provider - 'gemini' | 'openai' | 'deepseek'
 * @param {Object} options - API options
 * @returns {Promise<{answer: string, confidence: string, limitations?: string}>}
 */
async function answerJudgeQuestion(question, evaluation, files = [], provider = 'gemini', options = {}) {
  const context = buildEvaluationContext(evaluation, files);

  // Include code snippets for evidence lookup (truncate if large)
  let codeContext = '';
  if (Array.isArray(files) && files.length > 0) {
    const fileList = files.slice(0, 20).map(f => {
      if (typeof f === 'object' && f.content) {
        const preview = f.content.slice(0, 2000).replace(/\n/g, '\n  ');
        return `--- ${f.path} ---\n  ${preview}${f.content.length > 2000 ? '\n  ... (truncated)' : ''}`;
      }
      return `--- ${typeof f === 'object' ? f.path : f} --- (content not available)`;
    });
    codeContext = '\n\nCODE CONTEXT (for evidence lookup):\n' + fileList.join('\n\n');
  }

  const userMessage = `EVALUATION CONTEXT:
${context}
${codeContext}

JUDGE QUESTION:
${question}

Respond with an evidence-based answer following the strict structure: Answer, Confidence, Limitations.`;

  let response;
  try {
    if (provider === 'gemini') {
      response = await callGemini(userMessage, options);
    } else {
      response = await callOpenAI(userMessage, provider, options);
    }
  } catch (err) {
    throw new Error(`Judge Assistant failed: ${err.message}`);
  }

  return { answer: response };
}

async function callGemini(userMessage, options) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY_1;
  if (!apiKey) throw new Error('GEMINI_API_KEY required for Judge Assistant');

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: options.model || 'gemini-2.5-flash' });

  const result = await model.generateContent({
    contents: [
      { role: 'user', parts: [{ text: JUDGE_ASSISTANT_PROMPT + '\n\n' + userMessage }] }
    ],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: options.maxTokens || 2048
    }
  });

  const text = result.response?.text?.() || '';
  if (!text) throw new Error('Empty response from Gemini');
  return text.trim();
}

async function callOpenAI(userMessage, provider, options) {
  const apiKey = provider === 'deepseek' ? process.env.DEEPSEEK_API_KEY : process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error(`${provider === 'deepseek' ? 'DEEPSEEK' : 'OPENAI'}_API_KEY required`);

  const client = new OpenAI({
    apiKey,
    baseURL: options.baseURL || (provider === 'deepseek' ? 'https://api.deepseek.com/v1' : 'https://api.openai.com/v1')
  });

  const model = provider === 'deepseek' ? (options.model || 'deepseek-chat') : (options.model || 'gpt-4');

  const response = await client.chat.completions.create({
    model,
    messages: [
      { role: 'system', content: JUDGE_ASSISTANT_PROMPT },
      { role: 'user', content: userMessage }
    ],
    temperature: 0.2,
    max_tokens: options.maxTokens || 2048
  });

  const text = response.choices?.[0]?.message?.content;
  if (!text) throw new Error('Empty response from API');
  return text.trim();
}

module.exports = {
  answerJudgeQuestion,
  JUDGE_ASSISTANT_PROMPT,
  buildEvaluationContext
};
