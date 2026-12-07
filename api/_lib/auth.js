// api/_lib/auth.js
const crypto = require('crypto');
const { redisGet } = require('./redis');

const ADMIN_COOKIE = 'koura_admin_session';
const CUSTOMER_COOKIE = 'koura_customer_session';
const ADMIN_TTL = 60 * 60 * 12; // 12h
const CUSTOMER_TTL = 60 * 60 * 24 * 30; // 30 dias

function getSecret() {
  const explicit = process.env.AUTH_SECRET;
  if (explicit && explicit.length >= 16) return explicit;
  const adminPwd = process.env.ADMIN_PASSWORD;
  if (adminPwd) {
    return crypto.createHash('sha256').update(String(adminPwd)).digest('hex');
  }
  return null;
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function signSession(payload, ttlSeconds) {
  const secret = getSecret();
  if (!secret) throw new Error('AUTH_SECRET/ADMIN_PASSWORD não configurado.');
  const body = { ...payload, exp: Date.now() + ttlSeconds * 1000 };
  const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySession(token) {
  const secret = getSecret();
  if (!secret || !token || typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  if (dot === -1) return null;
  const encoded = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  if (!safeEqual(sig, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) return;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  });
  return out;
}

function serializeCookie(name, value, options = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${options.path || '/'}`);
  if (options.httpOnly !== false) parts.push('HttpOnly');
  parts.push(`SameSite=${options.sameSite || 'Lax'}`);
  const isProd = process.env.VERCEL_ENV === 'production' || process.env.NODE_ENV === 'production';
  if (options.secure !== false && isProd) parts.push('Secure');
  if (typeof options.maxAge === 'number') parts.push(`Max-Age=${options.maxAge}`);
  if (options.expires) parts.push(`Expires=${options.expires.toUTCString()}`);
  return parts.join('; ');
}

function clearCookie(name) {
  return serializeCookie(name, '', { maxAge: 0, expires: new Date(0) });
}

function getSession(req, cookieName) {
  const cookies = parseCookies(req);
  const token = cookies[cookieName];
  return verifySession(token);
}

function getAdminSession(req) {
  return getSession(req, ADMIN_COOKIE);
}

// Sessão da equipe validada contra o cadastro no Redis.
// Inativação, troca de papel ou de senha (sessionVersion) revogam o cookie.
async function getStaffSession(req) {
  const session = getSession(req, ADMIN_COOKIE);
  if (!session) return null;
  const ownerEmail = normalizeEmail(process.env.ADMIN_EMAIL || 'adm@koura.com');
  const sub = normalizeEmail(session.sub);

  // Compatibilidade com cookies antigos (sub "admin") e dono via env.
  if (session.role === 'admin' && (sub === ownerEmail || sub === 'admin')) {
    return { email: ownerEmail, role: 'admin', name: 'Administrador', owner: true };
  }
  if (!sub) return null;

  try {
    const raw = await redisGet(`koura:admin:user:${sub}`);
    if (!raw) return null;
    const user = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!user || user.active === false) return null;
    if (Number(session.v || 0) !== Number(user.sessionVersion || 0)) return null;
    if (String(session.role || '') !== String(user.role || '')) return null;
    return { email: sub, role: user.role, name: user.name || '', owner: false };
  } catch {
    // Fail-closed: sem conseguir validar o cadastro, não autoriza.
    return null;
  }
}

function getCustomerSession(req) {
  return getSession(req, CUSTOMER_COOKIE);
}

// Sessão do cliente validada contra a versão gravada no cadastro.
// Trocar a senha / "sair de todos" incrementa sessionVersion e invalida cookies antigos.
async function getCustomerSessionVerified(req) {
  const session = getSession(req, CUSTOMER_COOKIE);
  if (!session || !session.email) return null;
  try {
    const raw = await redisGet(`koura:customer:${session.email}`);
    if (!raw) return null;
    const customer = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const current = Number(customer.sessionVersion || 0);
    if (Number(session.v || 0) !== current) return null;
    return session;
  } catch {
    // Em falha transitória do Redis, mantém a sessão (disponibilidade).
    return session;
  }
}

function setAdminCookie(res, payload) {
  const token = signSession({ ...payload }, ADMIN_TTL);
  res.setHeader('Set-Cookie', serializeCookie(ADMIN_COOKIE, token, { maxAge: ADMIN_TTL }));
  return token;
}

function setCustomerCookie(res, payload) {
  const token = signSession({ ...payload, role: 'customer' }, CUSTOMER_TTL);
  res.setHeader('Set-Cookie', serializeCookie(CUSTOMER_COOKIE, token, { maxAge: CUSTOMER_TTL }));
  return token;
}

function clearAdminCookie(res) {
  res.setHeader('Set-Cookie', clearCookie(ADMIN_COOKIE));
}

function clearCustomerCookie(res) {
  res.setHeader('Set-Cookie', clearCookie(CUSTOMER_COOKIE));
}

// Senhas de clientes (scrypt)
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || typeof stored !== 'string') return false;
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = parts[1];
  const expected = parts[2];
  const actual = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return safeEqual(actual, expected);
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || ''));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1_000_000) {
        reject(new Error('Corpo da requisição muito grande.'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new Error('JSON inválido.'));
      }
    });
    req.on('error', reject);
  });
}

function isSameOrigin(req) {
  const origin = req.headers && req.headers.origin;
  if (!origin) return true; // curl / server-to-server
  const host = req.headers.host;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function rejectCrossOrigin(req, res) {
  if (isSameOrigin(req)) return false;
  sendJson(res, 403, { error: 'Origem da requisição não permitida.' });
  return true;
}

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

module.exports = {
  ADMIN_COOKIE,
  CUSTOMER_COOKIE,
  ADMIN_TTL,
  CUSTOMER_TTL,
  getSecret,
  signSession,
  verifySession,
  parseCookies,
  serializeCookie,
  clearCookie,
  getSession,
  getAdminSession,
  getStaffSession,
  getCustomerSession,
  getCustomerSessionVerified,
  setAdminCookie,
  setCustomerCookie,
  clearAdminCookie,
  clearCustomerCookie,
  hashPassword,
  verifyPassword,
  normalizeEmail,
  isValidEmail,
  readJsonBody,
  sendJson,
  safeEqual,
  isSameOrigin,
  rejectCrossOrigin,
};
