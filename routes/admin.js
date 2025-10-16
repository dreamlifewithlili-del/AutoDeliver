const express = require('express');
const path = require('path');
const fs = require('fs');
const db = require('../lib/db');
const { getConfig } = require('../lib/config');

const router = express.Router();

router.get('/', (req, res) => {
  const mappings = db.listMappings();
  const deliveries = db.listRecentDeliveries(25);
  res.render('index', { mappings, deliveries });
});

router.get('/settings', (req, res) => {
  const cfg = getConfig();
  res.render('settings', { cfg });
});

router.post('/settings', (req, res) => {
  const body = req.body || {};
  const kv = {
    shopify_webhook_secret: body.shopify_webhook_secret,
    smtp_host: body.smtp_host,
    smtp_port: body.smtp_port,
    smtp_user: body.smtp_user,
    smtp_pass: body.smtp_pass,
    smtp_from: body.smtp_from,
    creator_alert_email: body.creator_alert_email,
  };
  for (const [k, v] of Object.entries(kv)) {
    if (v != null && v !== '') db.setSetting(k, String(v));
  }
  res.redirect('/settings');
});

router.get('/mappings/new', (req, res) => {
  res.render('mapping_edit', { mapping: null });
});

router.post('/mappings', (req, res) => {
  const body = req.body || {};
  const mapping = {
    platform: 'shopify',
    product_identifier: body.product_identifier,
    delivery_via: body.delivery_via || 'email',
    content_type: body.content_type,
    file_path: body.file_path || null,
    link_url: body.link_url || null,
    template_subject: body.template_subject || null,
    template_body: body.template_body || null,
  };
  const id = db.createMapping(mapping);
  res.redirect('/');
});

router.get('/mappings/:id/edit', (req, res) => {
  const mapping = db.getMapping(Number(req.params.id));
  if (!mapping) return res.status(404).send('Not found');
  res.render('mapping_edit', { mapping });
});

router.post('/mappings/:id', (req, res) => {
  const id = Number(req.params.id);
  const body = req.body || {};
  const update = {
    platform: 'shopify',
    product_identifier: body.product_identifier,
    delivery_via: body.delivery_via || 'email',
    content_type: body.content_type,
    file_path: body.file_path || null,
    link_url: body.link_url || null,
    template_subject: body.template_subject || null,
    template_body: body.template_body || null,
  };
  db.updateMapping(id, update);
  res.redirect('/');
});

router.post('/mappings/:id/delete', (req, res) => {
  db.deleteMapping(Number(req.params.id));
  res.redirect('/');
});

module.exports = router;
