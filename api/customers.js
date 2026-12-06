// api/customers.js - Ficha do cliente (admin)
const { getAdminSession, sendJson, normalizeEmail, isValidEmail, readJsonBody, rejectCrossOrigin } = require('./_lib/auth');
const { redisGet, redisSet, redisDel, redisCommand, hasRedis } = require('./_lib/redis');

function cleanStr(v, max) { return String(v || '').trim().slice(0, max); }

function publicCustomer(c) {
  return {
    email: c.email,
    name: c.name || '',
    whatsapp: c.whatsapp || '',
    notes: c.notes || '',
    profile: c.profile || {},
    createdAt: c.createdAt || null,
    updatedAt: c.updatedAt || null,
  };
}

function cleanProfile(p) {
  const src = p && typeof p === 'object' ? p : {};
  return {
    city: cleanStr(src.city, 80),
    objective: cleanStr(src.objective, 300),
    summary: cleanStr(src.summary, 1200),
    experience: cleanStr(src.experience, 3000),
    education: cleanStr(src.education, 1200),
    skills: cleanStr(src.skills, 600),
  };
}

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) {
      return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });
    }
    const admin = getAdminSession(req);
    if (!admin) return sendJson(res, 401, { error: 'Acesso restrito ao administrador.' });

    if (req.method === 'PATCH') {
      if (rejectCrossOrigin(req, res)) return;
      const body = await readJsonBody(req);
      const email = normalizeEmail(body.email);
      if (!isValidEmail(email)) return sendJson(res, 400, { error: 'E-mail inválido.' });

      const raw = await redisGet(`koura:customer:${email}`);
      let customer = null;
      if (raw) {
        try { customer = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { customer = null; }
      }
      const now = new Date().toISOString();
      if (!customer) {
        customer = { email, name: '', whatsapp: '', notes: '', profile: {}, createdAt: now, updatedAt: now, sessionVersion: 0 };
      }
      if (body.name !== undefined) customer.name = cleanStr(body.name, 120);
      if (body.whatsapp !== undefined) customer.whatsapp = String(body.whatsapp || '').replace(/\D/g, '').slice(0, 20);
      if (body.notes !== undefined) customer.notes = cleanStr(body.notes, 1000);
      if (body.profile !== undefined) customer.profile = cleanProfile(body.profile);
      customer.updatedAt = now;
      await redisSet(`koura:customer:${email}`, JSON.stringify(customer));
      return sendJson(res, 200, { ok: true, customer: publicCustomer(customer) });
    }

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
      res.setHeader('Allow', 'GET, PATCH, DELETE');
      return sendJson(res, 405, { error: 'Método não permitido.' });
    }

    const email = normalizeEmail(req.query && req.query.email);

    if (!email) {
      // Lista para o seletor do gerador (somente admin)
      let cursor = '0';
      const keys = [];
      do {
        const page = await redisCommand(['SCAN', cursor, 'MATCH', 'koura:customer:*', 'COUNT', '200']);
        cursor = String(page[0]);
        (page[1] || []).forEach((k) => keys.push(k));
      } while (cursor !== '0' && keys.length < 500);

      const customers = [];
      for (let i = 0; i < keys.length; i += 100) {
        const chunk = keys.slice(i, i + 100);
        const values = await redisCommand(['MGET', ...chunk]);
        (values || []).forEach((raw) => {
          if (!raw) return;
          try {
            const c = typeof raw === 'string' ? JSON.parse(raw) : raw;
            if (c && c.email) customers.push(publicCustomer(c));
          } catch { /* ignore */ }
        });
      }
      customers.sort((a, b) => String(a.name || a.email).localeCompare(String(b.name || b.email), 'pt-BR'));
      return sendJson(res, 200, { ok: true, customers });
    }

    const raw = await redisGet(`koura:customer:${email}`);
    if (!raw) return sendJson(res, 404, { error: 'Cliente não encontrado.' });

    let customer;
    try {
      customer = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch {
      return sendJson(res, 500, { error: 'Registro de cliente inválido.' });
    }

    return sendJson(res, 200, { ok: true, customer: publicCustomer(customer) });
  } catch (err) {
    console.error('api/customers error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
