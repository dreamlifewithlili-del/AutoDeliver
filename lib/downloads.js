const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const db = require('./db');

const router = express.Router();

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

router.get('/:rawToken', (req, res) => {
  const { rawToken } = req.params;
  const tokenHash = hashToken(rawToken);
  const row = db.getDownloadTokenByHash(tokenHash);
  if (!row) return res.status(404).send('Invalid or expired link');
  const now = Math.floor(Date.now() / 1000);
  if (row.expires_at < now) return res.status(410).send('Link expired');
  if (row.remaining_uses <= 0) return res.status(429).send('Download limit reached');

  const abs = path.isAbsolute(row.file_path) ? row.file_path : path.join(__dirname, '..', row.file_path);
  if (!fs.existsSync(abs)) return res.status(404).send('File not found');

  db.decrementDownloadTokenUses(row.id);
  res.download(abs);
});

module.exports = { downloadRouter: router };
