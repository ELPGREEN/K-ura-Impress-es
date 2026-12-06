// api/_lib/auth.js
const crypto = require('crypto');

const COOKIE_NAME = 'koura_admin_session';
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 horas

function getAuthSecret() {
  const adminPwd = process.env.ADMIN_PASSWORD;
  if (!adminPwd) {
    return null;
  }
  return (
    process.env.AUTH_SECRET ||
    crypto.createHash('sha256').update(adminPwd).digest('hex')
  );
}

function safeEqualText(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function signSessionToken(payload) {
  const secret = getAuthSecret();
  if (!secret) {
    throw new Error('Autenticação administrativa não configurada.');
  }
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

function verifySessionToken(token) {
  const secret = getAuthSecret();
  if (!secret || !token || typeof token !== 'string' || !token.includes('.')) {
    return null;
  }
  const [encodedPayload, signature] = token.split('.');
  if (!encodedPayload || !signature) {
    return null;
  }
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  if (!safeEqualText(signature, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    if (!parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > -1) {
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      if (key) {
        try {
          cookies[key] = decodeURIComponent(val);
        } catch {
          cookies[key] = val;
        }
      }
    }
  });
  return cookies;
}

function getAuthenticatedSession(req) {
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  return verifySessionToken(token);
}

function buildSessionCookie(token, maxAgeSeconds = SESSION_TTL_SECONDS) {
  const isProd = process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`
  ];
  if (isProd) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

module.exports = {
  SESSION_TTL_SECONDS,
  safeEqualText,
  signSessionToken,
  getAuthenticatedSession,
  buildSessionCookie
};
