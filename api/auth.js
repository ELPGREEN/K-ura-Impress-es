// api/auth.js
const {
  SESSION_TTL_SECONDS,
  safeEqualText,
  signSessionToken,
  getAuthenticatedSession,
  buildSessionCookie
} = require('./_lib/auth');

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === 'object') {
      resolve(req.body);
      return;
    }
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 16384) {
        reject(new Error('Payload muito grande'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('JSON inválido'));
      }
    });
    req.on('error', reject);
  });
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    const session = getAuthenticatedSession(req);
    if (!session) {
      res.status(401).json({ authenticated: false });
      return;
    }
    res.status(200).json({
      authenticated: true,
      user: session.sub,
      expiresAt: session.exp
    });
    return;
  }

  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', buildSessionCookie('', 0));
    res.status(200).json({ authenticated: false });
    return;
  }

  if (req.method === 'POST') {
    const configuredPassword = process.env.ADMIN_PASSWORD;
    if (!configuredPassword) {
      res.status(503).json({
        error: 'Variável de ambiente ADMIN_PASSWORD não configurada no servidor.'
      });
      return;
    }

    try {
      const body = await readJsonBody(req);
      const password = String(body.password || '');

      if (!password || !safeEqualText(password, configuredPassword)) {
        res.status(401).json({ error: 'Senha administrativa inválida.' });
        return;
      }

      const exp = Date.now() + SESSION_TTL_SECONDS * 1000;
      const token = signSessionToken({ sub: 'koura-admin', exp });
      res.setHeader('Set-Cookie', buildSessionCookie(token, SESSION_TTL_SECONDS));
      res.status(200).json({ authenticated: true, expiresAt: exp });
      return;
    } catch (error) {
      res.status(400).json({ error: error.message || 'Requisição inválida.' });
      return;
    }
  }

  res.status(405).json({ error: 'Método não permitido.' });
};
