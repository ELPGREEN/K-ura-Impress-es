// api/_lib/mercadopago.js
// Cliente mínimo da API do Mercado Pago + helpers OAuth/Marketplace.
// Não guarda estado: tokens são persistidos por api/_lib/mp-store.js.
const crypto = require('crypto');

const DEFAULT_API_BASE = 'https://api.mercadopago.com';
const DEFAULT_AUTH_BASE = 'https://auth.mercadopago.com.br';
const DEFAULT_SITE = 'https://kouradigital.com';
const DEFAULT_SCOPES = 'offline_access read write';

// Nomes oficiais (MERCADOPAGO_*) com aliases legados (MP_*).
const ENV_ALIASES = {
  MERCADOPAGO_CLIENT_ID: ['MP_CLIENT_ID'],
  MERCADOPAGO_CLIENT_SECRET: ['MP_CLIENT_SECRET'],
  MERCADOPAGO_REDIRECT_URI: ['MP_REDIRECT_URI'],
  MERCADOPAGO_WEBHOOK_SECRET: ['MP_WEBHOOK_SECRET'],
  MERCADOPAGO_WEBHOOK_URL: ['MP_WEBHOOK_URL'],
  MERCADOPAGO_SITE_URL: ['MP_SITE_URL'],
  MERCADOPAGO_SELLER_ID: ['MP_DEFAULT_SELLER_ID'],
  MERCADOPAGO_ACCESS_TOKEN: ['MP_ACCESS_TOKEN'],
  MERCADOPAGO_PUBLIC_KEY: ['MP_PUBLIC_KEY'],
  MERCADOPAGO_USER_ID: ['MP_USER_ID'],
  MERCADOPAGO_LIVE_MODE: ['MP_LIVE_MODE'],
  MERCADOPAGO_ALLOW_TEST_CHECKOUT: ['MP_ALLOW_TEST_CHECKOUT'],
  MERCADOPAGO_TOKEN_ENCRYPTION_KEY: ['MP_TOKEN_ENCRYPTION_KEY'],
  MERCADOPAGO_USE_PKCE: ['MP_USE_PKCE'],
  MERCADOPAGO_PLATFORM_FEE_PERCENTAGE: ['PLATFORM_FEE_PERCENTAGE'],
};

function env(name, fallback = '') {
  const names = [name, ...(ENV_ALIASES[name] || [])];
  for (const key of names) {
    const value = process.env[key];
    if (value != null && value !== '') return String(value);
  }
  return fallback;
}

function allowTestCheckout() {
  const value = env('MERCADOPAGO_ALLOW_TEST_CHECKOUT', 'false').toLowerCase();
  return value === '1' || value === 'true' || value === 'yes';
}

function apiBase() {
  return env('MP_API_BASE', DEFAULT_API_BASE).replace(/\/+$/, '');
}

function authBase() {
  return env('MP_AUTH_BASE', DEFAULT_AUTH_BASE).replace(/\/+$/, '');
}

function siteUrl() {
  return env('MERCADOPAGO_SITE_URL', DEFAULT_SITE).replace(/\/+$/, '');
}

function redirectUri() {
  return env('MERCADOPAGO_REDIRECT_URI', `${siteUrl()}/api/mercadopago/oauth/callback`);
}

function webhookUrl() {
  return env('MERCADOPAGO_WEBHOOK_URL', `${siteUrl()}/api/mercadopago/webhook`);
}

function clientId() {
  return env('MERCADOPAGO_CLIENT_ID');
}

function clientSecret() {
  return env('MERCADOPAGO_CLIENT_SECRET');
}

// OAuth exige app configurado + uma chave para criptografar os tokens.
function isOAuthConfigured() {
  const tokenCrypto = require('./token-crypto');
  return Boolean(clientId() && clientSecret() && redirectUri() && tokenCrypto.isConfigured());
}

function isWebhookConfigured() {
  return Boolean(env('MERCADOPAGO_WEBHOOK_SECRET'));
}

function platformFeePercentage() {
  const raw = Number(env('MERCADOPAGO_PLATFORM_FEE_PERCENTAGE', '0').replace(',', '.'));
  if (!Number.isFinite(raw)) return 0;
  return Math.min(100, Math.max(0, Math.round(raw * 100) / 100));
}

function round2(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

// Comissão da plataforma em reais. Retorna 0 quando não há comissão.
function platformFee(total) {
  const percentage = platformFeePercentage();
  const amount = round2(round2(total) * (percentage / 100));
  return { percentage, amount: percentage > 0 ? amount : 0 };
}

function buildPkce() {
  const verifier = crypto.randomBytes(48).toString('base64url');
  const challenge = crypto
    .createHash('sha256')
    .update(verifier)
    .digest('base64url');
  return { verifier, challenge };
}

function usePkce() {
  const value = env('MERCADOPAGO_USE_PKCE', 'false').toLowerCase();
  return value === '1' || value === 'true' || value === 'yes';
}

function buildAuthorizationUrl({ state, codeChallenge = '' }) {
  if (!clientId()) throw new Error('MP_CLIENT_ID não configurado.');
  const params = new URLSearchParams();
  params.set('client_id', clientId());
  params.set('response_type', 'code');
  params.set('platform_id', env('MP_PLATFORM_ID', 'mp'));
  params.set('state', state);
  params.set('redirect_uri', redirectUri());
  params.set('scope', env('MP_SCOPES', DEFAULT_SCOPES));
  if (codeChallenge) {
    params.set('code_challenge', codeChallenge);
    params.set('code_challenge_method', 'S256');
  }
  return `${authBase()}/authorization?${params.toString()}`;
}

async function mpFetch(path, options = {}) {
  const {
    method = 'GET',
    token = '',
    body = null,
    query = null,
    headers = {},
    form = false,
    timeoutMs = Number(env('MP_HTTP_TIMEOUT_MS', '15000')) || 15000,
  } = options;

  const url = new URL(/^https?:\/\//i.test(path) ? path : `${apiBase()}${path}`);
  if (query && typeof query === 'object') {
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value));
      }
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  let raw = '';
  try {
    response = await fetch(url, {
      method,
      headers: {
        Accept: 'application/json',
        'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body == null
        ? undefined
        : (form ? new URLSearchParams(body).toString() : JSON.stringify(body)),
      signal: controller.signal,
    });
    raw = await response.text();
  } catch (err) {
    if (err && err.name === 'AbortError') {
      const timeout = new Error('Tempo esgotado ao falar com o Mercado Pago.');
      timeout.code = 'mp_timeout';
      throw timeout;
    }
    const network = new Error('Falha de conexão com o Mercado Pago.');
    network.code = 'mp_network';
    network.cause = err;
    throw network;
  } finally {
    clearTimeout(timer);
  }

  let data = {};
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      data = { message: raw.slice(0, 500) };
    }
  }

  if (!response.ok) {
    const detail = data && (data.message || data.error || data.status);
    const error = new Error(detail || `Mercado Pago respondeu ${response.status}.`);
    error.status = response.status;
    error.code = (data && (data.error || data.status)) || 'mp_error';
    error.details = data;
    throw error;
  }
  return data;
}

// O endpoint de token do Mercado Pago aceita JSON na documentação, mas algumas
// configurações/apps respondem invalid_client/invalid_request. Tentamos JSON,
// form-urlencoded e, por fim, form-urlencoded com HTTP Basic.
async function tokenRequest(body) {
  // O endpoint histórico do Mercado Pago espera form-urlencoded; o JSON fica
  // como fallback para compatibilidade com a documentação mais recente.
  try {
    return await mpFetch('/oauth/token', { method: 'POST', body, form: true });
  } catch (err1) {
    if (!err1 || ![400, 401, 415].includes(err1.status)) throw err1;
    try {
      return await mpFetch('/oauth/token', { method: 'POST', body });
    } catch (err2) {
      if (err2 && err2.code === 'invalid_client') {
        const basic = Buffer.from(`${clientId()}:${clientSecret()}`, 'utf8').toString('base64');
        return mpFetch('/oauth/token', {
          method: 'POST',
          body,
          form: true,
          headers: { Authorization: `Basic ${basic}` },
        });
      }
      throw err2;
    }
  }
}

async function exchangeAuthorizationCode({ code, codeVerifier = '' }) {
  if (!code) throw new Error('Código de autorização ausente.');
  const body = {
    client_id: clientId(),
    client_secret: clientSecret(),
    grant_type: 'authorization_code',
    code: String(code),
    redirect_uri: redirectUri(),
  };
  if (codeVerifier) body.code_verifier = codeVerifier;
  return tokenRequest(body);
}

async function refreshAccessToken(refreshToken) {
  if (!refreshToken) {
    const error = new Error('Refresh token ausente. Reconecte a conta do Mercado Pago.');
    error.code = 'reconnect_required';
    throw error;
  }
  return tokenRequest({
    client_id: clientId(),
    client_secret: clientSecret(),
    grant_type: 'refresh_token',
    refresh_token: String(refreshToken),
  });
}

// Diagnóstico administrativo: valida client_id/client_secret sem devolver o token.
async function checkClientCredentials() {
  const data = await mpFetch('/oauth/token', {
    method: 'POST',
    body: {
      client_id: clientId(),
      client_secret: clientSecret(),
      grant_type: 'client_credentials',
    },
  });
  return {
    userId: data && data.user_id != null ? String(data.user_id) : '',
    expiresIn: Number(data && data.expires_in) || null,
  };
}

async function createPreference(token, preference, idempotencyKey = '') {
  if (!token) throw new Error('Access token do vendedor ausente.');
  const headers = idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : {};
  return mpFetch('/checkout/preferences', {
    method: 'POST',
    token,
    body: preference,
    headers,
  });
}

async function createPayment(token, payment, idempotencyKey = '') {
  if (!token) throw new Error('Access token do vendedor ausente.');
  const headers = idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : {};
  return mpFetch('/v1/payments', {
    method: 'POST',
    token,
    body: payment,
    headers,
  });
}

async function getPayment(token, paymentId) {
  if (!token || !paymentId) throw new Error('Token ou pagamento ausente.');
  return mpFetch(`/v1/payments/${encodeURIComponent(String(paymentId))}`, {
    token,
  });
}

async function getMerchantOrder(token, orderId) {
  if (!token || !orderId) throw new Error('Token ou pedido ausente.');
  return mpFetch(`/merchant_orders/${encodeURIComponent(String(orderId))}`, {
    token,
  });
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ''), 'utf8');
  const right = Buffer.from(String(b || ''), 'utf8');
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

// Valida o header x-signature dos webhooks oficiais do Mercado Pago.
// Manifest: id:<data.id>;request-id:<x-request-id>;ts:<ts>;
function validateWebhookSignature(req, dataId) {
  const secret = env('MERCADOPAGO_WEBHOOK_SECRET');
  if (!secret) return { ok: false, reason: 'not_configured' };

  const signatureHeader = String((req.headers && req.headers['x-signature']) || '');
  const parts = {};
  signatureHeader.split(',').forEach((piece) => {
    const idx = piece.indexOf('=');
    if (idx === -1) return;
    const key = piece.slice(0, idx).trim();
    const value = piece.slice(idx + 1).trim();
    if (key) parts[key] = value;
  });
  const ts = parts.ts || '';
  const v1 = parts.v1 || '';
  if (!ts || !v1) return { ok: false, reason: 'missing_signature' };

  const requestId = String((req.headers && req.headers['x-request-id']) || '');
  const manifest = `id:${String(dataId || '').toLowerCase()};request-id:${requestId};ts:${ts};`;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(manifest)
    .digest('hex');
  if (!safeEqual(expected, v1)) return { ok: false, reason: 'invalid_signature' };
  return { ok: true, reason: '' };
}

module.exports = {
  apiBase,
  authBase,
  siteUrl,
  redirectUri,
  webhookUrl,
  clientId,
  clientSecret,
  isOAuthConfigured,
  isWebhookConfigured,
  platformFeePercentage,
  env,
  allowTestCheckout,
  platformFee,
  round2,
  usePkce,
  buildPkce,
  buildAuthorizationUrl,
  exchangeAuthorizationCode,
  refreshAccessToken,
  checkClientCredentials,
  createPreference,
  createPayment,
  getPayment,
  getMerchantOrder,
  validateWebhookSignature,
};
