// api/users.js — gestão de usuários internos (somente Administrador)
const {
  readJsonBody,
  sendJson,
  rejectCrossOrigin,
  normalizeEmail,
  isValidEmail,
  hashPassword,
} = require('../_lib/auth');
const { hasRedis } = require('../_lib/redis');
const { authorize, ROLES } = require('../_lib/rbac');
const {
  listUsers,
  getUser,
  saveUser,
  deleteUser,
  publicUser,
  makeUser,
  validateNewUser,
  ownerEmail,
} = require('../_lib/users');
const { recordAudit } = require('../_lib/audit');

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });

    const staff = await authorize(req, res, 'users');
    if (!staff) return;

    if (req.method === 'GET') {
      const users = await listUsers();
      res.setHeader('Cache-Control', 'no-store');
      return sendJson(res, 200, { ok: true, users: users.map(publicUser), me: staff.email });
    }

    if (rejectCrossOrigin(req, res)) return;

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const email = normalizeEmail(body.email);
      const error = validateNewUser({ email, name: body.name, role: body.role, password: body.password });
      if (error) return sendJson(res, 400, { error });
      if (email === ownerEmail()) return sendJson(res, 409, { error: 'E-mail reservado ao administrador principal.' });

      const existing = await getUser(email);
      if (existing) return sendJson(res, 409, { error: 'Já existe um usuário com este e-mail.' });

      const user = makeUser({
        email,
        name: body.name,
        role: body.role,
        password: body.password,
        createdBy: staff.email,
      });
      await saveUser(user);
      await recordAudit(req, {
        actor: 'staff',
        actorEmail: staff.email,
        action: 'user.create',
        entity: 'user',
        entityId: email,
        summary: `Usuário criado: ${user.name} (${user.role}).`,
        after: { email, name: user.name, role: user.role, active: true },
      });
      return sendJson(res, 201, { ok: true, user: publicUser(user) });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const email = normalizeEmail(body.email);
      if (!isValidEmail(email)) return sendJson(res, 400, { error: 'E-mail inválido.' });
      if (email === ownerEmail()) return sendJson(res, 400, { error: 'O administrador principal é gerenciado pelo ambiente.' });

      const user = await getUser(email);
      if (!user) return sendJson(res, 404, { error: 'Usuário não encontrado.' });

      const before = publicUser(user);
      const patch = { ...user };
      let sessionChanged = false;
      let passwordChanged = false;

      if (body.name !== undefined) {
        const name = String(body.name || '').trim().slice(0, 120);
        if (name.length < 2) return sendJson(res, 400, { error: 'Informe o nome do usuário.' });
        patch.name = name;
      }
      if (body.role !== undefined) {
        const role = String(body.role || '').toLowerCase();
        if (!ROLES.includes(role)) return sendJson(res, 400, { error: 'Papel inválido.' });
        if (role !== patch.role) {
          patch.role = role;
          sessionChanged = true;
        }
      }
      if (body.active !== undefined) {
        const active = body.active !== false;
        if (!active && email === staff.email) {
          return sendJson(res, 409, { error: 'Você não pode desativar o próprio acesso.' });
        }
        if (active !== patch.active) {
          patch.active = active;
          sessionChanged = true;
        }
      }
      if (body.password !== undefined && body.password !== '') {
        if (String(body.password).length < 8) {
          return sendJson(res, 400, { error: 'A senha deve ter ao menos 8 caracteres.' });
        }
        patch.passwordHash = hashPassword(body.password);
        patch.sessionVersion = Number(patch.sessionVersion || 0) + 1;
        passwordChanged = true;
      }

      patch.updatedAt = new Date().toISOString();
      await saveUser(patch);

      // Se o próprio usuário mudou papel/senha, reemite o cookie para não cair.
      if ((sessionChanged || passwordChanged) && email === normalizeEmail(staff.email) && patch.active !== false) {
        const { setAdminCookie } = require('../_lib/auth');
        setAdminCookie(res, {
          sub: patch.email,
          role: patch.role,
          v: Number(patch.sessionVersion || 0),
        });
      }

      await recordAudit(req, {
        actor: 'staff',
        actorEmail: staff.email,
        action: 'user.update',
        entity: 'user',
        entityId: email,
        summary: `Usuário atualizado: ${patch.name} (${patch.role}${patch.active === false ? ', inativo' : ''}).`,
        before,
        after: publicUser(patch),
      });
      return sendJson(res, 200, { ok: true, user: publicUser(patch) });
    }

    if (req.method === 'DELETE') {
      const email = normalizeEmail((req.query && req.query.email) || '');
      if (!isValidEmail(email)) return sendJson(res, 400, { error: 'E-mail inválido.' });
      if (email === ownerEmail()) return sendJson(res, 400, { error: 'O administrador principal não pode ser excluído.' });
      if (email === normalizeEmail(staff.email)) return sendJson(res, 409, { error: 'Você não pode excluir o próprio acesso.' });

      const user = await getUser(email);
      if (!user) return sendJson(res, 404, { error: 'Usuário não encontrado.' });
      await deleteUser(email);
      await recordAudit(req, {
        actor: 'staff',
        actorEmail: staff.email,
        action: 'user.delete',
        entity: 'user',
        entityId: email,
        summary: `Usuário excluído: ${user.name || email}.`,
        before: publicUser(user),
      });
      return sendJson(res, 200, { ok: true });
    }

    res.setHeader('Allow', 'GET, POST, PATCH, DELETE');
    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (err) {
    console.error('api/users error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
