// api/_lib/orders-store.js
// Armazenamento v3: um pedido por chave + índice ordenado (ZSET).
// Mantém compatibilidade com o array legado koura:orders:v2 e migra uma vez.
const { redisCommand, redisGet, redisSet, hasRedis } = require('./redis');

const INDEX_KEY = 'koura:orders:index';
const LEGACY_KEY = 'koura:orders:v2';
const MIGRATED_KEY = 'koura:orders:migrated:v3';
const ORDER_PREFIX = 'koura:order:';
const READ_LIMIT = 5000;
const MGET_CHUNK = 100;

let migrationChecked = false;

function parseOrder(raw) {
  if (!raw) return null;
  try {
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return obj && typeof obj === 'object' ? obj : null;
  } catch {
    return null;
  }
}

function scoreOf(order) {
  const t = Date.parse(order && order.createdAt);
  return Number.isFinite(t) ? t : Date.now();
}

async function getLegacyOrders() {
  const raw = await redisGet(LEGACY_KEY);
  if (!raw) return [];
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

async function ensureMigrated() {
  if (migrationChecked) return;
  if (!hasRedis()) { migrationChecked = true; return; }
  try {
    const flag = await redisGet(MIGRATED_KEY);
    if (flag) { migrationChecked = true; return; }
    const legacy = await getLegacyOrders();
    for (const order of legacy) {
      if (!order || !order.protocol) continue;
      const key = ORDER_PREFIX + order.protocol;
      // SET NX para não sobrescrever algo mais novo
      const ok = await redisCommand(['SET', key, JSON.stringify(order), 'NX']);
      if (ok === 'OK') {
        await redisCommand(['ZADD', INDEX_KEY, String(scoreOf(order)), order.protocol]);
      }
    }
    await redisSet(MIGRATED_KEY, new Date().toISOString());
    migrationChecked = true;
  } catch (err) {
    // Não bloqueia a leitura: tenta de novo na próxima chamada e o chamador cai no legado se preciso.
    migrationChecked = false;
    console.error('orders migration error', err);
  }
}

async function listOrders(limit = READ_LIMIT) {
  await ensureMigrated();
  let protocols = [];
  try {
    protocols = await redisCommand(['ZREVRANGE', INDEX_KEY, '0', String(Math.max(0, limit - 1))]);
  } catch (err) {
    console.error('orders index read error', err);
  }
  if (!Array.isArray(protocols) || protocols.length === 0) {
    const legacy = await getLegacyOrders();
    legacy.sort((a, b) => scoreOf(a) - scoreOf(b));
    return legacy;
  }

  const orders = [];
  for (let i = 0; i < protocols.length; i += MGET_CHUNK) {
    const chunk = protocols.slice(i, i + MGET_CHUNK);
    const keys = chunk.map((p) => ORDER_PREFIX + p);
    let values = [];
    try {
      values = await redisCommand(['MGET', ...keys]);
    } catch (err) {
      console.error('orders mget error', err);
      values = [];
    }
    (values || []).forEach((raw) => {
      const parsed = parseOrder(raw);
      if (parsed) orders.push(parsed);
    });
  }
  return orders;
}

async function getOrder(protocol) {
  if (!protocol) return null;
  await ensureMigrated();
  try {
    const raw = await redisGet(ORDER_PREFIX + protocol);
    if (raw) return parseOrder(raw);
  } catch (err) {
    console.error('orders get error', err);
  }
  const legacy = await getLegacyOrders();
  return legacy.find((o) => o && o.protocol === protocol) || null;
}

// Cria de forma atômica (SET NX + ZADD via Lua). Retorna false se o protocolo já existir.
async function createOrder(order) {
  const key = ORDER_PREFIX + order.protocol;
  const script =
    "if redis.call('SET', KEYS[1], ARGV[1], 'NX') then " +
    "redis.call('ZADD', KEYS[2], ARGV[2], ARGV[3]); return 1 else return 0 end";
  const res = await redisCommand([
    'EVAL', script, '2', key, INDEX_KEY,
    JSON.stringify(order), String(scoreOf(order)), order.protocol,
  ]);
  return Number(res) === 1;
}

async function saveOrder(order) {
  const key = ORDER_PREFIX + order.protocol;
  const script =
    "redis.call('SET', KEYS[1], ARGV[1]); " +
    "redis.call('ZADD', KEYS[2], ARGV[2], ARGV[3]); return 1";
  await redisCommand([
    'EVAL', script, '2', key, INDEX_KEY,
    JSON.stringify(order), String(scoreOf(order)), order.protocol,
  ]);
  return true;
}

async function countOrders() {
  await ensureMigrated();
  try {
    const n = await redisCommand(['ZCARD', INDEX_KEY]);
    return Number(n) || 0;
  } catch {
    return 0;
  }
}

module.exports = {
  INDEX_KEY,
  LEGACY_KEY,
  MIGRATED_KEY,
  ORDER_PREFIX,
  ensureMigrated,
  listOrders,
  getOrder,
  createOrder,
  saveOrder,
  countOrders,
};
