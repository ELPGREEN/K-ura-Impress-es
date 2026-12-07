// api/customers.js - Cadastros + pedidos (visão unificada para o admin)
const { getAdminSession, sendJson, normalizeEmail, isValidEmail, readJsonBody, rejectCrossOrigin } = require('./_lib/auth');
const { redisGet, redisSet, redisUnlink, redisCommand, hasRedis } = require('./_lib/redis');
const { listOrders, saveOrder } = require('./_lib/orders-store');
const { recordAudit, pick } = require('./_lib/audit');

const MAX_CUSTOMERS = 5000;
const MGET_CHUNK = 100;

function cleanStr(v, max) { return String(v || '').trim().slice(0, max); }

function digits(v) { return String(v || '').replace(/\D/g, ''); }

function customerAuditSnapshot(customer) {
  return pick(customer, ['email', 'name', 'whatsapp', 'notes', 'updatedAt']);
}

function adminActorEmail() {
  return normalizeEmail(process.env.ADMIN_EMAIL || 'adm@koura.com');
}

// Telefone canônico: DDD + número com 55 (ex.: 5511995425863).
function phoneKey(v) {
  let d = digits(v).replace(/^0+/, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return d;
}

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

function orderTotalOf(o) {
  const finalPrice = Number(o && o.finalPrice);
  if (Number.isFinite(finalPrice) && finalPrice > 0) return finalPrice;
  const total = Number(o && o.total);
  if (Number.isFinite(total) && total > 0) return total;
  const items = Array.isArray(o && o.items) ? o.items : [];
  return items.reduce((sum, i) => sum + (Number(i.unitPrice) || 0) * (Number(i.qty) || 1), 0);
}

function paidOf(o) {
  const total = orderTotalOf(o);
  const paid = Number(o && o.paidAmount);
  if (Number.isFinite(paid) && paid > 0) return Math.min(paid, total);
  return o && o.paymentStatus === 'paid' ? total : 0;
}

function balanceOf(o) {
  if (!o || o.status === 'cancelado') return 0;
  return Math.max(0, orderTotalOf(o) - paidOf(o));
}

async function readRegisteredCustomers() {
  let cursor = '0';
  const keys = [];
  do {
    const page = await redisCommand(['SCAN', cursor, 'MATCH', 'koura:customer:*', 'COUNT', '200']);
    cursor = String(page[0]);
    (page[1] || []).forEach((k) => { if (keys.length < MAX_CUSTOMERS) keys.push(k); });
  } while (cursor !== '0' && keys.length < MAX_CUSTOMERS);

  const customers = [];
  for (let i = 0; i < keys.length; i += MGET_CHUNK) {
    const chunk = keys.slice(i, i + MGET_CHUNK);
    const values = await redisCommand(['MGET', ...chunk]);
    (values || []).forEach((raw) => {
      if (!raw) return;
      try {
        const c = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (c && (c.email || c.whatsapp)) customers.push(c);
      } catch { /* registro inválido é ignorado */ }
    });
  }
  return customers;
}

function ensureRecord(ctx, seed) {
  const email = normalizeEmail(seed.email);
  const phone = phoneKey(seed.whatsapp || seed.phone);
  let rec = (email && ctx.byEmail.get(email)) || (phone && ctx.byPhone.get(phone)) || null;
  if (!rec) {
    rec = {
      id: '',
      email: '',
      name: '',
      whatsapp: '',
      phone: '',
      notes: '',
      profile: {},
      registered: false,
      altEmails: [],
      createdAt: null,
      updatedAt: null,
      orders: [],
    };
    ctx.records.push(rec);
  }
  if (email) {
    if (!rec.email) rec.email = email;
    else if (rec.email !== email && !rec.altEmails.includes(email)) rec.altEmails.push(email);
    ctx.byEmail.set(email, rec);
  }
  if (phone) {
    rec.phone = rec.phone || phone;
    if (!rec.whatsapp && seed.whatsapp) rec.whatsapp = seed.whatsapp;
    ctx.byPhone.set(phone, rec);
  }
  if (seed.name && (!rec.name || seed.registered)) rec.name = seed.name;
  if (seed.registered) {
    rec.registered = true;
    if (seed.notes) rec.notes = seed.notes;
    if (seed.profile && Object.values(seed.profile).some(Boolean)) rec.profile = seed.profile;
    if (seed.createdAt && (!rec.createdAt || String(seed.createdAt) < String(rec.createdAt))) rec.createdAt = seed.createdAt;
    if (seed.updatedAt && (!rec.updatedAt || String(seed.updatedAt) > String(rec.updatedAt))) rec.updatedAt = seed.updatedAt;
  }
  return rec;
}

async function buildUnified() {
  const ctx = { records: [], byEmail: new Map(), byPhone: new Map() };
  const registered = await readRegisteredCustomers();

  // 1) Todos os cadastros (inclusive sem pedido).
  registered.forEach((c) => {
    const pub = publicCustomer(c);
    ensureRecord(ctx, {
      email: pub.email,
      name: pub.name,
      whatsapp: pub.whatsapp,
      registered: true,
      notes: pub.notes,
      profile: pub.profile,
      createdAt: pub.createdAt,
      updatedAt: pub.updatedAt,
    });
  });

  // 2) Pedidos v3 (+ legado), casando por e-mail ou telefone canônico.
  const orders = await listOrders();
  orders.forEach((o) => {
    const rec = ensureRecord(ctx, {
      email: o.email,
      name: o.customerName,
      whatsapp: o.whatsapp,
      registered: false,
    });
    rec.orders.push(o);
  });

  const customers = ctx.records.map((r) => {
    const active = r.orders.filter((o) => o.status !== 'cancelado');
    const paidOrders = active.filter((o) => o.paymentStatus === 'paid');
    const openOrders = active.filter((o) => o.paymentStatus !== 'paid');
    const totalValue = active.reduce((sum, o) => sum + orderTotalOf(o), 0);
    const paidValue = active.reduce((sum, o) => sum + paidOf(o), 0);
    const pending = active.reduce((sum, o) => sum + balanceOf(o), 0);
    const archived = r.orders.filter((o) => o.archived === true).length;
    const sorted = r.orders.slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const last = sorted[0] || null;
    const recentOrders = sorted.slice(0, 20).map((o) => ({
      protocol: o.protocol,
      status: o.status || '',
      paymentStatus: o.paymentStatus || 'unpaid',
      total: orderTotalOf(o),
      paidAmount: paidOf(o),
      balance: balanceOf(o),
      archived: o.archived === true,
      createdAt: o.createdAt || null,
    }));
    const id = r.email ? 'e:' + r.email : 'p:' + (r.phone || r.whatsapp);
    return {
      id,
      email: r.email,
      altEmails: r.altEmails,
      name: r.name || (r.email ? r.email.split('@')[0] : 'Cliente'),
      whatsapp: r.whatsapp || r.phone,
      phone: r.phone,
      notes: r.notes,
      profile: r.profile,
      registered: r.registered,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      ordersCount: r.orders.length,
      activeCount: active.filter((o) => !o.archived).length,
      archivedCount: archived,
      paidCount: paidOrders.length,
      openCount: openOrders.length,
      totalValue,
      spent: paidValue,
      balance: pending,
      lastOrderAt: last ? last.createdAt || null : null,
      protocols: recentOrders.map((o) => o.protocol),
      recentOrders,
    };
  });

  customers.sort((a, b) => {
    const la = String(a.lastOrderAt || '');
    const lb = String(b.lastOrderAt || '');
    if (la !== lb) return lb.localeCompare(la);
    return String(a.name || a.email).localeCompare(String(b.name || b.email), 'pt-BR');
  });

  const totals = {
    clients: customers.length,
    registered: customers.filter((c) => c.registered).length,
    guests: customers.filter((c) => !c.registered).length,
    withBalance: customers.filter((c) => c.balance > 0).length,
    spent: customers.reduce((sum, c) => sum + c.spent, 0),
    balance: customers.reduce((sum, c) => sum + c.balance, 0),
  };

  return { customers, totals, orders };
}

async function anonymizeOrderInV3(order, email, phone) {
  const oEmail = normalizeEmail(order.email);
  const oPhone = phoneKey(order.whatsapp);
  const match = (email && oEmail === email) || (phone && oPhone === phone);
  if (!match) return false;
  order.customerName = 'Cliente removido';
  order.email = '';
  order.whatsapp = '';
  order.notes = '';
  order.adminNote = '';
  order.updatedAt = new Date().toISOString();
  await saveOrder(order);
  return true;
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
      const beforeCustomer = customer ? customerAuditSnapshot(customer) : null;
      if (!customer) {
        customer = { email, name: '', whatsapp: '', notes: '', profile: {}, createdAt: now, updatedAt: now, sessionVersion: 0 };
      }
      if (body.name !== undefined) customer.name = cleanStr(body.name, 120);
      if (body.whatsapp !== undefined) customer.whatsapp = digits(body.whatsapp).slice(0, 20);
      if (body.notes !== undefined) customer.notes = cleanStr(body.notes, 1000);
      if (body.profile !== undefined) customer.profile = cleanProfile(body.profile);
      customer.updatedAt = now;
      await redisSet(`koura:customer:${email}`, JSON.stringify(customer));
      await recordAudit(req, {
        actor: 'admin',
        actorEmail: adminActorEmail(),
        action: beforeCustomer ? 'customer.update' : 'customer.create',
        entity: 'customer',
        entityId: email,
        summary: `${beforeCustomer ? 'Cadastro atualizado' : 'Cadastro criado'}: ${customer.name || email}.`,
        before: beforeCustomer,
        after: customerAuditSnapshot(customer),
      });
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
      const phone = phoneKey(customer.whatsapp);
      const beforeCustomer = customerAuditSnapshot(customer);

      await redisUnlink(`koura:customer:${email}`);

      let anonymizedOrders = 0;
      if (req.query.anonymize === '1') {
        // v3 (fonte atual): anonimiza os pedidos do cliente
        const orders = await listOrders();
        for (const order of orders) {
          const changed = await anonymizeOrderInV3(order, email, phone);
          if (changed) anonymizedOrders += 1;
        }
        // legado v2 (se ainda existir)
        const ordersRaw = await redisGet('koura:orders:v2');
        if (ordersRaw) {
          let legacy = [];
          try { legacy = typeof ordersRaw === 'string' ? JSON.parse(ordersRaw) : ordersRaw; } catch { legacy = []; }
          if (Array.isArray(legacy)) {
            let changed = false;
            legacy = legacy.map((o) => {
              const oEmail = normalizeEmail(o.email);
              const oPhone = phoneKey(o.whatsapp);
              if ((email && oEmail === email) || (phone && oPhone === phone)) {
                changed = true;
                anonymizedOrders += 1;
                return { ...o, customerName: 'Cliente removido', email: '', whatsapp: '', notes: '', adminNote: '' };
              }
              return o;
            });
            if (changed) await redisSet('koura:orders:v2', JSON.stringify(legacy));
          }
        }
      }

      await recordAudit(req, {
        actor: 'admin',
        actorEmail: adminActorEmail(),
        action: req.query.anonymize === '1' ? 'customer.anonymize' : 'customer.delete',
        entity: 'customer',
        entityId: email,
        summary: `${req.query.anonymize === '1' ? 'Cadastro excluído e pedidos anonimizados' : 'Cadastro excluído'}: ${email}${anonymizedOrders ? ` (${anonymizedOrders} pedido(s))` : ''}.`,
        before: beforeCustomer,
        after: null,
        meta: { anonymizedOrders },
      });
      return sendJson(res, 200, { ok: true });
    }

    if (req.method !== 'GET') {
      if (rejectCrossOrigin(req, res)) return;
      res.setHeader('Allow', 'GET, PATCH, DELETE');
      return sendJson(res, 405, { error: 'Método não permitido.' });
    }

    const email = normalizeEmail(req.query && req.query.email);

    if (!email) {
      const data = await buildUnified();
      return sendJson(res, 200, {
        ok: true,
        customers: data.customers,
        totals: data.totals,
        // compatibilidade com o seletor do gerador
        total: data.customers.length,
      });
    }

    // Ficha individual: cadastro + pedidos (inclusive contato só de pedido).
    const data = await buildUnified();
    const found = data.customers.find((c) => c.email === email || (c.altEmails || []).includes(email));
    if (!found) return sendJson(res, 404, { error: 'Cliente não encontrado.' });
    return sendJson(res, 200, { ok: true, customer: found });
  } catch (err) {
    console.error('api/customers error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
