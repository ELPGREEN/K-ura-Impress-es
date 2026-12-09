// api/_lib/audit.js
// Trilho de auditoria append-only (lista Redis com teto) para ações críticas.
const crypto = require('crypto');
const { redisCommand, hasRedis, getClientIp } = require('./redis');

const AUDIT_KEY = 'koura:audit:v1';
const MAX_ENTRIES = 20000;
const MAX_SCAN = 2000;

function makeId() {
  return `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
}

const REDACT_KEYS = /pass(word)?|hash|token|secret|content/i;

function sanitize(value, depth = 0) {
  if (value == null) return value;
  if (typeof value === 'string') return value.length > 400 ? `${value.slice(0, 400)}…` : value;
  if (typeof value !== 'object') return value;
  if (depth >= 3) return '[…]';
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitize(item, depth + 1));
  }
  const out = {};
  Object.entries(value).slice(0, 40).forEach(([key, val]) => {
    if (REDACT_KEYS.test(key)) {
      out[key] = val ? '[redacted]' : val;
      return;
    }
    out[key] = sanitize(val, depth + 1);
  });
  return out;
}

function pick(source, fields) {
  if (!source || typeof source !== 'object') return null;
  const out = {};
  fields.forEach((field) => {
    if (source[field] !== undefined) out[field] = source[field];
  });
  return out;
}

async function recordAudit(req, entry = {}) {
  if (!hasRedis()) return null;
  let role = String(entry.role || '').slice(0, 20);
  if (!role) {
    try {
      const { getStaffSession } = require('./auth');
      const staff = await getStaffSession(req);
      if (staff && staff.role) role = String(staff.role).slice(0, 20);
    } catch (err) { /* sessão opcional */ }
  }
  const payload = {
    id: makeId(),
    at: new Date().toISOString(),
    actor: String(entry.actor || 'system').slice(0, 40),
    actorEmail: String(entry.actorEmail || '').slice(0, 160),
    role,
    ip: String(getClientIp(req) || '').slice(0, 80),
    action: String(entry.action || 'unknown').slice(0, 80),
    entity: String(entry.entity || '').slice(0, 40),
    entityId: String(entry.entityId || '').slice(0, 120),
    summary: String(entry.summary || '').slice(0, 500),
    before: sanitize(entry.before),
    after: sanitize(entry.after),
    meta: sanitize(entry.meta),
  };
  try {
    await redisCommand(['LPUSH', AUDIT_KEY, JSON.stringify(payload)]);
    await redisCommand(['LTRIM', AUDIT_KEY, '0', String(MAX_ENTRIES - 1)]);
  } catch (err) {
    // Auditoria nunca deve derrubar a operação principal.
    console.error('audit write error', err);
  }
  return payload;
}

async function listAudit({ limit = 200, action = '', entity = '', q = '' } = {}) {
  if (!hasRedis()) return { entries: [], total: 0 };
  const size = Math.max(1, Math.min(2000, Number(limit) || 200));
  const scanTo = Math.min(MAX_SCAN, Math.max(size * 8, 400)) - 1;
  let raw = [];
  let total = 0;
  try {
    [raw, total] = await Promise.all([
      redisCommand(['LRANGE', AUDIT_KEY, '0', String(scanTo)]),
      redisCommand(['LLEN', AUDIT_KEY]),
    ]);
  } catch (err) {
    console.error('audit read error', err);
    return { entries: [], total: 0 };
  }
  const needle = String(q || '').toLowerCase();
  const actionFilter = String(action || '').toLowerCase();
  const entityFilter = String(entity || '').toLowerCase();
  const entries = [];
  (raw || []).forEach((line) => {
    let item = null;
    try { item = typeof line === 'string' ? JSON.parse(line) : line; } catch { item = null; }
    if (!item) return;
    if (actionFilter && !String(item.action || '').toLowerCase().startsWith(actionFilter)) return;
    if (entityFilter && String(item.entity || '').toLowerCase() !== entityFilter) return;
    if (needle) {
      const hay = `${item.action} ${item.entity} ${item.entityId} ${item.summary} ${item.actorEmail} ${item.role} ${item.ip}`.toLowerCase();
      if (!hay.includes(needle)) return;
    }
    entries.push(item);
  });
  return { entries: entries.slice(0, size), total: Number(total) || 0 };
}

function toCsv(entries) {
  const HEADER = ['id', 'at', 'actor', 'actorEmail', 'role', 'ip', 'action', 'entity', 'entityId', 'summary', 'before', 'after', 'meta'];
  const cell = (value) => {
    let text = value == null ? '' : (typeof value === 'object' ? JSON.stringify(value) : String(value));
    if (/^[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const lines = [HEADER.join(',')];
  (entries || []).forEach((entry) => {
    lines.push(HEADER.map((key) => cell(entry[key])).join(','));
  });
  return lines.join('\r\n');
}

module.exports = {
  AUDIT_KEY,
  MAX_ENTRIES,
  recordAudit,
  listAudit,
  toCsv,
  sanitize,
  pick,
};
