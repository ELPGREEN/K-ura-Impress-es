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
const charge = require('../_lib/mp-charge');
const telegram = require('../_lib/telegram');
const supplierCosts = require('../_lib/supplier-costs');

const DEFAULT_SITE = 'https://kouradigital.com';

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

async function denyPaymentAccess(req, res, staff, cap = '*') {
  await recordAudit(req, {
    actor: 'staff',
    actorEmail: staff.email,
    role: staff.role,
    action: 'access_denied',
    entity: 'payment',
    entityId: cap,
    summary: 'Acesso negado à configuração de pagamento.',
    meta: { path: req.url, method: req.method, cap },
  });
  return sendJson(res, 403, { error: 'Somente o administrador pode gerenciar a configuração de pagamento.' });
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

function safeEqualStrings(a, b) {
  const left = Buffer.from(String(a || ''), 'utf8');
  const right = Buffer.from(String(b || ''), 'utf8');
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

// Ferramenta interna de teste: aplica um pagamento sintético ao pedido,
// usando o mesmo caminho de atualização do webhook. Exige a flag
// MERCADOPAGO_SIMULATION_ENABLED=true, sessão de Administrador e, se
// MERCADOPAGO_SIMULATION_SECRET estiver definido, o cabeçalho correspondente.
// Sem a flag, a rota responde 404.
async function simulate(req, res) {
  const enabled = mp.env('MERCADOPAGO_SIMULATION_ENABLED', 'false').toLowerCase() === 'true';
  if (!enabled) return sendJson(res, 404, { error: 'Rota não encontrada.' });
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Método não permitido.' });
  }
  const staff = await getStaffSession(req);
  if (!staff) return sendJson(res, 401, { error: 'Acesso restrito à equipe.' });
  if (!hasCap(staff, '*')) return denyPaymentAccess(req, res, staff);
  const secret = mp.env('MERCADOPAGO_SIMULATION_SECRET', '');
  if (secret && !safeEqualStrings(req.headers['x-simulation-secret'], secret)) {
    return sendJson(res, 401, { error: 'Segredo de simulação inválido.' });
  }

  const body = await readJsonBody(req);
  const protocol = cleanStr(body.protocol, 40);
  if (!protocol) return sendJson(res, 400, { error: 'Protocolo obrigatório.' });
  const order = await getOrder(protocol);
  if (!order) return sendJson(res, 404, { error: 'Pedido não encontrado.' });
  const payment = body.payment && typeof body.payment === 'object' ? body.payment : null;
  if (!payment || !payment.id || !payment.status) {
    return sendJson(res, 400, { error: 'Pagamento de simulação inválido.' });
  }

  const paymentId = cleanStr(payment.id, 80);
  const paymentStatus = cleanStr(payment.status, 30).toLowerCase();
  const eventKey = `koura:mp:event:${paymentId}:${paymentStatus || 'unknown'}`;
  const claimed = await redisCommand(['SET', eventKey, '1', 'NX', 'EX', '604800']);
  if (claimed !== 'OK') return sendJson(res, 200, { ok: true, idempotent: true, duplicate: true });

  let result;
  try {
    result = charge.applyPaymentToOrder(order, payment, { liveMode: false });
    await saveOrder(order);
    if (paymentStatus === 'approved' && String(order.paymentStatus || '') === 'paid') {
      await supplierCosts.recordForOrder(order);
    } else if (['refunded', 'charged_back', 'cancelled'].includes(paymentStatus)) {
      await supplierCosts.removeForOrder(order.protocol);
    }
  } catch (err) {
    await redisCommand(['DEL', eventKey]).catch(() => {});
    throw err;
  }
  await recordAudit(req, {
    actor: 'simulation',
    actorEmail: staff.email,
    action: 'payment_status_updated',
    role: staff.role,
    entity: 'order',
    entityId: order.protocol,
    summary: `Simulação de pagamento ${paymentStatus} (${paymentId}) aplicada ao pedido.`,
    before: result.before,
    after: result.after,
    meta: { paymentId, paymentStatus, simulated: true },
  });
  return sendJson(res, 200, {
    ok: true,
    protocol: order.protocol,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paidAmount: order.paidAmount,
    paymentAlert: order.paymentAlert || null,
  });
}

async function connect(req, res) {
  if (rejectCrossOrigin(req, res)) return;
  const staff = await getStaffSession(req);
  if (!staff) return sendJson(res, 401, { error: 'Acesso restrito à equipe.' });
  if (!hasCap(staff, '*')) return denyPaymentAccess(req, res, staff);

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
    adminRole: staff.role,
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
  if (!hasCap(staff, '*')) return denyPaymentAccess(req, res, staff);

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
    action: 'mp_oauth_import',
    role: staff.role,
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
      action: 'mp_oauth_connect',
      role: stateData.adminRole || 'admin',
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
      action: 'mp_oauth_connect_failed',
      role: stateData.adminRole || 'admin',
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
  if (!hasCap(staff, '*')) return denyPaymentAccess(req, res, staff);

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
  if (!hasCap(staff, '*')) return denyPaymentAccess(req, res, staff);

  const body = await readJsonBody(req);
  const sellerId = store.cleanSellerId(body.sellerId) || store.defaultSellerId();
  const removed = await store.deleteConnection(sellerId);
  await recordAudit(req, {
    actor: 'staff',
    actorEmail: staff.email,
    action: 'mp_oauth_disconnect',
    role: staff.role,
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
  const testRequested = body.test === true;
  const testMode = testRequested && Boolean(staff) && hasCap(staff, '*') && mp.testModeEnabled();
  if (testRequested && !testMode) {
    return sendJson(res, 403, {
      error: 'Cobrança sandbox é exclusiva do Administrador e exige MERCADOPAGO_TEST_MODE=true na Vercel.',
    });
  }
  const customer = adminCharge ? null : await getCustomerSessionVerified(req);
  if (!adminCharge && !(await ownsOrder(order, customer, body))) {
    return sendJson(res, 403, { error: 'Informe o e-mail ou WhatsApp usado no pedido para pagar online.' });
  }

  const actor = adminCharge ? 'staff' : (customer && customer.email ? 'customer' : 'guest');
  const actorEmail = adminCharge ? staff.email : (order.email || (customer && customer.email) || '');
  try {
    const result = await charge.createCharge(order, {
      req,
      actor,
      actorEmail,
      role: adminCharge ? staff.role : (customer && customer.email ? 'customer' : 'guest'),
      includePix: !testMode,
      testMode,
    });
    const payload = { ok: true, ...result, testMode };
    if (adminCharge) {
      payload.whatsappUrl = whatsappChargeUrl(order.whatsapp, order.protocol, result.checkoutUrl);
      payload.customerName = order.customerName || '';
      payload.customerWhatsapp = order.whatsapp || '';
    }
    return sendJson(res, result.reused ? 200 : 201, payload);
  } catch (err) {
    console.error('mp checkout error', err && err.code, err && err.status, err && err.message);
    return sendJson(res, err.status || 502, {
      error: err.message || 'O Mercado Pago não conseguiu gerar o pagamento agora.',
    });
  }
}

async function findPayment(paymentId) {
  const attempts = [];
  let liveError = null;
  try {
    attempts.push(await store.getValidReceiverToken());
  } catch (err) {
    liveError = err;
  }
  if (mp.testModeEnabled() && mp.testAccessToken()) {
    attempts.push({ accessToken: mp.testAccessToken(), liveMode: false, source: 'test' });
  }
  let lastError = liveError;
  for (const connection of attempts) {
    try {
      const payment = await mp.getPayment(connection.accessToken, paymentId);
      if (payment) return { payment, connection };
    } catch (err) {
      lastError = err;
    }
  }
  if (lastError) throw lastError;
  throw new Error('Nenhuma conexão do Mercado Pago disponível para consultar o pagamento.');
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

  let result;
  try {
    result = charge.applyPaymentToOrder(order, payment, connection);
  } catch (err) {
    await redisCommand(['DEL', eventKey]).catch(() => {});
    throw err;
  }

  try {
    await saveOrder(order);
  } catch (err) {
    await redisCommand(['DEL', eventKey]).catch(() => {});
    throw err;
  }
  try {
    if (paymentStatus === 'approved' && String(order.paymentStatus || '') === 'paid') {
      await supplierCosts.recordForOrder(order);
    } else if (['refunded', 'charged_back', 'cancelled'].includes(paymentStatus)) {
      await supplierCosts.removeForOrder(order.protocol);
    }
  } catch (err) {
    console.error('supplier cost webhook sync error', err && err.message);
  }

  await recordAudit(req, {
    actor: 'mercadopago',
    actorEmail: order.email || '',
    action: 'payment_status_updated',
    role: 'system',
    entity: 'order',
    entityId: order.protocol,
    summary: `Webhook do Mercado Pago: ${paymentId} ${paymentStatus || 'sem status'}.`,
    before: result.before,
    after: result.after,
    meta: {
      statusDetail,
      amount: Number(payment.transaction_amount) || 0,
      method: charge.methodFromPayment(payment),
    },
  });

  if (paymentStatus === 'approved' && order.telegramChatId) {
    const link = `https://kouradigital.com/conta?pedido=${encodeURIComponent(order.protocol)}`;
    await telegram.sendMessage(
      order.telegramChatId,
      `Pagamento confirmado ✅\nPedido <b>${order.protocol}</b> na Kōura Impressões.\nAcompanhe em ${link}`
    ).catch((err) => console.error('telegram notify error', err && err.message));
  }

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

    if (action === 'simulate') {
      return simulate(req, res);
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
