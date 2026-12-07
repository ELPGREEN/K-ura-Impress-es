// api/catalog.js - Catálogo gerenciável (base estática + overrides no Redis)
const { getStaffSession, readJsonBody, sendJson, rejectCrossOrigin } = require('../_lib/auth');
const { redisGet, redisSet, hasRedis } = require('../_lib/redis');
const { recordAudit, pick } = require('../_lib/audit');
const { authorize, hasCap } = require('../_lib/rbac');
const BASE_SERVICES = require('../_lib/catalog-base.json');

const KEY = 'koura:catalog:items';
const CATEGORIES = ['gov', 'docs', 'emp', 'impressao', 'digital', 'produtos', 'livros'];
const MAX_ITEMS = 500;
const ICON_RE = /^[a-z0-9-]{1,40}$/i;

const BASE_BY_ID = new Map(
  BASE_SERVICES.map((item) => [
    item.id,
    {
      ...item,
      base: true,
      active: item.active !== false,
      hidden: item.hidden === true,
      archived: item.archived === true,
    },
  ])
);

function cleanStr(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max);
}

function slugify(v) {
  return String(v || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}

/* Aceita booleanos reais e também 1/0, "true"/"false", "on"/"off". */
function toBool(v) {
  if (v === true || v === 1) return true;
  if (v === false || v === 0 || v == null || v === '') return false;
  const s = String(v).trim().toLowerCase();
  return s === '1' || s === 'true' || s === 'on' || s === 'yes' || s === 'sim';
}

/* Aceita 17,50 (pt-BR), 17.50 e 1.234,56. Retorna null quando vazio. */
function toNumber(v) {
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

async function readItems() {
  const raw = await redisGet(KEY);
  if (!raw) return [];
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

async function writeItems(items) {
  await redisSet(KEY, JSON.stringify(items.slice(-MAX_ITEMS)));
}

function normalizeItem(body) {
  const name = cleanStr(body.name, 120);
  if (name.length < 2) return { error: 'Nome inválido.' };
  const category = CATEGORIES.includes(body.category) ? body.category : null;
  if (!category) return { error: 'Categoria inválida.' };

  const priceNumber = toNumber(body.price);
  if (priceNumber !== null && (!Number.isFinite(priceNumber) || priceNumber < 0 || priceNumber > 1000000)) {
    return { error: 'Preço inválido. Use um número como 17,50 ou deixe vazio para “sob consulta”.' };
  }
  const price = priceNumber === null ? null : Math.round(priceNumber * 100) / 100;

  const image = cleanStr(body.image, 300);
  if (image && !/^(https?:\/\/|\/?assets\/|\/?api\/images|\/?biblioteca\/capas\/)/i.test(image)) {
    return { error: 'Imagem inválida: use assets/…, biblioteca/capas/…, URL https ou uma imagem enviada.' };
  }

  const iconRaw = cleanStr(body.icon, 40);
  if (iconRaw && !ICON_RE.test(iconRaw)) return { error: 'Ícone inválido.' };
  const icon = iconRaw || 'star';

  const book = body.category === 'livros' || toBool(body.book);
  const stockNumber = toNumber(body.stock);
  if (stockNumber !== null && (!Number.isFinite(stockNumber) || stockNumber < 0 || stockNumber > 100000)) {
    return { error: 'Estoque inválido.' };
  }
  const stock = stockNumber === null ? 0 : Math.round(stockNumber);
  const conditionRaw = cleanStr(body.condition, 20).toLowerCase();
  const condition = ['novo', 'usado', 'a-confirmar'].includes(conditionRaw) ? conditionRaw : 'a-confirmar';

  const featuredOrderNumber = toNumber(body.featuredOrder);
  if (featuredOrderNumber !== null && (!Number.isFinite(featuredOrderNumber) || featuredOrderNumber < 0 || featuredOrderNumber > 999)) {
    return { error: 'Ordem de destaque inválida (0 a 999).' };
  }
  const featured = toBool(body.featured);
  // Sem destaque ativo a ordem não tem efeito — evita valores "fantasma" na loja.
  const featuredOrder = !featured || featuredOrderNumber === null ? null : Math.round(featuredOrderNumber);

  return {
    item: {
      name,
      category,
      price,
      unit: cleanStr(body.unit, 60),
      short: cleanStr(body.short, 160),
      desc: cleanStr(body.desc, 600),
      details: Array.isArray(body.details) ? body.details.map((d) => cleanStr(d, 160)).filter(Boolean).slice(0, 12) : [],
      image,
      icon,
      badge: cleanStr(body.badge, 40),
      featured,
      featuredOrder,
      active: body.active === undefined ? true : toBool(body.active),
      hidden: toBool(body.hidden),
      archived: toBool(body.archived),
      base: toBool(body.base),
      book,
      stock,
      condition,
      sku: cleanStr(body.sku, 40),
      location: cleanStr(body.location, 80),
      updatedAt: new Date().toISOString(),
    },
  };
}

function baseFor(id) {
  return BASE_BY_ID.get(id) || null;
}

/* Base estática + override salvo. O override sempre começa dos dados completos
   da base, então salvar apenas `featured`/`active` não apaga descrição/imagem. */
function mergedSource(id, existing, body) {
  const base = baseFor(id) || {};
  return { ...base, ...(existing || {}), ...(body || {}), id, base: Boolean(baseFor(id)) };
}

function normalizeFor(id, existing, body) {
  const normalized = normalizeItem(mergedSource(id, existing, body));
  if (normalized.error) return normalized;
  return {
    item: {
      ...normalized.item,
      id,
      base: Boolean(baseFor(id)) || normalized.item.base === true,
    },
  };
}

function mergedCatalog(overrides) {
  const map = new Map(Array.from(BASE_BY_ID.entries()));
  overrides.forEach((override) => {
    if (!override || !override.id) return;
    const base = map.get(override.id) || {};
    map.set(override.id, {
      ...base,
      ...override,
      base: Boolean(baseFor(override.id)) || override.base === true,
      active: override.active !== false,
      hidden: override.hidden === true,
      archived: override.archived === true,
    });
  });
  return Array.from(map.values());
}

function isPubliclyVisible(item) {
  return Boolean(item && item.active !== false && item.hidden !== true && item.archived !== true);
}

function catalogAuditSnapshot(item) {
  return pick(item, [
    'id', 'name', 'category', 'price', 'unit', 'active', 'hidden',
    'archived', 'featured', 'featuredOrder', 'image', 'icon', 'badge', 'base',
    'book', 'stock', 'condition', 'sku', 'author', 'publisher', 'isbn', 'pages',
  ]);
}

function isWritableMethod(method) {
  return method === 'POST' || method === 'PATCH' || method === 'PUT' || method === 'DELETE';
}

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });

    if (req.method === 'GET') {
      const overrides = await readItems();
      const catalog = mergedCatalog(overrides);
      // Admin vê tudo (inclusive pausados/arquivados/ocultos) e recebe o catálogo
      // unificado, sem precisar repetir a base estática no cliente.
      const staff = await getStaffSession(req);
      if (staff && hasCap(staff, 'catalog:read')) {
        return sendJson(res, 200, {
          ok: true,
          items: overrides,
          overrides,
          catalog,
          scope: 'admin',
        });
      }
      const visible = catalog.filter(isPubliclyVisible);
      const disabled = catalog.filter((i) => !isPubliclyVisible(i)).map((i) => i.id).filter(Boolean);
      return sendJson(res, 200, {
        ok: true,
        items: overrides.filter(isPubliclyVisible),
        overrides: overrides.filter(isPubliclyVisible),
        disabled,
        catalog: visible,
      });
    }

    if (!isWritableMethod(req.method)) {
      res.setHeader('Allow', 'GET, POST, PATCH, PUT, DELETE');
      return sendJson(res, 405, { error: 'Método não permitido.' });
    }

    if (rejectCrossOrigin(req, res)) return;
    const staff = await authorize(req, res, 'catalog:write');
    if (!staff) return;

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const items = await readItems();

      let id = cleanStr(body.id, 60);
      if (id && !/^[a-z0-9-]{2,60}$/.test(id)) return sendJson(res, 400, { error: 'ID inválido.' });

      if (!id) {
        // Gera o ID antes de salvar, mas nunca colide com um ID da base estática.
        const provisional = normalizeItem({ ...body, base: false });
        if (provisional.error) return sendJson(res, 400, { error: provisional.error });
        const root = slugify(provisional.item.name) || 'item';
        let n = 1;
        id = root;
        const used = new Set([...items.map((i) => i.id), ...BASE_BY_ID.keys()]);
        while (used.has(id)) {
          n += 1;
          id = `${root}-${n}`;
        }
      }

      const existing = items.find((i) => i.id === id) || null;
      const normalized = normalizeFor(id, existing, body);
      if (normalized.error) return sendJson(res, 400, { error: normalized.error });

      const item = normalized.item;
      const idx = items.findIndex((i) => i.id === id);
      if (idx !== -1) items[idx] = { ...items[idx], ...item, id };
      else items.push(item);
      await writeItems(items);
      await recordAudit(req, {
        actor: 'admin',
        actorEmail: staff.email,
        action: idx !== -1 ? 'catalog.update' : 'catalog.create',
        entity: 'catalog',
        entityId: id,
        summary: `${idx !== -1 ? 'Item atualizado' : 'Item criado'}: ${item.name || id}.`,
        before: existing ? catalogAuditSnapshot(existing) : null,
        after: catalogAuditSnapshot(item),
      });
      return sendJson(res, idx !== -1 ? 200 : 201, { ok: true, item });
    }

    if (req.method === 'PATCH' || req.method === 'PUT') {
      const body = await readJsonBody(req);
      const id = cleanStr(body.id || (req.query && req.query.id), 60);
      if (!id) return sendJson(res, 400, { error: 'ID obrigatório.' });
      if (!/^[a-z0-9-]{2,60}$/.test(id)) return sendJson(res, 400, { error: 'ID inválido.' });

      const items = await readItems();
      const idx = items.findIndex((i) => i.id === id);
      const existing = idx === -1 ? null : items[idx];
      const base = baseFor(id);

      // Item base ainda sem override: personaliza agora, mesclando a base.
      if (!existing && !base) {
        return sendJson(res, 404, { error: 'Item não encontrado.' });
      }

      const normalized = normalizeFor(id, existing, body);
      if (normalized.error) return sendJson(res, 400, { error: normalized.error });

      const item = normalized.item;
      if (idx === -1) items.push(item);
      else items[idx] = { ...items[idx], ...item, id };
      await writeItems(items);
      await recordAudit(req, {
        actor: 'admin',
        actorEmail: staff.email,
        action: 'catalog.update',
        entity: 'catalog',
        entityId: id,
        summary: `Item atualizado: ${item.name || id}.`,
        before: existing ? catalogAuditSnapshot(existing) : (base ? catalogAuditSnapshot(base) : null),
        after: catalogAuditSnapshot(item),
      });
      return sendJson(res, 200, { ok: true, item });
    }

    if (req.method === 'DELETE') {
      const id = cleanStr(req.query && req.query.id, 60);
      if (!id) return sendJson(res, 400, { error: 'ID obrigatório.' });

      const items = await readItems();
      const next = items.filter((i) => i.id !== id);
      const base = baseFor(id);

      if (next.length === items.length) {
        // Restaurar um item base sem override é uma operação idempotente.
        if (base) {
          await recordAudit(req, {
            actor: 'admin',
            actorEmail: staff.email,
            action: 'catalog.restore',
            entity: 'catalog',
            entityId: id,
            summary: `Item base restaurado ao padrão: ${base.name || id}.`,
            before: null,
            after: catalogAuditSnapshot(base),
          });
          return sendJson(res, 200, { ok: true, restored: true, base: true });
        }
        return sendJson(res, 404, { error: 'Item não encontrado.' });
      }

      await writeItems(next);
      const removed = items.find((i) => i.id === id) || null;
      await recordAudit(req, {
        actor: 'admin',
        actorEmail: staff.email,
        action: base ? 'catalog.restore' : 'catalog.delete',
        entity: 'catalog',
        entityId: id,
        summary: `${base ? 'Override removido e item base restaurado' : 'Item removido'}: ${(removed && removed.name) || id}.`,
        before: removed ? catalogAuditSnapshot(removed) : null,
        after: base ? catalogAuditSnapshot(base) : null,
      });
      return sendJson(res, 200, { ok: true, restored: Boolean(base) });
    }

    res.setHeader('Allow', 'GET, POST, PATCH, PUT, DELETE');
    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (err) {
    console.error('api/catalog error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
