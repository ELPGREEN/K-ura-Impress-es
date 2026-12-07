// api/print-prices.js — tabela de preços da calculadora
const { readJsonBody, sendJson, rejectCrossOrigin } = require('./_lib/auth');
const { hasRedis } = require('./_lib/redis');
const { authorize } = require('./_lib/rbac');
const { recordAudit, pick } = require('./_lib/audit');
const { getPrices, savePrices, resetPrices, normalize } = require('./_lib/print-prices');

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });

    if (req.method === 'GET') {
      const data = await getPrices();
      res.setHeader('Cache-Control', 'no-store');
      return sendJson(res, 200, { ok: true, prices: data.prices, custom: data.custom });
    }

    if (rejectCrossOrigin(req, res)) return;
    const staff = await authorize(req, res, 'finance:write');
    if (!staff) return;

    if (req.method === 'PUT' || req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const before = await getPrices();
      const prices = await savePrices(body.prices || body);
      await recordAudit(req, {
        actor: 'staff',
        actorEmail: staff.email,
        action: 'print.prices.update',
        entity: 'settings',
        entityId: 'print-prices',
        summary: 'Tabela de preços da calculadora atualizada.',
        before: before.prices,
        after: pick(prices, ['paper', 'sidesDouble', 'finish', 'quantity', 'minimum']),
      });
      return sendJson(res, 200, { ok: true, prices, custom: true });
    }

    if (req.method === 'DELETE') {
      const before = await getPrices();
      await resetPrices();
      await recordAudit(req, {
        actor: 'staff',
        actorEmail: staff.email,
        action: 'print.prices.reset',
        entity: 'settings',
        entityId: 'print-prices',
        summary: 'Tabela de preços restaurada ao padrão.',
        before: before.prices,
        after: normalize({}),
      });
      return sendJson(res, 200, { ok: true, reset: true, prices: normalize({}) });
    }

    res.setHeader('Allow', 'GET, PUT, PATCH, DELETE');
    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (err) {
    console.error('api/print-prices error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
