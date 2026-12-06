// api/orders.js - Pedidos (criação, histórico do cliente, gestão admin)
const {
  getAdminSession,
  getCustomerSession,
  normalizeEmail,
  isValidEmail,
  readJsonBody,
  sendJson,
  rejectCrossOrigin,
} = require('./_lib/auth');
const { redisGet, redisSet, rateLimit, getClientIp, hasRedis } = require('./_lib/redis');

const ORDERS_KEY = 'koura:orders:v2';
const MAX_ORDERS = 2000;
const PAYMENT_METHODS = ['pix', 'dinheiro', 'cartao', 'isento', ''];
const LEGACY_PAYMENT = {
  pendente: { status: 'unpaid', method: '' },
  sinal_50: { status: 'partial', method: '' },
  pago_pix: { status: 'paid', method: 'pix' },
  pago_dinheiro: { status: 'paid', method: 'dinheiro' },
  pago_cartao: { status: 'paid', method: 'cartao' },
  isento: { status: 'paid', method: 'isento' },
  unpaid: { status: 'unpaid', method: '' },
  partial: { status: 'partial', method: '' },
  paid: { status: 'paid', method: '' },
};

function normalizePayment(value) {
  const raw = String(value || '').toLowerCase();
  return LEGACY_PAYMENT[raw] || { status: 'unpaid', method: '' };
}

function paymentGroup(status) {
  if (status === 'partial') return 'partial';
  if (status === 'paid' || status === 'isento') return 'paid';
  return 'unpaid';
}

function resolveMethod(order, rawStatus) {
  if (order.paymentMethod !== undefined && order.paymentMethod !== null) return order.paymentMethod;
  const legacy = LEGACY_PAYMENT[String(rawStatus || '').toLowerCase()];
  return legacy ? legacy.method : '';
}

const ORDER_STATUSES = ['recebido', 'aguardando_documentos', 'em_andamento', 'pronto', 'aguardando_pagamento', 'concluido', 'cancelado'];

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
  const status = order.status || 'recebido';
  const rawPay = String(order.paymentStatus || 'unpaid').toLowerCase();
  const normalizedPay = LEGACY_PAYMENT[rawPay] || { status: ['unpaid', 'partial', 'paid'].includes(rawPay) ? rawPay : 'unpaid', method: '' };
  const ps = normalizedPay.status;
  const group = paymentGroup(ps);
  const lastNotif = Array.isArray(order.notifications) && order.notifications.length
    ? order.notifications[order.notifications.length - 1]
    : null;
  const total = order.finalPrice != null
    ? Number(order.finalPrice) || 0
    : (Number(order.serviceValue) || 0) + (Number(order.officialFee) || 0);
  return {
    protocol: order.protocol,
    id: order.protocol,
    customerPhone: order.whatsapp || '',
    customerEmail: order.email || '',
    amount: total,
    stage: STATUS_TO_STAGE[status] || 'new',
    serviceSummary: (order.items || []).map((i) => `${i.qty}x ${i.name}`).join(', '),
    internalNote: includeContact ? (order.adminNote || '') : undefined,
    paymentStatusSimple: group,
    paymentMethod: resolveMethod(order, rawPay),
    lastWhatsAppAction: lastNotif ? {
      type: lastNotif.type,
      label: ({ data: 'Notificação / Dados', charge: 'Cobrança (Pagamento)', delivery: 'Entrega / Conclusão', notification: 'Notificação' })[lastNotif.type] || lastNotif.type,
      at: lastNotif.at,
    } : null,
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
    serviceValue: order.serviceValue != null ? order.serviceValue : null,
    officialFee: order.officialFee != null ? order.officialFee : null,
    paymentStatus: order.paymentStatus || 'pendente',
    paymentGroup: paymentGroup(order.paymentStatus || 'pendente'),
    paidAt: order.paidAt || null,
    paidAmount: order.paidAmount != null ? order.paidAmount : null,
    payments: Array.isArray(order.payments) ? order.payments.slice(-50) : [],
    archived: Boolean(order.archived),
    notifications: Array.isArray(order.notifications) ? order.notifications.slice(-20) : [],
    lastNotification: Array.isArray(order.notifications) && order.notifications.length
      ? order.notifications[order.notifications.length - 1]
      : null,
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
      const wantsAdmin = cleanStr(req.query && req.query.scope, 20) === 'admin';
      if (wantsAdmin && !admin) {
        return sendJson(res, 401, { error: 'Acesso restrito ao administrador.' });
      }
      if (wantsAdmin || (admin && !(customer && customer.email))) {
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
    if (rejectCrossOrigin(req, res)) return;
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

      const serviceValue = body.serviceValue == null || body.serviceValue === '' ? null : Number(body.serviceValue);
      const officialFee = body.officialFee == null || body.officialFee === '' ? null : Number(body.officialFee);
      if (serviceValue != null && (!Number.isFinite(serviceValue) || serviceValue < 0)) {
        return sendJson(res, 400, { error: 'Valor do serviço inválido.' });
      }
      if (officialFee != null && (!Number.isFinite(officialFee) || officialFee < 0)) {
        return sendJson(res, 400, { error: 'Repasse/taxa inválido.' });
      }
      const payNorm = normalizePayment(body.paymentStatus);
      const paymentStatus = payNorm.status;
      let paymentMethod = body.paymentMethod !== undefined ? cleanStr(body.paymentMethod, 20) : payNorm.method;
      if (!PAYMENT_METHODS.includes(paymentMethod)) paymentMethod = '';
      const paidAmountIn = body.paidAmount == null || body.paidAmount === '' ? null : Number(body.paidAmount);
      if (paidAmountIn != null && (!Number.isFinite(paidAmountIn) || paidAmountIn < 0)) {
        return sendJson(res, 400, { error: 'Valor pago inválido.' });
      }
      const archivedIn = Boolean(body.archived);
      let createdAtIn = nowIso();
      if (body.createdAt && !Number.isNaN(Date.parse(body.createdAt))) {
        createdAtIn = new Date(body.createdAt).toISOString();
      }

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

      const reqStatus = ORDER_STATUSES.includes(body.status) ? body.status : 'recebido';
      const orderCreatedAt = createdAtIn;
      const initialPayments = (paymentStatus === 'paid' || paymentStatus === 'partial')
        ? [{
            at: orderCreatedAt,
            amount: paymentStatus === 'paid'
              ? Number((serviceValue || 0) + (officialFee || 0))
              : Number(paidAmountIn || 0),
            method: paymentMethod,
            status: paymentStatus,
          }]
        : [];
      const order = {
        protocol,
        createdAt: orderCreatedAt,
        updatedAt: nowIso(),
        status: reqStatus,
        customerName: name,
        email: ownerEmail || '',
        whatsapp,
        notes,
        items,
        total: calcTotal(items),
        finalPrice: serviceValue != null || officialFee != null
          ? Number((serviceValue || 0) + (officialFee || 0))
          : null,
        serviceValue,
        officialFee,
        paymentStatus,
        paymentMethod,
        paidAt: initialPayments.length ? orderCreatedAt : null,
        paidAmount: paidAmountIn,
        payments: initialPayments,
        archived: archivedIn,
        notifications: [],
        adminNote: '',
        source: body.source ? cleanStr(body.source, 40) : 'site',
      };

      orders.push(order);
      await writeOrders(orders);
      return sendJson(res, 201, { ok: true, order: publicOrder(order) });
    }

    if (req.method === 'PATCH') {
    if (rejectCrossOrigin(req, res)) return;
      if (!admin) return sendJson(res, 401, { error: 'Acesso restrito ao administrador.' });
      const body = await readJsonBody(req);
      const protocol = cleanStr(body.protocol || body.id || (req.query && req.query.id), 40);
      if (!protocol) return sendJson(res, 400, { error: 'Protocolo obrigatório.' });

      const orders = await readOrders();
      const idx = orders.findIndex((o) => o.protocol === protocol);
      if (idx === -1) return sendJson(res, 404, { error: 'Pedido não encontrado.' });

      if (body.status) {
        const status = cleanStr(body.status, 40);
        if (!ORDER_STATUSES.includes(status)) return sendJson(res, 400, { error: 'Status inválido.' });
        orders[idx].status = status;
      }
      if (body.stage) {
        const stage = cleanStr(body.stage, 40);
        if (!STAGE_TO_STATUS[stage]) return sendJson(res, 400, { error: 'Etapa inválida.' });
        orders[idx].status = STAGE_TO_STATUS[stage];
      }
      if (body.amount !== undefined && body.serviceValue === undefined) {
        const v = parseMoney(body.amount);
        if (Number.isNaN(v)) return sendJson(res, 400, { error: 'Valor inválido.' });
        orders[idx].serviceValue = v;
        const of = orders[idx].officialFee;
        orders[idx].finalPrice = (v != null || of != null) ? round2((v || 0) + (of || 0)) : null;
      }
      if (body.internalNote !== undefined && body.adminNote === undefined) {
        orders[idx].adminNote = cleanStr(body.internalNote, 1000);
      }
      if (body.lastWhatsAppAction && typeof body.lastWhatsAppAction === 'object') {
        const type = cleanStr(body.lastWhatsAppAction.type, 20) || 'notification';
        const at = cleanStr(body.lastWhatsAppAction.at, 40) || nowIso();
        if (!Array.isArray(orders[idx].notifications)) orders[idx].notifications = [];
        orders[idx].notifications.push({ type, at });
        if (orders[idx].notifications.length > 20) orders[idx].notifications = orders[idx].notifications.slice(-20);
      }
      const round2 = (n) => Math.round(n * 100) / 100;
      const parseMoney = (v) => {
        if (v === null || v === '') return null;
        const n = Number(v);
        return Number.isFinite(n) && n >= 0 && n <= 1000000 ? round2(n) : NaN;
      };

      if (body.serviceValue !== undefined) {
        const v = parseMoney(body.serviceValue);
        if (Number.isNaN(v)) return sendJson(res, 400, { error: 'Valor do serviço inválido.' });
        orders[idx].serviceValue = v;
      }
      if (body.officialFee !== undefined) {
        const v = parseMoney(body.officialFee);
        if (Number.isNaN(v)) return sendJson(res, 400, { error: 'Repasse/taxa inválido.' });
        orders[idx].officialFee = v;
      }
      if (body.paymentStatus !== undefined) {
        const raw = cleanStr(body.paymentStatus, 40).toLowerCase();
        if (!LEGACY_PAYMENT[raw]) return sendJson(res, 400, { error: 'Status financeiro inválido.' });
        const pay = normalizePayment(raw);
        orders[idx].paymentStatus = pay.status;
        if (body.paymentMethod === undefined && pay.method) orders[idx].paymentMethod = pay.method;

        if (pay.status === 'paid' || pay.status === 'partial') {
          const totalPaid = round2((Number(orders[idx].serviceValue) || 0) + (Number(orders[idx].officialFee) || 0));
          const amount = pay.status === 'paid'
            ? totalPaid
            : Number(body.paidAmount != null && body.paidAmount !== '' ? body.paidAmount : (orders[idx].paidAmount || 0));
          orders[idx].payments = Array.isArray(orders[idx].payments) ? orders[idx].payments : [];
          orders[idx].payments.push({
            at: nowIso(),
            amount: Number.isFinite(amount) ? round2(amount) : 0,
            method: orders[idx].paymentMethod || '',
            status: pay.status,
          });
          if (orders[idx].payments.length > 50) orders[idx].payments = orders[idx].payments.slice(-50);
          orders[idx].paidAt = nowIso();
        } else {
          orders[idx].paidAt = null;
        }
      }
      if (body.paymentMethod !== undefined) {
        const pm = cleanStr(body.paymentMethod, 20);
        if (!PAYMENT_METHODS.includes(pm)) return sendJson(res, 400, { error: 'Forma de pagamento inválida.' });
        orders[idx].paymentMethod = pm;
      }
      if (body.paidAmount !== undefined) {
        const v = parseMoney(body.paidAmount);
        if (Number.isNaN(v)) return sendJson(res, 400, { error: 'Valor pago inválido.' });
        orders[idx].paidAmount = v;
        if (body.paymentStatus === undefined && (orders[idx].paymentStatus === 'partial' || orders[idx].paymentStatus === 'paid')) {
          orders[idx].payments = Array.isArray(orders[idx].payments) ? orders[idx].payments : [];
          orders[idx].payments.push({
            at: nowIso(),
            amount: Number(v || 0),
            method: orders[idx].paymentMethod || '',
            status: orders[idx].paymentStatus,
          });
          if (orders[idx].payments.length > 50) orders[idx].payments = orders[idx].payments.slice(-50);
          orders[idx].paidAt = nowIso();
        }
      }
      if (body.archived !== undefined) {
        orders[idx].archived = Boolean(body.archived);
      }
      if (body.notification !== undefined) {
        const type = cleanStr(body.notification, 20);
        const allowedNotify = ['data', 'charge', 'delivery'];
        if (!allowedNotify.includes(type)) return sendJson(res, 400, { error: 'Tipo de notificação inválido.' });
        if (!Array.isArray(orders[idx].notifications)) orders[idx].notifications = [];
        orders[idx].notifications.push({ type, at: nowIso() });
        if (orders[idx].notifications.length > 20) {
          orders[idx].notifications = orders[idx].notifications.slice(-20);
        }
      }
      if (body.finalPrice !== undefined) {
        const fp = parseMoney(body.finalPrice);
        if (Number.isNaN(fp)) return sendJson(res, 400, { error: 'Valor fechado inválido.' });
        orders[idx].finalPrice = fp;
      }

      // total cobrado = serviço + repasse (quando informados)
      if (body.serviceValue !== undefined || body.officialFee !== undefined) {
        const sv = orders[idx].serviceValue;
        const of = orders[idx].officialFee;
        orders[idx].finalPrice = (sv != null || of != null) ? round2((sv || 0) + (of || 0)) : null;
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
