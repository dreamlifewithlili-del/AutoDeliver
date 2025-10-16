const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DB_PATH = path.join(__dirname, '..', 'autodeliver.sqlite');

if (!fs.existsSync(path.dirname(DB_PATH))) {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
}

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS mappings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  platform TEXT NOT NULL DEFAULT 'shopify',
  product_identifier TEXT NOT NULL,
  delivery_via TEXT NOT NULL DEFAULT 'email', -- 'email' or 'discord'
  content_type TEXT NOT NULL, -- 'file' or 'link'
  file_path TEXT,
  link_url TEXT,
  template_subject TEXT,
  template_body TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mappings_product ON mappings(product_identifier);

CREATE TABLE IF NOT EXISTS deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  platform TEXT NOT NULL,
  mapping_id INTEGER NOT NULL,
  product_identifier TEXT NOT NULL,
  product_name TEXT,
  order_id TEXT,
  customer_email TEXT,
  customer_name TEXT,
  status TEXT NOT NULL, -- pending|retrying|sent|failed
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY(mapping_id) REFERENCES mappings(id)
);

CREATE INDEX IF NOT EXISTS idx_deliveries_status ON deliveries(status);
CREATE INDEX IF NOT EXISTS idx_deliveries_next_attempt ON deliveries(next_attempt_at);

CREATE TABLE IF NOT EXISTS delivery_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  delivery_id INTEGER NOT NULL,
  attempt INTEGER NOT NULL,
  status TEXT NOT NULL, -- success|failure
  error TEXT,
  timestamp INTEGER NOT NULL,
  FOREIGN KEY(delivery_id) REFERENCES deliveries(id)
);

CREATE TABLE IF NOT EXISTS download_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT UNIQUE NOT NULL,
  mapping_id INTEGER NOT NULL,
  file_path TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  remaining_uses INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY(mapping_id) REFERENCES mappings(id)
);
`);

function now() { return Math.floor(Date.now() / 1000); }

// Settings
function getSetting(key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : null;
}

function setSetting(key, value) {
  db.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, value);
}

// Mappings
function listMappings() {
  return db.prepare('SELECT * FROM mappings WHERE is_active = 1 ORDER BY updated_at DESC').all();
}

function getMapping(id) {
  return db.prepare('SELECT * FROM mappings WHERE id = ?').get(id);
}

function findMappingsForIdentifiers(identifiers) {
  const placeholders = identifiers.map(() => '?').join(',');
  const sql = `SELECT * FROM mappings WHERE is_active = 1 AND product_identifier IN (${placeholders})`;
  return db.prepare(sql).all(...identifiers.map(String));
}

function createMapping(mapping) {
  const stmt = db.prepare(`INSERT INTO mappings(platform, product_identifier, delivery_via, content_type, file_path, link_url, template_subject, template_body, is_active, created_at, updated_at)
    VALUES(@platform, @product_identifier, @delivery_via, @content_type, @file_path, @link_url, @template_subject, @template_body, 1, @created_at, @updated_at)`);
  const timestamps = { created_at: now(), updated_at: now() };
  const info = stmt.run({ ...mapping, ...timestamps });
  return info.lastInsertRowid;
}

function updateMapping(id, update) {
  const stmt = db.prepare(`UPDATE mappings SET platform=@platform, product_identifier=@product_identifier, delivery_via=@delivery_via, content_type=@content_type, file_path=@file_path, link_url=@link_url, template_subject=@template_subject, template_body=@template_body, updated_at=@updated_at WHERE id=@id`);
  stmt.run({ ...update, id, updated_at: now() });
}

function deleteMapping(id) {
  db.prepare('UPDATE mappings SET is_active = 0, updated_at = ? WHERE id = ?').run(now(), id);
}

// Deliveries
function createDelivery(delivery) {
  const stmt = db.prepare(`INSERT INTO deliveries(platform, mapping_id, product_identifier, product_name, order_id, customer_email, customer_name, status, attempts, next_attempt_at, last_error, created_at, updated_at)
    VALUES(@platform, @mapping_id, @product_identifier, @product_name, @order_id, @customer_email, @customer_name, @status, @attempts, @next_attempt_at, @last_error, @created_at, @updated_at)`);
  const timestamps = { created_at: now(), updated_at: now() };
  const info = stmt.run({ ...delivery, ...timestamps });
  return info.lastInsertRowid;
}

function getDelivery(id) {
  return db.prepare('SELECT * FROM deliveries WHERE id = ?').get(id);
}

function updateDelivery(id, update) {
  const keys = Object.keys(update);
  if (keys.length === 0) return;
  const setClause = keys.map((k) => `${k}=@${k}`).join(', ');
  const stmt = db.prepare(`UPDATE deliveries SET ${setClause}, updated_at=@updated_at WHERE id=@id`);
  stmt.run({ ...update, id, updated_at: now() });
}

function listRecentDeliveries(limit = 50) {
  return db.prepare('SELECT * FROM deliveries ORDER BY created_at DESC LIMIT ?').all(limit);
}

// Delivery logs
function logDeliveryAttempt({ delivery_id, attempt, status, error }) {
  db.prepare('INSERT INTO delivery_logs(delivery_id, attempt, status, error, timestamp) VALUES(?, ?, ?, ?, ?)')
    .run(delivery_id, attempt, status, error || null, now());
}

function listDeliveryLogs(limit = 100) {
  return db.prepare('SELECT * FROM delivery_logs ORDER BY timestamp DESC LIMIT ?').all(limit);
}

// Download tokens
function insertDownloadToken(tokenHash, mappingId, filePath, expiresAt, remainingUses) {
  const info = db.prepare(`INSERT INTO download_tokens(token_hash, mapping_id, file_path, expires_at, remaining_uses, created_at)
    VALUES(?, ?, ?, ?, ?, ?)`)
    .run(tokenHash, mappingId, filePath, expiresAt, remainingUses, now());
  return info.lastInsertRowid;
}

function getDownloadTokenByHash(tokenHash) {
  return db.prepare('SELECT * FROM download_tokens WHERE token_hash = ?').get(tokenHash);
}

function decrementDownloadTokenUses(id) {
  db.prepare('UPDATE download_tokens SET remaining_uses = remaining_uses - 1 WHERE id = ? AND remaining_uses > 0').run(id);
}

module.exports = {
  // low-level
  db,
  now,
  // settings
  getSetting,
  setSetting,
  // mappings
  listMappings,
  getMapping,
  createMapping,
  updateMapping,
  deleteMapping,
  findMappingsForIdentifiers,
  // deliveries
  createDelivery,
  getDelivery,
  updateDelivery,
  listRecentDeliveries,
  // logs
  logDeliveryAttempt,
  listDeliveryLogs,
  // downloads
  insertDownloadToken,
  getDownloadTokenByHash,
  decrementDownloadTokenUses,
};
