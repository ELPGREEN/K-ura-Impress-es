// api/auth.js - Login/logout da equipe (dono via env + usuários no Redis)
const {
  getStaffSession,
  setAdminCookie,
  clearAdminCookie,
  readJsonBody,
  sendJson,
  safeEqual,
  verifyPassword,
  hashPassword,
  normalizeEmail,
  rejectCrossOrigin,
} = require('../_lib/auth');
const { rateLimit, getClientIp } = require('../_lib/redis');
const { recordAudit } = require('../_lib/audit');
const { capsFor, normalizeRole } = require('../_lib/rbac');
const { getUser, saveUser, ownerEmail } = require('../_lib/users');

// Hash descartável para igualar o custo quando o e-mail não existe.
const DUMMY_HASH = hashPassword('koura-dummy-password');

function ownerEmailSafe() {
  return normalizeEmail(process.env.ADMIN_EMAIL || 'adm@koura.com');
}

module.exports = async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const staff = await getStaffSession(req);
      if (!staff) return sendJson(res, 200, { authenticated: false });
      return sendJson(res, 200, {
        authenticated: true,
        role: staff.role,
        email: staff.email,
        name: staff.name || '',
        owner: Boolean(staff.owner),
        capabilities: capsFor(staff.role),
      });
    }

    if (req.method === 'DELETE') {
      if (rejectCrossOrigin(req, res)) return;
      const staff = await getStaffSession(req);
      clearAdminCookie(res);
      if (staff) {
        await recordAudit(req, {
          actor: 'staff',
          actorEmail: staff.email,
          role: normalizeRole(staff.role),
          action: 'admin.logout',
          entity: 'admin',
          entityId: staff.email,
          summary: 'Sessão encerrada.',
        });
      }
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'POST') {
      if (rejectCrossOrigin(req, res)) return;
      const body = await readJsonBody(req);
      const action = body.action || 'login';

      if (action === 'logout') {
        const staff = await getStaffSession(req);
        clearAdminCookie(res);
        if (staff) {
          await recordAudit(req, {
            actor: 'staff',
            actorEmail: staff.email,
            role: normalizeRole(staff.role),
            action: 'admin.logout',
            entity: 'admin',
            entityId: staff.email,
            summary: 'Sessão encerrada.',
          });
        }
        return sendJson(res, 200, { ok: true });
      }

      // login
      const ip = getClientIp(req);
      const email = normalizeEmail(body.email) || ownerEmailSafe();
      const password = String(body.password || '');

      const rlIp = await rateLimit(`admin-login:${ip}`, 10, 60 * 15); // 10 tentativas / 15 min
      const rlEmail = email
        ? await rateLimit(`admin-login-email:${email}`, 8, 60 * 15)
        : { ok: true };
      if (!rlIp.ok || !rlEmail.ok) {
        res.setHeader('Retry-After', String(rlIp.reset || rlEmail.reset || 900));
        return sendJson(res, 429, { error: 'Muitas tentativas. Aguarde alguns minutos.' });
      }

      const adminPassword = process.env.ADMIN_PASSWORD;
      const isOwner = email === ownerEmailSafe();
      let staff = null;

      if (isOwner) {
        if (!adminPassword) {
          return sendJson(res, 500, { error: 'ADMIN_PASSWORD não configurado no servidor.' });
        }
        if (password && safeEqual(password, adminPassword)) {
          staff = { email, name: 'Administrador', role: 'admin', owner: true, sessionVersion: 0 };
        }
      } else {
        const user = await getUser(email);
        const stored = user && user.passwordHash ? user.passwordHash : DUMMY_HASH;
        const ok = password ? verifyPassword(password, stored) : false;
        if (user && ok && user.active !== false) {
          staff = user;
        }
      }

      if (!staff) {
        await recordAudit(req, {
          actor: 'anonymous',
          actorEmail: email,
          role: 'anonymous',
          action: 'admin.login.failed',
          entity: 'admin',
          entityId: 'admin',
          summary: 'Falha de login administrativo.',
          meta: { emailInformado: email || '' },
        });
        return sendJson(res, 401, { error: 'E-mail ou senha incorretos.' });
      }

      const role = normalizeRole(staff.role);
      setAdminCookie(res, {
        sub: staff.email,
        role,
        v: Number(staff.sessionVersion || 0),
      });

      if (!staff.owner) {
        await saveUser({ ...staff, lastLoginAt: new Date().toISOString() });
      }

      await recordAudit(req, {
        actor: 'staff',
        actorEmail: staff.email,
        role,
        action: 'admin.login',
        entity: 'admin',
        entityId: staff.email,
        summary: `Login administrativo (${role}).`,
        meta: { role },
      });

      return sendJson(res, 200, {
        ok: true,
        role,
        email: staff.email,
        name: staff.name || '',
        owner: Boolean(staff.owner),
        capabilities: capsFor(role),
      });
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (err) {
    console.error('api/auth error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
