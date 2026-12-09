// api/suppliers.js - Cadastro reutilizável de fornecedores (admin)
// Chave única: koura:suppliers:v1. Não é exposto na API pública.
const crypto = require('crypto');
const {
  readJsonBody,
  sendJson,
  rejectCrossOrigin,
  normalizeEmail,
  isValidEmail,
} = require('../_lib/auth');
const { authorize } = require('../_lib/rbac');
const { redisGet, redisSet, hasRedis } = require('../_lib/redis');
const { recordAudit, pick } = require('../_lib/audit');

const KEY = 'koura:suppliers:v1';
const CATALOG_KEY = 'koura:catalog:items';
const MAX_SUPPLIERS = 500;

function cleanStr(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max);
}

function digits(v) {
  return String(v == null ? '' : v).replace(/\D/g, '').slice(0, 20);
}

function slugify(v) {
  return String(v || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);
}

function toBool(v, fallback = true) {
  if (v === true || v === 1) return true;
  if (v === false || v === 0) return false;
  if (v == null || v === '') return fallback;
  const s = String(v).trim().toLowerCase();
  return s === '1' || s === 'true' || s === 'on' || s === 'yes' || s === 'sim';
}

function readList(raw) {
  if (!raw) return [];
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

async function readAll() {
  return readList(await redisGet(KEY));
}

async function writeAll(list) {
  await redisSet(KEY, JSON.stringify(list.slice(-MAX_SUPPLIERS)));
}

function publicSupplier(s) {
  return {
    id: s.id,
    name: s.name || '',
    doc: s.doc || '',
    contact: s.contact || '',
    phone: s.phone || '',
    email: s.email || '',
    leadTime: s.leadTime || '',
    paymentTerms: s.paymentTerms || '',
    notes: s.notes || '',
    active: s.active !== false,
    createdAt: s.createdAt || null,
    updatedAt: s.updatedAt || null,
  };
}

function auditSnapshot(s) {
  return pick(s, ['id', 'name', 'doc', 'contact', 'phone', 'email', 'leadTime', 'paymentTerms', 'notes', 'active']);
}

function normalize(body, existing) {
  const base = existing || {};
  const name = cleanStr(body.name !== undefined ? body.name : base.name, 120);
  if (name.length < 2) return { error: 'Informe o nome do fornecedor.' };

  const email = normalizeEmail(body.email !== undefined ? body.email : base.email);
  if (email && !isValidEmail(email)) return { error: 'E-mail do fornecedor inválido.' };

  return {
    supplier: {
      name,
      doc: cleanStr(body.doc !== undefined ? body.doc : base.doc, 40),
      contact: cleanStr(body.contact !== undefined ? body.contact : base.contact, 120),
      phone: digits(body.phone !== undefined ? body.phone : base.phone),
      email,
      leadTime: cleanStr(body.leadTime !== undefined ? body.leadTime : base.leadTime, 120),
      paymentTerms: cleanStr(body.paymentTerms !== undefined ? body.paymentTerms : base.paymentTerms, 160),
      notes: cleanStr(body.notes !== undefined ? body.notes : base.notes, 1000),
      active: body.active === undefined ? base.active !== false : toBool(body.active, true),
    },
  };
}

function makeId(name, used) {
  const base = 'forn-' + (slugify(name) || crypto.randomBytes(3).toString('hex'));
  let id = base;
  let n = 1;
  while (used.has(id)) {
    n += 1;
    id = `${base}-${n}`;
  }
  return id.slice(0, 80);
}

async function linkedCatalogItems(supplierId) {
  const list = readList(await redisGet(CATALOG_KEY));
  return list.filter((item) => item && item.supplierId === supplierId).map((item) => ({
    id: item.id,
    name: item.name || item.id,
  }));
}

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) {
      return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });
    }

    const staff = await authorize(req, res, req.method === 'GET' ? 'catalog:read' : 'catalog:write');
    if (!staff) return;

    if (req.method === 'GET') {
      const q = cleanStr(req.query && req.query.q, 120).toLowerCase();
      let list = await readAll();
      if (q) {
        const norm = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const needle = norm(q);
        list = list.filter((s) => norm([s.name, s.doc, s.contact, s.phone, s.email, s.leadTime].join(' ')).includes(needle));
      }
      list = list.slice().sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'));
      return sendJson(res, 200, {
        ok: true,
        suppliers: list.map(publicSupplier),
        count: list.length,
      });
    }

    if (rejectCrossOrigin(req, res)) return;

    const body = await readJsonBody(req);

    if (req.method === 'POST') {
      const list = await readAll();
      if (list.length >= MAX_SUPPLIERS) return sendJson(res, 400, { error: 'Limite de fornecedores atingido.' });
      const normalized = normalize(body);
      if (normalized.error) return sendJson(res, 400, { error: normalized.error });
      const used = new Set(list.map((s) => s.id));
      const now = new Date().toISOString();
      const supplier = {
        id: makeId(normalized.supplier.name, used),
        ...normalized.supplier,
        createdAt: now,
        updatedAt: now,
      };
      list.push(supplier);
      await writeAll(list);
      await recordAudit(req, {
        actor: 'admin',
        actorEmail: staff.email,
        role: staff.role,
        action: 'supplier.create',
        entity: 'supplier',
        entityId: supplier.id,
        summary: `Fornecedor criado: ${supplier.name}.`,
        after: auditSnapshot(supplier),
      });
      return sendJson(res, 201, { ok: true, supplier: publicSupplier(supplier) });
    }

    if (req.method === 'PATCH' || req.method === 'PUT') {
      const id = cleanStr(body.id || (req.query && req.query.id), 80);
      if (!id) return sendJson(res, 400, { error: 'ID do fornecedor obrigatório.' });
      const list = await readAll();
      const idx = list.findIndex((s) => s.id === id);
      if (idx === -1) return sendJson(res, 404, { error: 'Fornecedor não encontrado.' });
      const normalized = normalize(body, list[idx]);
      if (normalized.error) return sendJson(res, 400, { error: normalized.error });
      const before = auditSnapshot(list[idx]);
      const supplier = {
        ...list[idx],
        ...normalized.supplier,
        id,
        updatedAt: new Date().toISOString(),
      };
      list[idx] = supplier;
      await writeAll(list);
      await recordAudit(req, {
        actor: 'admin',
        actorEmail: staff.email,
        role: staff.role,
        action: 'supplier.update',
        entity: 'supplier',
        entityId: id,
        summary: `Fornecedor atualizado: ${supplier.name}.`,
        before,
        after: auditSnapshot(supplier),
      });
      return sendJson(res, 200, { ok: true, supplier: publicSupplier(supplier) });
    }

    if (req.method === 'DELETE') {
      const id = cleanStr((req.query && req.query.id) || body.id, 80);
      if (!id) return sendJson(res, 400, { error: 'ID do fornecedor obrigatório.' });
      const list = await readAll();
      const supplier = list.find((s) => s.id === id) || null;
      if (!supplier) return sendJson(res, 404, { error: 'Fornecedor não encontrado.' });
      const linked = await linkedCatalogItems(id);
      if (linked.length) {
        return sendJson(res, 409, {
          error: `Este fornecedor está vinculado a ${linked.length} item(ns) do catálogo. Remova o vínculo antes de excluir.`,
          linkedItems: linked,
        });
      }
      const next = list.filter((s) => s.id !== id);
      await writeAll(next);
      await recordAudit(req, {
        actor: 'admin',
        actorEmail: staff.email,
        role: staff.role,
        action: 'supplier.delete',
        entity: 'supplier',
        entityId: id,
        summary: `Fornecedor removido: ${supplier.name}.`,
        before: auditSnapshot(supplier),
      });
      return sendJson(res, 200, { ok: true });
    }

    res.setHeader('Allow', 'GET, POST, PATCH, PUT, DELETE');
    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (err) {
    console.error('api/suppliers error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
