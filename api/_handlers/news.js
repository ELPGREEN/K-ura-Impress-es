// api/news.js - Novidades, propagandas e promoções (banner + cards no Redis)
const { getStaffSession, readJsonBody, sendJson, rejectCrossOrigin } = require('../_lib/auth');
const { authorize, hasCap } = require('../_lib/rbac');
const { redisGet, redisSet, hasRedis } = require('../_lib/redis');

const KEY = 'koura:news:v1';
const MAX_ITEMS = 200;
const TYPES = ['ad', 'news', 'promo'];
const CTA_TYPES = ['whatsapp', 'link', 'none'];

function cleanStr(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max);
}

function slugify(v) {
  return String(v || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}

function toBool(v) {
  if (v === true || v === 1) return true;
  if (v === false || v === 0 || v == null || v === '') return false;
  const s = String(v).trim().toLowerCase();
  return s === '1' || s === 'true' || s === 'on' || s === 'yes' || s === 'sim';
}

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

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function isValidImage(image) {
  return !image || /^(https?:\/\/|\/?assets\/|\/?api\/images)/i.test(image);
}

function isValidLink(url) {
  return /^https?:\/\//i.test(url) || /^(\/(?!\/)|#|\.\/)/.test(url) || /^[\w./-]+\.html(#.*)?$/i.test(url);
}

function normalizeCta(body) {
  const ctaType = CTA_TYPES.includes(body.ctaType) ? body.ctaType : 'none';
  const ctaLabel = cleanStr(body.ctaLabel, 60);
  // Sem botão, nenhum texto/link fica salvo para não reaparecer ao reativar.
  const ctaUrl = ctaType === 'none' ? '' : cleanStr(body.ctaUrl, 500);
  if (ctaType === 'link') {
    if (!ctaUrl) return { error: 'Informe o link do botão (https://…, /caminho ou página.html).' };
    if (!isValidLink(ctaUrl)) return { error: 'Link do botão inválido: use https://, /caminho ou página.html.' };
  }
  return {
    ctaType,
    ctaLabel: ctaLabel || (ctaType === 'whatsapp' ? 'Falar no WhatsApp' : ctaType === 'link' ? 'Saiba mais' : ''),
    ctaUrl,
  };
}

function normalizeBanner(body) {
  const title = cleanStr(body.title, 120);
  const subtitle = cleanStr(body.subtitle, 400);
  const image = cleanStr(body.image, 300);
  const badge = cleanStr(body.badge, 40);
  const active = body.active === undefined ? true : toBool(body.active);
  if (!isValidImage(image)) return { error: 'Imagem do banner inválida: use assets/…, URL https ou uma imagem enviada.' };
  if (active && title.length < 2) return { error: 'Informe o título do banner.' };
  const cta = normalizeCta(body);
  if (cta.error) return { error: cta.error };
  return {
    banner: {
      title,
      subtitle,
      image,
      badge,
      ...cta,
      active,
      updatedAt: new Date().toISOString(),
    },
  };
}

function normalizeItem(body) {
  const title = cleanStr(body.title || body.name, 120);
  if (title.length < 2) return { error: 'Título inválido.' };

  let type = 'news';
  if (body.type !== undefined && body.type !== '') {
    if (!TYPES.includes(body.type)) return { error: 'Tipo inválido: use propaganda, novidade ou promoção.' };
    type = body.type;
  }

  const description = cleanStr(body.description || body.desc, 800);
  const image = cleanStr(body.image, 300);
  if (!isValidImage(image)) return { error: 'Imagem inválida: use assets/…, URL https ou uma imagem enviada.' };
  const badge = cleanStr(body.badge, 40);

  const validUntilRaw = cleanStr(body.validUntil, 10);
  if (validUntilRaw && !/^\d{4}-\d{2}-\d{2}$/.test(validUntilRaw)) {
    return { error: 'Validade inválida: use AAAA-MM-DD.' };
  }
  if (validUntilRaw) {
    const d = new Date(validUntilRaw + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return { error: 'Validade inválida.' };
  }

  const orderNumber = toNumber(body.order);
  if (orderNumber !== null && (!Number.isFinite(orderNumber) || orderNumber < 0 || orderNumber > 999)) {
    return { error: 'Ordem inválida (0 a 999).' };
  }
  const order = orderNumber === null ? 0 : Math.round(orderNumber);

  const cta = normalizeCta(body);
  if (cta.error) return { error: cta.error };

  // Campos de promoção/kit (opcionais; vazios = card comum, sem preço)
  function moneyField(v) {
    const n = toNumber(v);
    if (n === null) return null;
    if (!Number.isFinite(n) || n < 0 || n > 999999) return NaN;
    return Math.round(n * 100) / 100;
  }
  const price = moneyField(body.price);
  if (Number.isNaN(price)) return { error: 'Preço da promoção inválido.' };
  const oldPrice = moneyField(body.oldPrice);
  if (Number.isNaN(oldPrice)) return { error: 'Preço antigo inválido.' };
  if (price !== null && oldPrice !== null && oldPrice < price) {
    return { error: 'O preço antigo riscado deve ser maior ou igual ao preço da promoção.' };
  }
  let kitItems = [];
  if (Array.isArray(body.kitItems)) {
    kitItems = body.kitItems.map((v) => cleanStr(v, 80)).filter(Boolean).slice(0, 8);
  } else if (body.kitItems != null && String(body.kitItems).trim()) {
    kitItems = String(body.kitItems).split(/\r?\n/).map((v) => cleanStr(v, 80)).filter(Boolean).slice(0, 8);
  }

  return {
    item: {
      type,
      title,
      description,
      image,
      badge,
      price,
      oldPrice,
      kitItems,
      validUntil: validUntilRaw,
      order,
      ...cta,
      active: body.active === undefined ? true : toBool(body.active),
      archived: toBool(body.archived),
      showcase: toBool(body.showcase),
      updatedAt: new Date().toISOString(),
    },
  };
}

async function readData() {
  const raw = await redisGet(KEY);
  if (!raw) return { banner: null, items: [] };
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return {
      banner: data && typeof data.banner === 'object' ? data.banner : null,
      items: data && Array.isArray(data.items) ? data.items.filter((i) => i && i.id) : [],
    };
  } catch {
    return { banner: null, items: [] };
  }
}

async function writeData(data) {
  data.updatedAt = new Date().toISOString();
  await redisSet(KEY, JSON.stringify(data));
}

function isVisible(item, today) {
  if (!item || item.active === false || item.archived === true) return false;
  if (item.validUntil && item.validUntil < today) return false;
  return true;
}

function sortItems(items) {
  return items.slice().sort((a, b) => {
    const oa = a.order == null ? 999 : Number(a.order);
    const ob = b.order == null ? 999 : Number(b.order);
    if (oa !== ob) return oa - ob;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
}

function publicData(data) {
  const today = todayISO();
  const banner = data.banner && data.banner.active !== false && data.banner.title ? data.banner : null;
  return {
    banner,
    items: sortItems(data.items.filter((i) => isVisible(i, today))),
  };
}

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });

    if (req.method === 'GET') {
      const data = await readData();
      const staff = await getStaffSession(req);
      if (staff && hasCap(staff, 'news:read')) {
        return sendJson(res, 200, { ok: true, banner: data.banner, items: data.items, scope: 'admin' });
      }
      return sendJson(res, 200, { ok: true, ...publicData(data) });
    }

    if (rejectCrossOrigin(req, res)) return;
    const staff = await authorize(req, res, 'news:write');
    if (!staff) return;

    const data = await readData();

    if (req.method === 'POST') {
      const body = await readJsonBody(req);

      // Banner principal
      if (body.banner && typeof body.banner === 'object') {
        const merged = normalizeBanner({ ...(data.banner || {}), ...body.banner });
        if (merged.error) return sendJson(res, 400, { error: merged.error });
        data.banner = merged.banner;
        await writeData(data);
        return sendJson(res, 200, { ok: true, banner: data.banner });
      }

      // Novo card
      let id = cleanStr(body.id, 60);
      if (id && !/^[a-z0-9-]{2,60}$/.test(id)) return sendJson(res, 400, { error: 'ID inválido.' });
      const existing = id ? data.items.find((i) => i.id === id) || null : null;
      if (!existing && data.items.length >= MAX_ITEMS) {
        return sendJson(res, 400, { error: 'Limite de publicações atingido.' });
      }

      const normalized = normalizeItem({ ...(existing || {}), ...body });
      if (normalized.error) return sendJson(res, 400, { error: normalized.error });

      if (!id) {
        const base = slugify(normalized.item.title) || 'novidade';
        let n = 1;
        id = base;
        const used = new Set(data.items.map((i) => i.id));
        while (used.has(id)) { n += 1; id = `${base}-${n}`; }
      }

      const item = { id, ...normalized.item, createdAt: (existing && existing.createdAt) || new Date().toISOString() };
      const idx = data.items.findIndex((i) => i.id === id);
      if (idx !== -1) data.items[idx] = { ...data.items[idx], ...item, id };
      else data.items.push(item);
      await writeData(data);
      return sendJson(res, 200, { ok: true, item });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);

      if (body.banner && typeof body.banner === 'object') {
        const merged = normalizeBanner({ ...(data.banner || {}), ...body.banner });
        if (merged.error) return sendJson(res, 400, { error: merged.error });
        data.banner = merged.banner;
        await writeData(data);
        return sendJson(res, 200, { ok: true, banner: data.banner });
      }

      const id = cleanStr(body.id, 60);
      if (!id) return sendJson(res, 400, { error: 'ID obrigatório.' });
      const idx = data.items.findIndex((i) => i.id === id);
      if (idx === -1) return sendJson(res, 404, { error: 'Publicação não encontrada.' });

      const contentFields = ['type', 'title', 'name', 'description', 'desc', 'image', 'badge', 'validUntil', 'order', 'ctaType', 'ctaLabel', 'ctaUrl', 'showcase', 'price', 'oldPrice', 'kitItems'];
      if (contentFields.some((k) => body[k] !== undefined)) {
        const merged = normalizeItem({ ...data.items[idx], ...body });
        if (merged.error) return sendJson(res, 400, { error: merged.error });
        data.items[idx] = {
          ...data.items[idx],
          ...merged.item,
          id,
          createdAt: data.items[idx].createdAt || new Date().toISOString(),
        };
      } else {
        // Atualizações rápidas (ativar/pausar/arquivar) não revalidam o conteúdo.
        if (body.active !== undefined) data.items[idx].active = toBool(body.active);
        if (body.archived !== undefined) data.items[idx].archived = toBool(body.archived);
        data.items[idx].updatedAt = new Date().toISOString();
      }
      await writeData(data);
      return sendJson(res, 200, { ok: true, item: data.items[idx] });
    }

    if (req.method === 'DELETE') {
      if (cleanStr(req.query && req.query.banner, 10) === '1') {
        data.banner = null;
        await writeData(data);
        return sendJson(res, 200, { ok: true, banner: null });
      }
      const id = cleanStr(req.query && req.query.id, 60);
      if (!id) return sendJson(res, 400, { error: 'ID obrigatório.' });
      const before = data.items.length;
      data.items = data.items.filter((i) => i.id !== id);
      if (data.items.length === before) return sendJson(res, 404, { error: 'Publicação não encontrada.' });
      await writeData(data);
      return sendJson(res, 200, { ok: true });
    }

    res.setHeader('Allow', 'GET, POST, PATCH, DELETE');
    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (err) {
    console.error('api/news error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
