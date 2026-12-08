// api/expenses.js - Gastos/saídas operacionais (admin)
// Chave única: koura:expenses:v1. Migra automaticamente as antigas chaves mensais.
const crypto = require('crypto');
const { readJsonBody, sendJson, rejectCrossOrigin } = require('../_lib/auth');
const { authorize } = require('../_lib/rbac');
const { redisGet, redisSet, redisCommand, hasRedis } = require('../_lib/redis');
const { recordAudit, pick } = require('../_lib/audit');

const KEY = 'koura:expenses:v1';
const MIGRATION_KEY = 'koura:expenses:migrated:v1';
const LEGACY_PREFIX = 'koura:expenses:';
const MAX_EXPENSES = 2000;

const CATEGORIES = [
  'Insumos & Impressão',
  'Custo de Fornecedor',
  'Taxas & Repasses',
  'Ferramentas & Assinaturas',
  'Divulgação',
  'Outros',
];

const PAYMENT_METHODS = ['Pix', 'Dinheiro', 'Cartão', 'Boleto', 'Transferência', 'Outro'];

const LEGACY_CATEGORIES = {
  Papelaria: 'Insumos & Impressão',
  'Toner/Tinta': 'Insumos & Impressão',
  Internet: 'Ferramentas & Assinaturas',
  'Sistema/Software': 'Ferramentas & Assinaturas',
  Transporte: 'Outros',
  Geral: 'Outros',
  Outros: 'Outros',
};

function cleanStr(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max);
}

/* Aceita 1.234,56, 1234.56 e 1234,56. */
function toNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (v == null || v === '') return null;
  let s = String(v).trim().replace(/[^\d,.-]/g, '');
  if (!s) return null;
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) s = s.replace(/\./g, '').replace(',', '.');
  else if (hasComma) s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function validDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!m) return false;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`);
  return (
    !Number.isNaN(d.getTime()) &&
    d.getUTCFullYear() === Number(m[1]) &&
    d.getUTCMonth() + 1 === Number(m[2]) &&
    d.getUTCDate() === Number(m[3])
  );
}

function validMonth(value) {
  return /^\d{4}-\d{2}$/.test(String(value || ''));
}

function round2(n) {
  return Math.round(Number(n || 0) * 100) / 100;
}

function normalizeCategory(value) {
  const raw = cleanStr(value, 60);
  if (CATEGORIES.includes(raw)) return raw;
  if (LEGACY_CATEGORIES[raw]) return LEGACY_CATEGORIES[raw];
  return 'Outros';
}

function normalizePaymentMethod(value) {
  const raw = cleanStr(value, 40);
  if (PAYMENT_METHODS.includes(raw)) return raw;
  const key = raw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const aliases = {
    pix: 'Pix',
    dinheiro: 'Dinheiro',
    cartao: 'Cartão',
    credito: 'Cartão',
    debito: 'Cartão',
    boleto: 'Boleto',
    transferencia: 'Transferência',
    ted: 'Transferência',
    doc: 'Transferência',
    outro: 'Outro',
    isento: 'Outro',
  };
  return aliases[key] || 'Outro';
}

function normalizeExpense(body, base = {}) {
  const merged = { ...(base || {}), ...(body || {}) };
  const rawTitle = merged.title != null && String(merged.title).trim() ? merged.title : merged.description;
  const title = cleanStr(rawTitle, 140);
  if (title.length < 2) return { error: 'Informe a descrição do gasto.' };

  const amount = toNumber(merged.amount);
  if (amount === null || !Number.isFinite(amount) || amount <= 0 || amount > 1000000) {
    return { error: 'Valor do gasto inválido. Use um número positivo, como 49,90.' };
  }

  const date = cleanStr(merged.date, 10) || todayISO();
  if (!validDate(date)) return { error: 'Data inválida. Use AAAA-MM-DD.' };

  return {
    expense: {
      title,
      description: title,
      category: normalizeCategory(merged.category),
      amount: round2(amount),
      date,
      paymentMethod: normalizePaymentMethod(merged.paymentMethod),
      notes: cleanStr(merged.notes, 500),
      orderProtocol: cleanStr(merged.orderProtocol, 40),
      supplierItemId: cleanStr(merged.supplierItemId, 80),
      supplierCost: toNumber(merged.supplierCost) == null ? null : round2(merged.supplierCost),
      source: cleanStr(merged.source, 20),
      auto: merged.auto === true,
    },
  };
}

function normalizeStored(item) {
  if (!item || typeof item !== 'object') return null;
  const title = cleanStr(item.title != null ? item.title : item.description, 140);
  if (!title) return null;
  const amount = toNumber(item.amount);
  if (amount === null || !Number.isFinite(amount) || amount <= 0) return null;
  const date = cleanStr(item.date, 10);
  return {
    id: cleanStr(item.id, 80) || newExpenseId(),
    title,
    description: title,
    category: normalizeCategory(item.category),
    amount: round2(amount),
    date: validDate(date) ? date : todayISO(),
    paymentMethod: normalizePaymentMethod(item.paymentMethod),
    notes: cleanStr(item.notes, 500),
    orderProtocol: cleanStr(item.orderProtocol, 40),
    supplierItemId: cleanStr(item.supplierItemId, 80),
    supplierCost: toNumber(item.supplierCost) == null ? null : round2(item.supplierCost),
    source: cleanStr(item.source, 20),
    auto: item.auto === true,
    createdAt: cleanStr(item.createdAt, 40) || new Date().toISOString(),
    updatedAt: cleanStr(item.updatedAt, 40) || cleanStr(item.createdAt, 40) || new Date().toISOString(),
  };
}

function newExpenseId() {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `EXP-${stamp}-${rand}`;
}

async function readAll() {
  const raw = await redisGet(KEY);
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeStored).filter(Boolean);
  } catch {
    return [];
  }
}

async function writeAll(list) {
  const sorted = list
    .map(normalizeStored)
    .filter(Boolean)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.createdAt).localeCompare(String(b.createdAt)));
  await redisSet(KEY, JSON.stringify(sorted.slice(-MAX_EXPENSES)));
}

function legacyMonths() {
  const out = [];
  const d = new Date();
  d.setUTCDate(1);
  for (let i = 0; i < 36; i += 1) {
    out.push(d.toISOString().slice(0, 7));
    d.setUTCMonth(d.getUTCMonth() - 1);
  }
  return out;
}

async function migrateLegacy() {
  const keys = legacyMonths().map((m) => `${LEGACY_PREFIX}${m}`);
  let values = [];
  try {
    values = await redisCommand(['MGET', ...keys]);
  } catch (err) {
    console.error('api/expenses migration read error', err);
    return [];
  }
  const migrated = [];
  const seen = new Set();
  (Array.isArray(values) ? values : []).forEach((raw) => {
    if (!raw) return;
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!Array.isArray(parsed)) return;
      parsed.forEach((entry) => {
        const normalized = normalizeStored({ ...entry, category: normalizeCategory(entry.category) });
        if (!normalized) return;
        let id = normalized.id;
        let n = 1;
        while (seen.has(id)) {
          n += 1;
          id = `${normalized.id}-${n}`;
        }
        seen.add(id);
        migrated.push({ ...normalized, id });
      });
    } catch {
      /* ignora mês legado inválido */
    }
  });
  if (migrated.length) await writeAll(migrated);
  await redisSet(MIGRATION_KEY, new Date().toISOString());
  return migrated.map(normalizeStored).filter(Boolean);
}

async function getAll() {
  const list = await readAll();
  if (list.length) return list;
  const alreadyMigrated = await redisGet(MIGRATION_KEY);
  if (alreadyMigrated) return list;
  return migrateLegacy();
}

function sortDesc(list) {
  return list.slice().sort((a, b) => {
    const byDate = String(b.date).localeCompare(String(a.date));
    if (byDate !== 0) return byDate;
    return String(b.createdAt).localeCompare(String(a.createdAt));
  });
}

function expenseAuditSnapshot(expense) {
  return pick(expense, ['id', 'date', 'title', 'amount', 'category', 'paymentMethod', 'notes', 'orderProtocol', 'supplierItemId', 'supplierCost', 'source', 'auto']);
}

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) {
      return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });
    }

    const staff = await authorize(req, res, req.method === 'GET' ? 'finance:read' : 'finance:write');
    if (!staff) return;

    if (req.method === 'GET') {
      const query = req.query || {};
      const month = cleanStr(query.month, 7);
      if (month && !validMonth(month)) {
        return sendJson(res, 400, { error: 'Mês inválido (use AAAA-MM).' });
      }
      const category = cleanStr(query.category, 60);
      const q = cleanStr(query.q, 100).toLowerCase();

      let list = await getAll();
      if (month) list = list.filter((e) => String(e.date).startsWith(month));
      if (category && category !== 'all') list = list.filter((e) => e.category === category);
      if (q) {
        list = list.filter((e) =>
          [e.title, e.category, e.paymentMethod, e.notes].join(' ').toLowerCase().includes(q)
        );
      }
      list = sortDesc(list);
      const total = round2(list.reduce((sum, e) => sum + Number(e.amount || 0), 0));
      return sendJson(res, 200, {
        ok: true,
        expenses: list,
        count: list.length,
        total,
        categories: CATEGORIES,
        paymentMethods: PAYMENT_METHODS,
      });
    }

    if (rejectCrossOrigin(req, res)) return;

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const normalized = normalizeExpense(body);
      if (normalized.error) return sendJson(res, 400, { error: normalized.error });

      const list = await getAll();
      if (list.length >= MAX_EXPENSES) {
        return sendJson(res, 400, { error: 'Limite de gastos atingido.' });
      }
      const now = new Date().toISOString();
      const expense = {
        id: newExpenseId(),
        ...normalized.expense,
        createdAt: now,
        updatedAt: now,
      };
      list.push(expense);
      await writeAll(list);
      await recordAudit(req, {
        actor: 'admin',
        actorEmail: staff.email,
        action: 'expense.create',
        entity: 'expense',
        entityId: expense.id,
        summary: `Gasto criado: ${expense.title} (${expense.amount}).`,
        after: expenseAuditSnapshot(expense),
      });
      return sendJson(res, 201, { ok: true, expense });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const id = cleanStr(body.id || (req.query && req.query.id), 80);
      if (!id) return sendJson(res, 400, { error: 'ID do gasto obrigatório.' });

      const list = await getAll();
      const idx = list.findIndex((e) => e.id === id);
      if (idx === -1) return sendJson(res, 404, { error: 'Gasto não encontrado.' });

      const normalized = normalizeExpense(body, list[idx]);
      if (normalized.error) return sendJson(res, 400, { error: normalized.error });

      const expense = {
        ...list[idx],
        ...normalized.expense,
        id,
        createdAt: list[idx].createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const beforeExpense = expenseAuditSnapshot(list[idx]);
      list[idx] = expense;
      await writeAll(list);
      await recordAudit(req, {
        actor: 'admin',
        actorEmail: staff.email,
        action: 'expense.update',
        entity: 'expense',
        entityId: id,
        summary: `Gasto atualizado: ${expense.title} (${expense.amount}).`,
        before: beforeExpense,
        after: expenseAuditSnapshot(expense),
      });
      return sendJson(res, 200, { ok: true, expense });
    }

    if (req.method === 'DELETE') {
      const id = cleanStr(req.query && req.query.id, 80);
      if (!id) return sendJson(res, 400, { error: 'ID do gasto obrigatório.' });

      const list = await getAll();
      const removed = list.find((e) => e.id === id) || null;
      const next = list.filter((e) => e.id !== id);
      if (next.length === list.length) return sendJson(res, 404, { error: 'Gasto não encontrado.' });
      await writeAll(next);
      await recordAudit(req, {
        actor: 'admin',
        actorEmail: staff.email,
        action: 'expense.delete',
        entity: 'expense',
        entityId: id,
        summary: `Gasto removido: ${(removed && removed.title) || id}.`,
        before: removed ? expenseAuditSnapshot(removed) : null,
      });
      return sendJson(res, 200, { ok: true });
    }

    res.setHeader('Allow', 'GET, POST, PATCH, DELETE');
    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (err) {
    console.error('api/expenses error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
