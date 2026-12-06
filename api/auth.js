// api/auth.js - Login/logout do administrador
const {
  getAdminSession,
  setAdminCookie,
  clearAdminCookie,
  readJsonBody,
  sendJson,
  safeEqual,
  rejectCrossOrigin,
} = require('./_lib/auth');
const { rateLimit, getClientIp } = require('./_lib/redis');

module.exports = async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const session = getAdminSession(req);
      if (!session) return sendJson(res, 200, { authenticated: false });
      return sendJson(res, 200, { authenticated: true, role: 'admin' });
    }

    if (req.method === 'DELETE') {
    if (rejectCrossOrigin(req, res)) return;
      clearAdminCookie(res);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'POST') {
    if (rejectCrossOrigin(req, res)) return;
      const body = await readJsonBody(req);
      const action = body.action || 'login';

      if (action === 'logout') {
        clearAdminCookie(res);
        return sendJson(res, 200, { ok: true });
      }

      // login
      const ip = getClientIp(req);
      const rl = await rateLimit(`admin-login:${ip}`, 10, 60 * 15); // 10 tentativas / 15 min
      if (!rl.ok) {
        res.setHeader('Retry-After', String(rl.reset || 900));
        return sendJson(res, 429, { error: 'Muitas tentativas. Aguarde alguns minutos.' });
      }

      const adminPassword = process.env.ADMIN_PASSWORD;
      if (!adminPassword) {
        return sendJson(res, 500, { error: 'ADMIN_PASSWORD não configurado no servidor.' });
      }

      const password = String(body.password || '');
      if (!password || !safeEqual(password, adminPassword)) {
        return sendJson(res, 401, { error: 'Senha incorreta.' });
      }

      setAdminCookie(res, { sub: 'admin' });
      return sendJson(res, 200, { ok: true, role: 'admin' });
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (err) {
    console.error('api/auth error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
