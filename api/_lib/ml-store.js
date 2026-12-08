// api/_lib/ml-store.js
// Conexão OAuth do Mercado Livre para o importador de anúncios.
// Totalmente separada da conexão de pagamentos do Mercado Pago.
// Tokens ficam criptografados no Redis e o refresh token é de uso único.
const crypto = require('crypto');
const { redisCommand, redisGet, redisDel, hasRedis } = require('./redis');
const { encrypt, decrypt } = require('./token-crypto');

const CONNECTION_PREFIX = 'koura:ml:connection:';
const STATE_PREFIX = 'koura:ml:oauth:state:';
const LOCK_PREFIX = 'koura:ml:lock:';
const TOKEN_CACHE_KEY = 'koura:ml:app_token';

const REFRESH_WINDOW_MS = 5 * 60 * 1000;
const LOCK_TTL_SECONDS = 25;
const DEFAULT_ACCOUNT = 'koura';
const DEFAULT_REDIRECT_URI = 'https://kouradigital.com/api/mercadolivre/oauth/callback';
const DEFAULT_AUTH_BASE = 'https://auth.mercadolivre.com.br/authorization';
const DEFAULT_API_BASE = 'https://api.mercadolibre.com';

function accountId() {
  const raw = String(process.env.MERCADOLIVRE_ACCOUNT_ID || '').trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{0,79}$/.test(raw) ? raw : DEFAULT_ACCOUNT;
}

function clientId() {
  return String(process.env.MERCADOLIVRE_CLIENT_ID || '').trim();
}

function clientSecret() {
  return String(process.env.MERCADOLIVRE_CLIENT_SECRET || '').trim();
}

function redirectUri() {
  return String(process.env.MERCADOLIVRE_REDIRECT_URI || DEFAULT_REDIRECT_URI).trim();
}

function apiBase() {
  return String(process.env.MERCADOLIVRE_API_BASE || DEFAULT_API_BASE).replace(/\/+$/, '');
}

function authBase() {
  return String(process.env.MERCADOLIVRE_AUTH_BASE || DEFAULT_AUTH_BASE).trim();
}

function configured() {
  return Boolean(clientId() && clientSecret());
}

function sameAsPaymentApp(id) {
  const mpId = String(process.env.MERCADOPAGO_CLIENT_ID || '').trim();
  return Boolean(mpId && id && mpId === id);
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

async function readRecord() {
  if (!hasRedis()) return null;
  return parse(await redisGet(CONNECTION_PREFIX + accountId()));
}

function decryptRecord(record) {
  if (!record) return null;
  const base = {
    accountId: record.accountId || accountId(),
    mlUserId: String(record.mlUserId || ''),
    nickname: String(record.nickname || ''),
    email: String(record.email || ''),
    scope: String(record.scope || ''),
    tokenType: String(record.tokenType || 'bearer'),
    expiresAt: String(record.expiresAt || ''),
    connectedAt: record.connectedAt || '',
    updatedAt: record.updatedAt || '',
    connectedBy: String(record.connectedBy || ''),
    needsReconnect: record.needsReconnect === true,
    lastError: String(record.lastError || ''),
    accessToken: '',
    refreshToken: '',
  };
  try {
    base.accessToken = record.accessTokenEnc ? decrypt(record.accessTokenEnc) : '';
    base.refreshToken = record.refreshTokenEnc ? decrypt(record.refreshTokenEnc) : '';
  } catch (err) {
    base.needsReconnect = true;
    base.lastError = 'Não foi possível ler os tokens salvos. Reconecte a conta do Mercado Livre.';
    console.error('ml decrypt error', err && err.message);
  }
  return base;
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
      configured: configured(),
      accountId: accountId(),
      mlUserId: '',
      nickname: '',
      email: '',
      scope: '',
      expiresAt: '',
      connectedAt: '',
      updatedAt: '',
      connectedBy: '',
      needsReconnect: false,
      lastError: '',
      redirectUri: redirectUri(),
    };
  }
  return {
    connected: Boolean(record.accessTokenEnc && record.needsReconnect !== true) || record.source === 'env',
    configured: configured(),
    accountId: record.accountId || accountId(),
    mlUserId: String(record.mlUserId || ''),
    nickname: String(record.nickname || ''),
    email: String(record.email || ''),
    scope: String(record.scope || ''),
    expiresAt: String(record.expiresAt || ''),
    connectedAt: record.connectedAt || '',
    updatedAt: record.updatedAt || '',
    connectedBy: String(record.connectedBy || ''),
    needsReconnect: record.needsReconnect === true,
    lastError: String(record.lastError || ''),
    redirectUri: redirectUri(),
  };
}

async function tokenRequest(params) {
  if (!configured()) {
    const error = new Error('MERCADOLIVRE_CLIENT_ID/SECRET não configurados na Vercel.');
    error.status = 401;
    error.code = 'ml_not_configured';
    throw error;
  }
  if (sameAsPaymentApp(clientId())) {
    const error = new Error(
      'As credenciais MERCADOLIVRE_* estão iguais às do Mercado Pago. O Mercado Livre exige uma aplicação separada.'
    );
    error.status = 409;
    error.code = 'ml_same_as_mp';
    throw error;
  }
  const body = new URLSearchParams({
    client_id: clientId(),
    client_secret: clientSecret(),
    ...params,
  }).toString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${apiBase()}/oauth/token`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) {
      const error = new Error(data.message || 'Não foi possível autenticar no Mercado Livre.');
      error.status = res.status || 502;
      error.code = data.error || 'ml_token_error';
      throw error;
    }
    return data;
  } catch (err) {
    if (err && err.name === 'AbortError') {
      const timeout = new Error('Tempo esgotado ao autenticar no Mercado Livre.');
      timeout.status = 504;
      throw timeout;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function exchangeCode(code) {
  if (!code) throw new Error('Código de autorização ausente.');
  return tokenRequest({
    grant_type: 'authorization_code',
    code: String(code),
    redirect_uri: redirectUri(),
  });
}

async function refreshAccessToken(refreshToken) {
  if (!refreshToken) {
    const error = new Error('Refresh token ausente. Reconecte a conta do Mercado Livre.');
    error.code = 'reconnect_required';
    throw error;
  }
  return tokenRequest({
    grant_type: 'refresh_token',
    refresh_token: String(refreshToken),
  });
}

async function fetchUser(accessToken) {
  if (!accessToken) return null;
  try {
    const res = await fetch(`${apiBase()}/users/me`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch {
    return null;
  }
}

async function saveConnection(tokenData, meta = {}) {
  if (!tokenData || !tokenData.access_token) {
    throw new Error('O Mercado Livre não retornou um access_token.');
  }
  const previous = await readRecord();
  const now = new Date().toISOString();
  const expiresIn = Math.max(60, Number(tokenData.expires_in) || 21600);
  const record = {
    accountId: accountId(),
    mlUserId: String(tokenData.user_id || (previous && previous.mlUserId) || ''),
    nickname: String(meta.nickname || (previous && previous.nickname) || ''),
    email: String(meta.email || (previous && previous.email) || ''),
    scope: String(tokenData.scope || (previous && previous.scope) || ''),
    tokenType: String(tokenData.token_type || 'bearer'),
    expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
    accessTokenEnc: encrypt(tokenData.access_token),
    refreshTokenEnc: tokenData.refresh_token
      ? encrypt(tokenData.refresh_token)
      : (previous && previous.refreshTokenEnc ? previous.refreshTokenEnc : ''),
    connectedAt: (previous && previous.connectedAt) || now,
    updatedAt: now,
    connectedBy: String(meta.connectedBy || (previous && previous.connectedBy) || ''),
    needsReconnect: false,
    lastError: '',
  };
  await redisCommand(['SET', CONNECTION_PREFIX + accountId(), JSON.stringify(record)]);
  return record;
}

async function markNeedsReconnect(message) {
  const record = await readRecord();
  if (!record) return;
  record.needsReconnect = true;
  record.lastError = String(message || 'Reconecte a conta do Mercado Livre.').slice(0, 300);
  record.updatedAt = new Date().toISOString();
  await redisCommand(['SET', CONNECTION_PREFIX + accountId(), JSON.stringify(record)]);
}

async function acquireLock(key) {
  const nonce = crypto.randomBytes(12).toString('hex');
  const result = await redisCommand(['SET', key, nonce, 'NX', 'EX', String(LOCK_TTL_SECONDS)]);
  return result === 'OK' ? nonce : '';
}

async function releaseLock(key, nonce) {
  if (!nonce) return;
  const script =
    "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end";
  await redisCommand(['EVAL', script, '1', key, nonce]);
}

async function refreshConnection(current) {
  const lockKey = LOCK_PREFIX + 'refresh:' + accountId();
  const nonce = await acquireLock(lockKey);
  if (!nonce) {
    await sleep(500);
    const latest = decryptRecord(await readRecord());
    if (latest && latest.accessToken && !needsRefresh(latest) && !latest.needsReconnect) {
      return latest;
    }
    const busy = new Error('Renovação do token do Mercado Livre em andamento. Tente novamente em instantes.');
    busy.code = 'ml_refresh_busy';
    throw busy;
  }
  try {
    const latest = decryptRecord(await readRecord());
    if (latest && latest.accessToken && !needsRefresh(latest) && !latest.needsReconnect) {
      return latest;
    }
    const refreshToken = (latest && latest.refreshToken) || (current && current.refreshToken);
    const tokenData = await refreshAccessToken(refreshToken);
    const user = await fetchUser(tokenData.access_token);
    const saved = await saveConnection(tokenData, {
      connectedBy: (latest && latest.connectedBy) || (current && current.connectedBy) || '',
      nickname: user && (user.nickname || user.first_name || ''),
      email: user && (user.email || ''),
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
      await markNeedsReconnect('Token do Mercado Livre expirado ou revogado. Reconecte a conta.');
    }
    throw err;
  } finally {
    await releaseLock(lockKey, nonce).catch((releaseErr) => {
      console.error('ml release lock error', releaseErr && releaseErr.message);
    });
  }
}

// Retorna { token, expiresAt } da conexão OAuth, renovando se necessário.
// Retorna null quando não existe conexão. Lança erro quando a conexão existe
// mas precisa ser refeita pelo administrador.
async function ensureAccessToken(options = {}) {
  const connection = decryptRecord(await readRecord());
  if (!connection) return null;
  if (connection.needsReconnect || !connection.accessToken) {
    const error = new Error(
      connection.lastError || 'Reconecte a conta do Mercado Livre em Admin → Catálogo.'
    );
    error.code = 'ml_reconnect_required';
    error.status = 401;
    throw error;
  }
  const force = options.forceRefresh === true;
  if (options.refresh !== false && (force || needsRefresh(connection))) {
    const refreshed = await refreshConnection(connection);
    return { token: refreshed.accessToken, expiresAt: refreshed.expiresAt, connection: refreshed };
  }
  return { token: connection.accessToken, expiresAt: connection.expiresAt, connection };
}

async function deleteConnection() {
  if (!hasRedis()) return false;
  const had = Boolean(await redisGet(CONNECTION_PREFIX + accountId()));
  await redisDel(CONNECTION_PREFIX + accountId());
  await redisDel(TOKEN_CACHE_KEY).catch(() => {});
  return had;
}

async function saveOAuthState(state, data, ttlSeconds = 600) {
  if (!/^[a-f0-9]{16,80}$/i.test(String(state || ''))) {
    throw new Error('State OAuth inválido.');
  }
  await redisCommand([
    'SET',
    STATE_PREFIX + state,
    JSON.stringify({ ...data, at: new Date().toISOString() }),
    'EX',
    String(ttlSeconds),
  ]);
}

async function consumeOAuthState(state) {
  const key = STATE_PREFIX + String(state || '');
  const raw = await redisGet(key);
  if (!raw) return null;
  await redisDel(key);
  return parse(raw);
}

function buildAuthUrl(state) {
  if (!configured()) {
    const error = new Error('Configure MERCADOLIVRE_CLIENT_ID e MERCADOLIVRE_CLIENT_SECRET na Vercel.');
    error.status = 409;
    error.code = 'ml_not_configured';
    throw error;
  }
  if (sameAsPaymentApp(clientId())) {
    const error = new Error(
      'As credenciais MERCADOLIVRE_* estão iguais às do Mercado Pago. Cadastre uma aplicação do Mercado Livre separada.'
    );
    error.status = 409;
    error.code = 'ml_same_as_mp';
    throw error;
  }
  const url = new URL(authBase());
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', clientId());
  url.searchParams.set('redirect_uri', redirectUri());
  url.searchParams.set('state', state);
  return url.toString();
}

async function status() {
  const record = await readRecord();
  return publicStatus(record);
}

module.exports = {
  accountId,
  clientId,
  clientSecret,
  redirectUri,
  apiBase,
  authBase,
  configured,
  status,
  publicStatus,
  ensureAccessToken,
  exchangeCode,
  refreshAccessToken,
  fetchUser,
  saveConnection,
  deleteConnection,
  saveOAuthState,
  consumeOAuthState,
  buildAuthUrl,
  markNeedsReconnect,
  TOKEN_CACHE_KEY,
};
