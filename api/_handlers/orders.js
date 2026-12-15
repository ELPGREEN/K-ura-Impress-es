// api/orders.js - Pedidos (criação, histórico do cliente, gestão admin)
const {
  getStaffSession,
  getCustomerSessionVerified,
  normalizeEmail,
  isValidEmail,
  readJsonBody,
  sendJson,
  rejectCrossOrigin,
} = require('../_lib/auth');
const { redisGet, redisCommand, rateLimit, getClientIp, hasRedis } = require('../_lib/redis');
const { listOrders, getOrder, createOrder, saveOrder } = require('../_lib/orders-store');
const { priceItems } = require('../_lib/order-pricing');
const charge = require('../_lib/mp-charge');
const supplierCosts = require('../_lib/supplier-costs');
const { recordAudit } = require('../_lib/audit');
const { hasCap, touchesFinance, touchesOperations } = require('../_lib/rbac');
const { normalizePhoneBR, localPhoneBR } = require('../_lib/phone');

const PAYMENT_METHODS = ['pix', 'dinheiro', 'cartao', 'isento', ''];
const PAYMENT_PREFERENCES = ['a_combinar', 'pix', 'dinheiro', 'cartao'];
const PAYMENT_MODES = ['online', 'store'];
const DELIVERY_METHODS = ['whatsapp', 'email', 'retirada'];
const DELIVERABLE_TYPES = ['curriculo', 'contrato', 'declaracao', 'recibo', 'produto', 'outro'];
const DELIVERABLE_FORMATS = ['html', 'text', 'link'];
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

const STAGE_TO_STATUS = {
  new: 'recebido',
  waiting_info: 'aguardando_documentos',
  in_progress: 'em_andamento',
  ready: 'pronto',
  completed: 'concluido',
  canceled: 'cancelado',
};
const STATUS_TO_STAGE = Object.fromEntries(Object.entries(STAGE_TO_STATUS).map(([k, v]) => [v, k]));
STATUS_TO_STAGE.aguardando_pagamento = 'ready';

// Briefing estruturado dos serviços web (respostas do formulário do cliente).
// Aceita mapa { servicoId: { groups: [{label,type,options,value}], extra } }.
function cleanBriefing(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null;
  const out = {};
  let kept = 0;
  for (const [serviceId, entry] of Object.entries(b)) {
    if (kept >= 4) break;
    if (!/^[a-z0-9-]{2,60}$/.test(serviceId) || !entry || typeof entry !== 'object') continue;
    const groups = [];
    for (const g of (Array.isArray(entry.groups) ? entry.groups.slice(0, 8) : [])) {
      if (!g || typeof g !== 'object') continue;
      const label = cleanStr(g.label, 80);
      if (!label) continue;
      const type = g.type === 'checkbox' ? 'checkbox' : 'radio';
      const options = (Array.isArray(g.options) ? g.options : []).slice(0, 10).map((o) => cleanStr(o, 80)).filter(Boolean);
      const value = type === 'checkbox'
        ? (Array.isArray(g.value) ? g.value.slice(0, 10).map((v) => cleanStr(v, 80)).filter(Boolean) : [])
        : cleanStr(g.value, 80);
      groups.push({ label, type, options, value });
    }
    const extra = cleanStr(entry.extra, 500);
    if (groups.length || extra) {
      out[serviceId] = { groups, extra };
      kept += 1;
    }
  }
  return Object.keys(out).length ? out : null;
}

const ORDER_STATUSES = ['recebido', 'aguardando_documentos', 'em_andamento', 'pronto', 'aguardando_pagamento', 'concluido', 'cancelado'];
const SUPPLIER_STATUSES = ['Aguardando compra', 'Comprado no fornecedor', 'Em trânsito', 'Recebido / Concluído'];

function cleanStr(v, max) {
  return String(v || '').trim().slice(0, max);
}

function cleanPhone(v) {
  return normalizePhoneBR(v);
}

function nowIso() {
  return new Date().toISOString();
}

function canSeeSupplier(staff) {
  return Boolean(staff) && (hasCap(staff, 'catalog:write') || hasCap(staff, 'finance:write'));
}

function pushHistory(order, entry) {
  if (!order || typeof order !== 'object') return;
  order.history = Array.isArray(order.history) ? order.history : [];
  order.history.push({ at: entry.at || nowIso(), ...entry });
  if (order.history.length > 60) order.history = order.history.slice(-60);
}

const HISTORY_LABELS = {
  created: 'Pedido recebido',
  status: 'Status atualizado',
  payment: 'Pagamento atualizado',
  cancel: 'Pedido cancelado',
  due: 'Prazo atualizado',
  tracking: 'Rastreio atualizado',
  deliverable: 'Documento publicado',
};

function publicHistory(order, includeSupplier = false) {
  let list = Array.isArray(order.history) ? order.history.slice() : [];
  if (!includeSupplier) list = list.filter((entry) => entry && entry.type !== 'supplier');
  if (list.length) return list.slice(-40);
  const fallback = [];
  if (order.createdAt) fallback.push({ at: order.createdAt, type: 'created', by: 'system' });
  if (order.updatedAt && order.updatedAt !== order.createdAt) {
    fallback.push({ at: order.updatedAt, type: 'status', by: 'system', to: order.status || 'recebido' });
  }
  return fallback;
}

function makeProtocol() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(4, '0');
  return `KOU-${y}${m}${day}-${rand}`;
}

function normalizeItems(items) {
  if (!Array.isArray(items)) return [];
  return items
    .map((it) => {
      const id = cleanStr(it.id, 80);
      const name = cleanStr(it.name, 160);
      const qty = Math.max(1, Math.min(999, Math.round(Number(it.qty) || 1)));
      const unitPrice = it.unitPrice == null || it.unitPrice === '' ? null : Number(it.unitPrice);
      const unit = cleanStr(it.unit || '', 60);
      const image = cleanStr(it.image || '', 300);
      const supplierId = cleanStr(it.supplierId || '', 80);
      const supplierName = cleanStr(it.supplierName || '', 160);
      return { id, name, qty, unitPrice: Number.isFinite(unitPrice) ? unitPrice : null, unit, image, supplierId, supplierName };
    })
    .filter((it) => it.id && it.name);
}

function calcTotal(items) {
  return items.reduce((sum, it) => sum + (it.unitPrice != null ? it.unitPrice * it.qty : 0), 0);
}

function orderAuditSnapshot(order) {
  if (!order || typeof order !== 'object') return null;
  return {
    protocol: order.protocol || '',
    status: order.status || '',
    paymentStatus: order.paymentStatus || '',
    paymentMethod: order.paymentMethod || '',
    paymentMode: order.paymentMode || '',
    quote: Boolean(order.quote),
    paidAmount: order.paidAmount != null ? order.paidAmount : null,
    finalPrice: order.finalPrice != null ? order.finalPrice : null,
    serviceValue: order.serviceValue != null ? order.serviceValue : null,
    officialFee: order.officialFee != null ? order.officialFee : null,
    archived: Boolean(order.archived),
    canceledAt: order.canceledAt || null,
    canceledBy: order.canceledBy || '',
    cancelReason: order.cancelReason || '',
    expectedAt: order.expectedAt || null,
    trackingCode: order.trackingCode || '',
    trackingUrl: order.trackingUrl || '',
    supplierStatus: order.supplierStatus || '',
    supplierOrderRef: order.supplierOrderRef || '',
    supplierRealCost: order.supplierRealCost != null ? order.supplierRealCost : null,
    items: (order.items || []).map((it) => ({ id: it.id, name: it.name, qty: it.qty, unitPrice: it.unitPrice })),
    deliverable: order.deliverable
      ? {
          type: order.deliverable.type || '',
          title: order.deliverable.title || '',
          format: order.deliverable.format || '',
          published: Boolean(order.deliverable.published),
        }
      : null,
  };
}

function adminItem(item, includeSupplier) {
  const out = { ...item };
  if (!includeSupplier) {
    ['supplierCost', 'supplierSource', 'supplierId', 'supplierName', 'mlItemId', 'mlUrl', 'mlDescription', 'mlStatus', 'mlSyncedAt', 'supplierRealCost']
      .forEach((field) => { delete out[field]; });
  }
  return out;
}

function publicOrder(order, { includeContact = true, admin = false, supplier = admin } = {}) {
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
    : (order.serviceValue != null || order.officialFee != null)
      ? (Number(order.serviceValue) || 0) + (Number(order.officialFee) || 0)
      : (Number(order.total) || 0);
  return {
    protocol: order.protocol,
    id: order.protocol,
    customerPhone: order.whatsapp || '',
    customerEmail: order.email || '',
    amount: total,
    stage: STATUS_TO_STAGE[status] || 'new',
    serviceSummary: (order.items || []).map((i) => `${i.qty}x ${i.name}`).join(', '),
    internalNote: admin ? (order.adminNote || '') : undefined,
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
    items: (order.items || []).map((item) => (
      admin
        ? adminItem(item, supplier)
        : {
            id: item.id,
            name: item.name,
            qty: item.qty,
            unitPrice: item.unitPrice,
            unit: item.unit,
            image: item.image || '',
          }
    )),
    total: order.total || 0,
    finalPrice: order.finalPrice != null ? order.finalPrice : null,
    serviceValue: order.serviceValue != null ? order.serviceValue : null,
    officialFee: order.officialFee != null ? order.officialFee : null,
    paymentStatus: ps,
    paymentStatusRaw: order.paymentStatus || 'unpaid',
    paymentGroup: group,
    paidAt: order.paidAt || null,
    paidAmount: order.paidAmount != null ? order.paidAmount : null,
    payments: Array.isArray(order.payments) ? order.payments.slice(-50) : [],
    checkoutUrl: order.checkoutUrl || (order.mp && order.mp.checkoutUrl) || '',
    mpPreferenceId: order.mpPreferenceId || (order.mp && order.mp.preferenceId) || '',
    mpPaymentId: order.mpPaymentId || (order.mpPayment && order.mpPayment.id) || '',
    pix: order.pixCopiaECola
      ? {
          copyPaste: order.pixCopiaECola,
          qrCodeBase64: order.pixQrCodeBase64 || '',
          expiresAt: order.paymentExpiresAt || (order.mp && order.mp.expiresAt) || '',
        }
      : null,
    paymentAlert: admin && order.paymentAlert ? { ...order.paymentAlert } : undefined,
    telegramChatId: admin ? (order.telegramChatId || '') : undefined,
    lastChargeBy: admin ? (order.lastChargeBy || '') : undefined,
    lastChargeAt: admin ? (order.lastChargeAt || null) : undefined,
    lastChargeRole: admin ? (order.lastChargeRole || '') : undefined,
    mpPayment: order.mpPayment
      ? {
          id: String(order.mpPayment.id || ''),
          status: String(order.mpPayment.status || ''),
          statusDetail: String(order.mpPayment.statusDetail || ''),
          method: String(order.mpPayment.method || ''),
          amount: order.mpPayment.amount != null ? Number(order.mpPayment.amount) : null,
          at: order.mpPayment.at || null,
        }
      : null,
    archived: Boolean(order.archived),
    canceledAt: order.canceledAt || null,
    cancelReason: order.cancelReason || '',
    canceledBy: admin ? (order.canceledBy || '') : undefined,
    notifications: Array.isArray(order.notifications) ? order.notifications.slice(-20) : [],
    lastNotification: Array.isArray(order.notifications) && order.notifications.length
      ? order.notifications[order.notifications.length - 1]
      : null,
    adminNote: admin ? (order.adminNote || '') : undefined,
    financeAudit: admin && Array.isArray(order.financeAudit) ? order.financeAudit.slice(-20) : undefined,
    source: order.source || 'site',
    paymentPreference: order.paymentPreference || 'a_combinar',
    paymentMode: order.paymentMode || (order.deliveryMethod === 'retirada' ? 'store' : ''),
    quote: Boolean(order.quote),
    deliveryMethod: order.deliveryMethod || 'whatsapp',
    deliveryNotes: order.deliveryNotes || '',
    briefing: order.briefing || null,
    expectedAt: order.expectedAt || null,
    trackingCode: order.trackingCode || '',
    trackingUrl: order.trackingUrl || '',
    supplierStatus: supplier ? (order.supplierStatus || '') : undefined,
    supplierOrderRef: supplier ? (order.supplierOrderRef || '') : undefined,
    supplierRealCost: supplier && order.supplierRealCost != null ? Number(order.supplierRealCost) : undefined,
    history: publicHistory(order, admin),
    deliverable: order.deliverable && (admin || order.deliverable.published)
      ? { ...order.deliverable }
      : null,
  };
}

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) {
      return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });
    }

    const admin = await getStaffSession(req);
    const customer = await getCustomerSessionVerified(req);

    if (req.method === 'GET') {
      const wantsAdmin = cleanStr(req.query && req.query.scope, 20) === 'admin';
      if (wantsAdmin && !admin) {
        return sendJson(res, 401, { error: 'Acesso restrito ao administrador.' });
      }
      if (wantsAdmin && !hasCap(admin, 'orders:read')) {
        return sendJson(res, 403, { error: 'Seu perfil não tem acesso aos pedidos.' });
      }
      if (wantsAdmin || (admin && !(customer && customer.email))) {
        if (!hasCap(admin, 'orders:read')) {
          return sendJson(res, 403, { error: 'Seu perfil não tem acesso aos pedidos.' });
        }
        const orders = await listOrders();
        const status = cleanStr(req.query && req.query.status, 40);
        const q = cleanStr(req.query && req.query.q, 120).toLowerCase();
        let list = orders.slice();
        if (status) list = list.filter((o) => o.status === status);
        if (q) {
          list = list.filter((o) => {
            const hay = `${o.protocol} ${o.customerName} ${o.email} ${o.whatsapp} ${o.notes}`.toLowerCase();
            return hay.includes(q);
          });
        }
        return sendJson(res, 200, { ok: true, orders: list.map((o) => publicOrder(o, { admin: true, supplier: canSeeSupplier(admin) })) });
      }

      if (customer && customer.email) {
        const orders = await listOrders();
        const email = normalizeEmail(customer.email);
        // telefone do perfil para também casar pedidos feitos sem login
        let profilePhone = '';
        try {
          const raw = await redisGet(`koura:customer:${email}`);
          if (raw) {
            const c = typeof raw === 'string' ? JSON.parse(raw) : raw;
            profilePhone = localPhoneBR(c.whatsapp);
          }
        } catch { profilePhone = ''; }

        const mine = orders
          .filter((o) => {
            if (normalizeEmail(o.email) === email) return true;
            const oPhone = localPhoneBR(o.whatsapp);
            return Boolean(profilePhone && oPhone && oPhone === profilePhone);
          })
          .slice()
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
      let items = normalizeItems(body.items);
      if (!items.length) return sendJson(res, 400, { error: 'Carrinho vazio ou inválido.' });

      const source = body.source ? cleanStr(body.source, 40) : 'site';
      const requestId = cleanStr(body.requestId, 80);
      if (requestId && !/^[A-Za-z0-9_-]{8,80}$/.test(requestId)) {
        return sendJson(res, 400, { error: 'Identificador de requisição inválido.' });
      }
      if (requestId) {
        const key = 'koura:idem:' + requestId;
        const savedProtocol = await redisGet(key);
        if (savedProtocol) {
          const existing = await getOrder(savedProtocol);
          if (existing) {
            return sendJson(res, 200, { ok: true, order: publicOrder(existing), idempotent: true });
          }
        }
      }

      // Preço canônico: o cliente público nunca define preço. Só o admin pode
      // lançar um pedido manual com valores próprios (ex.: serviço fechado).
      if (source === 'site' || !admin) {
        const priced = await priceItems(items);
        if (priced.error) return sendJson(res, 400, { error: priced.error });
        items = priced.items;
      }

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
      const paymentPreference = PAYMENT_PREFERENCES.includes(body.paymentPreference) ? body.paymentPreference : 'a_combinar';
      const paymentMode = PAYMENT_MODES.includes(body.paymentMode) ? body.paymentMode : '';
      const deliveryMethod = DELIVERY_METHODS.includes(body.deliveryMethod) ? body.deliveryMethod : 'whatsapp';
      const deliveryNotes = cleanStr(body.deliveryNotes, 500);
      const briefing = cleanBriefing(body.briefing);
      const autoCharge = Boolean(body.autoCharge) && body.paymentMode !== 'store' && Boolean(admin) && hasCap(admin, 'finance:write');
      let telegramChatId = '';
      if (admin && body.telegramChatId !== undefined) {
        const raw = cleanStr(body.telegramChatId, 40);
        if (raw && !/^-?\d{5,20}$/.test(raw)) {
          return sendJson(res, 400, { error: 'Telegram chat ID inválido.' });
        }
        telegramChatId = raw;
      }
      let createdAtIn = nowIso();
      if (body.createdAt && !Number.isNaN(Date.parse(body.createdAt))) {
        createdAtIn = new Date(body.createdAt).toISOString();
      }

      // Se logado, força vínculo com o e-mail da sessão
      const ownerEmail = (customer && customer.email) ? normalizeEmail(customer.email) : email;

      let protocol = makeProtocol();

      const reqStatus = ORDER_STATUSES.includes(body.status) ? body.status : 'recebido';
      const orderCreatedAt = createdAtIn;
      const dueTotal = serviceValue != null || officialFee != null
        ? Math.round(((Number(serviceValue) || 0) + (Number(officialFee) || 0)) * 100) / 100
        : calcTotal(items);
      const paidAmountFinal = paymentStatus === 'paid'
        ? dueTotal
        : paymentStatus === 'partial'
          ? Math.round((Number(paidAmountIn) || 0) * 100) / 100
          : null;
      const initialPayments = (paymentStatus === 'paid' || paymentStatus === 'partial')
        ? [{
            at: orderCreatedAt,
            amount: paidAmountFinal || 0,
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
        paidAmount: paidAmountFinal,
        payments: initialPayments,
        archived: archivedIn,
        notifications: [],
        adminNote: '',
        source,
        paymentPreference,
        paymentMode,
        quote: items.some((item) => item.unitPrice == null),
        deliveryMethod,
        deliveryNotes,
        briefing,
        telegramChatId,
        supplierStatus: items.some((it) => Number(it.supplierCost) > 0 || it.mlItemId) ? 'Aguardando compra' : '',
        supplierOrderRef: '',
        supplierRealCost: null,
      };
      pushHistory(order, { at: order.createdAt, type: 'created', by: customer && customer.email ? 'customer' : 'guest', to: reqStatus });

      let created = false;
      for (let attempt = 0; attempt < 8 && !created; attempt += 1) {
        order.protocol = makeProtocol();
        try {
          created = await createOrder(order);
        } catch (err) {
          console.error('orders create error', err);
          created = false;
        }
      }
      if (!created) return sendJson(res, 500, { error: 'Não foi possível registrar o pedido. Tente novamente.' });
      if (requestId) {
        try {
          await redisCommand(['SET', 'koura:idem:' + requestId, order.protocol, 'EX', '86400']);
        } catch (err) {
          console.error('idempotency save error', err);
        }
      }
      const createdByAdmin = Boolean(admin);
      await recordAudit(req, {
        actor: createdByAdmin ? 'staff' : (customer && customer.email ? 'customer' : 'guest'),
        actorEmail: createdByAdmin ? admin.email : (order.email || (customer && customer.email) || ''),
        role: createdByAdmin ? admin.role : (customer && customer.email ? 'customer' : 'guest'),
        action: 'order.create',
        entity: 'order',
        entityId: order.protocol,
        summary: `Pedido criado com ${order.items.length} item(ns) e total ${order.total}.`,
        after: orderAuditSnapshot(order),
        meta: {
          source: order.source,
          deliveryMethod: order.deliveryMethod,
          paymentPreference: order.paymentPreference,
          autoCharge,
          role: createdByAdmin ? admin.role : (customer && customer.email ? 'customer' : 'guest'),
        },
      });

      let payment = null;
      let paymentError = '';
      if (autoCharge && charge.orderBalance(order) > 0.009) {
        try {
          payment = await charge.createCharge(order, {
            req,
            actor: 'staff',
            actorEmail: admin.email,
            role: admin.role,
            includePix: true,
          });
        } catch (err) {
          paymentError = err.message || 'Não foi possível gerar a cobrança automática.';
          console.error('orders auto charge error', err && err.code, err && err.status, err && err.message);
        }
      }
      let whatsappUrl = '';
      if (admin && payment && payment.checkoutUrl) {
        const digits = String(order.whatsapp || '').replace(/\D/g, '');
        if (digits) {
          const full = digits.startsWith('55') ? digits : '55' + digits;
          const message = [
            `Olá! Segue o link para pagamento do pedido ${order.protocol}:`,
            payment.checkoutUrl,
            '',
            'Qualquer dúvida, estamos à disposição.',
          ].join('\n');
          whatsappUrl = `https://wa.me/${full}?text=${encodeURIComponent(message)}`;
        }
      }
      return sendJson(res, 201, {
        ok: true,
        order: publicOrder(order, { admin: Boolean(admin), supplier: canSeeSupplier(admin) }),
        payment: payment ? { ...payment, whatsappUrl } : payment,
        ...(paymentError ? { paymentError } : {}),
      });
    }

    if (req.method === 'PATCH') {
      if (rejectCrossOrigin(req, res)) return;
      const body = await readJsonBody(req);
      const protocol = cleanStr(body.protocol || body.id || (req.query && req.query.id), 40);
      if (!protocol) return sendJson(res, 400, { error: 'Protocolo obrigatório.' });

      const order = await getOrder(protocol);
      if (!order) return sendJson(res, 404, { error: 'Pedido não encontrado.' });
      const beforeAudit = orderAuditSnapshot(order);

      // Cliente autenticado só pode cancelar o próprio pedido, antes da produção e sem pagamento.
      if (!admin) {
        if (!(customer && customer.email)) {
          return sendJson(res, 401, { error: 'Não autenticado.' });
        }
        const action = cleanStr(body.action, 20);
        if (action !== 'cancel') {
          return sendJson(res, 403, { error: 'Ação não permitida.' });
        }
        const email = normalizeEmail(customer.email);
        let profilePhone = '';
        try {
          const raw = await redisGet(`koura:customer:${email}`);
          if (raw) {
            const c = typeof raw === 'string' ? JSON.parse(raw) : raw;
            profilePhone = String(c.whatsapp || '').replace(/\D/g, '').replace(/^55/, '');
          }
        } catch { profilePhone = ''; }
        const orderPhone = String(order.whatsapp || '').replace(/\D/g, '').replace(/^55/, '');
        const owns = normalizeEmail(order.email) === email || Boolean(profilePhone && orderPhone && orderPhone === profilePhone);
        if (!owns) return sendJson(res, 404, { error: 'Pedido não encontrado.' });

        if (order.status === 'cancelado') {
          return sendJson(res, 200, { ok: true, alreadyCanceled: true, order: publicOrder(order) });
        }
        const CUSTOMER_CANCELABLE = ['recebido', 'aguardando_documentos'];
        if (!CUSTOMER_CANCELABLE.includes(order.status)) {
          return sendJson(res, 409, { error: 'Este pedido já entrou em produção. Fale com a gente pelo WhatsApp para cancelar.' });
        }
        const payGroup = paymentGroup(normalizePayment(order.paymentStatus).status);
        if (payGroup !== 'unpaid') {
          return sendJson(res, 409, { error: 'Há pagamento registrado neste pedido. Fale com a gente pelo WhatsApp para solicitar o cancelamento e eventual reembolso.' });
        }

        order.status = 'cancelado';
        order.canceledAt = nowIso();
        order.canceledBy = 'customer';
        order.cancelReason = cleanStr(body.reason, 300);
        order.updatedAt = nowIso();
        pushHistory(order, {
          type: 'cancel',
          by: 'customer',
          from: beforeAudit.status || 'recebido',
          to: 'cancelado',
          note: order.cancelReason || '',
        });
        await saveOrder(order);
        await recordAudit(req, {
          actor: 'customer',
          actorEmail: customer.email,
          action: 'order.cancel',
          entity: 'order',
          entityId: order.protocol,
          summary: `Pedido cancelado pelo cliente${order.cancelReason ? ': ' + order.cancelReason : '.'}`,
          before: beforeAudit,
          after: orderAuditSnapshot(order),
        });
        return sendJson(res, 200, { ok: true, order: publicOrder(order) });
      }

      if (['supplierStatus', 'supplierOrderRef', 'supplierRealCost'].some((field) => body[field] !== undefined) && !canSeeSupplier(admin)) {
        return sendJson(res, 403, { error: 'Seu perfil não pode alterar os bastidores do fornecedor.' });
      }
      if (touchesFinance(body) && !hasCap(admin, 'finance:write')) {
        return sendJson(res, 403, { error: 'Seu perfil não pode alterar valores ou pagamentos.' });
      }
      if (touchesOperations(body) && !hasCap(admin, 'orders:write')) {
        return sendJson(res, 403, { error: 'Seu perfil não pode alterar pedidos.' });
      }
      if (!hasCap(admin, 'orders:write') && !hasCap(admin, 'finance:write')) {
        return sendJson(res, 403, { error: 'Seu perfil não pode alterar pedidos.' });
      }

      const beforeFinance = {
        serviceValue: order.serviceValue,
        officialFee: order.officialFee,
        paidAmount: order.paidAmount,
        paymentStatus: order.paymentStatus,
        finalPrice: order.finalPrice,
      };
      const beforeStatus = order.status;
      const beforePayStatus = String(order.paymentStatus || '');
      const beforeExpectedAt = order.expectedAt || null;
      const beforeTracking = `${order.trackingCode || ''}|${order.trackingUrl || ''}`;
      const beforeSupplier = `${order.supplierStatus || ''}|${order.supplierOrderRef || ''}|${order.supplierRealCost == null ? '' : order.supplierRealCost}`;
      const beforeDeliverablePublished = Boolean(order.deliverable && order.deliverable.published);

      if (body.paymentPreference !== undefined) {
        const pp = cleanStr(body.paymentPreference, 20);
        if (!PAYMENT_PREFERENCES.includes(pp)) return sendJson(res, 400, { error: 'Preferência de pagamento inválida.' });
        order.paymentPreference = pp;
      }
      if (body.paymentMode !== undefined) {
        const pm = cleanStr(body.paymentMode, 20);
        if (pm && !PAYMENT_MODES.includes(pm)) return sendJson(res, 400, { error: 'Forma de pagamento inválida.' });
        order.paymentMode = pm;
      }
      if (body.deliveryMethod !== undefined) {
        const dm = cleanStr(body.deliveryMethod, 20);
        if (!DELIVERY_METHODS.includes(dm)) return sendJson(res, 400, { error: 'Forma de entrega inválida.' });
        order.deliveryMethod = dm;
      }
      if (body.deliveryNotes !== undefined) {
        order.deliveryNotes = cleanStr(body.deliveryNotes, 500);
      }
      if (body.expectedAt !== undefined) {
        const raw = cleanStr(body.expectedAt, 10);
        if (!raw) {
          order.expectedAt = null;
        } else {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(`${raw}T12:00:00`))) {
            return sendJson(res, 400, { error: 'Previsão de entrega inválida (use AAAA-MM-DD).' });
          }
          order.expectedAt = raw;
        }
      }
      if (body.trackingCode !== undefined) {
        order.trackingCode = cleanStr(body.trackingCode, 120);
      }
      if (body.trackingUrl !== undefined) {
        const url = cleanStr(body.trackingUrl, 500);
        if (url && !/^https?:\/\//i.test(url)) {
          return sendJson(res, 400, { error: 'Link de rastreio inválido (use https://).' });
        }
        order.trackingUrl = url;
      }
      if (body.deliverable !== undefined) {
        if (body.deliverable === null) {
          order.deliverable = null;
        } else if (typeof body.deliverable === 'object') {
          const d = body.deliverable;
          const type = DELIVERABLE_TYPES.includes(d.type) ? d.type : 'outro';
          const format = DELIVERABLE_FORMATS.includes(d.format) ? d.format : 'html';
          const title = cleanStr(d.title, 120) || 'Documento';
          const note = cleanStr(d.note, 500);
          const url = cleanStr(d.url, 500);
          const content = String(d.content || '').slice(0, 300000);
          if (format === 'link' && !/^https?:\/\//i.test(url)) {
            return sendJson(res, 400, { error: 'Link do entregável inválido.' });
          }
          if (format !== 'link' && !content) {
            return sendJson(res, 400, { error: 'Conteúdo do entregável vazio.' });
          }
          const published = d.published !== false;
          order.deliverable = {
            type,
            title,
            format,
            content: format === 'link' ? '' : content,
            url: format === 'link' ? url : '',
            note,
            published,
            deliveredAt: published ? ((order.deliverable && order.deliverable.deliveredAt) || nowIso()) : null,
            updatedAt: nowIso(),
          };
        }
      }
      if (body.items !== undefined) {
        const newItems = normalizeItems(body.items);
        if (!newItems.length) return sendJson(res, 400, { error: 'Informe ao menos um item válido.' });
        order.items = newItems;
        order.total = calcTotal(newItems);
      }
      if (body.customerName !== undefined) {
        const n = cleanStr(body.customerName, 120);
        if (n.length < 2) return sendJson(res, 400, { error: 'Nome inválido.' });
        order.customerName = n;
      }
      if (body.whatsapp !== undefined) {
        const w = cleanPhone(body.whatsapp);
        if (w && w.length < 10) return sendJson(res, 400, { error: 'WhatsApp inválido (com DDD).' });
        order.whatsapp = w;
      }
      if (body.email !== undefined) {
        const e = normalizeEmail(body.email);
        if (e && !isValidEmail(e)) return sendJson(res, 400, { error: 'E-mail inválido.' });
        order.email = e;
      }
      if (body.telegramChatId !== undefined) {
        const raw = cleanStr(body.telegramChatId, 40);
        if (raw && !/^-?\d{5,20}$/.test(raw)) {
          return sendJson(res, 400, { error: 'Telegram chat ID inválido.' });
        }
        order.telegramChatId = raw;
      }
      if (body.briefing !== undefined) {
        order.briefing = cleanBriefing(body.briefing);
      }
      if (body.status) {
        const status = cleanStr(body.status, 40);
        if (!ORDER_STATUSES.includes(status)) return sendJson(res, 400, { error: 'Status inválido.' });
        order.status = status;
        if (status === 'cancelado') {
          order.canceledAt = nowIso();
          order.canceledBy = 'admin';
          if (body.reason !== undefined) order.cancelReason = cleanStr(body.reason, 300);
        } else {
          order.canceledAt = null;
          order.canceledBy = '';
          order.cancelReason = '';
        }
      }
      if (body.stage) {
        const stage = cleanStr(body.stage, 40);
        if (!STAGE_TO_STATUS[stage]) return sendJson(res, 400, { error: 'Etapa inválida.' });
        order.status = STAGE_TO_STATUS[stage];
        if (order.status === 'cancelado') {
          order.canceledAt = nowIso();
          order.canceledBy = 'admin';
          if (body.reason !== undefined) order.cancelReason = cleanStr(body.reason, 300);
        } else {
          order.canceledAt = null;
          order.canceledBy = '';
          order.cancelReason = '';
        }
      }
      if (body.amount !== undefined && body.serviceValue === undefined) {
        const v = parseMoney(body.amount);
        if (Number.isNaN(v)) return sendJson(res, 400, { error: 'Valor inválido.' });
        order.serviceValue = v;
        const of = order.officialFee;
        order.finalPrice = (v != null || of != null) ? round2((v || 0) + (of || 0)) : null;
      }
      if (body.internalNote !== undefined && body.adminNote === undefined) {
        order.adminNote = cleanStr(body.internalNote, 1000);
      }
      if (body.lastWhatsAppAction && typeof body.lastWhatsAppAction === 'object') {
        const type = cleanStr(body.lastWhatsAppAction.type, 20) || 'notification';
        const at = cleanStr(body.lastWhatsAppAction.at, 40) || nowIso();
        if (!Array.isArray(order.notifications)) order.notifications = [];
        order.notifications.push({ type, at });
        if (order.notifications.length > 20) order.notifications = order.notifications.slice(-20);
      }
      const round2 = (n) => Math.round(n * 100) / 100;
      const parseMoney = (v) => {
        if (v === null || v === '') return null;
        const n = Number(v);
        return Number.isFinite(n) && n >= 0 && n <= 1000000 ? round2(n) : NaN;
      };

      let supplierCostChanged = false;
      if (body.supplierStatus !== undefined) {
        const st = cleanStr(body.supplierStatus, 40);
        if (st && !SUPPLIER_STATUSES.includes(st)) {
          return sendJson(res, 400, { error: 'Status de repasse inválido.' });
        }
        order.supplierStatus = st;
      }
      if (body.supplierOrderRef !== undefined) {
        order.supplierOrderRef = cleanStr(body.supplierOrderRef, 120);
      }
      if (body.supplierRealCost !== undefined) {
        const v = parseMoney(body.supplierRealCost);
        if (Number.isNaN(v)) return sendJson(res, 400, { error: 'Custo real do fornecedor inválido.' });
        order.supplierRealCost = v;
        supplierCostChanged = true;
      }

      if (body.serviceValue !== undefined) {
        const v = parseMoney(body.serviceValue);
        if (Number.isNaN(v)) return sendJson(res, 400, { error: 'Valor do serviço inválido.' });
        order.serviceValue = v;
      }
      if (body.officialFee !== undefined) {
        const v = parseMoney(body.officialFee);
        if (Number.isNaN(v)) return sendJson(res, 400, { error: 'Repasse/taxa inválido.' });
        order.officialFee = v;
      }
      if (body.paymentStatus !== undefined) {
        const raw = cleanStr(body.paymentStatus, 40).toLowerCase();
        if (!LEGACY_PAYMENT[raw]) return sendJson(res, 400, { error: 'Status financeiro inválido.' });
        const pay = normalizePayment(raw);
        order.paymentStatus = pay.status;
        if (body.paymentMethod === undefined && pay.method) order.paymentMethod = pay.method;

        if (pay.status === 'paid' || pay.status === 'partial') {
          const orderTotalValue = order.finalPrice != null
            ? Number(order.finalPrice) || 0
            : (order.serviceValue != null || order.officialFee != null)
              ? (Number(order.serviceValue) || 0) + (Number(order.officialFee) || 0)
              : calcTotal(order.items || []);
          const previousPaid = Number(order.paidAmount) || 0;
          const informed = Number(body.paidAmount != null && body.paidAmount !== '' ? body.paidAmount : previousPaid);
          const amount = pay.status === 'paid'
            ? Math.max(0, round2(orderTotalValue - previousPaid))
            : Math.max(0, round2((Number.isFinite(informed) ? informed : previousPaid) - previousPaid));
          order.payments = Array.isArray(order.payments) ? order.payments : [];
          if (amount > 0) {
            order.payments.push({
              at: nowIso(),
              amount: round2(amount),
              method: order.paymentMethod || '',
              status: pay.status,
            });
          }
          if (order.payments.length > 50) order.payments = order.payments.slice(-50);
          order.paidAt = nowIso();
          order.paidAmount = pay.status === 'paid'
            ? Math.max(previousPaid, round2(orderTotalValue))
            : Math.min(orderTotalValue, round2(previousPaid + amount));
        } else {
          order.paidAt = null;
          order.paidAmount = null;
        }
      }
      if (body.paymentMethod !== undefined) {
        const pm = cleanStr(body.paymentMethod, 20);
        if (!PAYMENT_METHODS.includes(pm)) return sendJson(res, 400, { error: 'Forma de pagamento inválida.' });
        order.paymentMethod = pm;
      }
      if (body.paidAmount !== undefined && body.paidAmount !== null && body.paidAmount !== '') {
        const v = parseMoney(body.paidAmount);
        if (Number.isNaN(v)) return sendJson(res, 400, { error: 'Valor pago inválido.' });
        order.paidAmount = v;
        if (body.paymentStatus === undefined && (order.paymentStatus === 'partial' || order.paymentStatus === 'paid')) {
          order.payments = Array.isArray(order.payments) ? order.payments : [];
          order.payments.push({
            at: nowIso(),
            amount: Number(v || 0),
            method: order.paymentMethod || '',
            status: order.paymentStatus,
          });
          if (order.payments.length > 50) order.payments = order.payments.slice(-50);
          order.paidAt = nowIso();
        }
      }
      if (body.archived !== undefined) {
        order.archived = Boolean(body.archived);
      }
      if (body.notification !== undefined) {
        const type = cleanStr(body.notification, 20);
        const allowedNotify = ['data', 'charge', 'delivery'];
        if (!allowedNotify.includes(type)) return sendJson(res, 400, { error: 'Tipo de notificação inválido.' });
        if (!Array.isArray(order.notifications)) order.notifications = [];
        order.notifications.push({ type, at: nowIso() });
        if (order.notifications.length > 20) {
          order.notifications = order.notifications.slice(-20);
        }
      }
      if (body.finalPrice !== undefined) {
        const fp = parseMoney(body.finalPrice);
        if (Number.isNaN(fp)) return sendJson(res, 400, { error: 'Valor fechado inválido.' });
        order.finalPrice = fp;
        if (Number(fp || 0) > 0) order.quote = false;
      }

      // total cobrado = serviço + repasse (quando informados)
      if (body.serviceValue !== undefined || body.officialFee !== undefined) {
        const sv = order.serviceValue;
        const of = order.officialFee;
        order.finalPrice = (sv != null || of != null) ? round2((sv || 0) + (of || 0)) : null;
        if (Number(order.finalPrice || 0) > 0) order.quote = false;
      }
      if (body.adminNote !== undefined) {
        order.adminNote = cleanStr(body.adminNote, 1000);
      }
      const finChanged = [];
      ['serviceValue', 'officialFee', 'paidAmount', 'paymentStatus', 'finalPrice'].forEach((field) => {
        if (JSON.stringify(beforeFinance[field]) !== JSON.stringify(order[field])) {
          finChanged.push({ field, from: beforeFinance[field], to: order[field] });
        }
      });
      if (finChanged.length) {
        order.financeAudit = Array.isArray(order.financeAudit) ? order.financeAudit : [];
        finChanged.forEach((c) => order.financeAudit.push({ ...c, at: nowIso(), by: 'admin' }));
        if (order.financeAudit.length > 100) order.financeAudit = order.financeAudit.slice(-100);
      }

      if (order.status !== beforeStatus) {
        pushHistory(order, {
          type: order.status === 'cancelado' ? 'cancel' : 'status',
          by: 'admin',
          from: beforeStatus,
          to: order.status,
          note: order.status === 'cancelado' ? (order.cancelReason || '') : '',
        });
      }
      if (String(order.paymentStatus || '') !== beforePayStatus) {
        pushHistory(order, { type: 'payment', by: 'admin', from: beforePayStatus, to: String(order.paymentStatus || '') });
      }
      if ((order.expectedAt || null) !== beforeExpectedAt) {
        pushHistory(order, { type: 'due', by: 'admin', from: beforeExpectedAt, to: order.expectedAt || null });
      }
      if (`${order.trackingCode || ''}|${order.trackingUrl || ''}` !== beforeTracking) {
        pushHistory(order, { type: 'tracking', by: 'admin' });
      }
      if (`${order.supplierStatus || ''}|${order.supplierOrderRef || ''}|${order.supplierRealCost == null ? '' : order.supplierRealCost}` !== beforeSupplier) {
        pushHistory(order, { type: 'supplier', by: 'admin' });
      }
      if (!beforeDeliverablePublished && order.deliverable && order.deliverable.published) {
        pushHistory(order, { type: 'deliverable', by: 'admin', note: order.deliverable.title || '' });
      }

      order.updatedAt = nowIso();
      await saveOrder(order);
      try {
        const isPaid = String(order.paymentStatus || '') === 'paid';
        if (isPaid) {
          await supplierCosts.recordForOrder(order);
          if (supplierCostChanged) {
            await supplierCosts.updateRealCostForOrder(order.protocol, order.supplierRealCost);
          }
        } else if (String(beforeAudit.paymentStatus || '') === 'paid') {
          await supplierCosts.removeForOrder(order.protocol);
        }
        if (supplierCostChanged && !isPaid) {
          await supplierCosts.updateRealCostForOrder(order.protocol, order.supplierRealCost);
        }
      } catch (err) {
        console.error('supplier cost sync error', err && err.message);
      }
      const afterAudit = orderAuditSnapshot(order);
      const changed = Object.keys(afterAudit).filter((key) => JSON.stringify(beforeAudit[key]) !== JSON.stringify(afterAudit[key]));
      const manualPayment = Boolean(
        admin &&
        body.paymentStatus !== undefined &&
        ['paid', 'partial'].includes(String(order.paymentStatus || '')) &&
        beforeAudit.paymentStatus !== order.paymentStatus
      );
      await recordAudit(req, {
        actor: 'admin',
        actorEmail: admin.email,
        role: admin.role,
        action: order.status === 'cancelado' && beforeAudit.status !== 'cancelado'
          ? 'order.cancel'
          : manualPayment
            ? 'manual_payment_confirmed'
            : 'order.update',
        entity: 'order',
        entityId: order.protocol,
        summary: manualPayment
          ? `Pagamento confirmado manualmente (${order.paymentStatus}; R$ ${Number(order.paidAmount || 0).toFixed(2)}).`
          : changed.length
            ? `Pedido atualizado pelo admin (${changed.join(', ')}).`
            : 'Pedido salvo pelo admin sem alterações detectadas.',
        before: beforeAudit,
        after: afterAudit,
        meta: {
          role: admin.role,
          protocol: order.protocol,
          paymentStatus: order.paymentStatus || '',
          paidAmount: order.paidAmount != null ? order.paidAmount : null,
          manualPayment,
        },
      });
      return sendJson(res, 200, { ok: true, order: publicOrder(order, { admin: true, supplier: canSeeSupplier(admin) }) });
    }

    res.setHeader('Allow', 'GET, POST, PATCH');
    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (err) {
    console.error('api/orders error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
