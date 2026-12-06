// api/customers.js - Ficha do cliente (admin)
const { getAdminSession, sendJson, normalizeEmail, rejectCrossOrigin } = require('./_lib/auth');
const { redisGet, redisSet, redisDel, hasRedis } = require('./_lib/redis');

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) {
      return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });
    }
    const admin = getAdminSession(req);
    if (!admin) return sendJson(res, 401, { error: 'Acesso restrito ao administrador.' });

    if (req.method === 'DELETE') {
      if (rejectCrossOrigin(req, res)) return;
      const email = normalizeEmail(req.query && req.query.email);
      if (!email) return sendJson(res, 400, { error: 'E-mail obrigatório.' });

      const rawDel = await redisGet(`koura:customer:${email}`);
      if (!rawDel) return sendJson(res, 404, { error: 'Cliente não encontrado.' });

      let customer = {};
      try { customer = typeof rawDel === 'string' ? JSON.parse(rawDel) : rawDel; } catch { customer = {}; }
      const phone = String(customer.whatsapp || '').replace(/\D/g, '').replace(/^55/, '');

      await redisDel(`koura:customer:${email}`);

      if (req.query.anonymize === '1') {
        const ordersRaw = await redisGet('koura:orders:v2');
        if (ordersRaw) {
          let orders = [];
          try { orders = typeof ordersRaw === 'string' ? JSON.parse(ordersRaw) : ordersRaw; } catch { orders = []; }
          if (Array.isArray(orders)) {
            let changed = false;
            orders = orders.map((o) => {
              const oEmail = normalizeEmail(o.email);
              const oPhone = String(o.whatsapp || '').replace(/\D/g, '').replace(/^55/, '');
              if (oEmail === email || (phone && oPhone === phone)) {
                changed = true;
                return { ...o, customerName: 'Cliente removido', email: '', whatsapp: '', notes: '', adminNote: '' };
              }
              return o;
            });
            if (changed) await redisSet('koura:orders:v2', JSON.stringify(orders));
          }
        }
      }

      return sendJson(res, 200, { ok: true });
    }

    if (req.method !== 'GET') {
      if (rejectCrossOrigin(req, res)) return;
      res.setHeader('Allow', 'GET, DELETE');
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
