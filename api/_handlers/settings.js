// api/settings.js — configurações públicas da loja (ativar/desativar seções)
const {
  getStaffSession,
  readJsonBody,
  sendJson,
  rejectCrossOrigin,
} = require('../_lib/auth');
const { hasRedis, redisGet, redisSet } = require('../_lib/redis');
const { recordAudit } = require('../_lib/audit');
const { hasCap } = require('../_lib/rbac');

const KEY = 'koura:store:settings:v1';
const DEFAULTS = { livrariaEnabled: false };

async function readSettings() {
  const raw = await redisGet(KEY);
  if (!raw) return { ...DEFAULTS };
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return { ...DEFAULTS, ...(data && typeof data === 'object' ? data : {}) };
  } catch {
    return { ...DEFAULTS };
  }
}

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });

    if (req.method === 'GET') {
      const settings = await readSettings();
      res.setHeader('Cache-Control', 'no-store');
      return sendJson(res, 200, { ok: true, settings });
    }

    if (req.method !== 'PUT' && req.method !== 'PATCH') {
      res.setHeader('Allow', 'GET, PUT, PATCH');
      return sendJson(res, 405, { error: 'Método não permitido.' });
    }
    if (rejectCrossOrigin(req, res)) return;

    const staff = await getStaffSession(req);
    if (!staff) return sendJson(res, 401, { error: 'Acesso restrito à equipe.' });
    if (!hasCap(staff, '*')) return sendJson(res, 403, { error: 'Somente o administrador pode alterar a loja.' });

    const body = await readJsonBody(req);
    const before = await readSettings();
    const settings = { ...before };
    let changed = false;

    if (typeof body.livrariaEnabled === 'boolean') {
      settings.livrariaEnabled = body.livrariaEnabled;
      changed = true;
    }

    for (const key of ['livrariaHiddenCategories', 'livrariaFeaturedCategories']) {
      if (body[key] === undefined) continue;
      if (!Array.isArray(body[key])) {
        return sendJson(res, 400, { error: `${key} deve ser uma lista de categorias.` });
      }
      settings[key] = [...new Set(
        body[key]
          .map((value) => String(value || '').trim())
          .filter((value) => value && value.length <= 40)
      )].slice(0, 50);
      changed = true;
    }

    if (!changed) {
      return sendJson(res, 400, { error: 'Informe livrariaEnabled ou as categorias da livraria.' });
    }

    await redisSet(KEY, JSON.stringify(settings));
    const summary = typeof body.livrariaEnabled === 'boolean'
      ? (settings.livrariaEnabled ? 'Livraria ativada na loja.' : 'Livraria ocultada da loja.')
      : 'Categorias da livraria atualizadas.';
    await recordAudit(req, {
      actor: 'staff',
      actorEmail: staff.email,
      action: 'store.settings.update',
      entity: 'settings',
      entityId: 'store',
      summary,
      before,
      after: settings,
    });

    return sendJson(res, 200, { ok: true, settings });
  } catch (err) {
    console.error('api/settings error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
