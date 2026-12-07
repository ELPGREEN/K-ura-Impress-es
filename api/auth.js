// api/auth.js - Login/logout do administrador
const {
  getAdminSession,
  setAdminCookie,
  clearAdminCookie,
  readJsonBody,
  sendJson,
  safeEqual,
  normalizeEmail,
  rejectCrossOrigin,
} = require('./_lib/auth');
const { rateLimit, getClientIp } = require('./_lib/redis');
const { recordAudit } = require('./_lib/audit');

module.exports = async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const session = getAdminSession(req);
      if (!session) return sendJson(res, 200, { authenticated: false });
      return sendJson(res, 200, {
        authenticated: true,
        role: 'admin',
        email: normalizeEmail(process.env.ADMIN_EMAIL || 'adm@koura.com'),
      });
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
      const adminEmail = normalizeEmail(process.env.ADMIN_EMAIL || 'adm@koura.com');
      const email = normalizeEmail(body.email);
      // E-mail é opcional para compatibilidade, mas quando enviado precisa bater.
      if (email && email !== adminEmail) {
        return sendJson(res, 401, { error: 'E-mail ou senha incorretos.' });
      }
      if (!password || !safeEqual(password, adminPassword)) {
        await recordAudit(req, {
          actor: 'anonymous',
          actorEmail: email,
          action: 'admin.login.failed',
          entity: 'admin',
          entityId: 'admin',
          summary: 'Falha de login administrativo.',
          meta: { emailInformado: email || '' },
        });
        return sendJson(res, 401, { error: 'E-mail ou senha incorretos.' });
      }

      setAdminCookie(res, { sub: 'admin' });
      await recordAudit(req, {
        actor: 'admin',
        actorEmail: adminEmail,
        action: 'admin.login',
        entity: 'admin',
        entityId: 'admin',
        summary: 'Login administrativo realizado.',
      });
      return sendJson(res, 200, { ok: true, role: 'admin', email: adminEmail });
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (err) {
    console.error('api/auth error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
