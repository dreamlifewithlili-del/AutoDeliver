require('dotenv').config();
const db = require('./db');

function getEnvBoolean(name, defaultValue = false) {
  const v = process.env[name];
  if (v == null) return defaultValue;
  return ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase());
}

function getConfig() {
  const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
  const baseUrl = process.env.PUBLIC_BASE_URL || `http://localhost:${port}`;
  const smtp = {
    host: process.env.SMTP_HOST || db.getSetting('smtp_host') || '',
    port: parseInt(process.env.SMTP_PORT || db.getSetting('smtp_port') || '587', 10),
    secure: getEnvBoolean('SMTP_SECURE', false),
    user: process.env.SMTP_USER || db.getSetting('smtp_user') || '',
    pass: process.env.SMTP_PASS || db.getSetting('smtp_pass') || '',
    from: process.env.SMTP_FROM || db.getSetting('smtp_from') || 'AutoDeliver <noreply@example.com>'
  };
  const alerts = {
    creatorEmail: process.env.CREATOR_ALERT_EMAIL || db.getSetting('creator_alert_email') || ''
  };
  const shopifyWebhookSecret = process.env.SHOPIFY_WEBHOOK_SECRET || db.getSetting('shopify_webhook_secret') || '';
  return { port, baseUrl, smtp, alerts, shopifyWebhookSecret };
}

module.exports = { getConfig };
