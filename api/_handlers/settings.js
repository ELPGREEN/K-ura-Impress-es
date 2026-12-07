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
    if (typeof body.livrariaEnabled !== 'boolean') {
      return sendJson(res, 400, { error: 'Informe livrariaEnabled como true ou false.' });
    }

    const before = await readSettings();
    const settings = { ...before, livrariaEnabled: body.livrariaEnabled };
    await redisSet(KEY, JSON.stringify(settings));
    await recordAudit(req, {
      actor: 'staff',
      actorEmail: staff.email,
      action: 'store.settings.update',
      entity: 'settings',
      entityId: 'store',
      summary: settings.livrariaEnabled ? 'Livraria ativada na loja.' : 'Livraria ocultada da loja.',
      before,
      after: settings,
    });

    return sendJson(res, 200, { ok: true, settings });
  } catch (err) {
    console.error('api/settings error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
