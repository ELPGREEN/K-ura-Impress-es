// api/_lib/mp-store.js
// Persistência das credenciais OAuth do Mercado Pago por vendedor/loja.
// Tokens são criptografados com api/_lib/token-crypto.js antes de ir ao Redis.
const crypto = require('crypto');
const { redisCommand, redisGet, redisDel, hasRedis } = require('./redis');
const { encrypt, decrypt } = require('./token-crypto');
const mp = require('./mercadopago');

const SELLER_PREFIX = 'koura:mp:seller:';
const USER_INDEX_PREFIX = 'koura:mp:user:';
const STATE_PREFIX = 'koura:mp:state:';
const LOCK_PREFIX = 'koura:mp:lock:';

// Renova o token quando faltarem menos de 5 minutos para expirar.
const REFRESH_WINDOW_MS = 5 * 60 * 1000;
const LOCK_TTL_SECONDS = 25;
const DEFAULT_SELLER = 'koura';

function cleanSellerId(value) {
  const id = String(value || '')
    .trim()
    .toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{0,79}$/.test(id) ? id : '';
}

function defaultSellerId() {
  return cleanSellerId(
    mp.env('MERCADOPAGO_SELLER_ID', '')
  ) || DEFAULT_SELLER;
}

function parse(raw) {
  if (!raw) return null;
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readRecord(sellerId) {
  const id = cleanSellerId(sellerId);
  if (!id) return null;
  return parse(await redisGet(SELLER_PREFIX + id));
}

function decryptRecord(record) {
  if (!record) return null;
  const base = {
    sellerId: record.sellerId,
    mpUserId: String(record.mpUserId || ''),
    publicKey: String(record.publicKey || ''),
    scope: String(record.scope || ''),
    tokenType: String(record.tokenType || 'bearer'),
    expiresAt: String(record.expiresAt || ''),
    liveMode: record.liveMode === true,
    connectedAt: record.connectedAt || '',
    updatedAt: record.updatedAt || '',
    connectedBy: String(record.connectedBy || ''),
    needsReconnect: record.needsReconnect === true,
    lastError: String(record.lastError || ''),
    source: String(record.source || 'oauth'),
    accessToken: '',
    refreshToken: '',
  };
  try {
    base.accessToken = record.accessTokenEnc ? decrypt(record.accessTokenEnc) : '';
    base.refreshToken = record.refreshTokenEnc ? decrypt(record.refreshTokenEnc) : '';
  } catch (err) {
    base.needsReconnect = true;
    base.lastError = 'Não foi possível ler os tokens salvos. Reconecte a conta.';
    console.error('mp decrypt error', err && err.message);
  }
  return base;
}

// Token estático opcional (somente para testes/legado). OAuth é o caminho oficial;
// quando existe conexão salva, ela sempre tem prioridade sobre o token de ambiente.
function envConnection() {
  const token = String(mp.env('MERCADOPAGO_ACCESS_TOKEN', '')).trim();
  if (!token) return null;
  return {
    sellerId: 'env',
    mpUserId: String(mp.env('MERCADOPAGO_USER_ID', '')).trim(),
    publicKey: String(mp.env('MERCADOPAGO_PUBLIC_KEY', '')).trim(),
    scope: 'env',
    tokenType: 'bearer',
    expiresAt: '',
    liveMode: String(mp.env('MERCADOPAGO_LIVE_MODE', 'false')).toLowerCase() === 'true',
    connectedAt: '',
    updatedAt: '',
    connectedBy: 'env',
    needsReconnect: false,
    lastError: '',
    source: 'env',
    accessToken: token,
    refreshToken: '',
  };
}

function needsRefresh(connection) {
  if (!connection || !connection.expiresAt) return false;
  const expires = Date.parse(connection.expiresAt);
  if (!Number.isFinite(expires)) return false;
  return expires - Date.now() <= REFRESH_WINDOW_MS;
}

function publicStatus(record) {
  if (!record) {
    return {
      connected: false,
      sellerId: '',
      mpUserId: '',
      publicKey: '',
      scope: '',
      expiresAt: '',
      liveMode: false,
      connectedAt: '',
      updatedAt: '',
      connectedBy: '',
      needsReconnect: false,
      lastError: '',
    };
  }
  return {
    connected: Boolean(record.accessTokenEnc || record.source === 'env') && record.needsReconnect !== true,
    sellerId: record.sellerId || '',
    mpUserId: String(record.mpUserId || ''),
    publicKey: String(record.publicKey || ''),
    scope: String(record.scope || ''),
    expiresAt: String(record.expiresAt || ''),
    liveMode: record.liveMode === true,
    connectedAt: record.connectedAt || '',
    updatedAt: record.updatedAt || '',
    connectedBy: String(record.connectedBy || ''),
    needsReconnect: record.needsReconnect === true,
    lastError: String(record.lastError || ''),
    source: String(record.source || 'oauth'),
  };
}

async function saveConnection(sellerId, tokenData, meta = {}) {
  const id = cleanSellerId(sellerId);
  if (!id) throw new Error('Vendedor inválido.');
  if (!tokenData || !tokenData.access_token) {
    throw new Error('O Mercado Pago não retornou um access_token.');
  }

  const previous = await readRecord(id);
  const now = new Date().toISOString();
  const mpUserId = tokenData.user_id != null
    ? String(tokenData.user_id)
    : String(previous && previous.mpUserId ? previous.mpUserId : '');

  const refreshTokenEnc = tokenData.refresh_token
    ? encrypt(tokenData.refresh_token)
    : (previous && previous.refreshTokenEnc ? previous.refreshTokenEnc : '');

  const expiresIn = Number(tokenData.expires_in);
  const expiresAt = Number.isFinite(expiresIn) && expiresIn > 0
    ? new Date(Date.now() + expiresIn * 1000).toISOString()
    : String(previous && previous.expiresAt ? previous.expiresAt : '');

  const record = {
    sellerId: id,
    mpUserId,
    accessTokenEnc: encrypt(tokenData.access_token),
    refreshTokenEnc,
    publicKey: String(tokenData.public_key || (previous && previous.publicKey) || ''),
    scope: String(tokenData.scope || (previous && previous.scope) || ''),
    tokenType: String(tokenData.token_type || (previous && previous.tokenType) || 'bearer'),
    expiresAt,
    liveMode: tokenData.live_mode === true,
    connectedAt: (previous && previous.connectedAt) || now,
    updatedAt: now,
    connectedBy: String(meta.connectedBy || (previous && previous.connectedBy) || ''),
    needsReconnect: false,
    lastError: '',
    source: String(meta.source || 'oauth'),
  };

  await redisCommand(['SET', SELLER_PREFIX + id, JSON.stringify(record)]);

  // Índice reverso para localizar o vendedor pelo user_id do Mercado Pago.
  if (previous && previous.mpUserId && previous.mpUserId !== mpUserId) {
    const mapped = await redisGet(USER_INDEX_PREFIX + previous.mpUserId);
    if (mapped === id) await redisDel(USER_INDEX_PREFIX + previous.mpUserId);
  }
  if (mpUserId) {
    await redisCommand(['SET', USER_INDEX_PREFIX + mpUserId, id]);
  }

  return record;
}

async function markNeedsReconnect(sellerId, message) {
  const id = cleanSellerId(sellerId);
  if (!id) return;
  const record = await readRecord(id);
  if (!record) return;
  record.needsReconnect = true;
  record.lastError = String(message || 'Reconecte a conta do Mercado Pago.').slice(0, 300);
  record.updatedAt = new Date().toISOString();
  await redisCommand(['SET', SELLER_PREFIX + id, JSON.stringify(record)]);
}

async function acquireLock(key) {
  const nonce = crypto.randomBytes(12).toString('hex');
  const result = await redisCommand([
    'SET', key, nonce, 'NX', 'EX', String(LOCK_TTL_SECONDS),
  ]);
  return result === 'OK' ? nonce : '';
}

async function releaseLock(key, nonce) {
  if (!nonce) return;
  const script =
    "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end";
  await redisCommand(['EVAL', script, '1', key, nonce]);
}

async function refreshConnection(current) {
  const sellerId = current.sellerId;
  const lockKey = LOCK_PREFIX + sellerId;
  const nonce = await acquireLock(lockKey);
  if (!nonce) {
    // Outra requisição está renovando. Espera um instante e relê.
    await sleep(500);
    const latest = decryptRecord(await readRecord(sellerId));
    if (latest && latest.accessToken && !needsRefresh(latest) && !latest.needsReconnect) {
      return latest;
    }
    const busy = new Error('Renovação de token em andamento. Tente novamente em instantes.');
    busy.code = 'mp_refresh_busy';
    throw busy;
  }

  try {
    const latest = decryptRecord(await readRecord(sellerId));
    if (latest && latest.accessToken && !needsRefresh(latest) && !latest.needsReconnect) {
      return latest;
    }
    const refreshToken = (latest && latest.refreshToken) || current.refreshToken;
    if (!refreshToken) {
      const error = new Error('Refresh token ausente. Reconecte a conta do Mercado Pago.');
      error.code = 'reconnect_required';
      throw error;
    }
    const tokenData = await mp.refreshAccessToken(refreshToken);
    const saved = await saveConnection(sellerId, tokenData, {
      connectedBy: current.connectedBy,
    });
    return decryptRecord(saved);
  } catch (err) {
    if (
      err &&
      (err.status === 400 ||
        err.status === 401 ||
        err.code === 'invalid_grant' ||
        err.code === 'reconnect_required')
    ) {
      await markNeedsReconnect(sellerId, 'Token expirado ou revogado. Reconecte a conta do Mercado Pago.');
    }
    throw err;
  } finally {
    await releaseLock(lockKey, nonce).catch((err) => {
      console.error('mp release lock error', err && err.message);
    });
  }
}

async function getConnection(sellerId, options = {}) {
  if (!hasRedis()) throw new Error('Armazenamento (Upstash Redis) não configurado.');
  const id = cleanSellerId(sellerId);
  if (!id) throw new Error('Vendedor inválido.');

  const connection = decryptRecord(await readRecord(id)) || envConnection();
  if (!connection) return null;
  if (connection.needsReconnect || !connection.accessToken) {
    const error = new Error(connection.lastError || 'Reconecte a conta do Mercado Pago.');
    error.code = 'reconnect_required';
    throw error;
  }

  const force = options.forceRefresh === true;
  if (options.refresh !== false && (force || needsRefresh(connection))) {
    return refreshConnection(connection);
  }
  return connection;
}

async function peekConnection(sellerId) {
  const record = await readRecord(sellerId);
  if (record) return publicStatus(record);
  const fallback = envConnection();
  return fallback ? publicStatus(fallback) : null;
}

async function deleteConnection(sellerId) {
  const id = cleanSellerId(sellerId);
  if (!id) return false;
  const record = await readRecord(id);
  if (!record) return false;
  if (record.mpUserId) {
    const mapped = await redisGet(USER_INDEX_PREFIX + record.mpUserId);
    if (mapped === id) await redisDel(USER_INDEX_PREFIX + record.mpUserId);
  }
  await redisDel(SELLER_PREFIX + id);
  return true;
}

async function findSellerByMpUser(mpUserId) {
  const id = String(mpUserId || '').trim();
  if (!id) return '';
  return String((await redisGet(USER_INDEX_PREFIX + id)) || '');
}

async function listSellerIds(limit = 200) {
  const out = [];
  let cursor = '0';
  do {
    const result = await redisCommand([
      'SCAN', cursor, 'MATCH', `${SELLER_PREFIX}*`, 'COUNT', '100',
    ]);
    if (!Array.isArray(result)) break;
    cursor = String(result[0] || '0');
    const keys = Array.isArray(result[1]) ? result[1] : [];
    keys.forEach((key) => {
      const id = String(key || '').slice(SELLER_PREFIX.length);
      if (cleanSellerId(id) && !out.includes(id)) out.push(id);
    });
  } while (cursor !== '0' && out.length < limit);
  return out.slice(0, limit);
}

async function listConnections(limit = 50) {
  const ids = await listSellerIds(limit);
  const rows = [];
  for (const id of ids) {
    const record = await readRecord(id);
    if (record) rows.push(publicStatus(record));
  }
  return rows;
}

function stateKey(state) {
  return STATE_PREFIX + crypto
    .createHash('sha256')
    .update(String(state || ''), 'utf8')
    .digest('hex');
}

async function saveOAuthState(state, data, ttlSeconds = 600) {
  const key = stateKey(state);
  const payload = {
    ...data,
    createdAt: new Date().toISOString(),
  };
  await redisCommand(['SET', key, JSON.stringify(payload), 'EX', String(ttlSeconds)]);
}

// Consome o state uma única vez (previne replay do callback).
async function consumeOAuthState(state) {
  const key = stateKey(state);
  const raw = await redisGet(key);
  if (raw) await redisDel(key);
  return parse(raw);
}

module.exports = {
  SELLER_PREFIX,
  USER_INDEX_PREFIX,
  STATE_PREFIX,
  REFRESH_WINDOW_MS,
  cleanSellerId,
  defaultSellerId,
  publicStatus,
  peekConnection,
  saveConnection,
  getConnection,
  deleteConnection,
  markNeedsReconnect,
  findSellerByMpUser,
  listSellerIds,
  listConnections,
  saveOAuthState,
  consumeOAuthState,
  needsRefresh,
};
