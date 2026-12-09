// api/_lib/order-pricing.js
// Preço canônico: base estática + overrides do catálogo no Redis.
// Toda validação de quantidade e preço unitário acontece aqui, no servidor.
const base = require('./catalog-base.json');
const { redisGet } = require('./redis');

const MAX_QTY = 999;

async function effectiveCatalog() {
  const map = new Map(base.map((s) => [s.id, { ...s, active: true }]));
  try {
    const raw = await redisGet('koura:catalog:items');
    const overrides = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : [];
    if (Array.isArray(overrides)) {
      overrides.forEach((o) => {
        if (!o || !o.id) return;
        const current = map.get(o.id) || {};
        map.set(o.id, { ...current, ...o, active: o.active !== false });
      });
    }
  } catch (err) {
    console.error('order-pricing catalog error', err);
  }
  return map;
}

async function supplierMap() {
  try {
    const raw = await redisGet('koura:suppliers:v1');
    const list = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : [];
    return new Map((Array.isArray(list) ? list : []).filter((s) => s && s.id).map((s) => [s.id, s]));
  } catch {
    return new Map();
  }
}

function toQty(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(MAX_QTY, Math.round(n)));
}

// Retorna { items } com nome/preço canônicos ou { error }.
async function priceItems(items) {
  const catalog = await effectiveCatalog();
  const suppliers = await supplierMap();
  const priced = [];
  for (const item of items) {
    const entry = catalog.get(item.id);
    if (!entry) return { error: 'Item não encontrado no catálogo: ' + item.id };
    if (entry.active === false || entry.hidden === true || entry.archived === true) {
      return { error: 'Item indisponível no momento: ' + entry.name };
    }

    const qty = toQty(item.qty);
    if (entry.stockMode === 'in_stock') {
      const stock = Math.max(0, Math.floor(Number(entry.stock) || 0));
      if (stock <= 0) return { error: 'Item esgotado no momento: ' + entry.name };
      if (qty > stock) {
        return { error: `Quantidade indisponível para ${entry.name}. Estoque atual: ${stock}.` };
      }
    }

    priced.push({
      id: entry.id,
      name: entry.name,
      qty,
      unitPrice: entry.price == null ? null : Number(entry.price),
      unit: entry.unit || item.unit || '',
      image: entry.image || (Array.isArray(entry.images) && entry.images[0]) || '',
      supplierCost: entry.supplierCost == null ? null : Number(entry.supplierCost),
      supplierSource: entry.supplierSource || '',
      supplierId: entry.supplierId || '',
      supplierName: entry.supplierId && suppliers.get(entry.supplierId) ? suppliers.get(entry.supplierId).name : '',
      mlItemId: entry.mlItemId || '',
      mlUrl: entry.mlUrl || '',
      stockMode: entry.stockMode || '',
      stock: entry.stock == null ? null : Number(entry.stock),
    });
  }
  return { items: priced };
}

module.exports = { effectiveCatalog, priceItems, MAX_QTY };
