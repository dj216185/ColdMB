import { buildPrompt } from '../prompts/emailDraft.js';
import { callWithModelFallback } from './geminiFallback.js';

/**
 * Drafts a cold email using Gemini with round-robin model fallback.
 * @param {object} resume Parsed resume details
 * @param {string} companyContext 3-bullet company research
 * @param {string} receiverEmail Target email
 * @param {function} logCallback Function to log progress messages
 * @param {object} options { geminiApiKey, geminiModel, tone, punchiness, appeal, sessionId, cancelledSessions }
 * @returns {Promise<object>} Object with { subject, body }
 */
export async function draftEmail(resume, companyContext, receiverEmail, logCallback = console.log, options = {}) {
  const apiKey = options.geminiApiKey || process.env.GEMINI_API_KEY;
  const preferredModel = options.geminiModel || 'gemini-flash-lite-latest';

  if (!apiKey) {
    throw new Error('Gemini API Key is missing. Add it to .env or supply it in Advanced Settings.');
  }

  logCallback(`⏳ Creating cold email prompt with custom style guidelines...`);
  const prompt = buildPrompt(resume, companyContext, receiverEmail, options);

  logCallback(`⏳ Calling Gemini (${preferredModel}) to draft email...`);

  const rawResponse = await callWithModelFallback({
    apiKey,
    preferredModel,
    sessionId: options.sessionId,
    cancelledSessions: options.cancelledSessions,
    logCallback,
    buildRequest: (modelName) => ({
      model: { model: modelName },
      prompt
    })
  });

  logCallback(`✅ Gemini response received. Parsing subject and body...`);

  const lines = rawResponse.split('\n');
  let subject = 'Personalized outreach';
  let body = '';

  const firstLine = lines[0].trim();
  if (firstLine.toLowerCase().startsWith('subject:')) {
    subject = firstLine.substring('subject:'.length).trim();
    body = lines.slice(1).join('\n').trim();
  } else {
    let subjectIndex = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].trim().toLowerCase().startsWith('subject:')) {
        subjectIndex = i;
        break;
      }
    }

    if (subjectIndex !== -1) {
      subject = lines[subjectIndex].trim().substring('subject:'.length).trim();
      body = [...lines.slice(0, subjectIndex), ...lines.slice(subjectIndex + 1)].join('\n').trim();
    } else {
      const nonEmptyLines = lines.filter(l => l.trim() !== '');
      if (nonEmptyLines.length > 0) {
        subject = nonEmptyLines[0];
        body = nonEmptyLines.slice(1).join('\n');
      } else {
        body = rawResponse;
      }
    }
  }

  logCallback(`✅ Cold email draft prepared.`);
  return { subject, body };
}
