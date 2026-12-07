// api/audit.js - leitura do trilho de auditoria (somente admin)
const { getAdminSession, sendJson } = require('./_lib/auth');
const { hasRedis } = require('./_lib/redis');
const { listAudit, toCsv } = require('./_lib/audit');

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return sendJson(res, 405, { error: 'Método não permitido.' });
    }
    if (!getAdminSession(req)) {
      return sendJson(res, 401, { error: 'Acesso restrito ao administrador.' });
    }

    const query = req.query || {};
    const limitRaw = Number(query.limit);
    const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(2000, limitRaw)) : 200;
    const action = String(query.action || '').slice(0, 80);
    const entity = String(query.entity || '').slice(0, 40);
    const q = String(query.q || '').slice(0, 120);

    const data = await listAudit({ limit, action, entity, q });

    if (String(query.format || '').toLowerCase() === 'csv') {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="koura-auditoria-${new Date().toISOString().slice(0, 10)}.csv"`);
      res.setHeader('Cache-Control', 'no-store');
      res.end(toCsv(data.entries));
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    return sendJson(res, 200, {
      ok: true,
      entries: data.entries,
      total: data.total,
      returned: data.entries.length,
    });
  } catch (err) {
    console.error('api/audit error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
