let sessionId = null;
let currentMode = 'single'; // 'single' or 'batch'
let eventSource = null;

// Batch prospects state
let prospects = [];
let activeProspectIndex = null;

// DOM Elements
const dropZone = document.getElementById('dropZone');
const resumeFile = document.getElementById('resumeFile');
const fileNameDisplay = document.getElementById('fileNameDisplay');
const receiverEmail = document.getElementById('receiverEmail');
const receiverCompany = document.getElementById('receiverCompany');
const outreachForm = document.getElementById('outreachForm');
const generateBtn = document.getElementById('generateBtn');
const cancelBtn = document.getElementById('cancelBtn');
const consoleLogs = document.getElementById('consoleLogs');

// Sliders Customization
const toneSlider = document.getElementById('toneSlider');
const toneVal = document.getElementById('toneVal');
const punchinessSlider = document.getElementById('punchinessSlider');
const punchinessVal = document.getElementById('punchinessVal');
const appealSlider = document.getElementById('appealSlider');
const appealVal = document.getElementById('appealVal');

// Batch Progress Elements
const batchProgressContainer = document.getElementById('batchProgressContainer');
const batchProgressCurrent = document.getElementById('batchProgressCurrent');
const batchProgressTotal = document.getElementById('batchProgressTotal');
const batchProgressBarFill = document.getElementById('batchProgressBarFill');

// Advanced Overrides Elements
const geminiApiKeyInput = document.getElementById('geminiApiKey');
const tavilyApiKeyInput = document.getElementById('tavilyApiKey');
const geminiModelInput = document.getElementById('geminiModel');
const senderEmailInput = document.getElementById('senderEmail');
const senderPasswordInput = document.getElementById('senderPassword');

// Batch CSV Elements
const csvDropZone = document.getElementById('csvDropZone');
const csvFile = document.getElementById('csvFile');
const csvFileNameDisplay = document.getElementById('csvFileNameDisplay');

// Draft Card & Actions
const draftCard = document.getElementById('draftCard');
const draftSubject = document.getElementById('draftSubject');
const draftBody = document.getElementById('draftBody');
const activeRecipient = document.getElementById('activeRecipient');
const copyBtn = document.getElementById('copyBtn');
const sendBtn = document.getElementById('sendBtn');
const sendAllBtn = document.getElementById('sendAllBtn');
const toast = document.getElementById('toast');

// Steps
const stepResume = document.getElementById('step-resume');
const stepResearch = document.getElementById('step-research');
const stepDraft = document.getElementById('step-draft');

// Badge Elements
const badgeGemini = document.getElementById('badge-gemini');
const badgeTavily = document.getElementById('badge-tavily');
const badgeEmail = document.getElementById('badge-email');

/**
 * Show a toast notification
 */
function showToast(message, type = 'info', duration = 4000) {
  toast.innerText = message;
  toast.className = `toast show ${type}`;
  setTimeout(() => {
    toast.className = 'toast hidden';
  }, duration);
}

/**
 * Append a log line to the console box
 */
function appendLog(message, type = 'system') {
  const line = document.createElement('div');
  line.className = `log-line ${type}-line`;
  line.textContent = message;
  consoleLogs.appendChild(line);
  consoleLogs.scrollTop = consoleLogs.scrollHeight;
}

/**
 * Reset stepper states
 */
function resetSteps() {
  [stepResume, stepResearch, stepDraft].forEach(step => {
    step.className = 'step';
  });
}

/**
 * Update step state
 */
function updateStep(stepName, status) {
  let stepEl;
  if (stepName === 'resume') stepEl = stepResume;
  if (stepName === 'research') stepEl = stepResearch;
  if (stepName === 'draft') stepEl = stepDraft;

  if (!stepEl) return;

  if (status === 'active') {
    stepEl.className = 'step active';
  } else if (status === 'completed') {
    stepEl.className = 'step completed';
  } else if (status === 'error') {
    stepEl.className = 'step error';
  } else {
    stepEl.className = 'step';
  }
}

/**
 * Fetch and check the server environment configuration status
 */
async function checkEnv() {
  try {
    const res = await fetch('/api/env-check');
    const data = await res.json();
    
    updateBadge(badgeGemini, data.geminiKeySet);
    updateBadge(badgeTavily, data.tavilyKeySet);
    updateBadge(badgeEmail, data.senderEmailSet && data.senderPasswordSet, 'Configured', 'Missing');
  } catch (err) {
    appendLog(`[SYSTEM ERROR] Failed to connect to server environment check API: ${err.message}`, 'error');
  }
}

function updateBadge(badgeEl, isConfigured, successText = 'Available', errorText = 'Missing') {
  const statusEl = badgeEl.querySelector('.badge-status');
  if (isConfigured) {
    badgeEl.className = 'badge success';
    statusEl.textContent = successText;
  } else {
    badgeEl.className = 'badge error';
    statusEl.textContent = errorText;
  }
}

/**
 * Switch mode between Single and Batch
 */
window.switchMode = function(mode) {
  currentMode = mode;
  document.getElementById('tab-single').classList.toggle('active', mode === 'single');
  document.getElementById('tab-batch').classList.toggle('active', mode === 'batch');
  
  const singleEmailGroup = document.getElementById('group-single-email');
  const singleCompanyGroup = document.getElementById('group-single-company');
  const batchGroup = document.getElementById('group-batch-csv');
  
  if (mode === 'single') {
    singleEmailGroup.classList.remove('hidden');
    singleCompanyGroup.classList.remove('hidden');
    batchGroup.classList.add('hidden');
    receiverEmail.required = true;
    csvFile.required = false;
    batchProgressContainer.classList.add('hidden');
    sendAllBtn.classList.add('hidden');
  } else {
    singleEmailGroup.classList.add('hidden');
    singleCompanyGroup.classList.add('hidden');
    batchGroup.classList.remove('hidden');
    receiverEmail.required = false;
    csvFile.required = true;
    // Don't show send all button until batch init triggers
  }
};

/**
 * Download CSV Template Helper
 */
window.downloadCsvTemplate = function(e) {
  e.preventDefault();
  const csvContent = "data:text/csv;charset=utf-8,email,company,role\r\nrecruiter@stripe.com,Stripe,Software Engineer\r\nhiring@vercel.com,Vercel,Full Stack Developer\r\nrecruiting@google.com,Google,Data Scientist\r\n";
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", "prospects_template.csv");
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

/**
 * Renders the sidebar list of prospects
 */
function renderProspectList() {
  const listContainer = document.getElementById('prospectList');
  listContainer.innerHTML = '';

  prospects.forEach((p, idx) => {
    const item = document.createElement('div');
    item.className = `prospect-item ${activeProspectIndex === idx ? 'active' : ''}`;
    item.onclick = () => selectProspect(idx);

    item.innerHTML = `
      <div class="prospect-email" title="${p.email}">${p.email}</div>
      <div class="prospect-meta">
        <span class="prospect-company" title="${p.company}">${p.role ? p.role + ' @ ' : ''}${p.company || 'Unknown Co.'}</span>
        <span class="prospect-status ${p.status}">${p.status.toUpperCase()}</span>
      </div>
    `;
    listContainer.appendChild(item);
  });
}

/**
 * Select and load a prospect draft into the editor
 */
function selectProspect(index) {
  activeProspectIndex = index;
  renderProspectList();
  
  const p = prospects[index];
  
  activeRecipient.textContent = p.role ? `${p.role} @ ${p.email} (${p.company || 'No Company'})` : `${p.email} (${p.company || 'No Company'})`;
  
  if (p.status === 'completed') {
    draftSubject.textContent = p.subject || '';
    draftBody.textContent = p.body || '';
    draftSubject.contentEditable = 'true';
    draftBody.contentEditable = 'true';
    
    if (p.messageId) {
      sendBtn.disabled = true;
      sendBtn.innerHTML = '<span>✅ Sent</span>';
    } else {
      sendBtn.disabled = false;
      sendBtn.innerHTML = '<span>✉️ Send Personalised Email</span>';
    }
  } else if (p.status === 'processing') {
    draftSubject.textContent = '';
    draftBody.textContent = '⏳ Researching company profile & generating email draft...';
    draftSubject.contentEditable = 'false';
    draftBody.contentEditable = 'false';
    sendBtn.disabled = true;
    sendBtn.innerHTML = '<span>⏳ Processing...</span>';
  } else if (p.status === 'error') {
    draftSubject.textContent = '';
    draftBody.textContent = `❌ Generation failed: ${p.error || 'Unknown error'}`;
    draftSubject.contentEditable = 'false';
    draftBody.contentEditable = 'false';
    sendBtn.disabled = true;
    sendBtn.innerHTML = '<span>❌ Generation Failed</span>';
  } else {
    draftSubject.textContent = '';
    draftBody.textContent = '⏱️ Pending queue execution...';
    draftSubject.contentEditable = 'false';
    draftBody.contentEditable = 'false';
    sendBtn.disabled = true;
    sendBtn.innerHTML = '<span>⏱️ Queue Pending</span>';
  }
}

// Track inline edits
draftSubject.addEventListener('blur', () => {
  if (activeProspectIndex !== null && prospects[activeProspectIndex]) {
    prospects[activeProspectIndex].subject = draftSubject.textContent.trim();
  }
});

draftBody.addEventListener('blur', () => {
  if (activeProspectIndex !== null && prospects[activeProspectIndex]) {
    prospects[activeProspectIndex].body = draftBody.textContent.trim();
  }
});

/**
 * Updates the visual batch progress bar widget
 */
function updateBatchProgressBar() {
  if (prospects.length === 0) return;
  const processedCount = prospects.filter(p => p.status === 'completed' || p.status === 'error').length;
  batchProgressCurrent.textContent = processedCount;
  batchProgressTotal.textContent = prospects.length;
  const fillPercentage = (processedCount / prospects.length) * 100;
  batchProgressBarFill.style.width = `${fillPercentage}%`;
}

/**
 * Shared Helper to dispatch SMTP email for a specific prospect index.
 */
async function sendProspectEmail(idx) {
  const p = prospects[idx];
  if (!p || p.status !== 'completed' || p.messageId) return;

  appendLog(`⏳ Dispatching nodemailer email request to ${p.email}...`, 'system');
  
  const senderEmail = senderEmailInput.value.trim();
  const senderPassword = senderPasswordInput.value.trim();

  const res = await fetch('/api/send', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      to: p.email,
      subject: p.subject,
      body: p.body,
      senderEmail: senderEmail || null,
      senderPassword: senderPassword || null
    })
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(data.error || 'Failed to send email');
  }

  p.messageId = data.messageId;
  appendLog(`✅ Email sent successfully to ${p.email}! Message ID: ${data.messageId}`, 'success');
  
  if (activeProspectIndex === idx) {
    selectProspect(idx);
  } else {
    renderProspectList();
  }
}

/**
 * Set up the Server-Sent Events stream for logs
 */
function initSse() {
  if (eventSource) {
    eventSource.close();
  }

  eventSource = new EventSource('/api/logs');

  eventSource.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);

      if (data.type === 'connected') {
        sessionId = data.sessionId;
        appendLog(`[SYSTEM] Connected to server logger. Session ID: ${sessionId}`, 'system');
      }

      if (data.type === 'log') {
        const text = data.message;
        if (text.startsWith('✅')) {
          appendLog(text, 'success');
        } else if (text.startsWith('⚠️')) {
          appendLog(text, 'warning');
        } else if (text.startsWith('❌')) {
          appendLog(text, 'error');
        } else {
          appendLog(text, 'system');
        }
      }

      if (data.type === 'progress') {
        updateStep(data.step, data.status);
      }

      // Single mode completion
      if (data.type === 'done') {
        appendLog(`🎉 Process completed successfully! Output ready for review.`, 'success');
        
        prospects = [{
          email: data.recipient,
          company: receiverCompany.value.trim() || '',
          subject: data.draft.subject,
          body: data.draft.body,
          status: 'completed'
        }];
        
        sendAllBtn.classList.add('hidden');
        draftCard.classList.remove('hidden');
        selectProspect(0);
        draftCard.scrollIntoView({ behavior: 'smooth' });

        generateBtn.disabled = false;
        generateBtn.innerHTML = '<span>🚀 Run Agent Pipeline</span>';
        cancelBtn.classList.add('hidden');
        showToast('Email draft generated successfully!', 'success');
      }

      // Batch initialisation
      if (data.type === 'batch-init') {
        appendLog(`⏳ Starting batch processing of ${data.total} prospects...`, 'system');
        prospects = data.prospects.map(p => ({
          email: p.email,
          company: p.company,
          role: p.role || '',
          subject: '',
          body: '',
          status: 'pending'
        }));
        
        batchProgressContainer.classList.remove('hidden');
        sendAllBtn.classList.remove('hidden');
        updateBatchProgressBar();

        draftCard.classList.remove('hidden');
        selectProspect(0);
        draftCard.scrollIntoView({ behavior: 'smooth' });
      }

      // Batch item started
      if (data.type === 'batch-item-start') {
        prospects[data.index].status = 'processing';
        if (activeProspectIndex === data.index) {
          selectProspect(data.index);
        } else {
          renderProspectList();
        }
      }

      // Batch item done
      if (data.type === 'batch-item-done') {
        prospects[data.index].status = 'completed';
        prospects[data.index].subject = data.draft.subject;
        prospects[data.index].body = data.draft.body;
        
        updateBatchProgressBar();

        if (activeProspectIndex === data.index) {
          selectProspect(data.index);
        } else {
          renderProspectList();
        }
      }

      // Batch item error
      if (data.type === 'batch-item-error') {
        prospects[data.index].status = 'error';
        prospects[data.index].error = data.error;
        
        updateBatchProgressBar();

        if (activeProspectIndex === data.index) {
          selectProspect(data.index);
        } else {
          renderProspectList();
        }
      }

      // Batch complete
      if (data.type === 'batch-complete') {
        appendLog(`🎉 Batch process completed successfully! Check the prospect list to review drafts.`, 'success');
        updateBatchProgressBar();
        generateBtn.disabled = false;
        generateBtn.innerHTML = '<span>🚀 Run Agent Pipeline</span>';
        cancelBtn.classList.add('hidden');
        showToast('Batch email drafting complete!', 'success');
      }

      if (data.type === 'error') {
        appendLog(`❌ Pipeline aborted: ${data.error}`, 'error');
        generateBtn.disabled = false;
        generateBtn.innerHTML = '<span>🚀 Run Agent Pipeline</span>';
        cancelBtn.classList.add('hidden');
        showToast(`Generation failed: ${data.error}`, 'error');
      }

      // Processing cancelled by user
      if (data.type === 'cancelled') {
        appendLog(`⏹️ Processing was cancelled.`, 'warning');
        generateBtn.disabled = false;
        generateBtn.innerHTML = '<span>🚀 Run Agent Pipeline</span>';
        cancelBtn.disabled = false;
        cancelBtn.innerHTML = '<span>⏹️ Cancel</span>';
        cancelBtn.classList.add('hidden');
        showToast('Processing cancelled.', 'info');
      }

    } catch (err) {
      console.error('Error parsing SSE data:', err);
    }
  };

  eventSource.onerror = (err) => {
    appendLog(`⚠️ Server log stream disconnected. Reconnecting...`, 'warning');
  };
}

// Drag & Drop event handlers for PDF Resume
['dragenter', 'dragover'].forEach(eventName => {
  dropZone.addEventListener(eventName, (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
  }, false);
});

['dragleave', 'drop'].forEach(eventName => {
  dropZone.addEventListener(eventName, (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
  }, false);
});

dropZone.addEventListener('drop', (e) => {
  const dt = e.dataTransfer;
  const files = dt.files;
  if (files.length > 0) {
    resumeFile.files = files;
    updateFileNameDisplay(files[0].name);
  }
});

dropZone.addEventListener('click', () => {
  resumeFile.click();
});

resumeFile.addEventListener('change', () => {
  if (resumeFile.files.length > 0) {
    updateFileNameDisplay(resumeFile.files[0].name);
  }
});

function updateFileNameDisplay(name) {
  fileNameDisplay.textContent = name;
  dropZone.classList.add('has-file');
}

// Drag & Drop event handlers for CSV recipients
['dragenter', 'dragover'].forEach(eventName => {
  csvDropZone.addEventListener(eventName, (e) => {
    e.preventDefault();
    csvDropZone.classList.add('dragover');
  }, false);
});

['dragleave', 'drop'].forEach(eventName => {
  csvDropZone.addEventListener(eventName, (e) => {
    e.preventDefault();
    csvDropZone.classList.remove('dragover');
  }, false);
});

csvDropZone.addEventListener('drop', (e) => {
  const dt = e.dataTransfer;
  const files = dt.files;
  if (files.length > 0 && files[0].name.endsWith('.csv')) {
    csvFile.files = files;
    updateCsvFileNameDisplay(files[0].name);
  }
});

csvDropZone.addEventListener('click', () => {
  csvFile.click();
});

csvFile.addEventListener('change', () => {
  if (csvFile.files.length > 0) {
    updateCsvFileNameDisplay(csvFile.files[0].name);
  }
});

function updateCsvFileNameDisplay(name) {
  csvFileNameDisplay.textContent = name;
  csvDropZone.classList.add('has-file');
}

// Slider label updating logic
toneSlider.addEventListener('input', () => {
  const val = Number(toneSlider.value);
  if (val < 33) toneVal.textContent = 'Formal';
  else if (val > 66) toneVal.textContent = 'Friendly (Warm)';
  else toneVal.textContent = 'Approachable';
});

punchinessSlider.addEventListener('input', () => {
  const val = Number(punchinessSlider.value);
  if (val < 33) punchinessVal.textContent = 'Detailed';
  else if (val > 66) punchinessVal.textContent = 'Ultra-Punchy';
  else punchinessVal.textContent = 'Concise';
});

appealSlider.addEventListener('input', () => {
  const val = Number(appealSlider.value);
  if (val < 33) appealVal.textContent = 'Analytical';
  else if (val > 66) appealVal.textContent = 'Passionate';
  else appealVal.textContent = 'Balanced';
});

// Submit generation form
outreachForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  
  if (!sessionId) {
    showToast('Not connected to the logging system. Please reload page.', 'error');
    return;
  }

  const file = resumeFile.files[0];
  if (!file) {
    showToast('Please upload your resume PDF.', 'error');
    return;
  }

  const formData = new FormData();
  formData.append('resume', file);
  formData.append('sessionId', sessionId);
  formData.append('mode', currentMode);

  formData.append('desiredRole', document.getElementById('desiredRole').value.trim());
  formData.append('tone', toneSlider.value);
  formData.append('punchiness', punchinessSlider.value);
  formData.append('appeal', appealSlider.value);

  formData.append('geminiApiKey', geminiApiKeyInput.value.trim());
  formData.append('tavilyApiKey', tavilyApiKeyInput.value.trim());
  formData.append('geminiModel', geminiModelInput.value);

  if (currentMode === 'single') {
    const email = receiverEmail.value;
    if (!email) {
      showToast('Please enter recipient email.', 'error');
      return;
    }
    formData.append('receiverEmail', email);
    formData.append('receiverCompany', receiverCompany.value.trim());
  } else {
    const csv = csvFile.files[0];
    if (!csv) {
      showToast('Please upload your recipient list CSV.', 'error');
      return;
    }
    formData.append('recipientsCsv', csv);
  }

  // Clear interface & log states
  draftCard.classList.add('hidden');
  resetSteps();
  consoleLogs.innerHTML = '';
  appendLog(`[SYSTEM] Starting cold email pipeline (${currentMode.toUpperCase()} mode)...`, 'system');
  
  // Disable button while processing
  generateBtn.disabled = true;
  generateBtn.innerHTML = '<span>⏳ Processing Pipeline...</span>';
  cancelBtn.classList.remove('hidden');

  try {
    const res = await fetch('/api/process', {
      method: 'POST',
      body: formData
    });

    if (!res.ok) {
      const errData = await res.json();
      throw new Error(errData.error || 'Server error');
    }
  } catch (err) {
    appendLog(`❌ Submission failed: ${err.message}`, 'error');
    generateBtn.disabled = false;
    generateBtn.innerHTML = '<span>🚀 Run Agent Pipeline</span>';
    cancelBtn.classList.add('hidden');
    showToast(`Error: ${err.message}`, 'error');
  }
});

// Cancel button handler
cancelBtn.addEventListener('click', async () => {
  if (!sessionId) return;
  cancelBtn.disabled = true;
  cancelBtn.innerHTML = '<span>⏳ Cancelling...</span>';
  try {
    await fetch('/api/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId })
    });
  } catch (err) {
    console.error('Cancel request failed:', err);
  }
});

// Copy button
copyBtn.addEventListener('click', () => {
  if (activeProspectIndex === null || !prospects[activeProspectIndex]) return;
  const p = prospects[activeProspectIndex];
  
  const formattedText = `Subject: ${p.subject}\n\n${p.body}`;
  
  navigator.clipboard.writeText(formattedText)
    .then(() => {
      showToast('Copied email to clipboard!', 'success');
    })
    .catch(err => {
      showToast('Failed to copy text.', 'error');
    });
});

// Individual send email button
sendBtn.addEventListener('click', async () => {
  if (activeProspectIndex === null || !prospects[activeProspectIndex]) return;
  const p = prospects[activeProspectIndex];
  const to = p.email;

  sendBtn.disabled = true;
  sendBtn.innerHTML = '<span>⏳ Sending Email...</span>';

  try {
    await sendProspectEmail(activeProspectIndex);
    showToast(`Email sent to ${to}!`, 'success');
  } catch (err) {
    appendLog(`❌ Send failed for ${to}: ${err.message}`, 'error');
    showToast(`Failed to send: ${err.message}`, 'error');
  } finally {
    sendBtn.disabled = false;
    sendBtn.innerHTML = '<span>✉️ Send Personalised Email</span>';
  }
});

// Bulk Send All Button
sendAllBtn.addEventListener('click', async () => {
  const unsentCount = prospects.filter(p => p.status === 'completed' && !p.messageId).length;
  if (unsentCount === 0) {
    showToast('No unsent completed drafts found.', 'info');
    return;
  }

  sendAllBtn.disabled = true;
  sendAllBtn.innerHTML = '<span>⏳ Sending All...</span>';
  appendLog(`⏳ Starting batch send of ${unsentCount} emails...`, 'system');

  let successCount = 0;
  let failCount = 0;

  for (let i = 0; i < prospects.length; i++) {
    const p = prospects[i];
    if (p.status === 'completed' && !p.messageId) {
      try {
        await sendProspectEmail(i);
        successCount++;
        // 1-second delay spacing to protect SMTP rate limits
        await new Promise(resolve => setTimeout(resolve, 1000));
      } catch (err) {
        appendLog(`❌ Batch send failed for ${p.email}: ${err.message}`, 'error');
        failCount++;
      }
    }
  }

  sendAllBtn.disabled = false;
  sendAllBtn.innerHTML = '<span>🚀 Send All Emails</span>';
  
  if (failCount === 0) {
    showToast(`Successfully sent all ${successCount} emails!`, 'success');
  } else {
    showToast(`Batch send complete. Sent: ${successCount}, Failed: ${failCount}`, 'warning');
  }
});

// Initialize on page load
window.addEventListener('DOMContentLoaded', () => {
  initSse();
  checkEnv();
  receiverEmail.required = true;
});
