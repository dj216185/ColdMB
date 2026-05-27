import fs from 'fs';
import pdf from 'pdf-parse';
import { callWithModelFallback } from './geminiFallback.js';

/**
 * Parses a resume PDF file and extracts JSON structure using Gemini with round-robin model fallback.
 * @param {string} filePath Path to the resume PDF
 * @param {function} logCallback Function to log progress messages
 * @param {object} options Override settings: { geminiApiKey, geminiModel, sessionId, cancelledSessions }
 * @returns {Promise<object>} The parsed resume details
 */
export async function parseResume(filePath, logCallback = console.log, options = {}) {
  logCallback(`⏳ Extracting text from PDF resume...`);

  let dataBuffer;
  try {
    dataBuffer = fs.readFileSync(filePath);
  } catch (err) {
    logCallback(`❌ Error reading file at ${filePath}: ${err.message}`);
    throw err;
  }

  let pdfData;
  try {
    pdfData = await pdf(dataBuffer);
  } catch (err) {
    logCallback(`❌ Error parsing PDF text: ${err.message}`);
    throw err;
  }

  const rawText = pdfData.text;
  if (!rawText || rawText.trim() === '') {
    throw new Error('PDF extracted text is empty or invalid.');
  }

  logCallback(`✅ Text extracted successfully. Length: ${rawText.length} characters.`);

  const apiKey = options.geminiApiKey || process.env.GEMINI_API_KEY;
  const preferredModel = options.geminiModel || 'gemini-flash-lite-latest';

  if (!apiKey) {
    throw new Error('Gemini API Key is missing. Add it to .env or supply it in Advanced Settings.');
  }

  logCallback(`⏳ Sending resume text to Gemini (${preferredModel}) for structured extraction...`);

  const prompt = `
Extract the following from this resume as JSON. Ensure the keys and structure are exact:
{
  "name": "Full name of the candidate",
  "email": "Email address of the candidate",
  "skills": ["Top 5 skills/technologies"],
  "jobTitles": ["Last 3 job titles or prominent experiences"],
  "summary": "A concise 2-sentence professional summary based on the resume"
}

Resume Text:
"""
${rawText}
"""
`;

  const responseText = await callWithModelFallback({
    apiKey,
    preferredModel,
    sessionId: options.sessionId,
    cancelledSessions: options.cancelledSessions,
    logCallback,
    buildRequest: (modelName) => ({
      model: {
        model: modelName,
        generationConfig: {
          responseMimeType: 'application/json'
        }
      },
      prompt
    })
  });

  try {
    const jsonParsed = JSON.parse(responseText.trim());
    logCallback(`✅ Resume parsed successfully for candidate: ${jsonParsed.name}`);
    return jsonParsed;
  } catch (parseErr) {
    logCallback(`❌ Error parsing JSON returned by Gemini: ${parseErr.message}`);
    throw new Error(`Failed to parse Gemini response as JSON: ${responseText}`);
  }
}
