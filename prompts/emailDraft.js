/**
 * Builds the prompt for generating the cold email.
 * @param {object} resume Parsed resume JSON
 * @param {string} companyContext 3-bullet company research summary
 * @param {string} receiverEmail Target recipient email
 * @param {object} styleOptions Custom style options: { tone, punchiness, appeal }
 * @returns {string} The formatted Gemini prompt
 */
export function buildPrompt(resume, companyContext, receiverEmail, styleOptions = {}) {
  const { name, skills, jobTitles, summary } = resume;
  const { tone, punchiness, appeal, desiredRole } = styleOptions;

  // Compute target role: user-supplied desiredRole, fall back to first job title from resume
  const targetRole = (desiredRole && desiredRole.trim()) ? desiredRole.trim() : (jobTitles && jobTitles[0]) || null;

  // Convert numeric to text instructions
  let toneInst = "Balanced, professional yet approachable.";
  if (tone !== undefined && tone !== null && tone !== '') {
    const t = Number(tone);
    if (t < 33) toneInst = "Formal, highly respectful, objective, and corporate.";
    else if (t > 66) toneInst = "Warm, highly friendly, conversational, enthusiastic, and approachable.";
  }

  let punchyInst = "Concise and direct.";
  if (punchiness !== undefined && punchiness !== null && punchiness !== '') {
    const p = Number(punchiness);
    if (p < 33) punchyInst = "Detailed, thorough, explaining past work and projects clearly.";
    else if (p > 66) punchyInst = "Super short, ultra-punchy, direct, and under 120 words.";
  }

  let appealInst = "Balanced between data facts and values/mission.";
  if (appeal !== undefined && appeal !== null && appeal !== '') {
    const a = Number(appeal);
    if (a < 33) appealInst = "Analytical, fact-focused, concentrating strictly on data, metrics, and hard technical skills.";
    else if (a > 66) appealInst = "Passionate, emotional, showing strong excitement for their mission, values-oriented, and connecting on a human level.";
  }

  return `
You are a highly skilled candidate helper. Write a personalized cold email to a contact at the target company.
The recipient's email is: ${receiverEmail}

Candidate Resume Context:
- Name: ${name}
- Top Skills: ${skills ? skills.join(', ') : 'Not specified'}
- Job Titles: ${jobTitles ? jobTitles.join(', ') : 'Not specified'}
- Desired Role: ${targetRole || 'Not specified'}
- Professional Summary: ${summary || 'Not specified'}

Company Context (3-bullet research summary):
"""
${companyContext}
"""

Style Requirements for the Email:
- **Tone/Style**: ${toneInst}
- **Length/Punchiness**: ${punchyInst}
- **Emotional/Rational Appeal**: ${appealInst}

Instructions for writing the email:
1. Subject Line: Create a highly specific, catchy, and personalized subject line. It must start with the text "Subject: " on the very first line of your response.
2. Structure: 3 paragraphs maximum.
3. Hook (Paragraph 1): Do NOT use generic openers like "I hope this finds you well" or "My name is...". Instead, lead immediately with a specific insight or recent news/fact about the company from the company context.
4. Connection (Paragraph 2): Connect one of the candidate's top skills or relevant background to that specific company fact. Clearly express the candidate's interest in the ${targetRole ? `'${targetRole}'` : 'relevant'} role at the company. Show how their skills and experience make them well-suited for this role and can help address the company's challenges or contribute to their mission.
5. CTA & Sign-off (Paragraph 3): End with a clear, low-friction call to action. Ask if they have any opportunities available for the ${targetRole ? `'${targetRole}'` : 'relevant'} role or if they'd be open to a brief chat about the candidate's fit. Sign off with the candidate's name: ${name}.
6. Formatting: Do not output any Markdown styling like bold (**text**) or headings (# text). Output raw text. Include a blank line between the Subject line and the body.

Strict Response Format:
Subject: [Your customized subject line]

[First paragraph of the body]

[Second paragraph of the body]

[Third paragraph of the body]
`;
}
