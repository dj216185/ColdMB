import axios from 'axios';
import { callWithModelFallback } from './geminiFallback.js';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isRateLimitError(error) {
  const msg = (error.message || '').toLowerCase();
  const status = error.status || error.response?.status;
  return status === 429 || msg.includes('429') || msg.includes('rate limit') || msg.includes('too many requests') || msg.includes('resource exhausted');
}

/**
 * Extracts a company name from its domain.
 * e.g., "stripe.com" -> "stripe", "sub.company.co.uk" -> "company"
 */
function getCompanyNameFromDomain(domain) {
  if (!domain) return '';
  const parts = domain.split('.');
  if (parts.length >= 2) {
    const candidate = parts[parts.length - 2];
    if (candidate === 'co' || candidate === 'com' || candidate === 'org' || candidate === 'net') {
      if (parts.length >= 3) {
        return parts[parts.length - 3];
      }
    }
    return candidate;
  }
  return domain;
}

/**
 * Searches Tavily for company information and summarizes it with Gemini.
 * @param {string} domain The domain to research (e.g. stripe.com)
 * @param {function} logCallback Function to log progress messages
 * @param {object} options Override settings: { tavilyApiKey, geminiApiKey, geminiModel, sessionId, cancelledSessions }
 * @returns {Promise<string>} 3-bullet summary of the company
 */
export async function researchCompany(domain, logCallback = console.log, options = {}) {
  const companyName = getCompanyNameFromDomain(domain);
  const tavilyApiKey = options.tavilyApiKey || process.env.TAVILY_API_KEY;
  const geminiApiKey = options.geminiApiKey || process.env.GEMINI_API_KEY;
  const preferredModel = options.geminiModel || 'gemini-flash-lite-latest';

  if (!tavilyApiKey) {
    throw new Error('Tavily API Key is missing. Add it to .env or supply it in Advanced Settings.');
  }
  if (!geminiApiKey) {
    throw new Error('Gemini API Key is missing. Add it to .env or supply it in Advanced Settings.');
  }

  const query = `${companyName} company mission products hiring news 2024`;
  logCallback(`⏳ Querying Tavily Search API for: "${query}"...`);

  // Check cancellation before Tavily call
  if (options.cancelledSessions?.has(options.sessionId)) {
    throw new Error('Processing cancelled by user.');
  }

  let searchResults = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (options.cancelledSessions?.has(options.sessionId)) {
        throw new Error('Processing cancelled by user.');
      }
      const response = await axios.post('https://api.tavily.com/search', {
        api_key: tavilyApiKey,
        query: query,
        max_results: 3
      });
      searchResults = response.data.results || [];
      break;
    } catch (error) {
      if (options.cancelledSessions?.has(options.sessionId)) {
        throw new Error('Processing cancelled by user.');
      }
      const isRateLimit = isRateLimitError(error);
      const waitMs = isRateLimit ? 10000 : 2000;
      if (attempt < 2) {
        logCallback(`⚠️ ${isRateLimit ? '🚦 Rate limit' : 'Error'} on Tavily search. ${error.message}. Retrying in ${waitMs / 1000}s (attempt ${attempt + 1}/2)...`);
        await delay(waitMs);
      } else {
        logCallback(`❌ Tavily search failed after 3 attempts. Error: ${error.message}`);
        throw error;
      }
    }
  }

  if (searchResults.length === 0) {
    logCallback(`⚠️ No search results returned from Tavily. Using default context.`);
  }

  logCallback(`✅ Search completed. Retrieved ${searchResults.length} snippets.`);

  const snippetsString = searchResults
    .map((res, index) => `[Result ${index + 1}] Title: ${res.title}\nURL: ${res.url}\nContent: ${res.content}`)
    .join('\n\n');

  logCallback(`⏳ Summarizing company research using Gemini (${preferredModel})...`);

  const summarizationPrompt = `
From these search results about the company "${companyName}", extract exactly 3 bullet points:
1. What the company does.
2. A recent achievement, product launch, or news.
3. One open challenge or problem they likely face in their industry.

Keep the summary professional, clear, and relevant to a potential job candidate.

Search Results:
"""
${snippetsString || "No search results available. Summarize based on general knowledge of " + companyName + " if known, else output generic company structure placeholder."}
"""
`;

  const summary = await callWithModelFallback({
    apiKey: geminiApiKey,
    preferredModel,
    sessionId: options.sessionId,
    cancelledSessions: options.cancelledSessions,
    logCallback,
    buildRequest: (modelName) => ({
      model: { model: modelName },
      prompt: summarizationPrompt
    })
  });

  logCallback(`✅ Company research summarized successfully.`);
  return summary;
}
