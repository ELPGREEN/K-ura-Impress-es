// api/_lib/mercadolivre.js
// Credencial de *leitura* do Mercado Livre (importador de anúncios).
// Totalmente separada da conexão OAuth de pagamentos do Mercado Pago
// (`koura:mp:seller:*`). Nenhum segredo é enviado ao navegador.
const { redisGet, redisCommand, redisDel } = require('./redis');
const mlStore = require('./ml-store');
const crypto = require('crypto');

const TOKEN_KEY = 'koura:ml:app_token';
const SAFETY_MS = 5 * 60 * 1000; // margem de segurança de 5 minutos

function apiBase() {
  return String(process.env.MERCADOLIVRE_API_BASE || 'https://api.mercadolibre.com').replace(/\/+$/, '');
}

function manualToken() {
  return String(process.env.MERCADOLIVRE_ACCESS_TOKEN || '').trim();
}

function clientCredentials() {
  const id = String(process.env.MERCADOLIVRE_CLIENT_ID || '').trim();
  const secret = String(process.env.MERCADOLIVRE_CLIENT_SECRET || '').trim();
  return id && secret ? { id, secret } : null;
}

function configured() {
  return Boolean(manualToken() || clientCredentials());
}

function sameAsPaymentApp(clientId) {
  const mpId = String(process.env.MERCADOPAGO_CLIENT_ID || '').trim();
  return Boolean(mpId && clientId && mpId === clientId);
}

function parseCache(raw) {
  if (!raw) return null;
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!data || !data.accessToken) return null;
    return {
      accessToken: String(data.accessToken),
      expiresAt: Number(data.expiresAt) || 0,
      obtainedAt: data.obtainedAt || null,
      source: data.source || 'client_credentials',
      credentialFingerprint: data.credentialFingerprint || '',
    };
  } catch {
    return null;
  }
}

async function requestAppToken(creds) {
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: creds.id,
    client_secret: creds.secret,
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(`${apiBase()}/oauth/token`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) {
      const err = new Error(
        res.status === 400
          ? 'O Mercado Livre recusou as credenciais do aplicativo. Confira MERCADOLIVRE_CLIENT_ID e MERCADOLIVRE_CLIENT_SECRET.'
          : 'Não foi possível autenticar no Mercado Livre agora. Tente novamente em instantes.'
      );
      err.status = res.status || 502;
      throw err;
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

async function saveToken(data, creds) {
  const expiresIn = Math.max(30, Number(data.expires_in) || 3600);
  const safety = Math.min(SAFETY_MS, Math.max(30 * 1000, (expiresIn * 1000) / 4));
  const ttl = Math.max(30, Math.floor(expiresIn - safety / 1000));
  const record = {
    accessToken: String(data.access_token),
    tokenType: String(data.token_type || 'Bearer'),
    expiresAt: Date.now() + expiresIn * 1000,
    obtainedAt: new Date().toISOString(),
    source: 'client_credentials',
    // Identifica de qual app veio o token. Se as credenciais mudarem na Vercel,
    // o cache antigo é ignorado em vez de continuar usando um token bloqueado.
    credentialFingerprint: credentialFingerprint(creds.id),
  };
  // TTL no Redis é a segurança extra: mesmo sem a checagem em memória o token
  // expira sozinho. A margem de 5 min evita usar um token quase vencido.
  await redisCommand(['SET', TOKEN_KEY, JSON.stringify(record), 'EX', String(ttl)]);
  return record;
}

function credentialFingerprint(clientId) {
  return crypto.createHash('sha256').update(String(clientId || '')).digest('hex').slice(0, 16);
}

async function getAccessToken() {
  // 1) Conexão OAuth da conta do Mercado Livre (fluxo principal do importador).
  const oauth = await mlStore.ensureAccessToken();
  if (oauth && oauth.token) {
    return { token: oauth.token, source: 'oauth', expiresAt: oauth.expiresAt };
  }

  // 2) Token manual opcional (curta duração).
  const manual = manualToken();
  if (manual) {
    return { token: manual, source: 'env', expiresAt: 0 };
  }

  // 3) Credenciais de aplicativo (fallback; pode não ter permissão de itens).
  const creds = clientCredentials();
  if (!creds) {
    const err = new Error(
      'Importação do Mercado Livre não configurada. Conecte a conta em Admin → Catálogo → Mercado Livre (ou, opcionalmente, defina MERCADOLIVRE_ACCESS_TOKEN).'
    );
    err.status = 401;
    throw err;
  }

  if (sameAsPaymentApp(creds.id)) {
    const err = new Error(
      'As credenciais MERCADOLIVRE_CLIENT_ID/SECRET estão iguais às do Mercado Pago. O importador precisa de uma aplicação do Mercado Livre separada — o app de pagamentos não tem permissão para ler anúncios.'
    );
    err.status = 409;
    throw err;
  }

  const fingerprint = credentialFingerprint(creds.id);
  const cached = parseCache(await redisGet(TOKEN_KEY));
  if (
    cached &&
    cached.credentialFingerprint === fingerprint &&
    cached.expiresAt > Date.now() + SAFETY_MS
  ) {
    return { token: cached.accessToken, source: 'cache', expiresAt: cached.expiresAt };
  }

  const data = await requestAppToken(creds);
  const saved = await saveToken(data, creds);
  return { token: saved.accessToken, source: 'client_credentials', expiresAt: saved.expiresAt };
}

async function invalidateToken() {
  try {
    await redisDel(TOKEN_KEY);
  } catch {
    /* cache é opcional; a próxima chamada tenta de novo */
  }
}

async function refreshOAuthToken() {
  return mlStore.ensureAccessToken({ forceRefresh: true });
}

async function status() {
  const manual = Boolean(manualToken());
  const creds = Boolean(clientCredentials());
  let cached = null;
  try {
    cached = parseCache(await redisGet(TOKEN_KEY));
  } catch {
    cached = null;
  }
  let oauth = null;
  try {
    oauth = await mlStore.status();
  } catch {
    oauth = null;
  }
  return {
    configured: manual || creds || Boolean(oauth && oauth.connected),
    mode: manual ? 'env_token' : creds ? 'client_credentials' : (oauth && oauth.connected ? 'oauth' : 'none'),
    cached: Boolean(cached && cached.expiresAt > Date.now() + SAFETY_MS),
    expiresAt: cached ? new Date(cached.expiresAt).toISOString() : null,
    oauth,
  };
}

module.exports = {
  apiBase,
  configured,
  getAccessToken,
  invalidateToken,
  refreshOAuthToken,
  status,
  TOKEN_KEY,
};
