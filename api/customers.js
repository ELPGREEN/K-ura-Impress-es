// api/customers.js - Ficha do cliente (admin)
const { getAdminSession, sendJson, normalizeEmail } = require('./_lib/auth');
const { redisGet, hasRedis } = require('./_lib/redis');

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) {
      return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });
    }
    const admin = getAdminSession(req);
    if (!admin) return sendJson(res, 401, { error: 'Acesso restrito ao administrador.' });

    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return sendJson(res, 405, { error: 'Método não permitido.' });
    }

    const email = normalizeEmail(req.query && req.query.email);
    if (!email) return sendJson(res, 400, { error: 'E-mail obrigatório.' });

    const raw = await redisGet(`koura:customer:${email}`);
    if (!raw) return sendJson(res, 404, { error: 'Cliente não encontrado.' });

    let customer;
    try {
      customer = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch {
      return sendJson(res, 500, { error: 'Registro de cliente inválido.' });
    }

    return sendJson(res, 200, {
      ok: true,
      customer: {
        email: customer.email,
        name: customer.name || '',
        whatsapp: customer.whatsapp || '',
        notes: customer.notes || '',
        createdAt: customer.createdAt || null,
        updatedAt: customer.updatedAt || null,
      },
    });
  } catch (err) {
    console.error('api/customers error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
