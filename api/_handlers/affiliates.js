// api/_handlers/affiliates.js
// Indicações / Ofertas Parceiras (links oficiais de afiliado do Mercado Livre).
// Fica separado do catálogo/carrinho/checkout da loja. Cliques são registrados
// para acompanhamento no /admin; a compra e a comissão acontecem no Mercado Livre.
const {
  getStaffSession,
  getCustomerSessionVerified,
  readJsonBody,
  sendJson,
  rejectCrossOrigin,
} = require('../_lib/auth');
const { redisGet, redisSet, redisCommand, hasRedis, rateLimit, getClientIp } = require('../_lib/redis');
const { recordAudit, pick } = require('../_lib/audit');
const { authorize, hasCap } = require('../_lib/rbac');
const ml = require('../_lib/mercadolivre');

const KEY = 'koura:affiliates:v1';
const CLICKS_KEY = 'koura:ml:affiliate_clicks';
const COUNTS_KEY = 'koura:ml:affiliate_clicks:counts';
const MAX_ITEMS = 100;
const MAX_CLICKS = 5000;
const PARTNER = 'mercadolivre';
const PUBLIC_NOTICE = 'Ofertas escolhidas pela Kōura Impressões. Ao clicar, você é direcionado ao site oficial do parceiro para finalizar a compra com segurança. Preços e disponibilidade são atualizados diretamente pelo parceiro.';

function cleanStr(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

function toBool(value) {
  if (value === true || value === 1) return true;
  if (value === false || value === 0 || value == null || value === '') return false;
  const s = String(value).trim().toLowerCase();
  return s === '1' || s === 'true' || s === 'on' || s === 'yes' || s === 'sim';
}

function toNumber(value) {
  if (value == null || value === '') return null;
  const n = Number(String(value).replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}

function slugify(value) {
  return String(value || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}

function isValidAffiliateUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return false;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  const host = url.hostname.toLowerCase();
  const allowed = ['mercadolivre.com.br', 'mercadolivre.com', 'meli.la'];
  return allowed.some((domain) => host === domain || host.endsWith('.' + domain));
}

function isValidImage(value) {
  if (!value) return true;
  return /^(https?:\/\/|\/?assets\/|\/?api\/images|\/?biblioteca\/capas\/)/i.test(value);
}

function normalize(body, existing) {
  const title = cleanStr(body.title, 120);
  if (title.length < 2) return { error: 'Informe um título com pelo menos 2 caracteres.' };
  const affiliateUrl = cleanStr(body.affiliateUrl || body.url, 1000);
  if (!isValidAffiliateUrl(affiliateUrl)) {
    return { error: 'Informe um link https oficial do Mercado Livre (mercadolivre.com.br, mercadolivre.com ou meli.la).' };
  }
  const rawImages = Array.isArray(body.images)
    ? body.images
    : String(body.imagesText || '').split(/\r?\n/);
  const images = [];
  for (const rawImage of rawImages) {
    const src = cleanStr(rawImage, 300);
    if (!src) continue;
    if (!isValidImage(src)) return { error: 'Foto inválida. Use uma URL https ou assets/….' };
    if (!images.includes(src)) images.push(src);
    if (images.length >= 6) break;
  }
  const image = cleanStr(body.image, 300) || images[0] || '';
  if (image && !isValidImage(image)) return { error: 'Imagem inválida. Use uma URL https ou assets/….' };
  if (image && !images.includes(image)) images.unshift(image);
  const description = cleanStr(body.description, 300);
  const category = cleanStr(body.category, 40);
  const priceNote = cleanStr(body.priceNote, 60);
  const badge = cleanStr(body.badge, 40);
  const orderNumber = toNumber(body.order);
  if (orderNumber !== null && (!Number.isFinite(orderNumber) || orderNumber < 0 || orderNumber > 999)) {
    return { error: 'Ordem inválida (0 a 999).' };
  }
  return {
    item: {
      title,
      affiliateUrl,
      image,
      images,
      description,
      category,
      priceNote,
      badge,
      partner: PARTNER,
      active: body.active === undefined ? true : toBool(body.active),
      order: orderNumber === null ? 999 : Math.round(orderNumber),
      updatedAt: new Date().toISOString(),
      ...(existing ? {} : { createdAt: new Date().toISOString() }),
    },
  };
}

function publicItem(item) {
  return {
    id: item.id,
    title: item.title || '',
    description: item.description || '',
    affiliateUrl: item.affiliateUrl || item.url || '',
    image: item.image || (Array.isArray(item.images) && item.images[0]) || '',
    images: Array.isArray(item.images) ? item.images.filter(Boolean).slice(0, 6) : [],
    category: item.category || '',
    priceNote: item.priceNote || '',
    badge: item.badge || '',
    partner: item.partner || PARTNER,
    order: item.order == null ? 999 : Number(item.order),
    active: item.active !== false,
    updatedAt: item.updatedAt || '',
  };
}

function publicClick(event) {
  if (!event) return null;
  return {
    id: event.id || '',
    title: event.title || '',
    at: event.at || '',
    customerName: event.customerName || 'Visitante anônimo',
    customerEmail: event.customerEmail || '',
  };
}

async function readItems() {
  if (!hasRedis()) return [];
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

function sortItems(items) {
  return items.slice().sort((a, b) => {
    const oa = a.order == null ? 999 : Number(a.order);
    const ob = b.order == null ? 999 : Number(b.order);
    if (oa !== ob) return oa - ob;
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });
}

async function readCounts() {
  const raw = await redisCommand(['HGETALL', COUNTS_KEY]);
  const map = {};
  if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length; i += 2) {
      if (raw[i]) map[String(raw[i])] = Number(raw[i + 1]) || 0;
    }
  }
  return map;
}

async function trackClick(req, res) {
  try {
    if (rejectCrossOrigin(req, res)) return;
    const body = await readJsonBody(req);
    const id = cleanStr(body.id, 60);
    const items = await readItems();
    const item = items.find((entry) => entry.id === id && entry.active !== false);
    if (!item) return sendJson(res, 404, { error: 'Oferta não encontrada ou inativa.' });

    const ip = getClientIp(req);
    const rl = await rateLimit(`ml-affiliate-click:${ip}`, 60, 60 * 60);
    if (!rl.ok) return sendJson(res, 200, { ok: true, skipped: true });

    const customer = await getCustomerSessionVerified(req);
    const customerName = customer && (customer.name || customer.email)
      ? String(customer.name || customer.email)
      : 'Visitante anônimo';
    const customerEmail = customer && customer.email ? String(customer.email) : '';

    const event = {
      id: item.id,
      title: item.title || '',
      at: new Date().toISOString(),
      customerName,
      customerEmail,
    };
    await redisCommand(['LPUSH', CLICKS_KEY, JSON.stringify(event)]);
    await redisCommand(['LTRIM', CLICKS_KEY, '0', String(MAX_CLICKS - 1)]);
    await redisCommand(['HINCRBY', COUNTS_KEY, item.id, '1']);
    return sendJson(res, 200, { ok: true });
  } catch (err) {
    console.error('api/affiliates click error', err);
    // Nunca bloqueia a abertura da oferta por falha de registro.
    return sendJson(res, 200, { ok: true, skipped: true });
  }
}

function parseMlItemId(value) {
  const match = String(value || '').match(/MLB[-\s]?(\d{5,20})/i);
  return match ? `MLB${match[1]}`.toUpperCase() : '';
}

function extractMlImages(item) {
  const images = [];
  const pictures = Array.isArray(item && item.pictures) ? item.pictures : [];
  for (const picture of pictures) {
    let src = (picture && (picture.secure_url || picture.url)) || '';
    if (!src) continue;
    if (/^http:\/\//i.test(src)) src = src.replace(/^http:\/\//i, 'https://');
    if (!images.includes(src)) images.push(src);
    if (images.length >= 6) break;
  }
  if (!images.length && item && item.thumbnail) {
    let src = String(item.thumbnail);
    if (/^http:\/\//i.test(src)) src = src.replace(/^http:\/\//i, 'https://');
    images.push(src);
  }
  return images;
}

async function previewMlItem(req, res) {
  if (rejectCrossOrigin(req, res)) return;
  const authorized = await authorize(req, res, 'affiliates:write');
  if (!authorized) return;
  const body = await readJsonBody(req);
  const itemId = parseMlItemId(body.query || body.url || body.mlItemId || body.affiliateUrl);
  if (!itemId) return sendJson(res, 400, { error: 'Informe um link ou ID MLB... válido.' });

  let tokenInfo;
  try {
    tokenInfo = await ml.getAccessToken();
  } catch (err) {
    return sendJson(res, err.status || 409, {
      error: err.message || 'Mercado Livre não conectado. Conecte a conta em Admin → Catálogo.',
      code: err.code || '',
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const apiRes = await fetch(`${ml.apiBase()}/items/${encodeURIComponent(itemId)}`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${tokenInfo.token}`,
      },
      signal: controller.signal,
    });
    const data = await apiRes.json().catch(() => ({}));
    if (!apiRes.ok) {
      return sendJson(res, apiRes.status === 401 || apiRes.status === 403 ? 409 : apiRes.status || 502, {
        error: apiRes.status === 401 || apiRes.status === 403
          ? 'O Mercado Livre não autorizou a leitura deste anúncio. Conecte a conta em Admin → Catálogo ou preencha as fotos manualmente.'
          : (data && (data.message || data.error)) || 'Não foi possível consultar o anúncio.',
        code: 'ml_preview_failed',
      });
    }
    return sendJson(res, 200, {
      ok: true,
      mlItemId: itemId,
      title: cleanStr(data.title, 120),
      images: extractMlImages(data),
      price: Number.isFinite(Number(data.price)) ? Number(data.price) : null,
      permalink: cleanStr(data.permalink, 500),
      condition: cleanStr(data.condition, 30),
    });
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return sendJson(res, 504, { error: 'Tempo esgotado ao consultar o Mercado Livre.' });
    }
    return sendJson(res, 502, { error: 'Não foi possível consultar o anúncio agora.' });
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });

    if (req.method === 'POST' && String((req.query && req.query.action) || '').toLowerCase() === 'click') {
      return trackClick(req, res);
    }

    if (req.method === 'POST' && String((req.query && req.query.action) || '').toLowerCase() === 'ml-preview') {
      return previewMlItem(req, res);
    }

    const staff = await getStaffSession(req);
    const admin = Boolean(staff && hasCap(staff, 'affiliates:read'));

    if (req.method === 'GET') {
      const items = await readItems();
      res.setHeader('Cache-Control', 'no-store');
      if (admin) {
        const counts = await readCounts();
        const clicksRaw = await redisCommand(['LRANGE', CLICKS_KEY, '0', '49']);
        const clicks = (Array.isArray(clicksRaw) ? clicksRaw : [])
          .map((row) => {
            try { return publicClick(JSON.parse(row)); } catch { return null; }
          })
          .filter(Boolean);
        return sendJson(res, 200, {
          ok: true,
          items: sortItems(items).map((item) => ({ ...item, clickCount: counts[item.id] || 0 })),
          clicks,
          scope: 'admin',
          notice: PUBLIC_NOTICE,
        });
      }
      const visible = sortItems(items.filter((item) => item && item.active !== false)).map(publicItem);
      return sendJson(res, 200, { ok: true, items: visible, notice: PUBLIC_NOTICE });
    }

    if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) {
      res.setHeader('Allow', 'GET, POST, PATCH, PUT, DELETE');
      return sendJson(res, 405, { error: 'Método não permitido.' });
    }

    if (rejectCrossOrigin(req, res)) return;
    const authorized = await authorize(req, res, 'affiliates:write');
    if (!authorized) return;

    if (req.method === 'DELETE') {
      const id = cleanStr(req.query && req.query.id, 60);
      if (!id) return sendJson(res, 400, { error: 'ID obrigatório.' });
      const items = await readItems();
      const removed = items.find((item) => item.id === id) || null;
      if (!removed) return sendJson(res, 404, { error: 'Indicação não encontrada.' });
      const next = items.filter((item) => item.id !== id);
      await writeItems(next);
      await redisCommand(['HDEL', COUNTS_KEY, id]).catch(() => {});
      await recordAudit(req, {
        actor: 'staff',
        actorEmail: authorized.email,
        role: authorized.role,
        action: 'affiliate.delete',
        entity: 'affiliate',
        entityId: id,
        summary: `Indicação removida: ${removed.title || id}.`,
        before: pick(removed, ['id', 'title', 'affiliateUrl', 'active', 'order']),
      });
      return sendJson(res, 200, { ok: true, deleted: true, id });
    }

    const body = await readJsonBody(req);
    const items = await readItems();

    let id = cleanStr(body.id, 60);
    if (id && !/^[a-z0-9-]{2,60}$/.test(id)) return sendJson(res, 400, { error: 'ID inválido.' });
    const existing = id ? items.find((item) => item.id === id) : null;
    if (id && !existing) return sendJson(res, 404, { error: 'Indicação não encontrada.' });

    const normalized = normalize(body, existing);
    if (normalized.error) return sendJson(res, 400, { error: normalized.error });

    if (!id) {
      const root = slugify(normalized.item.title) || 'indicacao';
      const used = new Set(items.map((item) => item.id));
      id = root;
      let n = 1;
      while (used.has(id)) {
        n += 1;
        id = `${root}-${n}`;
      }
    }

    const saved = { ...(existing || {}), ...normalized.item, id };
    const idx = items.findIndex((item) => item.id === id);
    if (idx !== -1) items[idx] = saved;
    else items.push(saved);
    await writeItems(items);

    await recordAudit(req, {
      actor: 'staff',
      actorEmail: authorized.email,
      role: authorized.role,
      action: existing ? 'affiliate.update' : 'affiliate.create',
      entity: 'affiliate',
      entityId: id,
      summary: `${existing ? 'Indicação atualizada' : 'Indicação criada'}: ${saved.title}.`,
      before: existing ? pick(existing, ['id', 'title', 'affiliateUrl', 'active', 'order']) : null,
      after: pick(saved, ['id', 'title', 'affiliateUrl', 'active', 'order']),
      meta: { partner: PARTNER },
    });

    return sendJson(res, existing ? 200 : 201, { ok: true, item: saved });
  } catch (err) {
    console.error('api/affiliates error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
