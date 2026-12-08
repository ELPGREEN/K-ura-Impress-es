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
      qty,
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

// Atualiza o custo real pago de um pedido. O valor total informado é
// distribuído entre os itens do fornecedor proporcionalmente ao custo previsto.
// `null` volta ao custo previsto (supplierCost × quantidade).
async function updateRealCostForOrder(protocol, totalRealCost) {
  const id = cleanStr(protocol, 40);
  if (!id) return { updated: 0 };
  const raw = await redisGet(EXPENSES_KEY);
  const list = parseList(raw);
  const indexes = [];
  list.forEach((entry, index) => {
    if (entry && entry.source === 'supplier_cost' && entry.orderProtocol === id) indexes.push(index);
  });
  if (!indexes.length) return { updated: 0 };

  const total = totalRealCost == null ? null : Math.max(0, round2(totalRealCost));
  const predictedOf = (entry) => {
    const qty = Math.max(1, Math.min(999, Number(entry.qty) || 1));
    return round2(Math.max(0, Number(entry.supplierCost) || 0) * qty);
  };
  const weights = indexes.map((index) => {
    const amount = Number(list[index].amount) || 0;
    return amount > 0 ? amount : predictedOf(list[index]);
  });
  const weightSum = weights.reduce((sum, value) => sum + value, 0);
  let allocated = 0;

  indexes.forEach((index, position) => {
    const entry = list[index];
    let amount;
    if (total == null) {
      amount = predictedOf(entry);
    } else if (indexes.length === 1) {
      amount = total;
    } else if (position === indexes.length - 1) {
      amount = round2(total - allocated);
    } else {
      const share = weightSum > 0 ? weights[position] / weightSum : 1 / indexes.length;
      amount = round2(total * share);
    }
    amount = Math.max(0.01, round2(amount));
    allocated = round2(allocated + amount);
    entry.amount = amount;
    entry.realCost = total == null ? null : amount;
    entry.updatedAt = nowIso();
    entry.notes = `Custo ${total == null ? 'previsto' : 'real'} do fornecedor. Ajuste o valor se necessário.`.slice(0, 500);
  });

  await writeList(list);
  return { updated: indexes.length, total };
}

module.exports = { recordForOrder, removeForOrder, updateRealCostForOrder, CATEGORY };
