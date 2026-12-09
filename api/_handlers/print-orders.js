// api/print-orders.js — pedido direto da calculadora pública (preço validado no servidor)
const {
  getCustomerSessionVerified,
  normalizeEmail,
  isValidEmail,
  readJsonBody,
  sendJson,
  rejectCrossOrigin,
} = require('../_lib/auth');
const { rateLimit, getClientIp, hasRedis, redisGet, redisCommand } = require('../_lib/redis');
const { createOrder, getOrder } = require('../_lib/orders-store');
const charge = require('../_lib/mp-charge');
const { getPrices, savePrices, resetPrices, normalize, calculateQuote } = require('../_lib/print-prices');
const { recordAudit, pick } = require('../_lib/audit');
const { authorize } = require('../_lib/rbac');
const { normalizePhoneBR } = require('../_lib/phone');

function cleanStr(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max);
}

function digits(v) {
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

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });

    // Tabela de preços compartilhada no mesmo endpoint para respeitar o limite de funções.
    const isPrices = String((req.query && req.query.prices) || '') === '1';
    if (isPrices) {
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
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return sendJson(res, 405, { error: 'Método não permitido.' });
    }
    if (rejectCrossOrigin(req, res)) return;

    const ip = getClientIp(req);
    const rl = await rateLimit(`print-order:${ip}`, 10, 60 * 15);
    if (!rl.ok) {
      res.setHeader('Retry-After', String(rl.reset || 900));
      return sendJson(res, 429, { error: 'Muitas tentativas. Aguarde alguns minutos.' });
    }

    const body = await readJsonBody(req);
    const name = cleanStr(body.name, 120);
    const whatsapp = normalizePhoneBR(body.whatsapp);
    const email = normalizeEmail(body.email);
    if (name.length < 2) return sendJson(res, 400, { error: 'Informe seu nome.' });
    if (whatsapp.length < 10) return sendJson(res, 400, { error: 'Informe o WhatsApp com DDD.' });
    if (email && !isValidEmail(email)) return sendJson(res, 400, { error: 'E-mail inválido.' });

    const { prices } = await getPrices();
    const quote = calculateQuote(body, prices);
    if (!Number.isFinite(quote.total) || quote.total <= 0) {
      return sendJson(res, 400, { error: 'Não foi possível calcular o orçamento.' });
    }

    const requestId = cleanStr(body.requestId, 80);
    if (requestId && !/^[A-Za-z0-9_-]{8,80}$/.test(requestId)) {
      return sendJson(res, 400, { error: 'Identificador de requisição inválido.' });
    }
    if (requestId) {
      try {
        const saved = await redisGet('koura:idem:' + requestId);
        if (saved) {
          const existing = await getOrder(saved);
          return sendJson(res, 200, {
            ok: true,
            protocol: saved,
            duplicate: true,
            total: existing ? Number(existing.finalPrice || existing.total || 0) : null,
            payment: existing ? charge.publicCharge(existing) : null,
          });
        }
      } catch (err) {
        console.error('print order idempotency read error', err);
      }
    }

    const customer = await getCustomerSessionVerified(req);
    const ownerEmail = customer && customer.email ? normalizeEmail(customer.email) : email;
    const itemName = `Impressão ${quote.paperLabel} · ${quote.color ? 'colorida' : 'P&B'} · ${quote.sidesLabel} · ${quote.finishLabel} · ${quote.pages} pág. × ${quote.copies} cópia(s)`;
    const notes = [
      'Pedido criado pela calculadora do site.',
      `Papel: ${quote.paperLabel}`,
      `Cor: ${quote.color ? 'colorido' : 'preto e branco'}`,
      `Impressão: ${quote.sidesLabel}`,
      `Páginas: ${quote.pages} · Cópias: ${quote.copies} (${quote.printed} páginas)`,
      `Acabamento: ${quote.finishLabel}`,
      `Subtotal: R$ ${quote.printing.toFixed(2)}`,
      quote.discount > 0.005 ? `Desconto por volume: - R$ ${quote.discount.toFixed(2)}` : '',
      `Total estimado: R$ ${quote.total.toFixed(2)}`,
      cleanStr(body.notes, 500),
    ].filter(Boolean).join('\n');

    const createdAt = nowIso();
    const order = {
      protocol: makeProtocol(),
      createdAt,
      updatedAt: createdAt,
      status: 'recebido',
      customerName: name,
      email: ownerEmail || '',
      whatsapp,
      notes,
      items: [{
        id: 'impressao-calculada',
        name: itemName,
        qty: 1,
        unitPrice: quote.total,
        unit: '',
      }],
      total: quote.total,
      finalPrice: quote.total,
      serviceValue: quote.total,
      officialFee: null,
      paymentStatus: 'unpaid',
      paymentMethod: '',
      paidAt: null,
      paidAmount: null,
      payments: [],
      archived: false,
      notifications: [],
      adminNote: '',
      source: 'site',
      paymentPreference: 'pix',
      deliveryMethod: 'whatsapp',
      deliveryNotes: '',
      expectedAt: null,
      trackingCode: '',
      trackingUrl: '',
      history: [{ at: createdAt, type: 'created', by: customer && customer.email ? 'customer' : 'guest', to: 'recebido' }],
    };

    let created = false;
    for (let attempt = 0; attempt < 8 && !created; attempt += 1) {
      order.protocol = makeProtocol();
      try {
        created = await createOrder(order);
      } catch (err) {
        console.error('print order create error', err);
        created = false;
      }
    }
    if (!created) return sendJson(res, 500, { error: 'Não foi possível registrar o pedido. Tente novamente.' });

    if (requestId) {
      try {
        await redisCommand(['SET', 'koura:idem:' + requestId, order.protocol, 'EX', '86400']);
      } catch (err) {
        console.error('print order idempotency save error', err);
      }
    }

    await recordAudit(req, {
      actor: customer && customer.email ? 'customer' : 'guest',
      actorEmail: ownerEmail || '',
      action: 'order.create',
      entity: 'order',
      entityId: order.protocol,
      summary: `Pedido criado pela calculadora: ${quote.paperLabel}, ${quote.pages} pág. × ${quote.copies}, total R$ ${quote.total.toFixed(2)}.`,
      after: {
        protocol: order.protocol,
        status: order.status,
        paymentStatus: order.paymentStatus,
        finalPrice: order.finalPrice,
        items: order.items,
      },
      meta: { source: 'site', calculator: true },
    });

    let payment = null;
    let paymentError = '';
    const actor = customer && customer.email ? 'customer' : 'guest';
    try {
      payment = await charge.createCharge(order, {
        req,
        actor,
        actorEmail: ownerEmail || '',
        role: actor,
        includePix: true,
      });
    } catch (err) {
      paymentError = err.message || 'Não foi possível gerar a cobrança online agora.';
      console.error('print order charge error', err && err.code, err && err.status, err && err.message);
    }

    return sendJson(res, 201, {
      ok: true,
      protocol: order.protocol,
      total: quote.total,
      payment,
      ...(paymentError ? { paymentError } : {}),
      quote: {
        paper: quote.paperLabel,
        color: quote.color ? 'colorido' : 'P&B',
        sides: quote.sidesLabel,
        pages: quote.pages,
        copies: quote.copies,
        finish: quote.finishLabel,
        total: quote.total,
      },
    });
  } catch (err) {
    console.error('api/print-orders error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
