// api/_lib/order-pricing.js
// Preço canônico: base estática + overrides do catálogo no Redis.
const base = require('./catalog-base.json');
const { redisGet } = require('./redis');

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

// Retorna { items } com nome/preço canônicos ou { error }.
async function priceItems(items) {
  const catalog = await effectiveCatalog();
  const priced = [];
  for (const item of items) {
    const entry = catalog.get(item.id);
    if (!entry) return { error: 'Item não encontrado no catálogo: ' + item.id };
    if (entry.active === false || entry.hidden === true || entry.archived === true) {
      return { error: 'Item indisponível no momento: ' + entry.name };
    }
    priced.push({
      id: entry.id,
      name: entry.name,
      qty: item.qty,
      unitPrice: entry.price == null ? null : Number(entry.price),
      unit: entry.unit || item.unit || '',
      supplierCost: entry.supplierCost == null ? null : Number(entry.supplierCost),
      supplierSource: entry.supplierSource || '',
      mlItemId: entry.mlItemId || '',
    });
  }
  return { items: priced };
}

module.exports = { effectiveCatalog, priceItems };
