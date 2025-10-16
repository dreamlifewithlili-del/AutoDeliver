const nodemailer = require('nodemailer');
const { getConfig } = require('../lib/config');

function getTransporter() {
  const { smtp } = getConfig();
  if (!smtp.host || !smtp.user || !smtp.pass) {
    throw new Error('SMTP configuration is incomplete. Set SMTP_HOST, SMTP_USER, SMTP_PASS.');
  }
  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: { user: smtp.user, pass: smtp.pass },
  });
  return { transporter, from: smtp.from };
}

async function sendEmail({ to, subject, html, text }) {
  const { transporter, from } = getTransporter();
  const info = await transporter.sendMail({ from, to, subject, html, text });
  return info;
}

async function notifyCreatorOnFailure({ subject, message }) {
  const { alerts } = getConfig();
  if (!alerts.creatorEmail) return;
  try {
    await sendEmail({ to: alerts.creatorEmail, subject, html: `<pre>${escapeHtml(message)}</pre>`, text: message });
  } catch (err) {
    // swallow
  }
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

module.exports = { sendEmail, notifyCreatorOnFailure };
