// api/_lib/mp-charge.js
// Cobrança Mercado Pago (Checkout Pro + Pix transparente) e liquidação de pagamentos.
// Toda cobrança usa exclusivamente o token OAuth da conta recebedora.
const mp = require('./mercadopago');
const store = require('./mp-store');
const { saveOrder } = require('./orders-store');
const { recordAudit } = require('./audit');
const { localPhoneBR } = require('./phone');

function nowIso() {
  return new Date().toISOString();
}

function round2(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function orderBalance(order) {
  const total = order.finalPrice != null
    ? Number(order.finalPrice) || 0
    : (order.serviceValue != null || order.officialFee != null)
      ? (Number(order.serviceValue) || 0) + (Number(order.officialFee) || 0)
      : Number(order.total) || 0;
  const status = String(order.paymentStatus || 'unpaid').toLowerCase();
  if (status === 'paid') return 0;
  if (status === 'partial') return Math.max(0, round2(total - (Number(order.paidAmount) || 0)));
  return round2(total);
}

function methodFromPayment(payment) {
  const type = String((payment && payment.payment_type_id) || '').toLowerCase();
  if (type === 'credit_card' || type === 'debit_card') return 'cartao';
  if (type === 'pix' || type === 'bank_transfer') return 'pix';
  return '';
}

function pushHistory(order, entry) {
  if (!order || typeof order !== 'object') return;
  order.history = Array.isArray(order.history) ? order.history : [];
  order.history.push({ at: entry.at || nowIso(), ...entry });
  if (order.history.length > 60) order.history = order.history.slice(-60);
}

function terminalPaymentStatus(status) {
  return ['rejected', 'cancelled', 'refunded', 'charged_back'].includes(String(status || '').toLowerCase());
}

function publicCharge(order) {
  const mpData = order.mp || {};
  return {
    protocol: order.protocol,
    checkoutUrl: order.checkoutUrl || mpData.checkoutUrl || mpData.initPoint || '',
    preferenceId: order.mpPreferenceId || mpData.preferenceId || '',
    paymentId: order.mpPaymentId || (order.mpPayment && order.mpPayment.id) || '',
    pixCopiaECola: order.pixCopiaECola || mpData.pixCopiaECola || '',
    pixQrCodeBase64: order.pixQrCodeBase64 || mpData.pixQrCodeBase64 || '',
    expiresAt: order.paymentExpiresAt || order.expiresAt || mpData.expiresAt || '',
    balance: mpData.balance != null ? Number(mpData.balance) : orderBalance(order),
    fee: Number(mpData.feeAmount) || 0,
    feePercentage: Number(mpData.feePercentage) || 0,
  };
}

function expired(value) {
  if (!value) return false;
  const t = Date.parse(value);
  return Number.isFinite(t) && t <= Date.now();
}

async function createPixPayment(order, connection, balance, sellerId) {
  const email = String(order.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) return null;
  const firstName = String(order.customerName || '').trim().split(/\s+/)[0] || '';
  const body = {
    transaction_amount: balance,
    description: `Pedido ${order.protocol} — Kōura Impressões`,
    payment_method_id: 'pix',
    external_reference: order.protocol,
    notification_url: mp.webhookUrl(),
    date_of_expiration: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    payer: {
      email,
      ...(firstName ? { first_name: firstName.slice(0, 60) } : {}),
    },
    metadata: {
      protocol: order.protocol,
      seller_id: sellerId,
      platform: 'koura',
    },
  };
  const payment = await mp.createPayment(
    connection.accessToken,
    body,
    `mp-pix-${order.protocol}-${Math.round(balance * 100)}-${Date.now()}`
  );
  const tx = (payment && payment.point_of_interaction && payment.point_of_interaction.transaction_data) || {};
  return {
    id: String(payment && payment.id || ''),
    status: String(payment && payment.status || 'pending').toLowerCase(),
    statusDetail: String(payment && payment.status_detail || ''),
    copiaECola: String(tx.qr_code || ''),
    qrCodeBase64: String(tx.qr_code_base64 || ''),
    ticketUrl: String(tx.ticket_url || ''),
    expiresAt: String(payment && payment.date_of_expiration || ''),
  };
}

/**
 * Cria/reaproveita a cobrança de um pedido.
 * Opções: req, actor, actorEmail, includePix, forceNew.
 * Erros carregam status/code para o handler traduzir em HTTP.
 */
async function createCharge(order, options = {}) {
  if (!order || !order.protocol) {
    const err = new Error('Pedido inválido para cobrança.');
    err.status = 400;
    throw err;
  }
  if (order.status === 'cancelado') {
    const err = new Error('Este pedido foi cancelado e não pode ser cobrado.');
    err.status = 409;
    throw err;
  }

  const balance = orderBalance(order);
  if (balance <= 0.009) {
    const err = new Error('Este pedido já está quitado.');
    err.status = 409;
    throw err;
  }

  const sellerId = store.defaultSellerId();
  const testMode = options.testMode === true;
  let connection;
  if (testMode) {
    const testToken = mp.testAccessToken();
    if (!mp.testModeEnabled() || !testToken) {
      const err = new Error('Modo sandbox do Mercado Pago não configurado. Defina MERCADOPAGO_TEST_MODE=true e MERCADOPAGO_TEST_ACCESS_TOKEN na Vercel.');
      err.status = 409;
      err.code = 'mp_test_not_configured';
      throw err;
    }
    connection = { accessToken: testToken, liveMode: false, source: 'test', sellerId };
  } else {
    try {
      connection = await store.getValidReceiverToken();
    } catch (err) {
      const out = new Error(
        err && err.code === 'reconnect_required'
          ? 'O recebimento online está temporariamente indisponível. Fale com a gente pelo WhatsApp.'
          : 'Não foi possível iniciar o pagamento online agora. Tente novamente ou fale pelo WhatsApp.'
      );
      out.status = err && (err.code === 'reconnect_required' || err.code === 'mp_refresh_busy') ? 409 : 503;
      throw out;
    }
  }
  if (!connection || !connection.accessToken) {
    const err = new Error('O pagamento online ainda não está ativado. Fale com a gente pelo WhatsApp.');
    err.status = 409;
    throw err;
  }
  if (!testMode && connection.liveMode !== true && !mp.allowTestCheckout()) {
    const err = new Error('O pagamento online está em modo de teste desativado. Fale com a gente pelo WhatsApp.');
    err.status = 409;
    throw err;
  }

  const includePix = options.includePix !== false && !testMode;
  const reused = Boolean(
    !options.forceNew &&
    order.mp &&
    order.mp.checkoutUrl &&
    order.mp.sellerId === sellerId &&
    Number(order.mp.balance) === balance &&
    !expired(order.mp.expiresAt) &&
    !terminalPaymentStatus(order.mpPayment && order.mpPayment.status)
  );

  if (reused) {
    // Se a preferência já existe mas o Pix ainda não foi gerado, completa o Pix.
    if (includePix && (!order.pixCopiaECola || expired(order.paymentExpiresAt)) && !terminalPaymentStatus(order.mpPayment && order.mpPayment.status)) {
      try {
        const pix = await createPixPayment(order, connection, balance, sellerId);
        if (pix && pix.id) {
          order.mpPaymentId = pix.id;
          order.pixCopiaECola = pix.copiaECola;
          order.pixQrCodeBase64 = pix.qrCodeBase64;
          order.paymentExpiresAt = pix.expiresAt;
          order.mpPayment = {
            id: pix.id,
            status: pix.status,
            statusDetail: pix.statusDetail,
            method: 'pix',
            amount: balance,
            liveMode: connection.liveMode === true,
            externalReference: order.protocol,
            at: nowIso(),
            updatedAt: nowIso(),
          };
          order.mp.pixCopiaECola = pix.copiaECola;
          order.mp.pixQrCodeBase64 = pix.qrCodeBase64;
          order.mp.paymentId = pix.id;
          order.mp.expiresAt = pix.expiresAt || order.mp.expiresAt;
          order.lastChargeBy = options.actorEmail || options.actor || '';
          order.lastChargeAt = nowIso();
          order.lastChargeRole = options.role || '';
          order.updatedAt = nowIso();
          await saveOrder(order);
        }
      } catch (err) {
        console.error('mp pix reuse error', err && err.code, err && err.message);
      }
    }
    return { ok: true, reused: true, ...publicCharge(order) };
  }

  const fee = mp.platformFee(balance);
  const summary = (order.items || [])
    .map((item) => `${item.qty}x ${item.name}`)
    .join(', ')
    .slice(0, 240);
  const backBase = `${mp.siteUrl()}/conta`;
  const preference = {
    items: [{
      id: order.protocol,
      title: `Pedido ${order.protocol} — Kōura Impressões`,
      description: summary || 'Serviços gráficos e digitais',
      quantity: 1,
      currency_id: 'BRL',
      unit_price: balance,
    }],
    external_reference: order.protocol,
    notification_url: mp.webhookUrl(),
    back_urls: {
      success: `${backBase}?mp=success&pedido=${encodeURIComponent(order.protocol)}`,
      pending: `${backBase}?mp=pending&pedido=${encodeURIComponent(order.protocol)}`,
      failure: `${backBase}?mp=failure&pedido=${encodeURIComponent(order.protocol)}`,
    },
    auto_return: 'approved',
    statement_descriptor: 'KOURA IMPRESSOES',
    metadata: {
      protocol: order.protocol,
      seller_id: sellerId,
      platform_fee: fee.amount,
    },
  };
  const email = String(order.email || '').trim().toLowerCase();
  if (email.includes('@')) {
    const digits = localPhoneBR(order.whatsapp);
    preference.payer = {
      name: order.customerName || '',
      email,
      ...(digits.length >= 10 ? { phone: { area_code: digits.slice(0, 2), number: digits.slice(2) } } : {}),
    };
  }
  if (fee.amount > 0) preference.marketplace_fee = fee.amount;

  let created;
  try {
    created = await mp.createPreference(
      connection.accessToken,
      preference,
      `mp-${order.protocol}-${Math.round(balance * 100)}-${Date.now()}`
    );
  } catch (err) {
    console.error('mp preference error', err && err.code, err && err.message);
    const out = new Error('O Mercado Pago não conseguiu gerar o pagamento agora. Tente novamente em instantes.');
    out.status = 502;
    throw out;
  }

  const preferSandbox = connection.liveMode !== true && Boolean(created.sandbox_init_point);
  const checkoutUrl = preferSandbox
    ? created.sandbox_init_point
    : (created.init_point || created.sandbox_init_point || '');
  if (!checkoutUrl) {
    const err = new Error('O Mercado Pago não retornou o link de pagamento.');
    err.status = 502;
    throw err;
  }

  let pix = null;
  if (includePix) {
    try {
      pix = await createPixPayment(order, connection, balance, sellerId);
    } catch (err) {
      // A preferência continua válida mesmo se o Pix transparente falhar.
      console.error('mp pix error', err && err.code, err && err.message);
    }
  }

  const now = nowIso();
  const expiresAt = (pix && pix.expiresAt) || created.expiration_date_to || '';
  order.mpPreferenceId = created.id || '';
  order.mpPaymentId = pix && pix.id ? pix.id : '';
  order.checkoutUrl = checkoutUrl;
  order.pixCopiaECola = pix ? pix.copiaECola : '';
  order.pixQrCodeBase64 = pix ? pix.qrCodeBase64 : '';
  order.paymentExpiresAt = expiresAt;
  order.lastChargeBy = options.actorEmail || options.actor || '';
  order.lastChargeAt = now;
  order.lastChargeRole = options.role || '';
  order.mp = {
    createdBy: order.lastChargeBy,
    createdByRole: order.lastChargeRole,
    preferenceId: created.id || '',
    checkoutUrl,
    initPoint: checkoutUrl,
    sandboxInitPoint: created.sandbox_init_point || '',
    sellerId,
    feePercentage: fee.percentage,
    feeAmount: fee.amount,
    balance,
    liveMode: connection.liveMode === true,
    paymentId: pix && pix.id ? pix.id : '',
    pixCopiaECola: pix ? pix.copiaECola : '',
    pixQrCodeBase64: pix ? pix.qrCodeBase64 : '',
    expiresAt,
    createdAt: now,
  };
  if (pix && pix.id) {
    order.mpPayment = {
      id: pix.id,
      status: pix.status,
      statusDetail: pix.statusDetail,
      method: 'pix',
      amount: balance,
      liveMode: connection.liveMode === true,
      externalReference: order.protocol,
      at: now,
      updatedAt: now,
    };
  }
  order.updatedAt = now;
  pushHistory(order, {
    type: 'payment',
    by: options.actor || 'system',
    note: 'Cobrança do Mercado Pago gerada.',
  });
  await saveOrder(order);

  await recordAudit(options.req || null, {
    actor: options.actor || 'system',
    actorEmail: options.actorEmail || order.email || '',
    action: 'charge_created',
    role: options.role || '',
    entity: 'order',
    entityId: order.protocol,
    summary: `Cobrança criada (R$ ${balance.toFixed(2)}; comissão R$ ${fee.amount.toFixed(2)}; Pix ${pix ? 'sim' : 'não'}).`,
    meta: {
      role: options.role || '',
      preferenceId: created.id || '',
      paymentId: pix && pix.id ? pix.id : '',
      sellerId,
      feePercentage: fee.percentage,
      hasPix: Boolean(pix),
    },
  });

  return { ok: true, reused: false, ...publicCharge(order), fee: fee.amount, feePercentage: fee.percentage };
}

/**
 * Aplica um pagamento (webhook ou simulação) ao pedido e devolve o antes/depois.
 * Não salva o pedido; o chamador decide quando persistir.
 */
function applyPaymentToOrder(order, payment, connection = {}) {
  const paymentId = String((payment && payment.id) || '');
  const status = String((payment && payment.status) || '').toLowerCase();
  const statusDetail = String((payment && payment.status_detail) || '');
  const amount = round2(payment && payment.transaction_amount);
  const method = methodFromPayment(payment);
  const before = {
    status: order.status || 'recebido',
    paymentStatus: order.paymentStatus || 'unpaid',
    paidAmount: order.paidAmount != null ? order.paidAmount : null,
    paymentMethod: order.paymentMethod || '',
    mpPaymentStatus: order.mpPayment ? order.mpPayment.status : '',
  };

  order.mpPayment = {
    id: paymentId,
    status,
    statusDetail,
    method,
    amount,
    fee: round2(((payment && payment.fee_details) || []).reduce((sum, f) => sum + (Number(f.amount) || 0), 0)),
    liveMode: connection.liveMode === true,
    externalReference: order.protocol,
    at: (payment && (payment.date_approved || payment.date_created)) || nowIso(),
    updatedAt: nowIso(),
  };

  if (status === 'approved') {
    const total = order.finalPrice != null
      ? Number(order.finalPrice) || 0
      : (order.serviceValue != null || order.officialFee != null)
        ? (Number(order.serviceValue) || 0) + (Number(order.officialFee) || 0)
        : Number(order.total) || 0;
    const previousPaid = Number(order.paidAmount) || 0;
    const balance = orderBalance(order);
    const paid = balance > 0 ? Math.min(amount, balance) : amount;
    const full = balance <= 0 || amount + 0.01 >= balance;
    order.paymentStatus = full ? 'paid' : 'partial';
    order.paidAmount = full
      ? Math.min(total, round2(previousPaid + amount))
      : round2(previousPaid + paid);
    order.paidAt = (payment && payment.date_approved) || nowIso();
    if (method) order.paymentMethod = method;
    order.payments = Array.isArray(order.payments) ? order.payments : [];
    order.payments.push({
      at: order.paidAt,
      amount: round2(amount),
      method: method || order.paymentMethod || '',
      status: full ? 'paid' : 'partial',
      provider: 'mercadopago',
      paymentId,
    });
    if (order.payments.length > 50) order.payments = order.payments.slice(-50);
    order.paymentAlert = null;

    const autoAdvance = String(mp.env('MERCADOPAGO_AUTO_ADVANCE_STATUS', 'true')).toLowerCase() !== 'false';
    if (autoAdvance && ['recebido', 'aguardando_pagamento'].includes(order.status || 'recebido')) {
      order.status = 'em_andamento';
      pushHistory(order, {
        type: 'status',
        by: 'mercadopago',
        from: before.status,
        to: 'em_andamento',
        note: 'Pagamento aprovado; pedido em produção.',
      });
    }
    pushHistory(order, {
      type: 'payment',
      by: 'mercadopago',
      from: before.paymentStatus,
      to: order.paymentStatus,
      note: `Pagamento ${paymentId} aprovado via Mercado Pago.`,
    });
  } else if (['pending', 'in_process', 'authorized'].includes(status)) {
    if ((order.status || 'recebido') === 'recebido') {
      order.status = 'aguardando_pagamento';
      pushHistory(order, {
        type: 'status',
        by: 'mercadopago',
        from: before.status,
        to: 'aguardando_pagamento',
        note: 'Aguardando confirmação do pagamento online.',
      });
    }
    pushHistory(order, {
      type: 'payment',
      by: 'mercadopago',
      note: `Pagamento ${paymentId} em análise (${status}).`,
    });
  } else if (['refunded', 'charged_back', 'cancelled'].includes(status)) {
    const wasMercadoPago = Array.isArray(order.payments) &&
      order.payments.some((p) => p && String(p.paymentId) === paymentId);
    if (wasMercadoPago) {
      order.paymentStatus = 'unpaid';
      order.paidAmount = null;
      order.paidAt = null;
      order.payments = [{
        at: nowIso(),
        amount: 0,
        method: method || order.paymentMethod || '',
        status,
        provider: 'mercadopago',
        paymentId,
      }];
    }
    order.paymentAlert = {
      type: status,
      at: nowIso(),
      paymentId,
      message: status === 'refunded'
        ? 'Pagamento reembolsado no Mercado Pago.'
        : status === 'charged_back'
          ? 'Pagamento contestado/chargeback no Mercado Pago.'
          : 'Pagamento cancelado no Mercado Pago.',
    };
    pushHistory(order, {
      type: 'payment',
      by: 'mercadopago',
      from: before.paymentStatus,
      to: order.paymentStatus,
      note: `${order.paymentAlert.message} (${paymentId}).`,
    });
  } else {
    pushHistory(order, {
      type: 'payment',
      by: 'mercadopago',
      note: `Pagamento ${paymentId} atualizado para ${status || 'sem status'}${statusDetail ? ` (${statusDetail})` : ''}.`,
    });
  }

  order.updatedAt = nowIso();
  return {
    before,
    after: {
      status: order.status || 'recebido',
      paymentStatus: order.paymentStatus || 'unpaid',
      paidAmount: order.paidAmount != null ? order.paidAmount : null,
      paymentMethod: order.paymentMethod || '',
      mpPaymentStatus: status,
    },
  };
}

module.exports = {
  orderBalance,
  publicCharge,
  createCharge,
  applyPaymentToOrder,
  terminalPaymentStatus,
  round2,
  methodFromPayment,
};
