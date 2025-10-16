const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const db = require('../lib/db');
const { applyTemplate } = require('./templating');
const { sendEmail, notifyCreatorOnFailure } = require('./email');
const { getConfig } = require('../lib/config');

function computeBackoffSeconds(attempt) {
  // 10s, 30s, 90s (max ~5min in MVP)
  const base = 10;
  return Math.min(300, Math.floor(base * Math.pow(3, Math.max(0, attempt - 1))));
}

function generateToken() {
  return crypto.randomBytes(24).toString('hex');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function createDownloadLink(mapping) {
  const { baseUrl } = getConfig();
  const rawToken = generateToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = Math.floor(Date.now() / 1000) + 60 * 60 * 24; // 24h
  const remainingUses = 3;
  db.insertDownloadToken(tokenHash, mapping.id, mapping.file_path, expiresAt, remainingUses);
  return `${baseUrl}/d/${rawToken}`;
}

async function deliverEmail({ mapping, delivery }) {
  const variables = {
    customer_name: delivery.customer_name || '',
    product_name: delivery.product_name || '',
    order_id: delivery.order_id || '',
    download_link: mapping.content_type === 'file' ? createDownloadLink(mapping) : (mapping.link_url || ''),
  };

  const subject = applyTemplate(mapping.template_subject || `Your download: {{product_name}}`, variables);
  const body = applyTemplate(mapping.template_body || `Hi {{customer_name}},\n\nHere is your {{product_name}}.\nOrder: {{order_id}}\nLink: {{download_link}}\n\nThanks!`, variables);
  const html = body.split('\n').map((l) => `<p>${escapeHtml(l)}</p>`).join('');

  await sendEmail({ to: delivery.customer_email, subject, html, text: body });
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

async function processDelivery(deliveryId) {
  const d = db.getDelivery(deliveryId);
  if (!d) return;
  if (d.status !== 'pending' && d.status !== 'retrying') return;

  const mapping = db.getMapping(d.mapping_id);
  if (!mapping || !mapping.is_active) {
    db.updateDelivery(d.id, { status: 'failed', last_error: 'Mapping inactive or missing' });
    db.logDeliveryAttempt({ delivery_id: d.id, attempt: d.attempts + 1, status: 'failure', error: 'Mapping inactive or missing' });
    return;
  }

  try {
    if (mapping.delivery_via === 'email') {
      await deliverEmail({ mapping, delivery: d });
    } else {
      throw new Error('Unsupported delivery method in MVP');
    }
    db.updateDelivery(d.id, { status: 'sent', attempts: d.attempts + 1, next_attempt_at: null, last_error: null });
    db.logDeliveryAttempt({ delivery_id: d.id, attempt: d.attempts + 1, status: 'success' });
  } catch (err) {
    const nextAttempt = computeBackoffSeconds(d.attempts + 1);
    const isTerminal = d.attempts + 1 >= 3;
    const nextFields = isTerminal
      ? { status: 'failed', attempts: d.attempts + 1, next_attempt_at: null, last_error: String(err.message || err) }
      : { status: 'retrying', attempts: d.attempts + 1, next_attempt_at: Math.floor(Date.now() / 1000) + nextAttempt, last_error: String(err.message || err) };
    db.updateDelivery(d.id, nextFields);
    db.logDeliveryAttempt({ delivery_id: d.id, attempt: d.attempts + 1, status: 'failure', error: String(err.message || err) });

    if (isTerminal) {
      await notifyCreatorOnFailure({ subject: 'AutoDeliver: Delivery failed', message: `Delivery ${d.id} failed: ${nextFields.last_error}` });
    }
  }
}

let resumeTimer = null;

async function resumePendingDeliveries() {
  // periodic scan for retrying deliveries eligible to run now
  if (resumeTimer) clearInterval(resumeTimer);
  resumeTimer = setInterval(() => {
    try {
      const nowTs = Math.floor(Date.now() / 1000);
      const due = db.db.prepare('SELECT id FROM deliveries WHERE status IN ("pending","retrying") AND (next_attempt_at IS NULL OR next_attempt_at <= ?) ORDER BY created_at ASC LIMIT 10').all(nowTs);
      for (const row of due) {
        processDelivery(row.id);
      }
    } catch (e) {
      // noop
    }
  }, 3000);
}

function queueDeliveryFromWebhook({ platform, product_identifier, product_name, order_id, customer_email, customer_name, candidateIdentifiers }) {
  const mappings = db.findMappingsForIdentifiers(candidateIdentifiers || [product_identifier]);
  if (!mappings || mappings.length === 0) {
    return null;
  }
  const created = [];
  for (const mapping of mappings) {
    const id = db.createDelivery({
      platform,
      mapping_id: mapping.id,
      product_identifier: mapping.product_identifier,
      product_name,
      order_id,
      customer_email,
      customer_name,
      status: 'pending',
      attempts: 0,
      next_attempt_at: null,
      last_error: null,
    });
    created.push(id);
  }
  return created;
}

module.exports = { processDelivery, resumePendingDeliveries, queueDeliveryFromWebhook };
