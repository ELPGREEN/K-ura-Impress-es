// api/catalog.js - Catálogo gerenciável (base estática + overrides no Redis)
const { getStaffSession, readJsonBody, sendJson, rejectCrossOrigin } = require('../_lib/auth');
const { redisGet, redisSet, hasRedis } = require('../_lib/redis');
const { recordAudit, pick } = require('../_lib/audit');
const { authorize, hasCap } = require('../_lib/rbac');
const ml = require('../_lib/mercadolivre');
const BASE_SERVICES = require('../_lib/catalog-base.json');

const KEY = 'koura:catalog:items';
const CATEGORIES = ['gov', 'docs', 'emp', 'impressao', 'digital', 'produtos', 'livros'];
const SUBCATEGORIES = ['material-escolar', 'eletronicos', 'informatica', 'audio', 'celular', 'escritorio', 'utilidades', 'outros'];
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

  // Galeria: até 8 fotos. Aceita array (`images`) ou uma por linha (`imagesText`).
  const hasImagesText = body.imagesText !== undefined && body.imagesText !== null;
  const imageList = hasImagesText
    ? String(body.imagesText).split(/\r?\n/)
    : (Array.isArray(body.images) ? body.images : []);
  const images = [];
  for (const raw of imageList) {
    const src = cleanStr(raw, 300);
    if (!src) continue;
    if (!/^(https?:\/\/|\/?assets\/|\/?api\/images|\/?biblioteca\/capas\/)/i.test(src)) {
      return { error: 'Foto da galeria inválida: use assets/…, biblioteca/capas/…, URL https ou uma imagem enviada.' };
    }
    if (!images.includes(src)) images.push(src);
    if (images.length >= 8) break;
  }
  const mainImage = image || images[0] || '';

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

  const supplierCostNumber = toNumber(body.supplierCost);
  if (supplierCostNumber !== null && (!Number.isFinite(supplierCostNumber) || supplierCostNumber < 0 || supplierCostNumber > 1000000)) {
    return { error: 'Custo do fornecedor inválido.' };
  }
  const supplierCost = supplierCostNumber === null ? null : Math.round(supplierCostNumber * 100) / 100;
  const marginMode = body.marginMode === 'fixed' ? 'fixed' : 'percent';
  const marginValueNumber = toNumber(body.marginValue);
  const marginValue = marginValueNumber !== null && Number.isFinite(marginValueNumber)
    ? Math.max(0, Math.min(100000, Math.round(marginValueNumber * 100) / 100))
    : 25;
  const mlItemId = cleanStr(body.mlItemId, 40).toUpperCase();
  if (mlItemId && !/^MLB\d{5,20}$/.test(mlItemId)) return { error: 'ID do Mercado Livre inválido.' };
  const stockMode = body.stockMode === 'in_stock' ? 'in_stock' : 'on_demand';
  const leadTime = cleanStr(body.leadTime, 120) || '3 a 7 dias úteis após confirmação do pagamento';
  const pickup = body.pickup === undefined ? true : toBool(body.pickup);
  const supplierSource = cleanStr(body.supplierSource, 30) || (mlItemId ? 'mercadolivre' : '');
  const mlUrl = cleanStr(body.mlUrl, 500);
  const mlDescription = String(body.mlDescription || '').slice(0, 5000);
  const mlSyncedAt = cleanStr(body.mlSyncedAt, 40);
  const mlStatus = cleanStr(body.mlStatus, 30);

  return {
    item: {
      name,
      category,
      subcategory: SUBCATEGORIES.includes(body.subcategory) ? body.subcategory : '',
      price,
      unit: cleanStr(body.unit, 60),
      short: cleanStr(body.short, 160),
      desc: cleanStr(body.desc, 600),
      details: Array.isArray(body.details) ? body.details.map((d) => cleanStr(d, 160)).filter(Boolean).slice(0, 12) : [],
      image: mainImage,
      images,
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
      supplierCost,
      marginMode,
      marginValue,
      supplierSource,
      supplierId: cleanStr(body.supplierId, 80),
      mlItemId,
      mlUrl,
      mlDescription,
      mlSyncedAt,
      mlStatus,
      leadTime,
      stockMode,
      pickup,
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

const PUBLIC_CATALOG_FIELDS = [
  'id', 'name', 'category', 'subcategory', 'price', 'unit', 'short', 'desc', 'details',
  'image', 'images', 'icon', 'badge', 'featured', 'featuredOrder', 'active', 'hidden',
  'archived', 'base', 'book', 'stock', 'condition', 'sku', 'location',
  'leadTime', 'stockMode', 'pickup', 'author', 'publisher', 'isbn', 'pages',
];

function publicCatalogItem(item) {
  const out = {};
  PUBLIC_CATALOG_FIELDS.forEach((field) => {
    if (item && item[field] !== undefined) out[field] = item[field];
  });
  return out;
}

function catalogAuditSnapshot(item) {
  return pick(item, [
    'id', 'name', 'category', 'price', 'unit', 'active', 'hidden',
    'archived', 'featured', 'featuredOrder', 'image', 'images', 'icon', 'badge', 'base',
    'book', 'stock', 'condition', 'sku', 'author', 'publisher', 'isbn', 'pages',
    'supplierCost', 'supplierId', 'marginMode', 'marginValue', 'mlItemId', 'stockMode', 'leadTime',
  ]);
}

function isWritableMethod(method) {
  return method === 'POST' || method === 'PATCH' || method === 'PUT' || method === 'DELETE';
}


async function mlFetchJson(path, { retry = true } = {}) {
  const auth = await ml.getAccessToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(`${ml.apiBase()}${path}`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${auth.token}`,
      },
      signal: controller.signal,
    });
    if ((res.status === 401 || res.status === 403) && retry) {
      try {
        if (auth.source === 'oauth') {
          await ml.refreshOAuthToken();
          clearTimeout(timer);
          return mlFetchJson(path, { retry: false });
        }
        if (auth.source === 'client_credentials') {
          // Token de aplicativo pode ter sido revogado/expirado antes do TTL.
          await ml.invalidateToken();
          clearTimeout(timer);
          return mlFetchJson(path, { retry: false });
        }
      } catch {
        /* mantém o erro original abaixo */
      }
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(
        res.status === 401
          ? 'A conexão com o Mercado Livre expirou ou não foi autorizada. Reconecte a conta em Admin → Catálogo → Mercado Livre.'
          : res.status === 403
            ? 'O Mercado Livre bloqueou a leitura do anúncio (403 PolicyAgent). Verifique se a aplicação do Mercado Livre está aprovada e se a permissão funcional "Publicação e sincronização" (leitura) está habilitada. Depois reconecte a conta em Admin → Catálogo → Mercado Livre.'
            : res.status === 404
              ? 'Anúncio não encontrado no Mercado Livre.'
              : res.status === 429
                ? 'Limite de consultas do Mercado Livre. Tente novamente em instantes.'
                : (data && (data.message || data.error)) || `Mercado Livre respondeu ${res.status}.`
      );
      err.status = res.status;
      throw err;
    }
    return data;
  } catch (err) {
    if (err && err.name === 'AbortError') {
      const timeout = new Error('Tempo esgotado ao consultar o Mercado Livre.');
      timeout.status = 504;
      throw timeout;
    }
    throw err;
  } finally {
    clearTimeout(timer);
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
    if (images.length >= 8) break;
  }
  if (!images.length && item && item.thumbnail) {
    let src = String(item.thumbnail);
    if (/^http:\/\//i.test(src)) src = src.replace(/^http:\/\//i, 'https://');
    images.push(src);
  }
  return images;
}

function commercialPrice(cost, mode, value) {
  const base = Math.max(0, Number(cost) || 0);
  const margin = Math.max(0, Number(value) || 0);
  const target = mode === 'fixed' ? base + margin : base * (1 + margin / 100);
  if (!Number.isFinite(target) || target <= 0) return 0;
  const targetCents = Math.round(target * 100);
  const cents = (Math.ceil((targetCents - 90) / 100) * 100) + 90;
  return Math.max(0, cents / 100);
}

async function fetchMlItem(itemId) {
  const item = await mlFetchJson(`/items/${encodeURIComponent(itemId)}`);
  let description = '';
  try {
    const desc = await mlFetchJson(`/items/${encodeURIComponent(itemId)}/description`);
    description = String((desc && (desc.plain_text || desc.text)) || '').trim();
  } catch {
    description = '';
  }
  return { item, description };
}

function mlDraft(item, description, body, pricing) {
  const now = new Date().toISOString();
  const stockMode = body.stockMode === 'in_stock' ? 'in_stock' : 'on_demand';
  const category = body.book === true || body.category === 'livros'
    ? 'livros'
    : (CATEGORIES.includes(body.category) ? body.category : 'produtos');
  const title = cleanStr(item.title, 120);
  const plain = String(description || '').replace(/\r/g, '');
  const attrs = Array.isArray(item.attributes)
    ? item.attributes
      .filter((a) => a && (a.value_name || a.value_id))
      .slice(0, 12)
      .map((a) => `${cleanStr(a.name, 80)}: ${cleanStr(a.value_name || a.value_id, 160)}`)
    : [];
  const detailLines = attrs.length
    ? attrs
    : plain.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 8).map((l) => cleanStr(l, 160));
  const availableQty = Math.max(0, Number(item.available_quantity) || 0);
  const images = extractMlImages(item);
  const image = images[0] || '';
  return {
    name: title,
    category,
    price: pricing.price,
    supplierCost: pricing.cost,
    marginMode: pricing.mode,
    marginValue: pricing.margin,
    unit: 'unidade',
    short: cleanStr(plain || 'Produto sob encomenda no Mercado Livre.', 160),
    desc: cleanStr(plain, 600),
    details: detailLines,
    image,
    images,
    icon: category === 'livros' ? 'book' : 'star',
    badge: stockMode === 'on_demand' ? 'Sob encomenda' : '',
    featured: false,
    featuredOrder: null,
    active: false,
    hidden: false,
    archived: false,
    base: false,
    book: category === 'livros',
    stock: stockMode === 'in_stock' ? (item.status === 'active' ? availableQty : 0) : 1,
    condition: item.condition === 'new' ? 'novo' : item.condition === 'used' ? 'usado' : 'a-confirmar',
    sku: cleanStr(item.id, 40),
    location: '',
    supplierSource: 'mercadolivre',
    mlItemId: cleanStr(item.id, 40).toUpperCase(),
    mlUrl: cleanStr(item.permalink, 500),
    mlDescription: plain.slice(0, 5000),
    mlSyncedAt: now,
    mlStatus: cleanStr(item.status, 30),
    leadTime: cleanStr(body.leadTime, 120) || '3 a 7 dias úteis após confirmação do pagamento',
    stockMode,
    pickup: body.pickup === undefined ? true : toBool(body.pickup),
  };
}

async function importMlItem(body, staff, req, res) {
  const mlItemId = parseMlItemId(body.url || body.mlUrl || body.mlItemId || body.query);
  if (!mlItemId) return sendJson(res, 400, { error: 'Informe um link ou ID MLB válido do Mercado Livre.' });
  let fetched;
  try {
    fetched = await fetchMlItem(mlItemId);
  } catch (err) {
    return sendJson(res, err.status || 502, { error: err.message || 'Não foi possível consultar o Mercado Livre.' });
  }
  const item = fetched.item || {};
  if (!item.id || !item.title || !Number.isFinite(Number(item.price)) || Number(item.price) <= 0) {
    return sendJson(res, 400, { error: 'Anúncio sem título/preço válido para importação.' });
  }
  if (item.currency_id && item.currency_id !== 'BRL') {
    return sendJson(res, 400, { error: 'O anúncio não está em BRL; não é possível converter automaticamente.' });
  }

  const items = await readItems();
  const already = items.find((i) => String(i.mlItemId || '').toUpperCase() === mlItemId);
  if (already) {
    return sendJson(res, 409, {
      error: 'Este anúncio já foi importado. Use Re-sincronizar no item existente.',
      itemId: already.id,
    });
  }

  const mode = body.marginMode === 'fixed' ? 'fixed' : 'percent';
  const margin = body.marginValue == null || body.marginValue === '' ? 25 : Math.max(0, Number(String(body.marginValue).replace(',', '.')) || 0);
  const cost = Math.round(Number(item.price) * 100) / 100;
  const price = commercialPrice(cost, mode, margin);
  const draft = mlDraft(item, fetched.description, body, { mode, margin, cost, price });

  const root = slugify(draft.name) || `ml-${mlItemId.toLowerCase()}`;
  const used = new Set([...items.map((i) => i.id), ...BASE_BY_ID.keys()]);
  let id = root;
  let n = 1;
  while (used.has(id)) {
    n += 1;
    id = `${root}-${n}`;
  }

  const normalized = normalizeFor(id, null, draft);
  if (normalized.error) return sendJson(res, 400, { error: normalized.error });
  const saved = { ...normalized.item, id, base: false };
  items.push(saved);
  await writeItems(items);
  await recordAudit(req, {
    actor: 'staff',
    actorEmail: staff.email,
    role: staff.role,
    action: 'catalog.import',
    entity: 'catalog',
    entityId: id,
    summary: `Anúncio ${mlItemId} importado como rascunho (custo R$ ${cost.toFixed(2)}; preço sugerido R$ ${price.toFixed(2)}).`,
    after: catalogAuditSnapshot(saved),
    meta: { mlItemId, mlUrl: draft.mlUrl, supplierCost: cost, price, marginMode: mode, marginValue: margin },
  });
  return sendJson(res, 201, { ok: true, item: saved, mlItemId, mlUrl: draft.mlUrl });
}

async function syncMlItem(body, staff, req, res) {
  const items = await readItems();
  const id = cleanStr(body.id, 60);
  const item = items.find((i) => i.id === id)
    || items.find((i) => String(i.mlItemId || '').toUpperCase() === parseMlItemId(body.mlItemId || body.url));
  if (!item) return sendJson(res, 404, { error: 'Item importado não encontrado.' });
  const mlItemId = parseMlItemId(item.mlItemId || body.mlItemId || body.url);
  if (!mlItemId) return sendJson(res, 400, { error: 'Item sem mlItemId válido.' });
  let fetched;
  try {
    fetched = await fetchMlItem(mlItemId);
  } catch (err) {
    return sendJson(res, err.status || 502, { error: err.message || 'Não foi possível consultar o Mercado Livre.' });
  }
  const remote = fetched.item || {};
  if (!Number.isFinite(Number(remote.price)) || Number(remote.price) <= 0) {
    return sendJson(res, 400, { error: 'Anúncio sem preço válido no Mercado Livre.' });
  }
  const mode = item.marginMode === 'fixed' ? 'fixed' : 'percent';
  const margin = Number(item.marginValue) || 0;
  const newCost = Math.round(Number(remote.price) * 100) / 100;
  const suggestedPrice = commercialPrice(newCost, mode, margin);
  const newStock = item.stockMode === 'in_stock'
    ? (remote.status === 'active' ? Math.max(0, Number(remote.available_quantity) || 0) : 0)
    : 1;
  const comparison = {
    cost: { from: item.supplierCost != null ? Number(item.supplierCost) : null, to: newCost },
    price: { from: item.price != null ? Number(item.price) : null, suggested: suggestedPrice },
    stock: { from: Number(item.stock) || 0, to: newStock },
    status: { from: item.mlStatus || '', to: remote.status || '' },
    syncedAt: new Date().toISOString(),
  };
  if (body.apply !== true) {
    return sendJson(res, 200, { ok: true, comparison, applied: false });
  }
  item.supplierCost = newCost;
  item.price = suggestedPrice;
  item.stock = newStock;
  item.mlStatus = cleanStr(remote.status, 30);
  item.mlSyncedAt = comparison.syncedAt;
  item.mlDescription = String(fetched.description || item.mlDescription || '').slice(0, 5000);
  const remoteImages = extractMlImages(remote);
  if (remoteImages.length) {
    item.images = remoteImages;
    item.image = remoteImages[0];
  }
  item.updatedAt = new Date().toISOString();
  const idx = items.findIndex((i) => i.id === item.id);
  if (idx !== -1) items[idx] = item;
  await writeItems(items);
  await recordAudit(req, {
    actor: 'staff',
    actorEmail: staff.email,
    role: staff.role,
    action: 'catalog.ml_sync',
    entity: 'catalog',
    entityId: item.id,
    summary: `Custo/preço do anúncio ${mlItemId} re-sincronizados.`,
    before: { supplierCost: comparison.cost.from, price: comparison.price.from, stock: comparison.stock.from },
    after: { supplierCost: item.supplierCost, price: item.price, stock: item.stock },
    meta: { mlItemId, comparison },
  });
  return sendJson(res, 200, { ok: true, item, comparison, applied: true });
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
        items: overrides.filter(isPubliclyVisible).map(publicCatalogItem),
        overrides: overrides.filter(isPubliclyVisible).map(publicCatalogItem),
        disabled,
        catalog: visible.map(publicCatalogItem),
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
      if (body.action === 'import') return importMlItem(body, staff, req, res);
      if (body.action === 'ml-sync') return syncMlItem(body, staff, req, res);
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
