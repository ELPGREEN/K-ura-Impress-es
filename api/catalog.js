// api/catalog.js - Catálogo gerenciável (base estática + overrides no Redis)
const { getAdminSession, readJsonBody, sendJson, rejectCrossOrigin } = require('./_lib/auth');
const { redisGet, redisSet, hasRedis } = require('./_lib/redis');

const KEY = 'koura:catalog:items';
const CATEGORIES = ['gov', 'docs', 'emp', 'impressao', 'digital', 'produtos'];
const MAX_ITEMS = 500;
const ICON_RE = /^[a-z0-9-]{1,40}$/i;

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
  if (image && !/^(https?:\/\/|\/?assets\/)/i.test(image)) {
    return { error: 'Imagem inválida: use um caminho assets/… ou URL https.' };
  }

  const iconRaw = cleanStr(body.icon, 40);
  if (iconRaw && !ICON_RE.test(iconRaw)) return { error: 'Ícone inválido.' };
  const icon = iconRaw || 'star';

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
      updatedAt: new Date().toISOString(),
    },
  };
}

function isPubliclyVisible(item) {
  return Boolean(item && item.active !== false && item.hidden !== true && item.archived !== true);
}

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });

    if (req.method === 'GET') {
      const items = await readItems();
      // Admin vê tudo (inclusive pausados/arquivados/ocultos).
      if (getAdminSession(req)) return sendJson(res, 200, { ok: true, items, scope: 'admin' });
      const visible = items.filter(isPubliclyVisible);
      // A loja precisa saber quais itens da base estática estão desligados.
      const disabled = items.filter((i) => i && !isPubliclyVisible(i)).map((i) => i.id).filter(Boolean);
      return sendJson(res, 200, { ok: true, items: visible, disabled });
    }

    if (rejectCrossOrigin(req, res)) return;
    const admin = getAdminSession(req);
    if (!admin) return sendJson(res, 401, { error: 'Acesso restrito ao administrador.' });

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const items = await readItems();

      let id = cleanStr(body.id, 60);
      if (id && !/^[a-z0-9-]{2,60}$/.test(id)) return sendJson(res, 400, { error: 'ID inválido.' });
      const existing = id ? items.find((i) => i.id === id) || null : null;

      // Em edições parciais o registro salvo completa os campos ausentes.
      const normalized = normalizeItem({ ...(existing || {}), ...body });
      if (normalized.error) return sendJson(res, 400, { error: normalized.error });

      if (!id) {
        const base = slugify(normalized.item.name) || 'item';
        let n = 1;
        id = base;
        const used = new Set(items.map((i) => i.id));
        while (used.has(id)) { n += 1; id = base + '-' + n; }
      }

      const item = { id, ...normalized.item };
      const idx = items.findIndex((i) => i.id === id);
      if (idx !== -1) items[idx] = { ...items[idx], ...item, id };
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
      if (idx === -1) {
        // Itens da base estática ainda não têm override. Se o cliente enviou o
        // registro completo, criamos a personalização em vez de falhar com 404.
        if (!body.name || !body.category) {
          return sendJson(res, 404, { error: 'Item ainda não personalizado. Salve o item antes de alterar o status.' });
        }
        const created = normalizeItem(body);
        if (created.error) return sendJson(res, 400, { error: created.error });
        const item = { id, ...created.item };
        items.push(item);
        await writeItems(items);
        return sendJson(res, 200, { ok: true, item });
      }

      if (body.active !== undefined) items[idx].active = toBool(body.active);
      if (body.hidden !== undefined) items[idx].hidden = toBool(body.hidden);
      if (body.archived !== undefined) items[idx].archived = toBool(body.archived);

      const contentFields = ['name', 'category', 'price', 'desc', 'short', 'details', 'image', 'unit', 'icon', 'badge', 'featured', 'featuredOrder', 'base'];
      if (contentFields.some((k) => body[k] !== undefined)) {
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
