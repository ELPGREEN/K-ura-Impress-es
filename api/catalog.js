// api/catalog.js - Catálogo gerenciável (base estática + overrides no Redis)
const { getAdminSession, readJsonBody, sendJson, rejectCrossOrigin } = require('./_lib/auth');
const { redisGet, redisSet, hasRedis } = require('./_lib/redis');

const KEY = 'koura:catalog:items';
const CATEGORIES = ['gov', 'docs', 'emp', 'impressao', 'digital', 'produtos'];
const MAX_ITEMS = 500;

function cleanStr(v, max) {
  return String(v || '').trim().slice(0, max);
}

function slugify(v) {
  return String(v || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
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

  let price = null;
  if (body.price !== null && body.price !== undefined && body.price !== '') {
    const n = Number(body.price);
    if (!Number.isFinite(n) || n < 0 || n > 1000000) return { error: 'Preço inválido.' };
    price = Math.round(n * 100) / 100;
  }

  const image = cleanStr(body.image, 300);
  if (image && !/^(https?:\/\/|\/?assets\/)/i.test(image)) {
    return { error: 'Imagem inválida: use um caminho assets/… ou URL https.' };
  }

  let featuredOrder = null;
  if (body.featuredOrder !== null && body.featuredOrder !== undefined && body.featuredOrder !== '') {
    const n = Number(body.featuredOrder);
    if (!Number.isFinite(n) || n < 0 || n > 999) return { error: 'Ordem de destaque inválida (0 a 999).' };
    featuredOrder = Math.round(n);
  }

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
      icon: cleanStr(body.icon, 40) || 'star',
      badge: cleanStr(body.badge, 40),
      featured: body.featured === true,
      featuredOrder,
      active: body.active !== false,
      hidden: body.hidden === true,
      archived: body.archived === true,
      base: Boolean(body.base),
      updatedAt: new Date().toISOString(),
    },
  };
}

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });

    if (req.method === 'GET') {
      const items = await readItems();
      // Admin vê tudo (inclusive pausados/arquivados); a loja só vê o que está disponível.
      if (getAdminSession(req)) return sendJson(res, 200, { ok: true, items, scope: 'admin' });
      const visible = items.filter((i) => i && i.active !== false && i.hidden !== true && i.archived !== true);
      return sendJson(res, 200, { ok: true, items: visible });
    }

    if (rejectCrossOrigin(req, res)) return;
    const admin = getAdminSession(req);
    if (!admin) return sendJson(res, 401, { error: 'Acesso restrito ao administrador.' });

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const normalized = normalizeItem(body);
      if (normalized.error) return sendJson(res, 400, { error: normalized.error });
      const items = await readItems();

      let id = cleanStr(body.id, 60);
      if (id) {
        if (!/^[a-z0-9-]{2,60}$/.test(id)) return sendJson(res, 400, { error: 'ID inválido.' });
      } else {
        const base = slugify(normalized.item.name) || 'item';
        let n = 1;
        id = base;
        const existing = new Set(items.map((i) => i.id));
        while (existing.has(id)) { n += 1; id = base + '-' + n; }
      }

      const item = { id, ...normalized.item };
      const idx = items.findIndex((i) => i.id === id);
      if (idx !== -1) items[idx] = { ...items[idx], ...item };
      else items.push(item);
      await writeItems(items);
      return sendJson(res, 200, { ok: true, item });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const id = cleanStr(body.id, 60);
      if (!id) return sendJson(res, 400, { error: 'ID obrigatório.' });
      const items = await readItems();
      const idx = items.findIndex((i) => i.id === id);
      if (idx === -1) return sendJson(res, 404, { error: 'Item não encontrado.' });

      if (body.active !== undefined) items[idx].active = Boolean(body.active);
      if (body.hidden !== undefined) items[idx].hidden = Boolean(body.hidden);
      if (body.archived !== undefined) items[idx].archived = Boolean(body.archived);
      if (body.name !== undefined || body.category !== undefined || body.price !== undefined || body.desc !== undefined || body.short !== undefined || body.details !== undefined || body.image !== undefined || body.unit !== undefined || body.icon !== undefined || body.badge !== undefined || body.featured !== undefined || body.featuredOrder !== undefined || body.hidden !== undefined || body.archived !== undefined) {
        const merged = normalizeItem({ ...items[idx], ...body });
        if (merged.error) return sendJson(res, 400, { error: merged.error });
        items[idx] = { ...items[idx], ...merged.item, id };
      }
      items[idx].updatedAt = new Date().toISOString();
      await writeItems(items);
      return sendJson(res, 200, { ok: true, item: items[idx] });
    }

    if (req.method === 'DELETE') {
      const id = cleanStr(req.query && req.query.id, 60);
      if (!id) return sendJson(res, 400, { error: 'ID obrigatório.' });
      const items = await readItems();
      const next = items.filter((i) => i.id !== id);
      if (next.length === items.length) return sendJson(res, 404, { error: 'Item não encontrado.' });
      await writeItems(next);
      return sendJson(res, 200, { ok: true });
    }

    res.setHeader('Allow', 'GET, POST, PATCH, DELETE');
    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (err) {
    console.error('api/catalog error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
