const express = require('express');
const crypto = require('crypto');
const delivery = require('../services/delivery');
const { getConfig } = require('../lib/config');

const router = express.Router();

function verifyShopifyHmac(req) {
  const { shopifyWebhookSecret } = getConfig();
  if (!shopifyWebhookSecret) return false;
  const hmac = req.get('x-shopify-hmac-sha256');
  if (!hmac) return false;
  const digest = crypto.createHmac('sha256', shopifyWebhookSecret).update(req.rawBody || Buffer.from(JSON.stringify(req.body))).digest('base64');
  return crypto.timingSafeEqual(Buffer.from(hmac, 'utf8'), Buffer.from(digest, 'utf8'));
}

// Capture raw body for HMAC verification
router.use((req, _res, next) => {
  let data = [];
  req.on('data', (chunk) => data.push(chunk));
  req.on('end', () => {
    req.rawBody = Buffer.concat(data);
    try { req.body = JSON.parse(req.rawBody.toString('utf8') || '{}'); } catch { req.body = {}; }
    next();
  });
});

router.post('/shopify/orders-create', async (req, res) => {
  if (!verifyShopifyHmac(req)) {
    return res.status(401).send('Invalid HMAC');
  }

  const payload = req.body || {};
  const orderId = String(payload.id || payload.order_number || '');
  const email = payload.email || (payload.customer && payload.customer.email) || '';
  const customerName = payload.customer ? `${payload.customer.first_name || ''} ${payload.customer.last_name || ''}`.trim() : '';

  const lineItems = Array.isArray(payload.line_items) ? payload.line_items : [];
  const identifiers = [];
  const products = [];
  for (const item of lineItems) {
    const sku = item.sku || '';
    const productId = String(item.product_id || '');
    const variantId = String(item.variant_id || '');
    const title = item.title || '';
    const variantTitle = item.variant_title || '';
    // Collect several identifiers for mapping flexibility
    if (sku) identifiers.push(sku);
    if (variantId) identifiers.push(`variant:${variantId}`);
    if (productId) identifiers.push(`product:${productId}`);
    identifiers.push(title);
    if (variantTitle) identifiers.push(`${title} - ${variantTitle}`);
    products.push({ identifier: sku || `product:${productId}`, name: title });
  }

  const createdIds = [];
  for (const p of products) {
    const ids = delivery.queueDeliveryFromWebhook({
      platform: 'shopify',
      product_identifier: p.identifier,
      product_name: p.name,
      order_id: orderId,
      customer_email: email,
      customer_name: customerName,
      candidateIdentifiers: identifiers,
    });
    if (ids) createdIds.push(...ids);
  }

  res.json({ ok: true, queued: createdIds });
});

module.exports = router;
