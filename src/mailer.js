import nodemailer from 'nodemailer';

/**
 * Sends an email using Nodemailer.
 * @param {string} to Recipient email address
 * @param {string} subject Email subject line
 * @param {string} body Email body (plain text or html)
 * @param {function} logCallback Function to log progress messages
 * @param {object} options Override settings: { senderEmail, senderPassword }
 * @returns {Promise<object>} Nodemailer send response
 */
export async function sendEmail(to, subject, body, logCallback = console.log, options = {}) {
  const senderEmail = options.senderEmail || process.env.SENDER_EMAIL;
  const senderPassword = options.senderPassword || process.env.SENDER_PASSWORD;

  if (!senderEmail || !senderPassword) {
    throw new Error('Sender Email or Sender App Password is missing. Configure it in .env or Advanced Settings.');
  }

  logCallback(`⏳ Preparing to send email to ${to} from ${senderEmail}...`);

  // Setup Gmail SMTP transporter
  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 587,
    secure: false, // false for port 587 (STARTTLS)
    auth: {
      user: senderEmail,
      pass: senderPassword,
    },
    connectionTimeout: 10000,
  });

  const mailOptions = {
    from: senderEmail,
    to: to,
    subject: subject,
    text: body,
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    logCallback(`✅ Email sent successfully! Message ID: ${info.messageId}`);
    return info;
  } catch (err) {
    logCallback(`❌ Error sending email via Nodemailer: ${err.message}`);
    throw err;
  }
}
