// api/_handlers/mercadopago.js
// Integração Mercado Pago (Marketplace/Split 1:1) — OAuth, checkout e webhook.
const crypto = require('crypto');
const {
  getStaffSession,
  getCustomerSessionVerified,
  normalizeEmail,
  readJsonBody,
  sendJson,
  rejectCrossOrigin,
} = require('../_lib/auth');
const { rateLimit, getClientIp, hasRedis, redisGet, redisCommand } = require('../_lib/redis');
const { getOrder, saveOrder } = require('../_lib/orders-store');
const { recordAudit } = require('../_lib/audit');
const { hasCap } = require('../_lib/rbac');
const mp = require('../_lib/mercadopago');
const store = require('../_lib/mp-store');

const DEFAULT_SITE = 'https://kouradigital.com';

function nowIso() {
  return new Date().toISOString();
}

function round2(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function cleanStr(value, max) {
  return String(value || '').trim().slice(0, max);
}

function actionOf(req) {
  const direct = req.query && req.query.action;
  if (direct) return String(direct).toLowerCase().replace(/^\/+|\/+$/g, '');
  try {
    const pathname = new URL(req.url || '', 'http://localhost').pathname;
    return pathname
      .replace(/^\/api\/mercadopago\/?/i, '')
      .replace(/\/+$/, '')
      .toLowerCase();
  } catch {
    return '';
  }
}

function redirect(res, location) {
  res.statusCode = 302;
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', 'no-store');
  res.end();
}

function adminUrl(params = {}) {
  const url = new URL('/admin', mp.siteUrl() || DEFAULT_SITE);
  Object.entries(params).forEach(([key, value]) => {
    if (value != null && value !== '') url.searchParams.set(key, String(value));
  });
  return url.toString();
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

function payerPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '').replace(/^55/, '');
  if (digits.length < 10) return null;
  return { area_code: digits.slice(0, 2), number: digits.slice(2) };
}

function whatsappChargeUrl(phone, protocol, link) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  const full = digits.startsWith('55') ? digits : '55' + digits;
  const message = [
    `Olá! Segue o link para pagamento do pedido ${protocol}:`,
    link,
    '',
    'Qualquer dúvida, estamos à disposição.',
  ].join('\n');
  return `https://wa.me/${full}?text=${encodeURIComponent(message)}`;
}

function checkoutResponse(order, data, adminCharge) {
  const payload = {
    ok: true,
    protocol: order.protocol,
    initPoint: data.initPoint,
    preferenceId: data.preferenceId || '',
    fee: Number(data.fee) || 0,
    feePercentage: Number(data.feePercentage) || 0,
  };
  if (data.reused) payload.reused = true;
  if (adminCharge) {
    payload.balance = Number(data.balance) || 0;
    payload.customerName = order.customerName || '';
    payload.customerWhatsapp = order.whatsapp || '';
    payload.whatsappUrl = whatsappChargeUrl(order.whatsapp, order.protocol, data.initPoint);
  }
  return payload;
}

function prefersJson(req) {
  const accept = String((req.headers && req.headers.accept) || '');
  return accept.includes('application/json');
}

function webhookDataId(req, body) {
  const query = req.query || {};
  const fromQuery = query['data.id'] || query.id;
  if (fromQuery) return String(fromQuery);
  if (body && body.data && body.data.id) return String(body.data.id);
  return '';
}

async function connect(req, res) {
  if (rejectCrossOrigin(req, res)) return;
  const staff = await getStaffSession(req);
  if (!staff) return sendJson(res, 401, { error: 'Acesso restrito à equipe.' });
  if (!hasCap(staff, '*')) return sendJson(res, 403, { error: 'Somente o administrador pode conectar a conta de recebimento.' });

  if (!mp.isOAuthConfigured()) {
    return sendJson(res, 503, {
      error: 'Configure MP_CLIENT_ID, MP_CLIENT_SECRET e MP_TOKEN_ENCRYPTION_KEY antes de conectar.',
      redirectUri: mp.redirectUri(),
    });
  }

  const sellerId = store.defaultSellerId();
  const pkce = mp.usePkce() ? mp.buildPkce() : null;
  const state = crypto.randomBytes(24).toString('base64url');
  await store.saveOAuthState(state, {
    sellerId,
    adminEmail: staff.email,
    codeVerifier: pkce ? pkce.verifier : '',
  });
  const url = mp.buildAuthorizationUrl({
    state,
    codeChallenge: pkce ? pkce.challenge : '',
  });

  if (String((req.query && req.query.redirect) || '') === '1') {
    return redirect(res, url);
  }
  return sendJson(res, 200, {
    ok: true,
    url,
    redirectUri: mp.redirectUri(),
    webhookUrl: mp.webhookUrl(),
    sellerId,
  });
}

// Importação única do token da conta recebedora (produção), protegida e auditada.
// Serve para iniciar a operação antes de o recebedor concluir o OAuth.
async function importConnection(req, res) {
  if (rejectCrossOrigin(req, res)) return;
  const staff = await getStaffSession(req);
  if (!staff) return sendJson(res, 401, { error: 'Acesso restrito à equipe.' });
  if (!hasCap(staff, '*')) return sendJson(res, 403, { error: 'Somente o administrador pode importar a conexão.' });

  const body = await readJsonBody(req);
  const accessToken = cleanStr(body.access_token || body.accessToken, 500);
  const mpUserId = cleanStr(body.user_id || body.userId, 40);
  const publicKey = cleanStr(body.public_key || body.publicKey, 200);
  const liveMode = body.live_mode !== false;
  const expiresIn = Number(body.expires_in) > 0 ? Number(body.expires_in) : 15552000;
  if (!accessToken || !/^(APP_USR|TEST)-/i.test(accessToken)) {
    return sendJson(res, 400, { error: 'Access Token inválido.' });
  }
  if (!mpUserId) return sendJson(res, 400, { error: 'Informe o user_id da conta recebedora.' });

  const sellerId = store.defaultSellerId();
  const existing = await store.peekConnection(sellerId);
  if (existing && existing.connected && !existing.needsReconnect) {
    return sendJson(res, 409, { error: 'Já existe uma conexão ativa. Desconecte antes de importar outra.' });
  }

  await store.saveConnection(sellerId, {
    access_token: accessToken,
    public_key: publicKey,
    user_id: mpUserId,
    expires_in: expiresIn,
    live_mode: liveMode,
    scope: 'imported',
    token_type: 'bearer',
  }, {
    connectedBy: staff.email,
    source: 'imported',
  });

  const connection = await store.peekConnection(sellerId);
  await recordAudit(req, {
    actor: 'staff',
    actorEmail: staff.email,
    action: 'mercadopago.import',
    entity: 'payment',
    entityId: sellerId,
    summary: 'Token da conta recebedora importado para o servidor.',
    meta: { mpUserId, liveMode },
  });
  return sendJson(res, 200, { ok: true, connection });
}

async function callback(req, res) {
  // O callback é uma navegação top-level do administrador; exige a mesma sessão
  // que iniciou o fluxo, além do state de uso único.
  const staff = await getStaffSession(req);
  if (!staff || !hasCap(staff, '*')) {
    return redirect(res, adminUrl({ mp: 'error', reason: 'session' }));
  }
  const query = req.query || {};
  if (query.error) {
    return redirect(res, adminUrl({ mp: 'error', reason: cleanStr(query.error, 60) }));
  }
  const state = cleanStr(query.state, 300);
  const code = cleanStr(query.code, 300);
  if (!state) return redirect(res, adminUrl({ mp: 'error', reason: 'state' }));
  if (!code) return redirect(res, adminUrl({ mp: 'error', reason: 'code' }));

  let stateData = null;
  try {
    stateData = await store.consumeOAuthState(state);
  } catch (err) {
    console.error('mp callback state error', err && err.message);
    return redirect(res, adminUrl({ mp: 'error', reason: 'storage' }));
  }
  if (!stateData) return redirect(res, adminUrl({ mp: 'error', reason: 'state' }));
  if (stateData.adminEmail && normalizeEmail(stateData.adminEmail) !== normalizeEmail(staff.email)) {
    return redirect(res, adminUrl({ mp: 'error', reason: 'session' }));
  }

  try {
    const tokenData = await mp.exchangeAuthorizationCode({
      code,
      codeVerifier: stateData.codeVerifier || '',
    });
    await store.saveConnection(stateData.sellerId || store.defaultSellerId(), tokenData, {
      connectedBy: stateData.adminEmail || '',
    });
    await recordAudit(req, {
      actor: 'staff',
      actorEmail: stateData.adminEmail || '',
      action: 'mercadopago.connect',
      entity: 'payment',
      entityId: stateData.sellerId || store.defaultSellerId(),
      summary: 'Conta do Mercado Pago conectada via OAuth.',
      meta: { liveMode: tokenData.live_mode === true },
    });
    return redirect(res, adminUrl({ mp: 'connected' }));
  } catch (err) {
    console.error('mp callback error', err && err.code, err && err.status, err && err.message);
    const detail = cleanStr(
      (err && (err.code || (err.status ? `http_${err.status}` : err.message))) || 'token',
      60
    );
    await recordAudit(req, {
      actor: 'staff',
      actorEmail: stateData.adminEmail || '',
      action: 'mercadopago.connect.failed',
      entity: 'payment',
      entityId: stateData.sellerId || store.defaultSellerId(),
      summary: 'Falha ao concluir a conexão com o Mercado Pago.',
      meta: { code: err && err.code, status: err && err.status },
    });
    return redirect(res, adminUrl({ mp: 'error', reason: 'token', detail }));
  }
}

async function status(req, res) {
  const staff = await getStaffSession(req);
  if (!staff) return sendJson(res, 401, { error: 'Acesso restrito à equipe.' });
  if (!hasCap(staff, 'finance:read')) return sendJson(res, 403, { error: 'Seu perfil não pode visualizar o Mercado Pago.' });

  const sellerId = store.defaultSellerId();
  let connection = null;
  try {
    connection = await store.peekConnection(sellerId);
  } catch (err) {
    console.error('mp status error', err && err.message);
  }
  res.setHeader('Cache-Control', 'no-store');
  return sendJson(res, 200, {
    ok: true,
    sellerId,
    connection: connection || { connected: false, sellerId },
    config: {
      oauth: mp.isOAuthConfigured(),
      webhook: mp.isWebhookConfigured(),
      feePercentage: mp.platformFeePercentage(),
      redirectUri: mp.redirectUri(),
      webhookUrl: mp.webhookUrl(),
      siteUrl: mp.siteUrl(),
    },
  });
}

async function disconnect(req, res) {
  if (rejectCrossOrigin(req, res)) return;
  const staff = await getStaffSession(req);
  if (!staff) return sendJson(res, 401, { error: 'Acesso restrito à equipe.' });
  if (!hasCap(staff, '*')) return sendJson(res, 403, { error: 'Somente o administrador pode desconectar a conta de recebimento.' });

  const body = await readJsonBody(req);
  const sellerId = store.cleanSellerId(body.sellerId) || store.defaultSellerId();
  const removed = await store.deleteConnection(sellerId);
  await recordAudit(req, {
    actor: 'staff',
    actorEmail: staff.email,
    action: 'mercadopago.disconnect',
    entity: 'payment',
    entityId: sellerId,
    summary: removed ? 'Conta do Mercado Pago desconectada.' : 'Desconexão solicitada, mas não havia conexão salva.',
  });
  return sendJson(res, 200, { ok: true, removed });
}

async function publicConfig(req, res) {
  const sellerId = store.defaultSellerId();
  let available = false;
  try {
    const connection = await store.peekConnection(sellerId);
    available = Boolean(
      connection &&
      connection.connected &&
      !connection.needsReconnect &&
      (connection.liveMode === true || mp.allowTestCheckout())
    );
  } catch (err) {
    console.error('mp config error', err && err.message);
  }
  res.setHeader('Cache-Control', 'no-store');
  return sendJson(res, 200, { ok: true, available });
}

async function ownsOrder(order, customer, body) {
  const orderEmail = normalizeEmail(order.email);
  const orderPhone = String(order.whatsapp || '').replace(/\D/g, '').replace(/^55/, '');

  if (customer && customer.email) {
    const email = normalizeEmail(customer.email);
    if (orderEmail && orderEmail === email) return true;
    try {
      const raw = await redisGet(`koura:customer:${email}`);
      const profile = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : null;
      const profilePhone = String((profile && profile.whatsapp) || '').replace(/\D/g, '').replace(/^55/, '');
      if (profilePhone && orderPhone && profilePhone === orderPhone) return true;
    } catch {
      // Sem o perfil, ainda tenta e-mail/telefone informados no pedido.
    }
  }

  const providedEmail = normalizeEmail(body.email);
  if (providedEmail && orderEmail === providedEmail) return true;

  const providedPhone = String(body.whatsapp || '').replace(/\D/g, '').replace(/^55/, '');
  if (orderPhone && providedPhone && orderPhone === providedPhone) return true;
  return false;
}

async function checkout(req, res) {
  if (rejectCrossOrigin(req, res)) return;
  if (!hasRedis()) return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });

  const ip = getClientIp(req);
  const rl = await rateLimit(`mp-checkout:${ip}`, 20, 60 * 15);
  if (!rl.ok) {
    res.setHeader('Retry-After', String(rl.reset || 900));
    return sendJson(res, 429, { error: 'Muitas tentativas. Aguarde alguns minutos.' });
  }

  const body = await readJsonBody(req);
  const protocol = cleanStr(body.protocol || body.id || (req.query && req.query.id), 40);
  if (!protocol) return sendJson(res, 400, { error: 'Protocolo do pedido é obrigatório.' });

  const order = await getOrder(protocol);
  if (!order) return sendJson(res, 404, { error: 'Pedido não encontrado.' });
  if (order.status === 'cancelado') {
    return sendJson(res, 409, { error: 'Este pedido foi cancelado e não pode ser pago.' });
  }

  const staff = await getStaffSession(req);
  const adminCharge = Boolean(staff && hasCap(staff, 'finance:write'));
  const customer = adminCharge ? null : await getCustomerSessionVerified(req);
  if (!adminCharge && !(await ownsOrder(order, customer, body))) {
    return sendJson(res, 403, { error: 'Informe o e-mail ou WhatsApp usado no pedido para pagar online.' });
  }

  const balance = orderBalance(order);
  if (balance <= 0.009) {
    return sendJson(res, 409, { error: 'Este pedido já está quitado.' });
  }

  const sellerId = store.defaultSellerId();
  let connection;
  try {
    connection = await store.getValidReceiverToken();
  } catch (err) {
    console.error('mp checkout connection error', err && err.code, err && err.message);
    const reconnect = err && (err.code === 'reconnect_required' || err.code === 'mp_refresh_busy');
    return sendJson(res, reconnect ? 409 : 503, {
      error: reconnect
        ? 'O recebimento online está temporariamente indisponível. Fale com a gente pelo WhatsApp.'
        : 'Não foi possível iniciar o pagamento online agora. Tente novamente ou fale pelo WhatsApp.',
    });
  }
  if (!connection || !connection.accessToken) {
    return sendJson(res, 409, {
      error: 'O pagamento online ainda não está ativado. Fale com a gente pelo WhatsApp.',
    });
  }
  if (connection.liveMode !== true && !mp.allowTestCheckout()) {
    return sendJson(res, 409, {
      error: 'O pagamento online está em modo de teste desativado. Fale com a gente pelo WhatsApp.',
    });
  }

  // Reaproveita a preferência enquanto o valor e o vendedor forem os mesmos.
  if (
    order.mp &&
    order.mp.initPoint &&
    order.mp.sellerId === sellerId &&
    Number(order.mp.balance) === balance
  ) {
    return sendJson(res, 200, checkoutResponse(order, {
      initPoint: order.mp.initPoint,
      preferenceId: order.mp.preferenceId || '',
      fee: Number(order.mp.feeAmount) || 0,
      feePercentage: Number(order.mp.feePercentage) || 0,
      balance,
      reused: true,
    }, adminCharge));
  }

  const fee = mp.platformFee(balance);
  const summary = (order.items || [])
    .map((item) => `${item.qty}x ${item.name}`)
    .join(', ')
    .slice(0, 240);
  const backBase = `${mp.siteUrl() || DEFAULT_SITE}/conta`;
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
  const phone = payerPhone(order.whatsapp);
  if (order.email && normalizeEmail(order.email).includes('@')) {
    preference.payer = {
      name: order.customerName || '',
      email: normalizeEmail(order.email),
      ...(phone ? { phone } : {}),
    };
  }
  if (fee.amount > 0) preference.marketplace_fee = fee.amount;

  let created;
  try {
    created = await mp.createPreference(
      connection.accessToken,
      preference,
      `mp-${order.protocol}-${Math.round(balance * 100)}`
    );
  } catch (err) {
    console.error('mp preference error', err && err.code, err && err.message);
    return sendJson(res, 502, {
      error: 'O Mercado Pago não conseguiu gerar o pagamento agora. Tente novamente em instantes.',
    });
  }

  const preferSandbox = connection.liveMode !== true && Boolean(created.sandbox_init_point);
  const initPoint = preferSandbox
    ? created.sandbox_init_point
    : (created.init_point || created.sandbox_init_point || '');
  if (!initPoint) {
    return sendJson(res, 502, { error: 'O Mercado Pago não retornou o link de pagamento.' });
  }

  order.mp = {
    preferenceId: created.id || '',
    initPoint,
    sandboxInitPoint: created.sandbox_init_point || '',
    sellerId,
    feePercentage: fee.percentage,
    feeAmount: fee.amount,
    balance,
    liveMode: connection.liveMode === true,
    createdAt: nowIso(),
  };
  order.updatedAt = nowIso();
  pushHistory(order, {
    type: 'payment',
    by: adminCharge ? 'admin' : (customer && customer.email ? 'customer' : 'guest'),
    note: 'Link de pagamento do Mercado Pago gerado.',
  });
  await saveOrder(order);
  await recordAudit(req, {
    actor: adminCharge ? 'staff' : (customer && customer.email ? 'customer' : 'guest'),
    actorEmail: adminCharge ? staff.email : (order.email || (customer && customer.email) || ''),
    action: 'mercadopago.checkout',
    entity: 'order',
    entityId: order.protocol,
    summary: `Preferência de pagamento criada (R$ ${balance.toFixed(2)}; comissão R$ ${fee.amount.toFixed(2)}).`,
    meta: { preferenceId: created.id || '', sellerId, feePercentage: fee.percentage, adminCharge },
  });

  return sendJson(res, 201, checkoutResponse(order, {
    initPoint,
    preferenceId: created.id || '',
    fee: fee.amount,
    feePercentage: fee.percentage,
    balance,
  }, adminCharge));
}

async function findPayment(paymentId) {
  const connection = await store.getValidReceiverToken();
  const payment = await mp.getPayment(connection.accessToken, paymentId);
  return { payment, connection };
}

async function webhook(req, res) {
  if (!hasRedis()) return sendJson(res, 503, { error: 'Armazenamento não configurado.' });

  let body = {};
  if (req.method === 'POST') {
    try {
      body = await readJsonBody(req);
    } catch {
      body = {};
    }
  }

  const query = req.query || {};
  const type = String(query.type || (body && body.type) || query.topic || '').toLowerCase();
  if (type && type !== 'payment') {
    // Eventos de conexão/autorização não alteram pedidos.
    return sendJson(res, 200, { ok: true, ignored: true, type });
  }

  // Simulação do botão "Testar URL" do painel do Mercado Pago: não é um
  // pagamento real e não deve alterar pedidos. Responde 200 para validar a URL.
  if (body && body.payment && body.state) {
    return sendJson(res, 200, { ok: true, ignored: true, test: true });
  }

  if (!mp.isWebhookConfigured()) {
    return sendJson(res, 503, { error: 'Webhook do Mercado Pago não configurado (MERCADOPAGO_WEBHOOK_SECRET).' });
  }

  const dataId = webhookDataId(req, body);
  const check = mp.validateWebhookSignature(req, dataId);
  if (!check.ok) {
    const status = check.reason === 'not_configured' ? 503 : 401;
    console.warn('mp webhook rejected', check.reason);
    return sendJson(res, status, { error: 'Assinatura do webhook inválida.' });
  }

  if (!dataId) return sendJson(res, 200, { ok: true, ignored: true });

  let payment;
  let connection;
  try {
    const found = await findPayment(dataId);
    payment = found.payment;
    connection = found.connection;
  } catch (err) {
    console.error('mp webhook payment fetch error', err && err.code, err && err.message);
    return sendJson(res, 503, { error: 'Não foi possível consultar o pagamento agora.' });
  }
  if (!payment) {
    console.warn('mp webhook payment not found', dataId);
    return sendJson(res, 200, { ok: true, ignored: true });
  }

  const protocol = cleanStr(payment.external_reference, 40);
  const order = protocol ? await getOrder(protocol) : null;
  if (!order) {
    console.warn('mp webhook order not found', protocol);
    return sendJson(res, 200, { ok: true, ignored: true });
  }

  const paymentId = String(payment.id || dataId);
  const paymentStatus = String(payment.status || '').toLowerCase();
  const statusDetail = String(payment.status_detail || '');
  if (
    order.mpPayment &&
    String(order.mpPayment.id) === paymentId &&
    String(order.mpPayment.status) === paymentStatus
  ) {
    return sendJson(res, 200, { ok: true, idempotent: true });
  }

  // Idempotência distribuída: cada evento (pagamento + status) é processado uma vez.
  const eventKey = `koura:mp:event:${paymentId}:${paymentStatus || 'unknown'}`;
  const claimed = await redisCommand(['SET', eventKey, '1', 'NX', 'EX', '604800']);
  if (claimed !== 'OK') {
    return sendJson(res, 200, { ok: true, idempotent: true, duplicate: true });
  }

  const amount = round2(payment.transaction_amount);
  const method = methodFromPayment(payment);
  const before = {
    paymentStatus: order.paymentStatus || 'unpaid',
    paidAmount: order.paidAmount != null ? order.paidAmount : null,
    paymentMethod: order.paymentMethod || '',
    mpPaymentStatus: order.mpPayment ? order.mpPayment.status : '',
  };

  order.mpPayment = {
    id: paymentId,
    status: paymentStatus,
    statusDetail,
    method,
    amount,
    fee: round2((payment.fee_details || []).reduce((sum, f) => sum + (Number(f.amount) || 0), 0)),
    liveMode: connection.liveMode === true,
    externalReference: protocol,
    at: payment.date_approved || payment.date_created || nowIso(),
    updatedAt: nowIso(),
  };

  if (paymentStatus === 'approved') {
    const balance = orderBalance(order);
    const paid = balance > 0 ? Math.min(amount, balance) : amount;
    const full = balance <= 0 || amount + 0.01 >= balance;
    order.paymentStatus = full ? 'paid' : 'partial';
    order.paidAmount = full ? (balance > 0 ? balance : amount) : paid;
    order.paidAt = payment.date_approved || nowIso();
    if (method) order.paymentMethod = method;
    order.payments = Array.isArray(order.payments) ? order.payments : [];
    order.payments.push({
      at: order.paidAt,
      amount: order.paidAmount,
      method: method || order.paymentMethod || '',
      status: order.paymentStatus,
      provider: 'mercadopago',
      paymentId,
    });
    if (order.payments.length > 50) order.payments = order.payments.slice(-50);
    pushHistory(order, {
      type: 'payment',
      by: 'mercadopago',
      from: before.paymentStatus,
      to: order.paymentStatus,
      note: `Pagamento ${paymentId} aprovado via Mercado Pago.`,
    });
  } else if (['refunded', 'charged_back', 'cancelled'].includes(paymentStatus)) {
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
        status: paymentStatus,
        provider: 'mercadopago',
        paymentId,
      }];
      pushHistory(order, {
        type: 'payment',
        by: 'mercadopago',
        from: before.paymentStatus,
        to: 'unpaid',
        note: `Pagamento ${paymentId} ${paymentStatus === 'refunded' ? 'reembolsado' : 'cancelado/estornado'} no Mercado Pago.`,
      });
    }
  } else {
    pushHistory(order, {
      type: 'payment',
      by: 'mercadopago',
      note: `Pagamento ${paymentId} atualizado para ${paymentStatus || 'sem status'}${statusDetail ? ` (${statusDetail})` : ''}.`,
    });
  }

  order.updatedAt = nowIso();
  try {
    await saveOrder(order);
  } catch (err) {
    await redisCommand(['DEL', eventKey]).catch(() => {});
    throw err;
  }
  await recordAudit(req, {
    actor: 'mercadopago',
    actorEmail: order.email || '',
    action: 'mercadopago.payment',
    entity: 'order',
    entityId: order.protocol,
    summary: `Webhook do Mercado Pago: ${paymentId} ${paymentStatus || 'sem status'}.`,
    before,
    after: {
      paymentStatus: order.paymentStatus || 'unpaid',
      paidAmount: order.paidAmount != null ? order.paidAmount : null,
      paymentMethod: order.paymentMethod || '',
      mpPaymentStatus: paymentStatus,
    },
    meta: { statusDetail, amount, method },
  });

  return sendJson(res, 200, { ok: true, order: order.protocol, paymentStatus });
}

module.exports = async function handler(req, res) {
  try {
    const action = actionOf(req);

    if (action === '' || action === 'config') {
      if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return sendJson(res, 405, { error: 'Método não permitido.' });
      }
      return publicConfig(req, res);
    }

    if (action === 'diag') {
      const staff = await getStaffSession(req);
      if (!staff) return sendJson(res, 401, { error: 'Acesso restrito à equipe.' });
      if (!hasCap(staff, '*')) return sendJson(res, 403, { error: 'Somente o administrador.' });
      const clientId = mp.env('MERCADOPAGO_CLIENT_ID', '');
      const secret = mp.env('MERCADOPAGO_CLIENT_SECRET', '');
      const result = {
        clientId,
        secretLen: secret.length,
        secretHash: crypto.createHash('sha256').update(secret, 'utf8').digest('hex'),
        redirectUri: mp.redirectUri(),
        pkce: mp.usePkce(),
        credentials: 'unknown',
        errorCode: '',
      };
      try {
        const check = await mp.checkClientCredentials();
        result.credentials = 'ok';
        result.userId = check.userId;
      } catch (err) {
        result.credentials = 'error';
        result.errorCode = (err && (err.code || (err.status ? `http_${err.status}` : err.message))) || 'unknown';
      }
      res.setHeader('Cache-Control', 'no-store');
      return sendJson(res, 200, { ok: true, ...result });
    }

    if (action === 'oauth/connect' || action === 'oauth/url') {
      if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return sendJson(res, 405, { error: 'Método não permitido.' });
      }
      return connect(req, res);
    }

    if (action === 'oauth/callback') {
      if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return sendJson(res, 405, { error: 'Método não permitido.' });
      }
      return callback(req, res);
    }

    if (action === 'status') {
      if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return sendJson(res, 405, { error: 'Método não permitido.' });
      }
      return status(req, res);
    }

    if (action === 'oauth/import' || action === 'import') {
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return sendJson(res, 405, { error: 'Método não permitido.' });
      }
      return importConnection(req, res);
    }

    if (action === 'oauth/disconnect' || action === 'disconnect') {
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return sendJson(res, 405, { error: 'Método não permitido.' });
      }
      return disconnect(req, res);
    }

    if (action === 'checkout') {
      if (req.method === 'GET') return publicConfig(req, res);
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'GET, POST');
        return sendJson(res, 405, { error: 'Método não permitido.' });
      }
      return checkout(req, res);
    }

    if (action === 'webhook') {
      if (req.method !== 'POST' && req.method !== 'GET') {
        res.setHeader('Allow', 'GET, POST');
        return sendJson(res, 405, { error: 'Método não permitido.' });
      }
      return webhook(req, res);
    }

    return sendJson(res, 404, { error: 'Rota do Mercado Pago não encontrada.' });
  } catch (err) {
    console.error('api/mercadopago error', err);
    if (!res.headersSent) return sendJson(res, 500, { error: 'Erro interno.' });
    return undefined;
  }
};
