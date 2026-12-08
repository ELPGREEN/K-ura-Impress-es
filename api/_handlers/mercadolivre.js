// api/_handlers/mercadolivre.js
// OAuth do Mercado Livre exclusivo para o importador de anúncios.
// Separado de /api/mercadopago (pagamentos).
const crypto = require('crypto');
const { getStaffSession, sendJson, rejectCrossOrigin } = require('../_lib/auth');
const { hasCap } = require('../_lib/rbac');
const { recordAudit } = require('../_lib/audit');
const mlStore = require('../_lib/ml-store');

function redirect(res, location) {
  res.statusCode = 302;
  res.setHeader('Location', location);
  res.end();
}

function adminError(reason) {
  return `/admin?ml=error&reason=${encodeURIComponent(reason)}`;
}

function actionOf(req) {
  const direct = req.query && req.query.action;
  if (direct) return String(direct).toLowerCase().replace(/^\/+|\/+$/g, '');
  try {
    const pathname = new URL(req.url || '', 'http://localhost').pathname;
    return pathname
      .replace(/^\/api\/mercadolivre\/?/i, '')
      .replace(/\/+$/, '')
      .toLowerCase();
  } catch {
    return '';
  }
}

function safeReason(err) {
  if (!err) return 'unknown';
  if (err.code === 'ml_not_configured') return 'not_configured';
  if (err.code === 'ml_same_as_mp') return 'same_as_mp';
  if (err.code === 'ml_reconnect_required') return 'reconnect';
  if (err.status === 401 || err.status === 403) return 'permission';
  return 'token';
}

async function handleCallback(req, res) {
  const staff = await getStaffSession(req);
  if (!staff || !hasCap(staff, 'catalog:write')) {
    return redirect(res, adminError('session'));
  }

  const state = String((req.query && req.query.state) || '');
  const code = String((req.query && req.query.code) || '');
  const oauthError = String((req.query && req.query.error) || '');

  const savedState = await mlStore.consumeOAuthState(state);
  if (!savedState) return redirect(res, adminError('state'));
  if (savedState.email && savedState.email !== staff.email) return redirect(res, adminError('state'));
  if (oauthError) return redirect(res, adminError('denied'));
  if (!code) return redirect(res, adminError('code'));

  try {
    const tokenData = await mlStore.exchangeCode(code);
    const user = await mlStore.fetchUser(tokenData.access_token);
    await mlStore.saveConnection(tokenData, {
      connectedBy: staff.email,
      nickname: user && (user.nickname || user.first_name || ''),
      email: user && (user.email || ''),
    });
    await recordAudit(req, {
      actor: 'staff',
      actorEmail: staff.email,
      role: staff.role,
      action: 'ml.oauth_connect',
      entity: 'integration',
      entityId: 'mercadolivre',
      summary: `Conta do Mercado Livre conectada${user && user.nickname ? `: ${user.nickname}` : ''}.`,
      after: {
        mlUserId: tokenData.user_id || '',
        nickname: (user && user.nickname) || '',
      },
    });
    return redirect(res, '/admin?ml=connected');
  } catch (err) {
    console.error('ml oauth callback error', err && err.code, err && err.message);
    return redirect(res, adminError(safeReason(err)));
  }
}

module.exports = async function handler(req, res) {
  try {
    const action = actionOf(req);

    if (req.method === 'GET' && action === 'oauth/callback') {
      return handleCallback(req, res);
    }

    if (req.method === 'GET' && (action === '' || action === 'status')) {
      const staff = await getStaffSession(req);
      if (!staff) return sendJson(res, 401, { error: 'Acesso restrito à equipe.' });
      if (!hasCap(staff, 'catalog:read')) {
        return sendJson(res, 403, { error: 'Seu perfil não tem acesso ao catálogo.' });
      }
      const connection = await mlStore.status();
      return sendJson(res, 200, { ok: true, connection });
    }

    if (req.method === 'GET' && action === 'oauth/start') {
      const staff = await getStaffSession(req);
      if (!staff) return sendJson(res, 401, { error: 'Acesso restrito à equipe.' });
      if (!hasCap(staff, 'catalog:write')) {
        return sendJson(res, 403, { error: 'Seu perfil não pode conectar o Mercado Livre.' });
      }
      if (!mlStore.configured()) {
        return sendJson(res, 409, {
          error: 'Configure MERCADOLIVRE_CLIENT_ID e MERCADOLIVRE_CLIENT_SECRET na Vercel com as credenciais da aplicação do Mercado Livre.',
          code: 'ml_not_configured',
        });
      }
      const state = crypto.randomBytes(24).toString('hex');
      await mlStore.saveOAuthState(state, { email: staff.email, role: staff.role }, 600);
      try {
        const url = mlStore.buildAuthUrl(state);
        return sendJson(res, 200, { ok: true, url });
      } catch (err) {
        return sendJson(res, err.status || 409, { error: err.message, code: err.code || '' });
      }
    }

    if (req.method === 'POST' && action === 'disconnect') {
      if (rejectCrossOrigin(req, res)) return;
      const staff = await getStaffSession(req);
      if (!staff) return sendJson(res, 401, { error: 'Acesso restrito à equipe.' });
      if (!hasCap(staff, 'catalog:write')) {
        return sendJson(res, 403, { error: 'Seu perfil não pode desconectar o Mercado Livre.' });
      }
      await mlStore.deleteConnection();
      await recordAudit(req, {
        actor: 'staff',
        actorEmail: staff.email,
        role: staff.role,
        action: 'ml.oauth_disconnect',
        entity: 'integration',
        entityId: 'mercadolivre',
        summary: 'Conta do Mercado Livre desconectada.',
      });
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'POST' && action === 'refresh') {
      if (rejectCrossOrigin(req, res)) return;
      const staff = await getStaffSession(req);
      if (!staff) return sendJson(res, 401, { error: 'Acesso restrito à equipe.' });
      if (!hasCap(staff, 'catalog:write')) {
        return sendJson(res, 403, { error: 'Seu perfil não pode renovar a conexão do Mercado Livre.' });
      }
      try {
        const token = await mlStore.ensureAccessToken({ forceRefresh: true });
        if (!token) {
          return sendJson(res, 409, { error: 'Nenhuma conta do Mercado Livre conectada.', code: 'ml_not_connected' });
        }
        await recordAudit(req, {
          actor: 'staff',
          actorEmail: staff.email,
          role: staff.role,
          action: 'ml.oauth_refresh',
          entity: 'integration',
          entityId: 'mercadolivre',
          summary: 'Token da conta do Mercado Livre renovado.',
        });
        const connection = await mlStore.status();
        return sendJson(res, 200, { ok: true, connection });
      } catch (err) {
        return sendJson(res, err.status || 409, { error: err.message, code: err.code || '' });
      }
    }

    return sendJson(res, 404, { error: 'Rota do Mercado Livre não encontrada.' });
  } catch (err) {
    console.error('api/mercadolivre error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
