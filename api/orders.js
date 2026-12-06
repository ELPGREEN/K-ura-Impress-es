// api/orders.js - Pedidos (criação, histórico do cliente, gestão admin)
const {
  getAdminSession,
  getCustomerSession,
  normalizeEmail,
  isValidEmail,
  readJsonBody,
  sendJson,
} = require('./_lib/auth');
const { redisGet, redisSet, rateLimit, getClientIp, hasRedis } = require('./_lib/redis');

const ORDERS_KEY = 'koura:orders:v2';
const MAX_ORDERS = 2000;

function cleanStr(v, max) {
  return String(v || '').trim().slice(0, max);
}

function cleanPhone(v) {
  return String(v || '').replace(/\D/g, '').slice(0, 20);
}

function nowIso() {
  return new Date().toISOString();
}

function makeProtocol() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(4, '0');
  return `KOU-${y}${m}${day}-${rand}`;
}

async function readOrders() {
  const raw = await redisGet(ORDERS_KEY);
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeOrders(orders) {
  const trimmed = orders.slice(-MAX_ORDERS);
  await redisSet(ORDERS_KEY, JSON.stringify(trimmed));
}

function normalizeItems(items) {
  if (!Array.isArray(items)) return [];
  return items
    .map((it) => {
      const id = cleanStr(it.id, 80);
      const name = cleanStr(it.name, 160);
      const qty = Math.max(1, Math.min(99, Number(it.qty) || 1));
      const unitPrice = it.unitPrice == null || it.unitPrice === '' ? null : Number(it.unitPrice);
      const unit = cleanStr(it.unit || '', 60);
      return { id, name, qty, unitPrice: Number.isFinite(unitPrice) ? unitPrice : null, unit };
    })
    .filter((it) => it.id && it.name);
}

function calcTotal(items) {
  return items.reduce((sum, it) => sum + (it.unitPrice != null ? it.unitPrice * it.qty : 0), 0);
}

function publicOrder(order, { includeContact = true } = {}) {
  return {
    protocol: order.protocol,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    status: order.status,
    customerName: order.customerName || '',
    email: includeContact ? (order.email || '') : undefined,
    whatsapp: includeContact ? (order.whatsapp || '') : undefined,
    notes: order.notes || '',
    items: order.items || [],
    total: order.total || 0,
    finalPrice: order.finalPrice != null ? order.finalPrice : null,
    adminNote: includeContact ? (order.adminNote || '') : undefined,
    source: order.source || 'site',
  };
}

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) {
      return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });
    }

    const admin = getAdminSession(req);
    const customer = getCustomerSession(req);

    if (req.method === 'GET') {
      if (admin) {
        const orders = await readOrders();
        const status = cleanStr(req.query && req.query.status, 40);
        const q = cleanStr(req.query && req.query.q, 120).toLowerCase();
        let list = orders.slice().reverse();
        if (status) list = list.filter((o) => o.status === status);
        if (q) {
          list = list.filter((o) => {
            const hay = `${o.protocol} ${o.customerName} ${o.email} ${o.whatsapp} ${o.notes}`.toLowerCase();
            return hay.includes(q);
          });
        }
        return sendJson(res, 200, { ok: true, orders: list.map((o) => publicOrder(o)) });
      }

      if (customer && customer.email) {
        const orders = await readOrders();
        const email = normalizeEmail(customer.email);
        // telefone do perfil para também casar pedidos feitos sem login
        let profilePhone = '';
        try {
          const raw = await redisGet(`koura:customer:${email}`);
          if (raw) {
            const c = typeof raw === 'string' ? JSON.parse(raw) : raw;
            profilePhone = String(c.whatsapp || '').replace(/\D/g, '').replace(/^55/, '');
          }
        } catch { profilePhone = ''; }

        const mine = orders
          .filter((o) => {
            if (normalizeEmail(o.email) === email) return true;
            const oPhone = String(o.whatsapp || '').replace(/\D/g, '').replace(/^55/, '');
            return Boolean(profilePhone && oPhone && oPhone === profilePhone);
          })
          .slice()
          .reverse()
          .map((o) => publicOrder(o));
        return sendJson(res, 200, { ok: true, orders: mine });
      }

      return sendJson(res, 401, { error: 'Não autenticado.' });
    }

    if (req.method === 'POST') {
      const ip = getClientIp(req);
      const rl = await rateLimit(`orders-create:${ip}`, 20, 60 * 15);
      if (!rl.ok) {
        res.setHeader('Retry-After', String(rl.reset || 900));
        return sendJson(res, 429, { error: 'Muitas tentativas. Aguarde alguns minutos.' });
      }

      const body = await readJsonBody(req);
      const items = normalizeItems(body.items);
      if (!items.length) return sendJson(res, 400, { error: 'Carrinho vazio ou inválido.' });

      const name = cleanStr(body.name, 120);
      const email = normalizeEmail(body.email);
      const whatsapp = cleanPhone(body.whatsapp);
      const notes = cleanStr(body.notes, 1000);

      if (!name || name.length < 2) return sendJson(res, 400, { error: 'Informe seu nome.' });
      if (email && !isValidEmail(email)) return sendJson(res, 400, { error: 'E-mail inválido.' });
      if (!whatsapp || whatsapp.length < 10) return sendJson(res, 400, { error: 'Informe um WhatsApp válido (com DDD).' });

      // Se logado, força vínculo com o e-mail da sessão
      const ownerEmail = (customer && customer.email) ? normalizeEmail(customer.email) : email;

      const orders = await readOrders();
      let protocol = makeProtocol();
      // evita colisão improvável
      const existingProtocols = new Set(orders.map((o) => o.protocol));
      let guard = 0;
      while (existingProtocols.has(protocol) && guard < 5) {
        protocol = makeProtocol();
        guard += 1;
      }

      const order = {
        protocol,
        createdAt: nowIso(),
        updatedAt: nowIso(),
        status: 'recebido',
        customerName: name,
        email: ownerEmail || '',
        whatsapp,
        notes,
        items,
        total: calcTotal(items),
        finalPrice: null,
        adminNote: '',
        source: body.source ? cleanStr(body.source, 40) : 'site',
      };

      orders.push(order);
      await writeOrders(orders);
      return sendJson(res, 201, { ok: true, order: publicOrder(order) });
    }

    if (req.method === 'PATCH') {
      if (!admin) return sendJson(res, 401, { error: 'Acesso restrito ao administrador.' });
      const body = await readJsonBody(req);
      const protocol = cleanStr(body.protocol, 40);
      if (!protocol) return sendJson(res, 400, { error: 'Protocolo obrigatório.' });

      const orders = await readOrders();
      const idx = orders.findIndex((o) => o.protocol === protocol);
      if (idx === -1) return sendJson(res, 404, { error: 'Pedido não encontrado.' });

      const allowed = ['recebido', 'aguardando_documentos', 'em_andamento', 'aguardando_pagamento', 'concluido', 'cancelado'];
      if (body.status) {
        const status = cleanStr(body.status, 40);
        if (!allowed.includes(status)) return sendJson(res, 400, { error: 'Status inválido.' });
        orders[idx].status = status;
      }
      if (body.finalPrice !== undefined) {
        if (body.finalPrice === null || body.finalPrice === '') {
          orders[idx].finalPrice = null;
        } else {
          const fp = Number(body.finalPrice);
          if (!Number.isFinite(fp) || fp < 0 || fp > 1000000) {
            return sendJson(res, 400, { error: 'Valor fechado inválido.' });
          }
          orders[idx].finalPrice = Math.round(fp * 100) / 100;
        }
      }
      if (body.adminNote !== undefined) {
        orders[idx].adminNote = cleanStr(body.adminNote, 1000);
      }
      orders[idx].updatedAt = nowIso();
      await writeOrders(orders);
      return sendJson(res, 200, { ok: true, order: publicOrder(orders[idx]) });
    }

    res.setHeader('Allow', 'GET, POST, PATCH');
    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (err) {
    console.error('api/orders error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
