import { GoogleGenerativeAI } from '@google/generative-ai';

const FALLBACK_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-flash-latest',
  'gemini-3-flash-preview',
  'gemma-4-31b-it',
  'gemma-4-26b-a4b-it'
];

/**
 * Builds a round-robin model list starting after the preferred model.
 * If the preferred model is in the fallback list, cycle through the rest
 * starting from the one after it, then wrap around.
 */
function buildModelOrder(preferredModel) {
  const idx = FALLBACK_MODELS.indexOf(preferredModel);
  if (idx === -1) {
    return [preferredModel, ...FALLBACK_MODELS];
  }
  return [preferredModel, ...FALLBACK_MODELS.slice(idx + 1), ...FALLBACK_MODELS.slice(0, idx)];
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Calls a Gemini operation with round-robin model fallback.
 * @param {object} params
 * @param {string} params.apiKey - Gemini API key
 * @param {string} params.preferredModel - The model to try first
 * @param {string|null} params.sessionId - For cancellation checks
 * @param {object} params.cancelledSessions - Shared Set for cancellation
 * @param {function} params.logCallback
 * @param {function} params.buildRequest - (modelName) => { model, prompt, generationConfig? }
 *   Returns the model instance config for getGenerativeModel + the prompt
 * @returns {Promise<string>} The response text
 */
export async function callWithModelFallback({ apiKey, preferredModel, sessionId, cancelledSessions, logCallback, buildRequest }) {
  const modelOrder = buildModelOrder(preferredModel || 'gemini-2.5-flash');
  let lastError = null;

  for (let i = 0; i < modelOrder.length; i++) {
    const modelName = modelOrder[i];

    if (sessionId && cancelledSessions?.has(sessionId)) {
      throw new Error('Processing cancelled by user.');
    }

    try {
      if (i > 0 && logCallback) {
        logCallback(`🔄 Falling back to model: ${modelName} (attempt ${i + 1}/${modelOrder.length})...`);
      }

      const genAI = new GoogleGenerativeAI(apiKey);
      const { model, prompt } = buildRequest(modelName);
      const generativeModel = genAI.getGenerativeModel(model);

      const result = await generativeModel.generateContent(prompt);
      const text = result.response.text();

      if (i > 0 && logCallback) {
        logCallback(`✅ Model ${modelName} succeeded on fallback.`);
      }

      return text;
    } catch (error) {
      lastError = error;

      if (sessionId && cancelledSessions?.has(sessionId)) {
        throw new Error('Processing cancelled by user.');
      }

      const isRateLimit = isRateLimitError(error);
      const waitMs = isRateLimit ? 10000 : 2000;

      if (logCallback) {
        logCallback(`⚠️ Model ${modelName} failed (${isRateLimit ? 'rate limit' : 'error'}): ${error.message}`);
      }

      if (i < modelOrder.length - 1) {
        if (logCallback) logCallback(`⏳ Waiting ${waitMs / 1000}s before trying next model...`);
        await delay(waitMs);
      }
    }
  }

  throw new Error(`All ${modelOrder.length} models failed. Last error: ${lastError?.message || 'Unknown error'}`);
}

function isRateLimitError(error) {
  const msg = (error.message || '').toLowerCase();
  const status = error.status || error.response?.status;
  return status === 429 || msg.includes('429') || msg.includes('rate limit') || msg.includes('too many requests') || msg.includes('resource exhausted');
}
