// api/_lib/supplier-costs.js
// Lança o custo previsto de itens de fornecedor (ex.: Mercado Livre) em Gastos & Lucro
// quando o pedido é pago. Idempotente por protocolo + item.
const crypto = require('crypto');
const { redisGet, redisSet } = require('./redis');

const EXPENSES_KEY = 'koura:expenses:v1';
const CATEGORY = 'Custo de Fornecedor';
const MAX_EXPENSES = 2000;

function round2(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function nowIso() {
  return new Date().toISOString();
}

function cleanStr(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

function parseList(raw) {
  if (!raw) return [];
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

async function writeList(list) {
  const sorted = list
    .filter((item) => item && item.title && Number(item.amount) > 0)
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
    .slice(-MAX_EXPENSES);
  await redisSet(EXPENSES_KEY, JSON.stringify(sorted));
}

async function recordForOrder(order) {
  if (!order || !order.protocol) return { created: 0, skipped: true };
  if (String(order.paymentStatus || '').toLowerCase() !== 'paid') return { created: 0, skipped: true };
  const items = Array.isArray(order.items) ? order.items : [];
  const candidates = items.filter((item) => Number(item.supplierCost) > 0);
  if (!candidates.length) return { created: 0, skipped: true };

  const raw = await redisGet(EXPENSES_KEY);
  const list = parseList(raw);
  const existing = new Set(
    list
      .filter((e) => e && e.source === 'supplier_cost' && e.orderProtocol)
      .map((e) => `${e.orderProtocol}::${e.supplierItemId || ''}`)
  );

  let created = 0;
  for (const item of candidates) {
    const key = `${order.protocol}::${item.id}`;
    if (existing.has(key)) continue;
    const cost = round2(item.supplierCost);
    const qty = Math.max(1, Math.min(999, Number(item.qty) || 1));
    const amount = round2(cost * qty);
    if (amount <= 0) continue;
    const id = `SUP-${order.protocol}-${crypto.randomBytes(3).toString('hex')}`.slice(0, 80);
    const title = `Custo fornecedor · ${cleanStr(item.name, 90)} · ${order.protocol}`.slice(0, 140);
    const sourceRef = item.mlItemId ? ` Anúncio MLB ${item.mlItemId}.` : '';
    list.push({
      id,
      title,
      description: title,
      category: CATEGORY,
      amount,
      date: todayISO(),
      paymentMethod: 'Outro',
      notes: `Custo previsto do fornecedor (${qty}x R$ ${cost.toFixed(2)}). Ajuste o valor se o custo real pago for diferente.${sourceRef}`.slice(0, 500),
      orderProtocol: order.protocol,
      supplierItemId: item.id,
      supplierCost: cost,
      source: 'supplier_cost',
      auto: true,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });
    existing.add(key);
    created += 1;
  }
  if (created) await writeList(list);
  return { created, skipped: false };
}

async function removeForOrder(protocol) {
  const id = cleanStr(protocol, 40);
  if (!id) return { removed: 0 };
  const raw = await redisGet(EXPENSES_KEY);
  const list = parseList(raw);
  const kept = list.filter((e) => !(e && e.source === 'supplier_cost' && e.orderProtocol === id));
  const removed = list.length - kept.length;
  if (removed) await writeList(kept);
  return { removed };
}

module.exports = { recordForOrder, removeForOrder, CATEGORY };
