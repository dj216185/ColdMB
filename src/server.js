import express from 'express';
import multer from 'multer';
import pathLib from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

// Imports from our backend modules
import { parseResume } from './resumeParser.js';
import { researchCompany } from './companyResearch.js';
import { draftEmail } from './emailDrafter.js';
import { sendEmail } from './mailer.js';
import { cancelledSessions } from './sessionState.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = pathLib.dirname(__filename);
const projectRoot = pathLib.resolve(__dirname, '..');

// Ensure necessary directories exist
const uploadDir = pathLib.join(projectRoot, 'uploads');
const outputDir = pathLib.join(projectRoot, 'output');

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

const app = express();
const port = process.env.PORT || 3000;

// Configure multer for file uploads
const upload = multer({ dest: 'uploads/' });

// Support JSON and URL-encoded bodies
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static frontend files
app.use(express.static(pathLib.join(projectRoot, 'public')));

// Store active Server-Sent Events connections
const activeConnections = new Map();

/**
 * Endpoint to establish a Server-Sent Events log stream.
 */
app.get('/api/logs', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const sessionId = Math.random().toString(36).substring(2, 15);
  activeConnections.set(sessionId, res);

  res.write(`data: ${JSON.stringify({ type: 'connected', sessionId })}\n\n`);

  req.on('close', () => {
    activeConnections.delete(sessionId);
  });
});

/**
 * Helper to send update payload to a session.
 */
function sendSessionUpdate(sessionId, data) {
  const clientRes = activeConnections.get(sessionId);
  if (clientRes) {
    clientRes.write(`data: ${JSON.stringify(data)}\n\n`);
  }
}

/**
 * Robust CSV parser that auto-detects column headers for email and company.
 */
function parseCsv(filepath, logCallback = console.log) {
  const content = fs.readFileSync(filepath, 'utf8');
  const lines = content.split(/\r?\n/).map(line => line.trim()).filter(line => line);
  if (lines.length === 0) return [];

  const clean = (val) => val.replace(/^["']|["']$/g, '').trim();

  const firstRow = lines[0].split(',').map(clean);
  logCallback(`📊 CSV Auto-detection: Reading first row columns: [${firstRow.join(', ')}]`);
  
  let emailIdx = -1;
  let companyIdx = -1;
  let roleIdx = -1;

  const emailKeywords = ['email', 'mail', 'recipient', 'receiver', 'to', 'address', 'prospect'];
  const companyKeywords = ['company', 'firm', 'org', 'organization', 'target', 'employer', 'name'];
  const roleKeywords = ['role', 'position', 'job', 'title', 'desired role', 'target role'];

  emailIdx = firstRow.findIndex(h => emailKeywords.some(kw => h.toLowerCase().includes(kw)));
  companyIdx = firstRow.findIndex(h => companyKeywords.some(kw => h.toLowerCase().includes(kw)));
  roleIdx = firstRow.findIndex(h => roleKeywords.some(kw => h.toLowerCase().includes(kw)));

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const testRowIndex = lines.length > 1 ? 1 : 0;
  const testCols = lines[testRowIndex].split(',').map(clean);

  if (roleIdx !== -1) {
    logCallback(`📊 CSV Auto-detection: Identified role column at index ${roleIdx}`);
  }

  if (emailIdx === -1) {
    logCallback(`📊 CSV Auto-detection: Email header not found. Scanning cell content...`);
    emailIdx = testCols.findIndex(col => emailRegex.test(col));
    if (emailIdx !== -1) {
      logCallback(`📊 CSV Auto-detection: Identified email column by pattern matching at index ${emailIdx}`);
    }
  }

  if (companyIdx === -1) {
    logCallback(`📊 CSV Auto-detection: Company header not found. Scanning for non-email column...`);
    companyIdx = testCols.findIndex((_, idx) => idx !== emailIdx);
    if (companyIdx !== -1) {
      logCallback(`📊 CSV Auto-detection: Identified company column at index ${companyIdx}`);
    }
  }

  if (emailIdx === -1) {
    emailIdx = 0;
    logCallback(`📊 CSV Auto-detection: Defaulting email column to index 0`);
  }
  if (companyIdx === -1) {
    companyIdx = 1;
    logCallback(`📊 CSV Auto-detection: Defaulting company column to index 1`);
  }

  const isHeaderRow = !emailRegex.test(firstRow[emailIdx]);
  const startRow = isHeaderRow ? 1 : 0;
  
  logCallback(`📊 CSV Auto-detection summary: Email Column Index: ${emailIdx}, Company Column Index: ${companyIdx}, Role Column Index: ${roleIdx}, Has Header Row: ${isHeaderRow}`);

  const prospects = [];
  for (let i = startRow; i < lines.length; i++) {
    const cols = lines[i].split(',').map(clean);
    const email = cols[emailIdx];
    const company = cols[companyIdx];
    const role = roleIdx !== -1 ? cols[roleIdx] : '';

    if (email && email.includes('@')) {
      prospects.push({ email, company: company || '', role: role || '' });
    }
  }
  return prospects;
}

/**
 * Check if API keys are properly configured.
 */
app.get('/api/env-check', (req, res) => {
  res.json({
    geminiKeySet: !!process.env.GEMINI_API_KEY,
    tavilyKeySet: !!process.env.TAVILY_API_KEY,
    senderEmailSet: !!process.env.SENDER_EMAIL,
    senderPasswordSet: !!process.env.SENDER_PASSWORD
  });
});

/**
 * Start the cold email generation pipeline.
 */
app.post('/api/process', upload.fields([
  { name: 'resume', maxCount: 1 },
  { name: 'recipientsCsv', maxCount: 1 }
]), async (req, res) => {
  const { receiverEmail, receiverCompany, sessionId, mode, geminiApiKey, tavilyApiKey, geminiModel, tone, punchiness, appeal, desiredRole } = req.body;
  
  const resumeFile = req.files && req.files['resume'] ? req.files['resume'][0] : null;
  const csvFile = req.files && req.files['recipientsCsv'] ? req.files['recipientsCsv'][0] : null;

  if (!sessionId) {
    return res.status(400).json({ error: 'Missing sessionId for log streaming.' });
  }
  if (!resumeFile) {
    sendSessionUpdate(sessionId, { type: 'error', error: 'Missing resume PDF file.' });
    return res.status(400).json({ error: 'Missing resume PDF file.' });
  }

  if (mode === 'batch') {
    if (!csvFile) {
      sendSessionUpdate(sessionId, { type: 'error', error: 'Missing CSV file for batch processing.' });
      return res.status(400).json({ error: 'Missing CSV file.' });
    }
  } else {
    if (!receiverEmail) {
      sendSessionUpdate(sessionId, { type: 'error', error: 'Missing receiver email for single processing.' });
      return res.status(400).json({ error: 'Missing receiver email.' });
    }
  }

  const options = {
    geminiApiKey: geminiApiKey || null,
    tavilyApiKey: tavilyApiKey || null,
    geminiModel: geminiModel || 'gemini-flash-lite-latest',
    tone: tone || null,
    punchiness: punchiness || null,
    appeal: appeal || null,
    desiredRole: desiredRole || null,
    sessionId: sessionId || null,
    cancelledSessions: cancelledSessions
  };

  res.json({ status: 'processing' });

  const logCallback = (message) => {
    sendSessionUpdate(sessionId, { type: 'log', message });
  };

  try {
    // 1. Parsing Resume
    sendSessionUpdate(sessionId, { type: 'progress', step: 'resume', status: 'active' });
    const resumeData = await parseResume(resumeFile.path, logCallback, options);
    sendSessionUpdate(sessionId, { type: 'progress', step: 'resume', status: 'completed' });

    try {
      fs.unlinkSync(resumeFile.path);
    } catch (e) {}

    // Check mode
    if (mode === 'batch') {
      logCallback(`⏳ Parsing uploaded CSV file with auto-detection...`);
      const prospects = parseCsv(csvFile.path, logCallback);
      logCallback(`✅ Parsed ${prospects.length} valid prospects from CSV.`);
      
      try {
        fs.unlinkSync(csvFile.path);
      } catch (e) {}

      if (prospects.length === 0) {
        throw new Error('CSV file did not contain any valid email entries.');
      }

      sendSessionUpdate(sessionId, {
        type: 'batch-init',
        total: prospects.length,
        prospects: prospects
      });

      for (let i = 0; i < prospects.length; i++) {
        // Check if cancelled
        if (cancelledSessions.has(sessionId)) {
          logCallback(`⏹️ Processing cancelled by user. ${prospects.length - i} remaining prospect(s) skipped.`);
          cancelledSessions.delete(sessionId);
          sendSessionUpdate(sessionId, { type: 'cancelled' });
          break;
        }

        const prospect = prospects[i];
        sendSessionUpdate(sessionId, { type: 'batch-item-start', index: i, email: prospect.email });
        
        try {
          const emailDomain = prospect.email.split('@')[1];
          const researchQuery = prospect.company || emailDomain;

          // Use per-prospect role from CSV if available, otherwise fall back to global desiredRole
          const prospectOptions = { ...options, desiredRole: prospect.role || options.desiredRole };

          sendSessionUpdate(sessionId, { type: 'progress', step: 'research', status: 'active' });
          const companyContext = await researchCompany(researchQuery, logCallback, options);
          sendSessionUpdate(sessionId, { type: 'progress', step: 'research', status: 'completed' });

          sendSessionUpdate(sessionId, { type: 'progress', step: 'draft', status: 'active' });
          const draft = await draftEmail(resumeData, companyContext, prospect.email, logCallback, prospectOptions);
          sendSessionUpdate(sessionId, { type: 'progress', step: 'draft', status: 'completed' });

          sendSessionUpdate(sessionId, {
            type: 'batch-item-done',
            index: i,
            email: prospect.email,
            draft: draft
          });

        } catch (itemErr) {
          if (cancelledSessions.has(sessionId)) {
            logCallback(`⏹️ Processing cancelled by user. ${prospects.length - i - 1} remaining prospect(s) skipped.`);
            cancelledSessions.delete(sessionId);
            sendSessionUpdate(sessionId, { type: 'cancelled' });
            break;
          }
          logCallback(`❌ [Error - Prospect ${i+1}] Failed for ${prospect.email}: ${itemErr.message}`);
          sendSessionUpdate(sessionId, {
            type: 'batch-item-error',
            index: i,
            email: prospect.email,
            error: itemErr.message
          });
        }
      }

      if (!cancelledSessions.has(sessionId)) {
        sendSessionUpdate(sessionId, { type: 'batch-complete' });
      }

    } else {
      // Single Flow
      const emailDomain = receiverEmail.split('@')[1];
      if (!emailDomain) {
        throw new Error(`Invalid receiver email address format: ${receiverEmail}`);
      }
      
      const researchQuery = (receiverCompany && receiverCompany.trim()) ? receiverCompany.trim() : emailDomain;
      logCallback(`✅ Extracted company / research target: ${researchQuery}`);

      // 2. Company Research
      sendSessionUpdate(sessionId, { type: 'progress', step: 'research', status: 'active' });
      const companyContext = await researchCompany(researchQuery, logCallback, options);
      sendSessionUpdate(sessionId, { type: 'progress', step: 'research', status: 'completed' });

      // 3. Email Drafting
      sendSessionUpdate(sessionId, { type: 'progress', step: 'draft', status: 'active' });
      const draft = await draftEmail(resumeData, companyContext, receiverEmail, logCallback, options);
      sendSessionUpdate(sessionId, { type: 'progress', step: 'draft', status: 'completed' });

      sendSessionUpdate(sessionId, {
        type: 'done',
        draft: draft,
        recipient: receiverEmail
      });
    }

  } catch (error) {
    if (error.message === 'Processing cancelled by user.') {
      logCallback(`⏹️ ${error.message}`);
      cancelledSessions.delete(sessionId);
      sendSessionUpdate(sessionId, { type: 'cancelled' });
    } else {
      logCallback(`❌ Error during processing: ${error.message}`);
      sendSessionUpdate(sessionId, { type: 'error', error: error.message });
    }
    
    try {
      if (resumeFile && fs.existsSync(resumeFile.path)) {
        fs.unlinkSync(resumeFile.path);
      }
      if (csvFile && fs.existsSync(csvFile.path)) {
        fs.unlinkSync(csvFile.path);
      }
    } catch (e) {}
  }
});

/**
 * Endpoint to send the email.
 */
app.post('/api/send', async (req, res) => {
  const { to, subject, body, senderEmail, senderPassword } = req.body;

  if (!to || !subject || !body) {
    return res.status(400).json({ error: 'Missing parameters to, subject, or body.' });
  }

  const options = {
    senderEmail: senderEmail || null,
    senderPassword: senderPassword || null
  };

  try {
    const info = await sendEmail(to, subject, body, console.log, options);
    res.json({ success: true, messageId: info.messageId });
  } catch (err) {
    const timestamp = Date.now();
    const filename = `failed_${timestamp}.txt`;
    const filepath = pathLib.join(outputDir, filename);
    const content = `To: ${to}\nSubject: ${subject}\n\n${body}`;

    try {
      fs.writeFileSync(filepath, content, 'utf8');
      console.log(`Saved failed email output to ${filepath}`);
      res.status(500).json({
        success: false,
        error: err.message,
        savedTo: filepath
      });
    } catch (writeErr) {
      res.status(500).json({
        success: false,
        error: `${err.message} (Failed to save draft: ${writeErr.message})`
      });
    }
  }
});

// Serve frontend routing fallback
app.get('*', (req, res) => {
  res.sendFile(pathLib.join(projectRoot, 'public', 'index.html'));
});

/**
 * Cancel a running processing session.
 */
app.post('/api/cancel', (req, res) => {
  const { sessionId } = req.body;
  if (!sessionId) {
    return res.status(400).json({ error: 'Missing sessionId' });
  }
  cancelledSessions.add(sessionId);
  console.log(`⏹️ Cancel request received for session ${sessionId}`);
  res.json({ success: true });
});

// Start listening
app.listen(port, () => {
  console.log(`🚀 Cold Email Bot server is running at http://localhost:${port}`);
});
