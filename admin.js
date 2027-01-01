/* admin.js - login do administrador + CRM de pedidos (funil, valores, WhatsApp) */
(function () {
  const $ = (s, ctx = document) => ctx.querySelector(s);
  const $$ = (s, ctx = document) => Array.from(ctx.querySelectorAll(s));

  const alertBox = $('#adminAlert');
  const loginPanel = $('#adminLoginPanel');
  const crmPanel = $('#adminCrmPanel');
  const ordersList = $('#adminOrdersList');
  const logoutBtn = $('#adminLogoutBtn');
  const healthEl = $('#adminHealth');
  const healthLabel = $('#adminHealthLabel');
  const adminSessionInfo = $('#adminSessionInfo');
  const adminSessionEmailEl = $('#adminSessionEmail');
  const adminStoreLink = $('#adminStoreLink');
  const adminRefreshAllBtn = $('#adminRefreshAllBtn');
  const adminLoginBack = $('#adminLoginBack');

  let allOrders = [];
  let healthTimer = null;
  let hoursTimer = null;
  let orderScope = 'active';
  let catalogOverrides = [];
  let catalogSnapshot = [];
  let catalogFilter = 'all';
  let catalogCategory = 'all';
  let catalogQuery = '';
  let catalogLimit = 60;
  let newsData = { banner: null, items: [] };
  let registeredCustomers = [];
  let clientsLoaded = false;
  let suppliers = [];
  let suppliersLoaded = false;
  let newsFilter = 'all';
  let auditLoaded = false;
  let auditEntries = [];
  const auditActionsKnown = new Set();
  let staff = { email: '', role: '', name: '', capabilities: [] };
  let teamUsers = [];
  let teamLoaded = false;
  let mpCheckoutAvailable = false;

  const ROLE_LABELS = {
    admin: 'Administrador',
    finance: 'Financeiro',
    production: 'Produção/Arte',
    support: 'Atendimento',
  };
  const TAB_CAPS = {
    overview: '',
    finance: 'finance:read',
    orders: 'orders:read',
    contacts: 'customers:read',
    catalog: 'catalog:read',
    suppliers: 'catalog:read',
    affiliates: 'affiliates:read',
    mercadopago: '*',
    news: 'news:read',
    docs: 'docs',
    audit: 'audit:read',
    team: 'users',
    help: '',
    settings: '*',
    prices: 'finance:read',
  };

  // Serviços da auditoria de catálogo (pendentes de confirmação por fonte oficial)
  const SERVICOS_AUDITORIA = [
    'cardapio-digital-para-celular',
    'panfleto-promocional',
    'artes-redes-sociais',
    'catalogo-digital-de-produtos',
    'pacote-mensal-artes-e-atualizacoes-recorrentes',
    'atualizacao-de-cardapio',
    'identidade-visual-basica',
  ];

  function isServicoAuditoria(id) {
    return SERVICOS_AUDITORIA.indexOf(id) !== -1;
  }

  function validateServicoAuditoria(item) {
    if (!item || !isServicoAuditoria(item.id)) return null;
    const missing = [];
    if (!item.name || !String(item.name).trim()) missing.push('nome');
    if (!item.category || !String(item.category).trim()) missing.push('categoria');
    if (item.desc === undefined || item.desc === null || !String(item.desc || '').trim()) missing.push('descricao');
    if (item.price == null || item.price === '') missing.push('preco');
    if (!item.unit || !String(item.unit).trim()) missing.push('unidade de venda');
    if (!item.image || !String(item.image).trim()) missing.push('imagem');
    return { id: item.id, valid: missing.length === 0, missing: missing, pendente: true };
  }

  function canCap(cap) {
    if (!cap) return true;
    const caps = staff.capabilities || [];
    return caps.includes('*') || caps.includes(cap);
  }

  function applyRoleUI() {
    Object.entries(TAB_CAPS).forEach(([tab, cap]) => {
      const btn = document.getElementById('tabBtn' + tab.charAt(0).toUpperCase() + tab.slice(1));
      if (btn) btn.hidden = !canCap(cap);
    });
    const roleEl = document.getElementById('adminSessionRole');
    if (roleEl) roleEl.textContent = ROLE_LABELS[staff.role] || 'Equipe';
    const moAutoWrap = document.getElementById('moAutoChargeWrap');
    if (moAutoWrap) moAutoWrap.hidden = !canCap('finance:write');
    const newClientBtn = document.getElementById('newClientBtn');
    if (newClientBtn) newClientBtn.hidden = !canCap('customers:write');
  }
  const AUDIT_LABEL = {
    'admin.login': 'Login',
    'admin.login.failed': 'Falha de login',
    'admin.logout': 'Logout',
    'order.create': 'Pedido criado',
    'order.update': 'Pedido atualizado',
    'order.cancel': 'Pedido cancelado',
    'mercadopago.connect': 'Mercado Pago conectado',
    'mercadopago.connect.failed': 'Falha ao conectar Mercado Pago',
    'mercadopago.import': 'Token do recebedor importado',
    'mercadopago.disconnect': 'Mercado Pago desconectado',
    'mercadopago.checkout': 'Checkout Mercado Pago criado',
    'mercadopago.payment': 'Pagamento Mercado Pago',
    'mp_oauth_connect': 'Mercado Pago conectado',
    'mp_oauth_connect_failed': 'Falha ao conectar Mercado Pago',
    'mp_oauth_disconnect': 'Mercado Pago desconectado',
    'mp_oauth_import': 'Token do recebedor importado',
    'charge_created': 'Cobrança criada',
    'payment_status_updated': 'Pagamento atualizado',
    'manual_payment_confirmed': 'Pagamento confirmado manualmente',
    'access_denied': 'Acesso negado',
    'catalog.create': 'Item criado',
    'catalog.update': 'Item atualizado',
    'catalog.delete': 'Item removido',
    'catalog.restore': 'Item restaurado',
    'customer.create': 'Cliente criado',
    'customer.update': 'Cliente atualizado',
    'customer.delete': 'Cliente excluído',
    'customer.anonymize': 'Cliente anonimizado',
    'expense.create': 'Gasto criado',
    'expense.update': 'Gasto atualizado',
    'expense.delete': 'Gasto removido',
    'user.create': 'Usuário criado',
    'user.update': 'Usuário atualizado',
    'user.delete': 'Usuário excluído',
  };
  const NEWS_TYPE_LABEL = { ad: 'Propaganda', news: 'Novidade', promo: 'Promoção' };

  const STATUS = [
    { value: 'recebido', label: 'Novo' },
    { value: 'aguardando_documentos', label: 'Aguardando Dados' },
    { value: 'em_andamento', label: 'Em Andamento' },
    { value: 'pronto', label: 'Pronto' },
    { value: 'aguardando_pagamento', label: 'Pronto' },
    { value: 'concluido', label: 'Concluído' },
    { value: 'cancelado', label: 'Cancelado / Desistiu' },
  ];

  const PAYMENT = [
    { value: 'unpaid', label: 'Não pago' },
    { value: 'partial', label: 'Parcial / Sinal' },
    { value: 'paid', label: 'Pago' },
  ];
  const METHOD = [
    { value: '', label: '—' },
    { value: 'pix', label: 'Pix' },
    { value: 'dinheiro', label: 'Dinheiro' },
    { value: 'cartao', label: 'Cartão' },
    { value: 'isento', label: 'Isento' },
  ];

  const PREF_LABELS = { a_combinar: 'A combinar', pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão' };
  const PAYMENT_MODE_LABELS = { online: 'Pagar online', store: 'Pagar na loja' };
  const DELIVERY_LABELS = { whatsapp: 'WhatsApp', email: 'E-mail', retirada: 'Retirada no local' };
  const SUPPLIER_STATUS = [
    'Aguardando compra',
    'Comprado no fornecedor',
    'Em trânsito',
    'Recebido / Concluído',
  ];

  function simplePaymentStatus(o) {
    const v = String(o && o.paymentStatus || '').toLowerCase();
    if (['unpaid', 'partial', 'paid'].includes(v)) return v;
    if (v === 'sinal_50') return 'partial';
    if (['pago_pix', 'pago_dinheiro', 'pago_cartao', 'isento'].includes(v)) return 'paid';
    return 'unpaid';
  }
  function methodOf(o) {
    if (o && o.paymentMethod) return o.paymentMethod;
    const v = String(o && o.paymentStatus || '').toLowerCase();
    if (v === 'pago_pix') return 'pix';
    if (v === 'pago_dinheiro') return 'dinheiro';
    if (v === 'pago_cartao') return 'cartao';
    if (v === 'isento') return 'isento';
    return '';
  }
  function methodLabel(v) {
    const f = METHOD.find((x) => x.value === v);
    return f ? f.label : (v || '—');
  }
  function paymentLabel(o) {
    const simple = simplePaymentStatus(o);
    if (simple === 'paid') {
      const m = methodOf(o);
      return m && m !== 'isento' ? 'Pago (' + methodLabel(m) + ')' : 'Pago';
    }
    if (simple === 'partial') return 'Parcial / Sinal';
    return 'Não pago';
  }
  function orderTotal(o) {
    if (o.finalPrice != null) return Number(o.finalPrice) || 0;
    if (o.serviceValue != null || o.officialFee != null) {
      return (Number(o.serviceValue) || 0) + (Number(o.officialFee) || 0);
    }
    return Number(o.total) || 0;
  }
  function paymentGroupOf(o) {
    return simplePaymentStatus(o);
  }
  function balanceOf(o) {
    const total = orderTotal(o);
    if (paymentGroupOf(o) === 'paid') return 0;
    if (paymentGroupOf(o) === 'partial') return Math.max(0, total - (Number(o.paidAmount) || 0));
    return total;
  }
  // Checkout abandonado: pedido criado no site, nunca pago e nunca assumido
  // pela equipe (status "recebido"), com Pix expirado ou mais de 7 dias.
  // Ex.: cliente gerou o Pix, não pagou e limpou o carrinho. Isso NÃO é
  // conta a receber — por isso sai dos totais "a receber" (segue visível
  // em Pedidos & CRM, onde pode ser cancelado manualmente).
  function isAbandonedCheckout(o) {
    if (!o || o.status !== 'recebido') return false;
    if (simplePaymentStatus(o) !== 'unpaid') return false;
    const now = Date.now();
    const exp = o.paymentExpiresAt || (o.mp && o.mp.expiresAt) || '';
    const expMs = exp ? Date.parse(exp) : NaN;
    if (!Number.isNaN(expMs) && expMs < now) return true;
    const createdMs = Date.parse(o.createdAt || '');
    return !Number.isNaN(createdMs) && (now - createdMs) > 7 * 24 * 60 * 60 * 1000;
  }
  function receivableBalanceOf(o) {
    return isAbandonedCheckout(o) ? 0 : balanceOf(o);
  }
  function orderServiceValue(o) {
    if (o.serviceValue != null) return Number(o.serviceValue) || 0;
    if (o.finalPrice != null && o.officialFee == null) return Number(o.finalPrice) || 0;
    if (o.officialFee == null) return Number(o.total) || 0;
    return 0;
  }
  function monthOf(iso) {
    return iso ? String(iso).slice(0, 7) : '';
  }
  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function statusLabel(s) {
    const found = STATUS.find((x) => x.value === s);
    return found ? found.label : (s || '—');
  }

  function showAlert(msg, type = 'info') {
    alertBox.textContent = msg;
    alertBox.className = `account-alert is-${type}`;
    alertBox.hidden = !msg;
  }
  function clearAlert() { showAlert(''); }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtMoney(v) {
    return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }
  function fmtDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  }
  function digits(v) { return String(v || '').replace(/\D/g, ''); }
  function formatPhoneBR(v) {
    const d = digits(v).replace(/^55/, '');
    if (d.length === 11) return `+55 (${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    if (d.length === 10) return `+55 (${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return String(v || '—');
  }
  function waNumber(phone) {
    let d = digits(phone);
    if (!d) return '';
    if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
    if (d.length === 10 && d.charAt(2) === '9') {
      d = d.slice(0, 2) + '9' + d.slice(2);
    }
    return d.length <= 11 ? '55' + d : d;
  }
  function waLink(phone, text) {
    const n = waNumber(phone);
    if (!n) return '';
    return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
  }

  async function api(url, options = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      credentials: 'same-origin',
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || 'Erro na solicitação.');
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function loadImageFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Não foi possível ler a imagem.')); };
      img.src = url;
    });
  }

  async function compressImage(file, maxDim = 1600, maxDataUrl = 850000) {
    if (!file || !/^image\//.test(file.type)) throw new Error('Escolha um arquivo de imagem.');
    if (file.size > 12 * 1024 * 1024) throw new Error('A imagem original passa de 12 MB.');
    const img = await loadImageFile(file);
    const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * ratio));
    const height = Math.max(1, Math.round(img.height * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const qualities = [0.86, 0.78, 0.68, 0.58, 0.48];
    let dataUrl = '';
    for (const quality of qualities) {
      dataUrl = canvas.toDataURL('image/webp', quality);
      if (!dataUrl.startsWith('data:image/webp')) dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= maxDataUrl) return dataUrl;
    }
    throw new Error('A imagem ficou grande demais. Tente uma foto menor.');
  }

  async function uploadImageFile(file, statusEl) {
    const say = (text) => { if (statusEl) statusEl.textContent = text; };
    say('Comprimindo imagem…');
    const dataUrl = await compressImage(file);
    say('Enviando imagem…');
    const res = await fetch('/api/images', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl, name: file.name }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Falha ao enviar a imagem.');
    say(`Imagem enviada (${Math.round(data.bytes / 1024)} KB).`);
    return data.url;
  }

  function renderIcons(root) {
    $$('[data-icon]', root || document).forEach((el) => {
      const name = el.getAttribute('data-icon');
      if (window.icon) el.outerHTML = window.icon(name);
    });
  }

  function bindPasswordToggles() {
    $$('[data-toggle-password]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = btn.parentElement.querySelector('input');
        if (!input) return;
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.textContent = show ? 'Ocultar' : 'Mostrar';
      });
    });
  }

  function setAdminEmail(email) {
    if (adminSessionEmailEl) adminSessionEmailEl.textContent = email || 'adm@koura.com';
  }

  function setNavBadge(id, count, hideZero = false) {
    const el = document.getElementById(id);
    if (!el) return;
    const n = Number(count) || 0;
    el.textContent = String(n);
    el.hidden = hideZero && n === 0;
  }

  function showLogin() {
    loginPanel.hidden = false;
    crmPanel.hidden = true;
    auditLoaded = false;
    auditEntries = [];
    auditActionsKnown.clear();
    teamLoaded = false;
    teamUsers = [];
    staff = { email: '', role: '', name: '', capabilities: [] };
    if (logoutBtn) logoutBtn.hidden = true;
    if (adminSessionInfo) adminSessionInfo.hidden = true;
    if (adminStoreLink) adminStoreLink.hidden = true;
    if (adminRefreshAllBtn) adminRefreshAllBtn.hidden = true;
    if (adminLoginBack) adminLoginBack.hidden = false;
  }

  function showCrm() {
    loginPanel.hidden = true;
    crmPanel.hidden = false;
    applyRoleUI();
    if (logoutBtn) logoutBtn.hidden = false;
    if (adminSessionInfo) adminSessionInfo.hidden = false;
    if (adminStoreLink) adminStoreLink.hidden = false;
    if (adminRefreshAllBtn) adminRefreshAllBtn.hidden = false;
    if (adminLoginBack) adminLoginBack.hidden = true;
    showTab('overview');
    if (typeof window.__kouraApplyHelpFilters === 'function') window.__kouraApplyHelpFilters();
    checkHealth();
    if (canCap('finance:read')) loadExpenses();
    if (canCap('customers:read')) loadClients();
    loadCatalogAdmin();
    if (canCap('catalog:read')) loadSuppliers();
    if (canCap('affiliates:read')) loadAffiliatesAdmin();
    if (window.__kouraLoadClients) window.__kouraLoadClients();
    updateHoursWarning();
    if (!healthTimer) healthTimer = setInterval(checkHealth, 30000);
    if (!hoursTimer) hoursTimer = setInterval(updateHoursWarning, 60000);

    // Retorno do OAuth do Mercado Livre (/api/mercadolivre/oauth/callback).
    try {
      const params = new URLSearchParams(window.location.search || '');
      const ml = params.get('ml');
      if (ml) {
        const reason = params.get('reason') || '';
        if (ml === 'connected') {
          showTab('catalog');
          showAlert('Conta do Mercado Livre conectada. Já pode importar anúncios.', 'success');
        } else {
          const messages = {
            not_configured: 'Configure MERCADOLIVRE_CLIENT_ID e MERCADOLIVRE_CLIENT_SECRET na Vercel com a aplicação do Mercado Livre.',
            same_as_mp: 'As credenciais informadas são do Mercado Pago. Use uma aplicação do Mercado Livre separada.',
            session: 'Sua sessão expirou durante a autorização. Entre novamente e tente conectar.',
            state: 'A autorização expirou ou o retorno não corresponde. Tente conectar novamente.',
            denied: 'A autorização foi cancelada no Mercado Livre.',
            permission: 'O Mercado Livre não autorizou a leitura de anúncios. Verifique as permissões da aplicação.',
            reconnect: 'A conexão precisa ser refeita. Clique em Conectar Mercado Livre.',
            code: 'O Mercado Livre não retornou o código de autorização. Tente novamente.',
          };
          showTab('catalog');
          showAlert(messages[reason] || 'Não foi possível conectar a conta do Mercado Livre. Tente novamente.', 'error');
        }
        window.history.replaceState(null, '', '/admin');
      }
    } catch { /* ignore */ }
  }

  /* ---------------- Monitor do banco ---------------- */
  async function checkHealth() {
    if (!healthEl) return;
    try {
      const res = await fetch('/api/health', { credentials: 'same-origin' });
      const data = await res.json().catch(() => ({}));
      healthEl.classList.remove('is-ok', 'is-error', 'is-warn');
      if (data.redis && data.redis.configured && data.redis.connected) {
        healthEl.classList.add('is-ok');
        healthLabel.textContent = 'Redis conectado';
        healthEl.title = 'Upstash Redis conectado' + (data.redis.latencyMs != null ? ' · ' + data.redis.latencyMs + 'ms' : '');
      } else if (data.redis && data.redis.configured) {
        healthEl.classList.add('is-error');
        healthLabel.textContent = 'Redis indisponível';
        healthEl.title = 'Não foi possível falar com o Upstash Redis';
      } else {
        healthEl.classList.add('is-warn');
        healthLabel.textContent = 'Banco não configurado';
        healthEl.title = 'Defina UPSTASH_REDIS_REST_URL e UPSTASH_REDIS_REST_TOKEN na Vercel';
      }
    } catch {
      healthEl.classList.remove('is-ok', 'is-warn');
      healthEl.classList.add('is-error');
      healthLabel.textContent = 'API indisponível';
    }
  }

  async function checkSession() {
    try {
      const data = await api('/api/auth', { method: 'GET' });
      if (data.authenticated) {
        staff = {
          email: data.email || '',
          role: data.role || 'admin',
          name: data.name || '',
          capabilities: data.capabilities || [],
        };
        setAdminEmail(data.email);
        showCrm();
        if (window.__kouraApplyHelpFilters) window.__kouraApplyHelpFilters();
        await loadMpCheckoutAvailability();
        await loadOrders();
        handleMercadoPagoReturn();
      } else {
        showLogin();
      }
    } catch {
      showLogin();
    }
  }

  /* ---------------- KPIs ---------------- */
  function renderStats(orders) {
    const novos = orders.filter((o) => o.status === 'recebido').length;
    const aberto = orders.filter((o) => o.status === 'em_andamento' || o.status === 'aguardando_documentos').length;
    const pagamento = orders.filter((o) => o.status === 'aguardando_pagamento').length;
    const concluido = orders.filter((o) => o.status === 'concluido').length;
    const faturamento = orders
      .filter((o) => simplePaymentStatus(o) === 'paid')
      .reduce((sum, o) => sum + orderServiceValue(o), 0);

    $('#statTotal').textContent = String(orders.length);
    $('#statNovos').textContent = String(novos);
    $('#statAberto').textContent = String(aberto);
    $('#statPagamento').textContent = String(pagamento);
    $('#statConcluido').textContent = String(concluido);
    $('#statFaturamento').textContent = fmtMoney(faturamento);
    renderDashboard();
  }

  /* ---------------- Dashboard / gráficos ---------------- */
  function categoryNameOf(id) {
    const override = (catalogOverrides || []).find((o) => o.id === id);
    const service = (window.SERVICES || []).find((s) => s.id === id);
    const catId = (override && override.category) || (service && service.category) || '';
    const cat = (window.CATEGORIES || []).find((c) => c.id === catId);
    return cat ? cat.name : 'Outros';
  }

  function renderDashboard() {
    const paidRevenue = allOrders
      .filter((o) => o.status !== 'cancelado')
      .reduce((sum, o) => sum + clientPaidValue(o), 0);
    const pending = allOrders
      .filter((o) => o.status !== 'cancelado')
      .reduce((sum, o) => sum + receivableBalanceOf(o), 0);
    const activeCount = allOrders.filter((o) => !o.archived && o.status !== 'cancelado').length;
    const archivedCount = allOrders.filter((o) => o.archived === true).length;
    const registeredCount = (registeredCustomers || []).filter((c) => c.registered !== false).length;
    const guestsCount = Math.max(0, (registeredCustomers || []).length - registeredCount);

    const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
    set('kpiClients', String(registeredCount));
    set('kpiClientsHint', registeredCount + ' cadastro(s) · ' + guestsCount + ' só pedido');
    set('kpiPaidRevenue', fmtMoney(paidRevenue));
    set('kpiPending', fmtMoney(pending));
    set('kpiActive', String(activeCount));
    set('kpiActiveHint', allOrders.filter((o) => !o.archived && o.status !== 'cancelado' && paymentGroupOf(o) === 'paid').length + ' pagos · ' + allOrders.filter((o) => !o.archived && o.status !== 'cancelado' && paymentGroupOf(o) !== 'paid').length + ' em aberto');
    set('kpiArchived', String(archivedCount));

    setNavBadge('navBadgeOrders', activeCount);
    renderPaymentChart();
    renderMonthChart();
    renderCategoryChart();
  }

  function renderPaymentChart() {
    const el = document.getElementById('chartPayment');
    if (!el) return;
    const buckets = [
      { label: 'Pago', color: '#1e6b5a', count: 0 },
      { label: 'Parcial', color: '#e5a542', count: 0 },
      { label: 'Não pago', color: '#d16a6a', count: 0 },
      { label: 'Arquivado', color: '#8aa0b5', count: 0 },
    ];
    allOrders.forEach((o) => {
      if (o.archived) { buckets[3].count += 1; return; }
      const g = paymentGroupOf(o);
      if (g === 'paid') buckets[0].count += 1;
      else if (g === 'partial') buckets[1].count += 1;
      else buckets[2].count += 1;
    });
    const total = buckets.reduce((sum, b) => sum + b.count, 0);
    if (!total) {
      el.innerHTML = '<p class="account-muted">Sem pedidos para exibir.</p>';
      return;
    }
    let acc = 0;
    const stops = buckets.map((b) => {
      const start = acc;
      acc += (b.count / total) * 100;
      return `${b.color} ${start}% ${acc}%`;
    }).join(', ');
    el.innerHTML =
      '<div class="donut" style="background:conic-gradient(' + stops + ')"><div class="donut__hole"><strong>' + total + '</strong><span>pedidos</span></div></div>' +
      '<ul class="donut-legend">' + buckets.map((b) =>
        '<li><i style="background:' + b.color + '"></i><span>' + b.label + '</span><strong>' + b.count + '</strong><small>' + Math.round((b.count / total) * 100) + '%</small></li>'
      ).join('') + '</ul>';
  }

  function renderMonthChart() {
    const el = document.getElementById('chartMonths');
    if (!el) return;
    const now = new Date();
    const months = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      months.push({ key, label: `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)}`, value: 0 });
    }
    const index = new Map(months.map((m) => [m.key, m]));
    allOrders.forEach((o) => {
      if (o.status === 'cancelado') return;
      const key = monthOf(o.paidAt || o.createdAt);
      const m = index.get(key);
      if (m) m.value += clientPaidValue(o);
    });
    const max = Math.max(0, ...months.map((m) => m.value));
    if (!max) {
      el.innerHTML = '<p class="account-muted">Sem receita registrada nos últimos 6 meses.</p>';
      return;
    }
    el.innerHTML = '<div class="bar-grid">' + months.map((m) => {
      const h = Math.max(m.value > 0 ? 3 : 0, Math.round((m.value / max) * 100));
      return '<div class="bar-col" title="' + escapeHtml(m.label + ': ' + fmtMoney(m.value)) + '">' +
        '<span class="bar-value">' + (m.value ? fmtMoney(m.value) : '—') + '</span>' +
        '<div class="bar-track"><i class="bar-fill" style="height:' + h + '%"></i></div>' +
        '<span class="bar-label">' + m.label + '</span></div>';
    }).join('') + '</div>';
  }

  function renderCategoryChart() {
    const el = document.getElementById('chartCategories');
    if (!el) return;
    const groups = new Map();
    allOrders.forEach((o) => {
      if (o.status === 'cancelado') return;
      const items = Array.isArray(o.items) ? o.items : [];
      if (!items.length) {
        groups.set('Outros', (groups.get('Outros') || 0) + orderTotal(o));
        return;
      }
      let sum = 0;
      items.forEach((i) => {
        const value = (Number(i.unitPrice) || 0) * (Number(i.qty) || 1);
        if (!value) return;
        const name = categoryNameOf(i.id);
        groups.set(name, (groups.get(name) || 0) + value);
        sum += value;
      });
      if (!sum) groups.set('Outros', (groups.get('Outros') || 0) + orderTotal(o));
    });
    let rows = Array.from(groups.entries()).sort((a, b) => b[1] - a[1]);
    if (rows.length > 6) {
      const rest = rows.slice(5).reduce((sum, x) => sum + x[1], 0);
      rows = rows.slice(0, 5);
      rows.push(['Outros', rest]);
    }
    const max = rows.length ? rows[0][1] : 0;
    if (!max) {
      el.innerHTML = '<p class="account-muted">Sem itens de pedido para calcular.</p>';
      return;
    }
    el.innerHTML = rows.map(([label, value]) => {
      const pct = Math.max(2, Math.round((value / max) * 100));
      return '<div class="hbar-row"><span class="hbar-label">' + escapeHtml(label) + '</span>' +
        '<span class="hbar"><i style="width:' + pct + '%"></i></span>' +
        '<strong class="hbar-value">' + fmtMoney(value) + '</strong></div>';
    }).join('');
  }

  /* ---------------- Lista / filtros ---------------- */
  function applyFilters() {
    const q = ($('#adminSearch').value || '').trim().toLowerCase();
    const st = $('#adminStatusFilter').value;
    let list = allOrders.slice();

    if (orderScope === 'archived') {
      list = list.filter((o) => o.archived);
    } else {
      list = list.filter((o) => !o.archived);
      if (orderScope === 'paid') list = list.filter((o) => paymentGroupOf(o) === 'paid');
      if (orderScope === 'unpaid') list = list.filter((o) => paymentGroupOf(o) !== 'paid');
    }

    if (st) list = list.filter((o) => o.status === st);
    if (q) {
      const qDigits = digits(q);
      list = list.filter((o) => {
        const hay = `${o.protocol} ${o.customerName} ${o.email} ${o.whatsapp} ${o.notes} ${(o.items || []).map((i) => i.name).join(' ')}`.toLowerCase();
        if (hay.includes(q)) return true;
        if (qDigits.length >= 8 && digits(o.whatsapp).includes(qDigits)) return true;
        return false;
      });
    }
    renderOrders(list);
  }

  function showTab(which) {
    const requiredCap = TAB_CAPS[which];
    if (requiredCap && !canCap(requiredCap)) {
      showAlert('Seu perfil não tem acesso a esta seção.', 'error');
      which = 'overview';
    }
    const isOverview = which === 'overview';
    const isFinance = which === 'finance';
    const isOrders = which === 'orders';
    const isDocs = which === 'docs';
    const isContacts = which === 'contacts';
    const isCatalog = which === 'catalog';
    const isSuppliers = which === 'suppliers';
    const isNews = which === 'news';
    const isAudit = which === 'audit';
    const isTeam = which === 'team';
    const isHelp = which === 'help';
    const isSettings = which === 'settings';
    const isPrices = which === 'prices';
    const isLibrary = which === 'library';
    const isMercadopago = which === 'mercadopago';
    const isAffiliates = which === 'affiliates';
    const btnOverview = $('#tabBtnOverview');
    const btnFinance = $('#tabBtnFinance');
    const btnOrders = $('#tabBtnOrders');
    const btnDocs = $('#tabBtnDocs');
    const btnContacts = $('#tabBtnContacts');
    const btnCatalog = $('#tabBtnCatalog');
    const btnSuppliers = $('#tabBtnSuppliers');
    const btnNews = $('#tabBtnNews');
    const btnAudit = $('#tabBtnAudit');
    const btnTeam = $('#tabBtnTeam');
    const btnHelp = $('#tabBtnHelp');
    const btnSettings = $('#tabBtnSettings');
    const btnPrices = $('#tabBtnPrices');
    const btnLibrary = $('#tabBtnLibrary');
    const btnMercadopago = $('#tabBtnMercadopago');
    const btnAffiliates = $('#tabBtnAffiliates');
    const panelOverview = $('#tabOverview');
    const panelFinance = $('#tabFinance');
    const panelOrders = $('#tabOrders');
    const panelDocs = $('#tabDocs');
    const panelContacts = $('#tabContacts');
    const panelCatalog = $('#tabCatalog');
    const panelSuppliers = $('#tabSuppliers');
    const panelNews = $('#tabNews');
    const panelAudit = $('#tabAudit');
    const panelTeam = $('#tabTeam');
    const panelHelp = $('#tabHelp');
    const panelSettings = $('#tabSettings');
    const panelPrices = $('#tabPrices');
    const panelLibrary = $('#tabLibrary');
    const panelMercadopago = $('#tabMercadopago');
    const panelAffiliates = $('#tabAffiliates');
    if (!btnOrders || !btnDocs) return;
    if (btnOverview) btnOverview.classList.toggle('is-active', isOverview);
    if (btnFinance) btnFinance.classList.toggle('is-active', isFinance);
    btnOrders.classList.toggle('is-active', isOrders);
    btnDocs.classList.toggle('is-active', isDocs);
    if (btnContacts) btnContacts.classList.toggle('is-active', isContacts);
    if (btnCatalog) btnCatalog.classList.toggle('is-active', isCatalog);
    if (btnSuppliers) btnSuppliers.classList.toggle('is-active', isSuppliers);
    if (btnNews) btnNews.classList.toggle('is-active', isNews);
    if (btnAudit) btnAudit.classList.toggle('is-active', isAudit);
    if (btnTeam) btnTeam.classList.toggle('is-active', isTeam);
    if (btnHelp) btnHelp.classList.toggle('is-active', isHelp);
    if (btnSettings) btnSettings.classList.toggle('is-active', isSettings);
    if (btnPrices) btnPrices.classList.toggle('is-active', isPrices);
    if (btnLibrary) btnLibrary.classList.toggle('is-active', isLibrary);
    if (btnMercadopago) btnMercadopago.classList.toggle('is-active', isMercadopago);
    if (btnAffiliates) btnAffiliates.classList.toggle('is-active', isAffiliates);
    if (btnOverview) btnOverview.setAttribute('aria-selected', isOverview ? 'true' : 'false');
    if (btnFinance) btnFinance.setAttribute('aria-selected', isFinance ? 'true' : 'false');
    btnOrders.setAttribute('aria-selected', isOrders ? 'true' : 'false');
    btnDocs.setAttribute('aria-selected', isDocs ? 'true' : 'false');
    if (btnContacts) btnContacts.setAttribute('aria-selected', isContacts ? 'true' : 'false');
    if (btnCatalog) btnCatalog.setAttribute('aria-selected', isCatalog ? 'true' : 'false');
    if (btnSuppliers) btnSuppliers.setAttribute('aria-selected', isSuppliers ? 'true' : 'false');
    if (btnNews) btnNews.setAttribute('aria-selected', isNews ? 'true' : 'false');
    if (btnAudit) btnAudit.setAttribute('aria-selected', isAudit ? 'true' : 'false');
    if (btnTeam) btnTeam.setAttribute('aria-selected', isTeam ? 'true' : 'false');
    if (btnHelp) btnHelp.setAttribute('aria-selected', isHelp ? 'true' : 'false');
    if (btnSettings) btnSettings.setAttribute('aria-selected', isSettings ? 'true' : 'false');
    if (btnPrices) btnPrices.setAttribute('aria-selected', isPrices ? 'true' : 'false');
    if (btnLibrary) btnLibrary.setAttribute('aria-selected', isLibrary ? 'true' : 'false');
    if (btnMercadopago) btnMercadopago.setAttribute('aria-selected', isMercadopago ? 'true' : 'false');
    if (btnAffiliates) btnAffiliates.setAttribute('aria-selected', isAffiliates ? 'true' : 'false');
    if (panelOverview) panelOverview.hidden = !isOverview;
    if (panelFinance) panelFinance.hidden = !isFinance;
    panelOrders.hidden = !isOrders;
    panelDocs.hidden = !isDocs;
    if (panelContacts) panelContacts.hidden = !isContacts;
    if (panelCatalog) panelCatalog.hidden = !isCatalog;
    if (panelSuppliers) panelSuppliers.hidden = !isSuppliers;
    if (panelNews) panelNews.hidden = !isNews;
    if (panelAudit) panelAudit.hidden = !isAudit;
    if (panelTeam) panelTeam.hidden = !isTeam;
    if (panelHelp) panelHelp.hidden = !isHelp;
    if (panelSettings) panelSettings.hidden = !isSettings;
    if (panelPrices) panelPrices.hidden = !isPrices;
    if (panelLibrary) panelLibrary.hidden = !isLibrary;
    if (panelMercadopago) panelMercadopago.hidden = !isMercadopago;
    if (panelAffiliates) panelAffiliates.hidden = !isAffiliates;
    [btnOverview, btnFinance, btnOrders, btnDocs, btnContacts, btnCatalog, btnSuppliers, btnNews, btnAudit, btnTeam, btnHelp, btnSettings, btnPrices, btnLibrary, btnMercadopago, btnAffiliates].forEach((btn) => {
      if (btn) btn.tabIndex = btn.classList.contains('is-active') ? 0 : -1;
    });
    const activeNavBtn = document.querySelector('#adminNav .admin-nav__item.is-active');
    if (activeNavBtn && window.matchMedia('(max-width: 1100px)').matches) {
      activeNavBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
    if (isOverview) renderDashboard();
    if (isFinance) { renderFinance(); renderExpenses(); }
    if (isContacts) { if (!clientsLoaded) loadClients(); else { renderContacts(); renderDashboard(); } }
    if (isCatalog) { loadCatalogAdmin(); loadMercadoLivreStatus(); loadSuppliers(); }
    if (isSuppliers) loadSuppliers();
    if (isLibrary) { loadCatalogAdmin(); }
    if (isMercadopago) loadMercadoPago();
    if (isAffiliates) loadAffiliatesAdmin();
    if (isNews) loadNewsAdmin();
    if (isSettings && typeof window.__kouraLoadSiteSettings === 'function') window.__kouraLoadSiteSettings();
    if (isAudit && !auditLoaded) loadAudit();
    if (isTeam && !teamLoaded) loadUsers();
    if (isDocs && window.__kouraLoadClients) window.__kouraLoadClients();
    if (isDocs && window.__kouraFitTwentySheets) window.__kouraFitTwentySheets();
    if (isDocs && window.__kouraFitDocZoom) window.__kouraFitDocZoom();
    if (isHelp && typeof window.__kouraApplyHelpFilters === 'function') window.__kouraApplyHelpFilters();
    const activeBtn = [btnOverview, btnFinance, btnOrders, btnContacts, btnCatalog, btnSuppliers, btnNews, btnDocs, btnAudit, btnTeam, btnHelp, btnSettings, btnPrices, btnLibrary, btnMercadopago, btnAffiliates]
      .find((b) => b && b.classList.contains('is-active'));
    if (activeBtn && window.matchMedia('(max-width: 1100px)').matches) {
      activeBtn.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    }
  }

  /* ---------- auditoria ---------- */
  function auditLabel(action) {
    return AUDIT_LABEL[action] || action || '—';
  }

  function fillAuditActions(entries) {
    const select = $('#auditActionFilter');
    if (!select) return;
    const current = select.value;
    (entries || []).forEach((e) => { if (e.action) auditActionsKnown.add(e.action); });
    const actions = [...auditActionsKnown].sort();
    const opts = ['<option value="">Todas</option>']
      .concat(actions.map((a) => `<option value="${escapeHtml(a)}">${escapeHtml(auditLabel(a))}</option>`));
    select.innerHTML = opts.join('');
    if (current && actions.includes(current)) select.value = current;
  }

  function auditWhen(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  }

  function renderAudit() {
    const list = $('#auditList');
    const summary = $('#auditSummary');
    if (!list) return;
    if (!auditEntries.length) {
      list.innerHTML = '<p class="account-muted">Nenhum evento registrado ainda. As próximas ações no painel aparecerão aqui.</p>';
      if (summary) summary.textContent = '';
      return;
    }
    if (summary) summary.textContent = `${auditEntries.length} evento(s) nesta visualização.`;
    list.innerHTML = auditEntries.map((entry) => {
      const before = entry.before ? JSON.stringify(entry.before) : '';
      const after = entry.after ? JSON.stringify(entry.after) : '';
      const details = [
        entry.entityId ? `<span><strong>${escapeHtml(entry.entity || 'registro')}:</strong> ${escapeHtml(entry.entityId)}</span>` : '',
        entry.ip ? `<span><strong>IP:</strong> ${escapeHtml(entry.ip)}</span>` : '',
      ].filter(Boolean).join('');
      return `
        <article class="audit-item">
          <div class="audit-item__head">
            <span class="audit-badge">${escapeHtml(auditLabel(entry.action))}</span>
            <time class="audit-item__when">${escapeHtml(auditWhen(entry.at))}</time>
          </div>
          <p class="audit-item__summary">${escapeHtml(entry.summary || '—')}</p>
          <p class="audit-item__meta">${details}</p>
          <p class="audit-item__actor">${escapeHtml(entry.actorEmail || entry.actor || 'sistema')}${entry.role ? ' · ' + escapeHtml(entry.role) : ''}</p>
          ${(before || after) ? `<details class="audit-item__details"><summary>Antes/depois</summary><pre>${escapeHtml(JSON.stringify({ before: entry.before || null, after: entry.after || null }, null, 2))}</pre></details>` : ''}
        </article>`;
    }).join('');
  }

  async function loadAudit() {
    const list = $('#auditList');
    if (list) list.innerHTML = '<div class="admin-skeleton" aria-hidden="true"><div class="admin-skeleton__row"></div><div class="admin-skeleton__row"></div><div class="admin-skeleton__row"></div></div>';
    try {
      const params = new URLSearchParams({ limit: '300' });
      const q = ($('#auditSearch') && $('#auditSearch').value || '').trim();
      const action = ($('#auditActionFilter') && $('#auditActionFilter').value) || '';
      const entity = ($('#auditEntityFilter') && $('#auditEntityFilter').value) || '';
      if (q) params.set('q', q);
      if (action) params.set('action', action);
      if (entity) params.set('entity', entity);
      const data = await api(`/api/audit?${params.toString()}`, { method: 'GET' });
      auditEntries = data.entries || [];
      auditLoaded = true;
      fillAuditActions(auditEntries);
      renderAudit();
    } catch (err) {
      if (err.status === 401) { showLogin(); return; }
      if (list) list.innerHTML = `<p class="account-muted">Erro ao carregar auditoria: ${escapeHtml(err.message)}</p>`;
    }
  }

  function exportAuditCsv() {
    const q = ($('#auditSearch') && $('#auditSearch').value || '').trim();
    const action = ($('#auditActionFilter') && $('#auditActionFilter').value) || '';
    const entity = ($('#auditEntityFilter') && $('#auditEntityFilter').value) || '';
    const params = new URLSearchParams({ format: 'csv', limit: '2000' });
    if (q) params.set('q', q);
    if (action) params.set('action', action);
    if (entity) params.set('entity', entity);
    window.open(`/api/audit?${params.toString()}`, '_blank', 'noopener');
  }

  /* ---------- equipe (usuários internos) ---------- */
  function roleLabel(role) {
    return ROLE_LABELS[role] || role || '—';
  }

  function fmtLastLogin(value) {
    if (!value) return 'nunca acessou';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  }

  function renderUsers() {
    const wrap = $('#teamList');
    if (!wrap) return;
    if (!teamUsers.length) {
      wrap.innerHTML = '<p class="account-muted">Nenhum usuário cadastrado além do administrador principal.</p>';
      return;
    }
    wrap.innerHTML = teamUsers.map((u) => {
      const active = u.active !== false;
      return `
        <article class="team-row ${active ? '' : 'is-inactive'}">
          <div class="team-row__main">
            <strong>${escapeHtml(u.name || u.email)}${u.owner ? ' <span class="team-owner">principal</span>' : ''}</strong>
            <span>${escapeHtml(u.email)}</span>
            <small>Último acesso: ${escapeHtml(fmtLastLogin(u.lastLoginAt))}</small>
          </div>
          <span class="team-badge team-badge--${escapeHtml(u.role)}">${escapeHtml(roleLabel(u.role))}</span>
          <span class="team-state ${active ? 'is-on' : 'is-off'}">${active ? 'Ativo' : 'Inativo'}</span>
          <div class="team-row__actions">
            ${u.owner ? '<span class="account-muted">gerido pela Vercel</span>' : `
              <button type="button" class="btn btn--ghost btn--xs js-user-edit" data-email="${escapeHtml(u.email)}">Editar</button>
              <button type="button" class="btn btn--ghost btn--xs js-user-delete" data-email="${escapeHtml(u.email)}" data-name="${escapeHtml(u.name || u.email)}">Excluir</button>
            `}
          </div>
        </article>`;
    }).join('');
  }

  async function loadUsers() {
    const wrap = $('#teamList');
    if (wrap) wrap.innerHTML = '<div class="admin-skeleton" aria-hidden="true"><div class="admin-skeleton__row"></div><div class="admin-skeleton__row"></div><div class="admin-skeleton__row"></div></div>';
    try {
      const data = await api('/api/users', { method: 'GET' });
      teamUsers = data.users || [];
      teamLoaded = true;
      renderUsers();
    } catch (err) {
      if (err.status === 401) { showLogin(); return; }
      if (wrap) wrap.innerHTML = `<p class="account-muted">Erro ao carregar equipe: ${escapeHtml(err.message)}</p>`;
    }
  }

  function openUserDialog(email) {
    const dialog = document.getElementById('userDialog');
    const content = document.getElementById('userDialogContent');
    if (!dialog || !content) return;
    const user = email ? teamUsers.find((u) => u.email === email) : null;
    const editing = Boolean(user);
    const roleOpts = Object.entries(ROLE_LABELS).map(([value, label]) =>
      `<option value="${value}" ${editing && user.role === value ? 'selected' : ''}>${label}</option>`).join('');
    content.innerHTML = `
      <div class="admin-profile">
        <div class="admin-profile__head">
          <div>
            <span class="eyebrow">${editing ? 'Editar acesso' : 'Novo acesso'}</span>
            <h2 id="userDialogTitle">${editing ? escapeHtml(user.name || user.email) : 'Novo usuário'}</h2>
            <p class="account-muted">${editing ? 'Trocar papel ou senha revoga as sessões abertas deste usuário.' : 'A pessoa acessa /admin com este e-mail e senha.'}</p>
          </div>
          <button type="button" class="js-close-user" aria-label="Fechar">×</button>
        </div>
        <form id="userForm" class="account-form">
          <label class="field"><span>Nome</span><input type="text" name="name" value="${editing ? escapeHtml(user.name || '') : ''}" required /></label>
          <label class="field"><span>E-mail</span><input type="email" name="email" value="${editing ? escapeHtml(user.email) : ''}" ${editing ? 'readonly' : 'required'} /></label>
          <label class="field"><span>Papel</span><select name="role">${roleOpts}</select></label>
          <label class="field"><span>${editing ? 'Nova senha (deixe em branco para manter)' : 'Senha (mín. 8 caracteres)'}</span><input type="password" name="password" minlength="8" ${editing ? '' : 'required'} autocomplete="new-password" /></label>
          ${editing ? `<label class="checkout-check"><input type="checkbox" name="active" ${user.active !== false ? 'checked' : ''} /> Ativo (pode entrar no painel)</label>` : ''}
          <div class="account-form__actions">
            <button type="submit" class="btn btn--primary btn--sm">${editing ? 'Salvar acesso' : 'Criar usuário'}</button>
            <button type="button" class="btn btn--ghost btn--sm js-close-user">Cancelar</button>
          </div>
        </form>
      </div>`;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');

    $$('.js-close-user', content).forEach((btn) => btn.addEventListener('click', () => {
      if (typeof dialog.close === 'function' && dialog.open) dialog.close();
      else dialog.removeAttribute('open');
    }));

    const form = document.getElementById('userForm');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        if (editing) {
          const payload = {
            email: user.email,
            name: form.name.value.trim(),
            role: form.role.value,
            active: form.active ? form.active.checked : true,
          };
          if (form.password.value) payload.password = form.password.value;
          const data = await api('/api/users', { method: 'PATCH', body: JSON.stringify(payload) });
          if (user.email === staff.email && data.user) {
            staff.role = data.user.role;
            staff.capabilities = data.user.capabilities || [];
            applyRoleUI();
          }
        } else {
          await api('/api/users', {
            method: 'POST',
            body: JSON.stringify({
              name: form.name.value.trim(),
              email: form.email.value.trim(),
              role: form.role.value,
              password: form.password.value,
            }),
          });
        }
        if (typeof dialog.close === 'function' && dialog.open) dialog.close();
        showAlert(editing ? 'Acesso atualizado.' : 'Usuário criado.', 'success');
        await loadUsers();
      } catch (err) {
        showAlert(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });
  }

  async function deleteUser(email, name) {
    if (!window.confirm(`Excluir o acesso de ${name || email}? A pessoa perde o acesso imediatamente.`)) return;
    try {
      await api('/api/users?email=' + encodeURIComponent(email), { method: 'DELETE' });
      showAlert('Acesso excluído.', 'success');
      await loadUsers();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  }

  async function loadOrders() {
    ordersList.innerHTML = '<div class="admin-skeleton" aria-hidden="true"><div class="admin-skeleton__row"></div><div class="admin-skeleton__row"></div><div class="admin-skeleton__row"></div></div>';
    try {
      const data = await api('/api/orders?scope=admin', { method: 'GET' });
      allOrders = data.orders || [];
      window.__kouraOrders = allOrders;
      renderStats(allOrders);
      applyFilters();
      renderFinance();
      if (document.getElementById('contactsList')) renderContacts();
    } catch (err) {
      if (err.status === 401) {
        showLogin();
        return;
      }
      ordersList.innerHTML = `<p class="account-muted">Erro ao carregar: ${escapeHtml(err.message)}</p>`;
    }
  }

  function historyCount(phone) {
    const d = digits(phone).replace(/^55/, '');
    if (!d) return 0;
    return allOrders.filter((o) => digits(o.whatsapp).replace(/^55/, '') === d).length;
  }

  function renderOrders(list) {
    if (!list.length) {
      ordersList.innerHTML = '<p class="account-muted">Nenhum pedido encontrado.</p>';
      return;
    }
    ordersList.innerHTML = list.map(renderOrder).join('');

    $$('.js-status', ordersList).forEach((sel) => {
      sel.addEventListener('change', async () => {
        const protocol = sel.getAttribute('data-protocol');
        const status = sel.value;
        const current = allOrders.find((x) => x.protocol === protocol);
        let reason = '';
        if (status === 'cancelado') {
          const input = window.prompt('Motivo do cancelamento (opcional):', '');
          if (input === null) {
            sel.value = (current && current.status) || 'recebido';
            return;
          }
          reason = String(input).slice(0, 300);
        }
        sel.disabled = true;
        try {
          const data = await api('/api/orders', { method: 'PATCH', body: JSON.stringify({ protocol, status, reason }) });
          const idx = allOrders.findIndex((x) => x.protocol === protocol);
          if (idx !== -1 && data.order) allOrders[idx] = data.order;
          renderStats(allOrders);
          renderFinance();
          showAlert(`Pedido ${protocol} atualizado para "${statusLabel(status)}".`, 'success');
          applyFilters();
        } catch (err) {
          showAlert(err.message, 'error');
        } finally {
          sel.disabled = false;
        }
      });
    });

    $$('.js-save-finance', ordersList).forEach((btn) => {
      btn.addEventListener('click', async () => {
        const protocol = btn.getAttribute('data-protocol');
        const card = btn.closest('.admin-order-card');
        if (!card) return;
        const rawService = card.querySelector('.js-service-value')?.value.trim();
        const rawFee = card.querySelector('.js-official-fee')?.value.trim();
        const rawPaid = card.querySelector('.js-paid-amount')?.value.trim();
        const paymentStatus = card.querySelector('.js-payment-status')?.value;
        const paymentMethod = card.querySelector('.js-payment-method')?.value;
        const serviceValue = rawService === '' ? null : Number(rawService.replace(',', '.'));
        const officialFee = rawFee === '' ? null : Number(rawFee.replace(',', '.'));
        const paidAmount = rawPaid === '' ? null : Number(rawPaid.replace(',', '.'));
        if (serviceValue != null && (!Number.isFinite(serviceValue) || serviceValue < 0)) {
          showAlert('Valor do serviço inválido.', 'error');
          return;
        }
        if (officialFee != null && (!Number.isFinite(officialFee) || officialFee < 0)) {
          showAlert('Repasse/taxa inválido.', 'error');
          return;
        }
        const autoCharge = Boolean(card.querySelector('.js-auto-charge')?.checked);
        btn.disabled = true;
        try {
          const data = await api('/api/orders', {
            method: 'PATCH',
            body: JSON.stringify({ protocol, serviceValue, officialFee, paidAmount, paymentStatus, paymentMethod }),
          });
          const o = allOrders.find((x) => x.protocol === protocol);
          if (o && data.order) {
            o.serviceValue = data.order.serviceValue;
            o.officialFee = data.order.officialFee;
            o.finalPrice = data.order.finalPrice;
            o.paymentStatus = data.order.paymentStatus;
            o.paymentGroup = data.order.paymentGroup;
            o.paymentMethod = data.order.paymentMethod;
            o.paidAt = data.order.paidAt;
            o.paidAmount = data.order.paidAmount;
          }
          renderStats(allOrders);
          renderFinance();
          showAlert('Valores financeiros salvos.', 'success');
          applyFilters();
          if (autoCharge && paymentStatus !== 'paid') {
            await chargeWithMercadoPago(protocol);
          }
        } catch (err) {
          showAlert(err.message, 'error');
        } finally {
          btn.disabled = false;
        }
      });
    });

    // Ações rápidas: resolver o "a receber" em 1 clique, sem caçar selects.
    // "Marcar pago e concluir" entra nas entradas; "Desistiu" cancela (reversível pelo select de status).
    $$('.js-quick-paid', ordersList).forEach((btn) => {
      btn.addEventListener('click', async () => {
        const protocol = btn.getAttribute('data-protocol');
        const current = allOrders.find((x) => x.protocol === protocol);
        if (!current) return;
        btn.disabled = true;
        try {
          const data = await api('/api/orders', {
            method: 'PATCH',
            body: JSON.stringify({ protocol, status: 'concluido', paymentStatus: 'paid', paymentMethod: methodOf(current) || 'pix' }),
          });
          const idx = allOrders.findIndex((x) => x.protocol === protocol);
          if (idx !== -1 && data.order) allOrders[idx] = data.order;
          renderStats(allOrders);
          renderFinance();
          showAlert(`Pedido ${protocol}: pago e concluído. Saiu do "A receber" e entrou nas entradas realizadas.`, 'success');
          applyFilters();
        } catch (err) {
          showAlert(err.message, 'error');
        } finally {
          btn.disabled = false;
        }
      });
    });

    $$('.js-quick-giveup', ordersList).forEach((btn) => {
      btn.addEventListener('click', async () => {
        const protocol = btn.getAttribute('data-protocol');
        btn.disabled = true;
        try {
          const data = await api('/api/orders', {
            method: 'PATCH',
            body: JSON.stringify({ protocol, status: 'cancelado', reason: 'Cliente desistiu (checkout abandonado)' }),
          });
          const idx = allOrders.findIndex((x) => x.protocol === protocol);
          if (idx !== -1 && data.order) allOrders[idx] = data.order;
          renderStats(allOrders);
          renderFinance();
          showAlert(`Pedido ${protocol} marcado como desistiu/cancelado. Saiu do "A receber".`, 'success');
          applyFilters();
        } catch (err) {
          showAlert(err.message, 'error');
        } finally {
          btn.disabled = false;
        }
      });
    });

    $$('.js-save-briefing', ordersList).forEach((btn) => {
      btn.addEventListener('click', async () => {
        const protocol = btn.getAttribute('data-protocol');
        const card = btn.closest('.admin-order-card');
        const wrap = card && card.querySelector('.admin-order-briefing');
        if (!wrap) return;
        const briefing = {};
        wrap.querySelectorAll('[data-brief-service]').forEach((sec) => {
          const sid = sec.getAttribute('data-brief-service');
          const groups = [];
          const checks = {};
          sec.querySelectorAll('select[data-brief-group]').forEach((el) => {
            groups.push({
              label: el.getAttribute('data-brief-group'),
              type: 'radio',
              options: Array.from(el.options).map((o) => o.value).filter(Boolean),
              value: el.value,
            });
          });
          sec.querySelectorAll('input[type="checkbox"][data-brief-group]').forEach((el) => {
            const label = el.getAttribute('data-brief-group');
            if (!checks[label]) checks[label] = { label, type: 'checkbox', options: [], value: [] };
            checks[label].options.push(el.value);
            if (el.checked) checks[label].value.push(el.value);
          });
          Object.values(checks).forEach((g) => groups.push(g));
          const extraEl = sec.querySelector('[data-brief-extra]');
          briefing[sid] = { groups, extra: extraEl ? extraEl.value.trim() : '' };
        });
        btn.disabled = true;
        try {
          const data = await api('/api/orders', { method: 'PATCH', body: JSON.stringify({ protocol, briefing }) });
          const idx = allOrders.findIndex((x) => x.protocol === protocol);
          if (idx !== -1 && data.order) allOrders[idx].briefing = data.order.briefing;
          showAlert('Briefing do pedido ' + protocol + ' salvo.', 'success');
        } catch (err) {
          showAlert(err.message, 'error');
        } finally {
          btn.disabled = false;
        }
      });
    });

    $$('.js-save-supplier', ordersList).forEach((btn) => {
      btn.addEventListener('click', async () => {
        const protocol = btn.getAttribute('data-protocol');
        const card = btn.closest('.admin-order-card');
        const block = card ? card.querySelector('.supplier-backstage') : null;
        if (!protocol || !block) return;

        const payload = { protocol };
        const statusSel = block.querySelector('.js-supplier-status');
        if (statusSel && !statusSel.disabled) payload.supplierStatus = statusSel.value;
        const refInput = block.querySelector('.js-supplier-ref');
        if (refInput && !refInput.disabled) payload.supplierOrderRef = refInput.value.trim();
        const costInput = block.querySelector('.js-supplier-real-cost');
        if (costInput) {
          const raw = costInput.value.trim();
          const value = raw === '' ? null : Number(raw.replace(',', '.'));
          if (value != null && (!Number.isFinite(value) || value < 0)) {
            showAlert('Custo real do fornecedor inválido.', 'error');
            return;
          }
          payload.supplierRealCost = value;
        }
        const trackInput = block.querySelector('.js-supplier-tracking');
        if (trackInput && !trackInput.disabled) payload.trackingCode = trackInput.value.trim();

        btn.disabled = true;
        try {
          const data = await api('/api/orders', { method: 'PATCH', body: JSON.stringify(payload) });
          const idx = allOrders.findIndex((o) => o.protocol === protocol);
          if (idx !== -1 && data.order) allOrders[idx] = data.order;
          renderStats(allOrders);
          if (canCap('finance:read')) await loadExpenses(); else renderFinance();
          showAlert('Bastidores do fornecedor atualizados.', 'success');
          applyFilters();
        } catch (err) {
          showAlert(err.message, 'error');
        } finally {
          btn.disabled = false;
        }
      });
    });

    $$('.js-sandbox-charge', ordersList).forEach((btn) => {
      btn.addEventListener('click', async () => {
        const protocol = btn.getAttribute('data-protocol');
        if (!protocol) return;
        btn.disabled = true;
        try {
          const data = await api('/api/mercadopago/checkout', {
            method: 'POST',
            body: JSON.stringify({ protocol, test: true }),
          });
          const url = data.checkoutUrl || data.initPoint || '';
          if (!url) throw new Error('O Mercado Pago não retornou o link sandbox.');
          showAlert('Cobrança sandbox gerada. Abrindo em nova aba; use uma conta e um cartão de teste.', 'success');
          window.open(url, '_blank', 'noopener');
          await loadOrders();
          renderFinance();
          applyFilters();
        } catch (err) {
          showAlert(err.message, 'error');
        } finally {
          btn.disabled = false;
        }
      });
    });

    $$('.js-mp-charge', ordersList).forEach((btn) => {
      btn.addEventListener('click', () => chargeWithMercadoPago(btn.getAttribute('data-protocol'), btn));
    });

    $$('.js-copy-checkout', ordersList).forEach((btn) => {
      btn.addEventListener('click', async () => {
        const value = btn.getAttribute('data-url') || '';
        if (!value) return;
        try {
          await navigator.clipboard.writeText(value);
          showAlert('Link de pagamento copiado.', 'success');
        } catch {
          window.prompt('Copie o link de pagamento:', value);
        }
      });
    });

    $$('.js-copy-order-pix', ordersList).forEach((btn) => {
      btn.addEventListener('click', async () => {
        const protocol = btn.getAttribute('data-protocol');
        const order = allOrders.find((x) => x.protocol === protocol);
        const value = order && order.pix && order.pix.copyPaste;
        if (!value) return;
        try {
          await navigator.clipboard.writeText(value);
          showAlert('Código Pix copiado.', 'success');
        } catch {
          window.prompt('Copie o código Pix:', value);
        }
      });
    });

    $$('.js-note', ordersList).forEach((btn) => {
      btn.addEventListener('click', async () => {
        const protocol = btn.getAttribute('data-protocol');
        const o = allOrders.find((x) => x.protocol === protocol);
        const note = window.prompt('Nota interna do pedido ' + protocol + ':', o?.adminNote || '');
        if (note === null) return;
        try {
          await api('/api/orders', { method: 'PATCH', body: JSON.stringify({ protocol, adminNote: note }) });
          if (o) o.adminNote = note;
          showAlert('Nota interna salva.', 'success');
          applyFilters();
        } catch (err) {
          showAlert(err.message, 'error');
        }
      });
    });

    $$('.js-history', ordersList).forEach((btn) => {
      btn.addEventListener('click', () => {
        const phone = btn.getAttribute('data-phone');
        $('#adminSearch').value = phone;
        $('#adminStatusFilter').value = '';
        applyFilters();
        showAlert('Mostrando o histórico de ' + phone + '. Limpe a busca para ver todos.', 'info');
      });
    });
  }

  function orderHistoryHtml(order) {
    const list = Array.isArray(order.history) ? order.history : [];
    if (!list.length) return '';
    const labels = {
      created: 'Pedido recebido', status: 'Status', payment: 'Pagamento',
      cancel: 'Cancelamento', due: 'Previsão', tracking: 'Rastreio', deliverable: 'Documento',
      supplier: 'Compra de fornecedor',
    };
    const payLabels = { unpaid: 'Não pago', partial: 'Parcial', paid: 'Pago' };
    const dateOnly = (v) => {
      if (!v) return '—';
      const d = new Date(`${v}T12:00:00`);
      return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString('pt-BR');
    };
    const rows = list.slice().reverse().slice(0, 12).map((e) => {
      let detail = labels[e.type] || 'Atualização';
      if (e.type === 'created') {
        detail = 'Pedido recebido';
      } else if (e.type === 'due') {
        detail = `Previsão: ${dateOnly(e.from)} → ${dateOnly(e.to)}`;
      } else if (e.type === 'payment') {
        detail += `: ${payLabels[e.from] || e.from || '—'} → ${payLabels[e.to] || e.to || '—'}`;
      } else if (e.from || e.to) {
        detail += `: ${statusLabel(e.from) || e.from || '—'} → ${statusLabel(e.to) || e.to || '—'}`;
      }
      return `<li><time>${escapeHtml(fmtDate(e.at))}</time> <span>${escapeHtml(detail)}</span>${e.note ? `<span class="muted"> — ${escapeHtml(e.note)}</span>` : ''}</li>`;
    }).join('');
    return `<details class="admin-order-history"><summary>Linha do tempo (${list.length})</summary><ol>${rows}</ol></details>`;
  }

  function orderBriefingHtml(order) {
    const b = order && order.briefing;
    if (!b || typeof b !== 'object') {
      const notes = String((order && order.deliveryNotes) || '');
      if (!notes.includes('Briefing —')) return '';
      return '<div class="admin-order-briefing"><h4>Briefing do pedido</h4><p class="admin-order-briefing__legacy">' + escapeHtml(notes) + '</p></div>';
    }
    const svcName = (id) => {
      const s = (window.SERVICES || []).find((x) => x.id === id);
      return s ? s.name : id;
    };
    const sections = Object.entries(b).map(([sid, entry]) => {
      const groups = ((entry && entry.groups) || []).map((g) => {
        if (g.type === 'checkbox') {
          const vals = Array.isArray(g.value) ? g.value : [];
          return '<div class="admin-briefing-group"><span>' + escapeHtml(g.label) + '</span><div class="admin-briefing-checks">' +
            (g.options || []).map((opt) => '<label><input type="checkbox" data-brief-group="' + escapeHtml(g.label) + '" value="' + escapeHtml(opt) + '"' + (vals.includes(opt) ? ' checked' : '') + ' /> ' + escapeHtml(opt) + '</label>').join('') +
            '</div></div>';
        }
        return '<label class="admin-briefing-field"><span>' + escapeHtml(g.label) + '</span><select data-brief-group="' + escapeHtml(g.label) + '" data-brief-type="radio"><option value="">—</option>' +
          (g.options || []).map((opt) => '<option value="' + escapeHtml(opt) + '"' + (g.value === opt ? ' selected' : '') + '>' + escapeHtml(opt) + '</option>').join('') +
          '</select></label>';
      }).join('');
      const extra = '<label class="admin-briefing-field"><span>Algo diferente do padrão</span><input type="text" data-brief-extra value="' + escapeHtml(entry.extra || '') + '" /></label>';
      return '<div class="admin-briefing-service" data-brief-service="' + escapeHtml(sid) + '"><h5>' + escapeHtml(svcName(sid)) + '</h5>' + groups + extra + '</div>';
    }).join('');
    return '<div class="admin-order-briefing"><h4>Briefing do pedido</h4>' + sections +
      '<div><button type="button" class="btn btn--primary btn--sm js-save-briefing" data-protocol="' + escapeHtml(order.protocol) + '">Salvar briefing</button></div></div>';
  }

  function renderOrder(order) {
    const finWrite = canCap('finance:write');
    const ordersWrite = canCap('orders:write');
    const canDocs = canCap('docs');
    const canMpCharge = mpCheckoutAvailable && finWrite && order.status !== 'cancelado' && balanceOf(order) > 0.009;
    const items = (order.items || []).map((it) => {
      const total = it.unitPrice != null ? fmtMoney(it.unitPrice * it.qty) : 'Consultar';
      return `<li><span>${it.qty}x ${escapeHtml(it.name)}</span><span>${total}</span></li>`;
    }).join('');

    const supplierItems = (order.items || []).filter((it) =>
      it && (it.supplierId || it.mlItemId || it.mlUrl || Number(it.supplierCost) > 0)
    );
    const showSupplier = supplierItems.length > 0 && (canCap('catalog:write') || canCap('finance:write'));
    let supplierBlock = '';
    if (showSupplier) {
      const predictedTotal = supplierItems.reduce((sum, it) => {
        const qty = Math.max(1, Number(it.qty) || 1);
        return sum + Math.max(0, Number(it.supplierCost) || 0) * qty;
      }, 0);
      const supplierStatus = SUPPLIER_STATUS.includes(order.supplierStatus)
        ? order.supplierStatus
        : SUPPLIER_STATUS[0];
      const statusOpts = SUPPLIER_STATUS
        .map((s) => `<option value="${escapeHtml(s)}" ${supplierStatus === s ? 'selected' : ''}>${escapeHtml(s)}</option>`)
        .join('');
      const rows = supplierItems.map((it) => {
        const qty = Math.max(1, Number(it.qty) || 1);
        const sold = it.unitPrice != null ? Number(it.unitPrice) * qty : 0;
        const predicted = Math.max(0, Number(it.supplierCost) || 0) * qty;
        const profit = sold - predicted;
        const link = /^https?:\/\//i.test(String(it.mlUrl || ''))
          ? `<a class="btn btn--ghost btn--xs" href="${escapeHtml(it.mlUrl)}" target="_blank" rel="noopener">Abrir anúncio do fornecedor</a>`
          : '';
        const sup = it.supplierId ? supplierById(it.supplierId) : null;
        const supplierName = it.supplierName || (sup && sup.name) || '';
        const supplierMeta = sup ? [sup.contact, sup.phone, sup.email].filter(Boolean).join(' · ') : '';
        return `<li class="supplier-backstage__item">
          <div class="supplier-backstage__item-head">
            <strong>${escapeHtml(it.name)}</strong>
            <span>${qty}x</span>
          </div>
          ${supplierName ? `<p class="account-muted supplier-backstage__supplier">Fornecedor: <strong>${escapeHtml(supplierName)}</strong>${supplierMeta ? ' · ' + escapeHtml(supplierMeta) : ''}</p>` : ''}
          <div class="supplier-backstage__metrics">
            <span>Vendido: <strong>${fmtMoney(sold)}</strong></span>
            <span>Custo previsto: <strong>${fmtMoney(predicted)}</strong></span>
            <span>Lucro estimado: <strong class="${profit >= 0 ? 'is-positive' : 'is-negative'}">${fmtMoney(profit)}</strong></span>
          </div>
          ${link}
        </li>`;
      }).join('');
      supplierBlock = `
        <div class="supplier-backstage" data-protocol="${escapeHtml(order.protocol)}">
          <div class="supplier-backstage__head">
            <div>
              <h4>Compra de Fornecedor (Bastidores)</h4>
              <p class="account-muted">Visível apenas para Administrador, Financeiro e Produção/Arte.</p>
            </div>
            <span class="supplier-backstage__tag">Interno</span>
          </div>
          <ul class="supplier-backstage__items">${rows}</ul>
          <div class="supplier-backstage__fields">
            <label class="field"><span>Status do repasse</span>
              <select class="js-supplier-status" ${ordersWrite ? '' : 'disabled'}>${statusOpts}</select>
            </label>
            <label class="field"><span>Pedido no fornecedor</span>
              <input type="text" class="js-supplier-ref" maxlength="120" value="${escapeHtml(order.supplierOrderRef || '')}" placeholder="Nº do pedido no fornecedor" ${ordersWrite ? '' : 'disabled'} />
            </label>
            ${finWrite ? `<label class="field"><span>Custo real pago (total)</span>
              <input type="number" min="0" step="0.01" inputmode="decimal" class="js-supplier-real-cost" value="${order.supplierRealCost != null ? order.supplierRealCost : ''}" placeholder="${predictedTotal ? predictedTotal.toFixed(2) : '0,00'}" />
              <small>Atualiza o lançamento vinculado em Gastos &amp; Lucro. Deixe vazio para voltar ao custo previsto.</small>
            </label>` : ''}
            ${ordersWrite ? `<label class="field"><span>Código de rastreio</span>
              <input type="text" class="js-supplier-tracking" maxlength="120" value="${escapeHtml(order.trackingCode || '')}" placeholder="Código dos Correios/transportadora" />
            </label>` : ''}
            <div class="supplier-backstage__actions">
              <button type="button" class="btn btn--primary btn--sm js-save-supplier" data-protocol="${escapeHtml(order.protocol)}">Salvar bastidores</button>
            </div>
          </div>
        </div>`;
    }

    const name = order.customerName || '';
    const phone = order.whatsapp || '';
    const hist = historyCount(phone);

    const itemsSummary = (order.items || []).map((i) => `${i.qty}x ${i.name}`).join(', ') || 'serviços solicitados';
    const hours = 'Atendimento: seg a sex, 8:30 às 18h; sáb, 9h às 13h (exclusivo via WhatsApp).';
    const msgData = `Olá${name ? ', ' + name : ''}! Recebemos seu pedido ${order.protocol} na Kōura Impressões.\n\nItens: ${itemsSummary}.\n\nPara dar andamento, envie por aqui os documentos/dados necessários. ${hours}`;
    const total = orderTotal(order);
    const svc = order.serviceValue != null ? `Serviço: ${fmtMoney(order.serviceValue)}` : '';
    const fee = order.officialFee != null && Number(order.officialFee) > 0 ? `Repasse/taxa oficial: ${fmtMoney(order.officialFee)}` : '';
    const bal = paymentGroupOf(order) === 'partial' ? `Já pago (sinal): ${fmtMoney(order.paidAmount || 0)}. Saldo: ${fmtMoney(balanceOf(order))}` : `Total: ${fmtMoney(total)}`;
    const pixKey = (window.SITE_CONFIG && window.SITE_CONFIG.pixKey) ? String(window.SITE_CONFIG.pixKey) : '';
    const msgPix = `Olá${name ? ', ' + name : ''}! Sobre o pedido ${order.protocol}:\n${[svc, fee].filter(Boolean).join('\n')}\n${bal}\n\n${pixKey ? 'Chave Pix: ' + pixKey + '. ' : ''}Pode enviar o comprovante do Pix por aqui. ${hours}`;
    const msgDone = `Olá${name ? ', ' + name : ''}! Pagamento confirmado ✅ e seu pedido ${order.protocol} está concluído. O arquivo/protocolo está pronto. ${hours}\nAcompanhe em /conta.html ou peça novamente quando precisar.`;

    const linkData = waLink(phone, msgData);
    const linkPix = waLink(phone, msgPix);
    const linkDone = waLink(phone, msgDone);
    const linkMpCharge = (order.checkoutUrl || (order.pix && order.pix.copyPaste))
      ? waLink(phone, `Olá${name ? ', ' + name : ''}! Segue a cobrança do pedido ${order.protocol}:\n${order.checkoutUrl || ''}${order.pix && order.pix.copyPaste ? '\nPix copia e cola: ' + order.pix.copyPaste : ''}\nTotal em aberto: ${fmtMoney(balanceOf(order))}. ${hours}`)
      : '';
    const last = Array.isArray(order.notifications) && order.notifications.length ? order.notifications[order.notifications.length - 1] : null;
    const notifyLabel = { data: 'Dados', charge: 'Cobrança', delivery: 'Entrega' };

    const statusOpts = STATUS
      .map((s) => `<option value="${s.value}" ${order.status === s.value ? 'selected' : ''}>${s.label}</option>`)
      .join('');

    const simplePay = simplePaymentStatus(order);
    const payOpts = PAYMENT
      .map((p) => `<option value="${p.value}" ${simplePay === p.value ? 'selected' : ''}>${p.label}</option>`)
      .join('');
    const methodOpts = METHOD
      .map((m) => `<option value="${m.value}" ${methodOf(order) === m.value ? 'selected' : ''}>${m.label}</option>`)
      .join('');

    const payTag = `<span class="payment-tag payment-tag--${escapeHtml(simplePay)}">${escapeHtml(paymentLabel(order))}</span>`;

    return `
      <article class="order-card admin-order-card">
        <div class="order-card__head">
          <div>
            <strong class="order-card__protocol">${escapeHtml(order.protocol)}</strong>
            <span class="order-card__date">${fmtDate(order.createdAt)}</span>
          </div>
          <div class="admin-order-tags">
            <span class="order-status order-status--${escapeHtml(order.status || 'recebido')}">${escapeHtml(statusLabel(order.status))}</span>
            ${payTag}
          </div>
        </div>

        <div class="admin-order-meta">
          <span><strong>Cliente:</strong> ${name ? `<button type="button" class="admin-client-link js-client" data-email="${escapeHtml(order.email || '')}" data-phone="${escapeHtml(phone)}" data-name="${escapeHtml(name)}">${escapeHtml(name)}</button>` : '—'}</span>
          <span><strong>WhatsApp:</strong> ${phone ? `<a href="${linkData}" target="_blank" rel="noopener">${escapeHtml(formatPhoneBR(phone))}</a>` : '—'}</span>
          <span><strong>E-mail:</strong> ${escapeHtml(order.email || '—')}</span>
          ${order.telegramChatId ? `<span><strong>Telegram:</strong> ${escapeHtml(order.telegramChatId)}</span>` : ''}
          <span><strong>Pagamento pref.:</strong> ${escapeHtml(PREF_LABELS[order.paymentPreference] || 'A combinar')} · ${escapeHtml(PAYMENT_MODE_LABELS[order.paymentMode] || 'A combinar')}</span>
          ${order.quote ? '<span><strong>Orçamento:</strong> valor a confirmar</span>' : ''}
          ${order.lastChargeBy ? `<span><strong>Última cobrança:</strong> ${escapeHtml(order.lastChargeBy)}${order.lastChargeRole ? ' (' + escapeHtml(order.lastChargeRole) + ')' : ''} · ${fmtDate(order.lastChargeAt)}</span>` : ''}
          <span><strong>Entrega:</strong> ${escapeHtml(DELIVERY_LABELS[order.deliveryMethod] || 'WhatsApp')}${order.deliveryNotes ? ' · ' + escapeHtml(order.deliveryNotes) : ''}</span>
          ${order.expectedAt ? `<span><strong>Previsão:</strong> ${escapeHtml(new Date(order.expectedAt + 'T12:00:00').toLocaleDateString('pt-BR'))}</span>` : ''}
          ${order.trackingUrl ? `<span><strong>Rastreio:</strong> <a href="${escapeHtml(order.trackingUrl)}" target="_blank" rel="noopener">abrir link</a></span>` : order.trackingCode ? `<span><strong>Rastreio:</strong> ${escapeHtml(order.trackingCode)}</span>` : ''}
          ${order.status === 'cancelado' && order.canceledAt ? `<span><strong>Cancelado:</strong> ${fmtDate(order.canceledAt)}${order.canceledBy ? ' · ' + (order.canceledBy === 'customer' ? 'pelo cliente' : 'pelo admin') : ''}</span>` : ''}
          ${Array.isArray(order.financeAudit) && order.financeAudit.length ? `<span><strong>Auditoria fin.:</strong> ${order.financeAudit.length} alteração(ões)</span>` : ''}
          ${phone ? `<button type="button" class="btn btn--ghost btn--xs js-history" data-phone="${escapeHtml(phone)}">Histórico (${hist})</button>` : ''}
        </div>

        ${order.notes ? `<p class="admin-order-notes"><strong>Obs. do cliente:</strong> ${escapeHtml(order.notes)}</p>` : ''}
        ${order.paymentAlert ? `<p class="admin-order-notes order-alert"><strong>Alerta financeiro:</strong> ${escapeHtml(order.paymentAlert.message || order.paymentAlert.type)} ${order.paymentAlert.at ? '(' + fmtDate(order.paymentAlert.at) + ')' : ''}</p>` : ''}
        ${order.adminNote ? `<p class="admin-order-notes"><strong>Nota interna:</strong> ${escapeHtml(order.adminNote)}</p>` : ''}
        ${order.cancelReason ? `<p class="admin-order-notes"><strong>Motivo do cancelamento:</strong> ${escapeHtml(order.cancelReason)}</p>` : ''}
        ${order.deliverable ? `<p class="admin-order-notes"><strong>Entregável:</strong> ${escapeHtml(order.deliverable.title)} (${order.deliverable.published ? 'publicado' : 'oculto'})</p>` : ''}
        ${orderHistoryHtml(order)}

        <ul class="order-card__items">${items || '<li><span>—</span></li>'}</ul>

        ${supplierBlock}

        <div class="admin-order-finance">
          <div class="admin-field" ${finWrite ? '' : 'hidden'}>
            <label for="svc-${escapeHtml(order.protocol)}">Serviço (R$)</label>
            <input type="number" min="0" step="0.01" inputmode="decimal" id="svc-${escapeHtml(order.protocol)}"
                   class="js-service-value" data-protocol="${escapeHtml(order.protocol)}"
                   value="${order.serviceValue != null ? order.serviceValue : ''}" placeholder="0,00" />
          </div>

          <div class="admin-field" ${finWrite ? '' : 'hidden'}>
            <label for="fee-${escapeHtml(order.protocol)}">Repasse/taxa (R$)</label>
            <input type="number" min="0" step="0.01" inputmode="decimal" id="fee-${escapeHtml(order.protocol)}"
                   class="js-official-fee" data-protocol="${escapeHtml(order.protocol)}"
                   value="${order.officialFee != null ? order.officialFee : ''}" placeholder="0,00" />
          </div>

          <div class="admin-field" ${finWrite ? '' : 'hidden'}>
            <label for="paid-${escapeHtml(order.protocol)}">Sinal pago (R$)</label>
            <input type="number" min="0" step="0.01" inputmode="decimal" id="paid-${escapeHtml(order.protocol)}"
                   class="js-paid-amount" data-protocol="${escapeHtml(order.protocol)}"
                   value="${order.paidAmount != null ? order.paidAmount : ''}" placeholder="0,00" />
          </div>

          <div class="admin-field" ${finWrite ? '' : 'hidden'}>
            <label for="pay-${escapeHtml(order.protocol)}">Pagamento</label>
            <select id="pay-${escapeHtml(order.protocol)}" class="js-payment-status admin-status-select" data-protocol="${escapeHtml(order.protocol)}">${payOpts}</select>
          </div>

          <div class="admin-field" ${finWrite ? '' : 'hidden'}>
            <label for="method-${escapeHtml(order.protocol)}">Forma</label>
            <select id="method-${escapeHtml(order.protocol)}" class="js-payment-method admin-status-select" data-protocol="${escapeHtml(order.protocol)}">${methodOpts}</select>
          </div>

          <div class="admin-field">
            <label for="status-${escapeHtml(order.protocol)}">Status do funil</label>
            <select id="status-${escapeHtml(order.protocol)}" class="js-status admin-status-select" data-protocol="${escapeHtml(order.protocol)}" ${ordersWrite ? '' : 'disabled'}>${statusOpts}</select>
          </div>

          <div class="admin-field">
            <label>Nota interna</label>
            <button type="button" class="btn btn--ghost btn--sm js-note" data-protocol="${escapeHtml(order.protocol)}" ${ordersWrite ? '' : 'hidden'}>${order.adminNote ? 'Editar nota' : 'Adicionar nota'}</button>
          </div>

          <div class="admin-field">
            <label>Documento</label>
            <button type="button" class="btn btn--primary btn--xs js-generate-doc" data-protocol="${escapeHtml(order.protocol)}" ${canDocs ? '' : 'hidden'}>Gerar documento</button>
            <button type="button" class="btn btn--ghost btn--xs js-deliverable" data-protocol="${escapeHtml(order.protocol)}" ${ordersWrite ? '' : 'hidden'}>${order.deliverable ? 'Editar entrega' : 'Entregar'}</button>
          </div>
        </div>

        ${orderBriefingHtml(order)}

        ${canCap('*') ? `<details class="admin-payment-sim">
          <summary>Teste sandbox (não cobra)</summary>
          <p class="account-muted">Gera uma cobrança no ambiente de teste oficial do Mercado Pago. Não movimenta dinheiro real e exige <code>MERCADOPAGO_TEST_MODE=true</code> + <code>MERCADOPAGO_TEST_ACCESS_TOKEN</code> na Vercel.</p>
          <div class="admin-order-actions">
            <button type="button" class="btn btn--ghost btn--xs js-sandbox-charge" data-protocol="${escapeHtml(order.protocol)}">Gerar cobrança sandbox</button>
          </div>
        </details>` : ''}

        <div class="admin-order-total-row">
          <span>
            Total cobrado: <strong>${order.quote && order.finalPrice == null ? 'Sob consulta' : fmtMoney(orderTotal(order))}</strong>
            ${paymentGroupOf(order) === 'partial' ? ` · Saldo: <strong>${fmtMoney(balanceOf(order))}</strong>` : ''}
            · Estimado: ${fmtMoney(order.total)}
          </span>
          <div class="admin-order-total-actions">
            ${order.status !== 'cancelado' && order.status !== 'concluido' && finWrite && ordersWrite ? `<button type="button" class="btn btn--primary btn--xs js-quick-paid" data-protocol="${escapeHtml(order.protocol)}">Marcar pago e concluir</button>` : ''}
            ${order.status !== 'cancelado' && order.status !== 'concluido' && ordersWrite ? `<button type="button" class="btn btn--ghost btn--xs js-quick-giveup" data-protocol="${escapeHtml(order.protocol)}">Desistiu</button>` : ''}
            ${canMpCharge ? `<button type="button" class="btn btn--primary btn--xs js-mp-charge" data-protocol="${escapeHtml(order.protocol)}">Cobrar no Mercado Pago</button>` : ''}
            ${order.checkoutUrl ? `<button type="button" class="btn btn--ghost btn--xs js-copy-checkout" data-url="${escapeHtml(order.checkoutUrl)}">Copiar link</button>` : ''}
            ${order.pix && order.pix.copyPaste ? `<button type="button" class="btn btn--ghost btn--xs js-copy-order-pix" data-protocol="${escapeHtml(order.protocol)}">Copiar Pix</button>` : ''}
            <button type="button" class="btn btn--ghost btn--xs js-edit-order" data-protocol="${escapeHtml(order.protocol)}" ${ordersWrite ? '' : 'hidden'}>Editar</button>
            <button type="button" class="btn btn--ghost btn--xs js-archive" data-protocol="${escapeHtml(order.protocol)}" data-archived="${order.archived ? '1' : '0'}" data-group="${paymentGroupOf(order)}" ${ordersWrite ? '' : 'hidden'}>${order.archived ? 'Desarquivar' : 'Arquivar'}</button>
            ${finWrite ? `<label class="checkout-check admin-auto-charge"><input type="checkbox" class="js-auto-charge" /> Cobrar ao salvar</label>` : ''}
            <button type="button" class="btn btn--primary btn--xs js-save-finance" data-protocol="${escapeHtml(order.protocol)}" ${finWrite ? '' : 'hidden'}>Salvar valores</button>
          </div>
        </div>

        <div class="admin-wa-row" aria-label="Disparos prontos de WhatsApp" ${(ordersWrite || finWrite) ? '' : 'hidden'}>
          ${linkData ? `<a class="btn btn--ghost btn--sm js-notify" data-type="data" data-protocol="${escapeHtml(order.protocol)}" href="${linkData}" target="_blank" rel="noopener">Pedir dados/documentos</a>` : ''}
          ${linkMpCharge ? `<a class="btn btn--primary btn--sm js-notify" data-type="charge" data-protocol="${escapeHtml(order.protocol)}" href="${linkMpCharge}" target="_blank" rel="noopener">Enviar cobrança online</a>` : ''}
          ${linkPix ? `<a class="btn btn--ghost btn--sm js-notify" data-type="charge" data-protocol="${escapeHtml(order.protocol)}" href="${linkPix}" target="_blank" rel="noopener">Enviar cobrança Pix</a>` : ''}
          ${linkDone ? `<a class="btn btn--whatsapp btn--sm js-notify" data-type="delivery" data-protocol="${escapeHtml(order.protocol)}" href="${linkDone}" target="_blank" rel="noopener">Avisar conclusão/entrega</a>` : ''}
        </div>
        ${last ? `<p class="admin-last-notify">Última notificação: ${escapeHtml(notifyLabel[last.type] || last.type)} em ${fmtDate(last.at)}</p>` : ''}
      </article>`;
  }

  /* ---------------- Financeiro ---------------- */

  const EXPENSE_CATEGORIES = [
    'Insumos & Impressão',
    'Taxas & Repasses',
    'Ferramentas & Assinaturas',
    'Divulgação',
    'Outros',
  ];

  let expenses = [];
  let financeMonth = new Date().toISOString().slice(0, 7);
  let editingExpenseId = '';
  let expenseSearch = '';
  let expenseCategoryFilter = 'all';

  function parseMoneyInput(value) {
    if (value == null || value === '') return null;
    let s = String(value).trim().replace(/[^\d,.-]/g, '');
    if (!s) return null;
    if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
    else if (s.includes(',')) s = s.replace(',', '.');
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  function normalizePhone(v) {
    let d = digits(v);
    if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
    if (d.length === 10 && d.charAt(2) === '9') d = d.slice(0, 2) + '9' + d.slice(2);
    return d;
  }

  function normalizeSearch(v) {
    return String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function expenseTitle(e) {
    return (e && (e.title || e.description)) || 'Gasto';
  }

  function expenseInPeriod(e) {
    return !financeMonth || String(e.date || '').startsWith(financeMonth);
  }

  function periodTextFor(month) {
    if (!month) return 'Todos os períodos';
    const d = new Date(month + '-01T12:00:00');
    if (Number.isNaN(d.getTime())) return month;
    return d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  }

  function financePeriodText() {
    return periodTextFor(financeMonth);
  }

  function financePending() {
    return allOrders
      .filter((o) => paymentGroupOf(o) !== 'paid' && o.status !== 'cancelado')
      .reduce((sum, o) => sum + receivableBalanceOf(o), 0);
  }

  function financeTotalsFor(month) {
    const paidOrders = allOrders.filter((o) =>
      simplePaymentStatus(o) === 'paid' && (!month || monthOf(o.paidAt) === month)
    );
    const periodExpenses = expenses.filter((e) => !month || String(e.date || '').startsWith(month));
    const revenue = paidOrders.reduce((sum, o) => sum + orderServiceValue(o), 0);
    const fees = paidOrders.reduce((sum, o) => sum + (Number(o.officialFee) || 0), 0);
    const expenseTotal = periodExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    return {
      paidOrders,
      periodExpenses,
      revenue,
      fees,
      expenseTotal,
      pending: financePending(),
      profit: revenue - expenseTotal,
    };
  }

  function computeFinance() {
    return financeTotalsFor(financeMonth);
  }

  function financeBar(label, value, max, cls, detail) {
    const pct = max > 0 ? Math.max(value > 0 ? 2 : 0, Math.min(100, (value / max) * 100)) : 0;
    return `
      <div class="finance-bar-row">
        <div class="finance-bar-head"><span>${escapeHtml(label)}</span><strong>${fmtMoney(value)}</strong></div>
        <div class="finance-bar"><span class="finance-bar__fill finance-bar__fill--${cls}" style="width:${pct.toFixed(1)}%"></span></div>
        ${detail ? `<small>${escapeHtml(detail)}</small>` : ''}
      </div>`;
  }

  function renderFinanceCompare(totals) {
    const wrap = document.getElementById('financeCompare');
    if (!wrap) return;
    const max = Math.max(totals.revenue, totals.expenseTotal, 0);
    wrap.innerHTML =
      financeBar('Entradas', totals.revenue, max, 'income', `${totals.paidOrders.length} pedido(s) pago(s)`) +
      financeBar('Saídas', totals.expenseTotal, max, 'expense', `${totals.periodExpenses.length} lançamento(s)`);
  }

  function renderFinanceCategories(periodExpenses) {
    const wrap = document.getElementById('financeCategories');
    if (!wrap) return;
    const map = new Map(EXPENSE_CATEGORIES.map((c) => [c, 0]));
    periodExpenses.forEach((e) => {
      const key = EXPENSE_CATEGORIES.includes(e.category) ? e.category : 'Outros';
      map.set(key, (map.get(key) || 0) + (Number(e.amount) || 0));
    });
    const rows = [...map.entries()].filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]);
    if (!rows.length) {
      wrap.innerHTML = '<p class="finance-empty">Nenhum gasto no período selecionado.</p>';
      return;
    }
    const max = Math.max(...rows.map(([, value]) => value), 0);
    wrap.innerHTML = rows.map(([cat, value]) =>
      financeBar(cat, value, max, 'category', `${Math.round((value / (totalsSafe(periodExpenses) || 1)) * 100)}% do total`)
    ).join('');
  }

  function totalsSafe(periodExpenses) {
    return periodExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  }

  function renderFinance() {
    const totals = computeFinance();
    const period = financePeriodText();
    const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
    set('finRevenue', fmtMoney(totals.revenue));
    set('finExpenses', fmtMoney(totals.expenseTotal));
    set('finProfit', fmtMoney(totals.profit));
    set('finPending', fmtMoney(totals.pending));
    set('finFees', fmtMoney(totals.fees));

    set('finRevenueHint', `${totals.paidOrders.length} pedido(s) pago(s) · ${period}`);
    set('finExpensesHint', `${totals.periodExpenses.length} lançamento(s) · ${period}`);
    const margin = totals.revenue > 0 ? (totals.profit / totals.revenue) * 100 : 0;
    set('finProfitHint', totals.revenue > 0
      ? `${totals.profit >= 0 ? 'Resultado positivo' : 'Prejuízo no período'} · margem ${margin.toFixed(1)}%`
      : (totals.expenseTotal > 0 ? 'Sem entradas pagas no período' : 'Entradas menos gastos'));

    const periodLabel = document.getElementById('financePeriodLabel');
    if (periodLabel) periodLabel.textContent = 'Período: ' + period + '.';
    const profitCard = document.getElementById('finProfitCard');
    if (profitCard) {
      profitCard.classList.toggle('is-negative', totals.profit < 0);
      profitCard.classList.toggle('is-positive', totals.profit >= 0);
    }
    renderFinanceCompare(totals);
    renderFinanceCategories(totals.periodExpenses);
  }

  async function loadExpenses() {
    const list = document.getElementById('expensesList');
    if (list) list.innerHTML = '<div class="admin-skeleton" aria-hidden="true"><div class="admin-skeleton__row"></div><div class="admin-skeleton__row"></div><div class="admin-skeleton__row"></div></div>';
    try {
      const data = await api('/api/expenses', { method: 'GET' });
      expenses = Array.isArray(data.expenses) ? data.expenses : [];
    } catch (err) {
      expenses = [];
      if (err.status !== 401) showAlert(err.message, 'error');
    }
    renderFinance();
    renderExpenses();
  }

  function filteredExpenses() {
    const q = normalizeSearch(expenseSearch).trim();
    return expenses.filter((e) => {
      if (!expenseInPeriod(e)) return false;
      if (expenseCategoryFilter !== 'all' && e.category !== expenseCategoryFilter) return false;
      if (!q) return true;
      return normalizeSearch([expenseTitle(e), e.category, e.paymentMethod, e.notes].join(' ')).includes(q);
    }).sort((a, b) => {
      const byDate = String(b.date).localeCompare(String(a.date));
      if (byDate !== 0) return byDate;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
  }

  function fmtDay(iso) {
    const parts = String(iso || '').split('-');
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : (iso || '—');
  }

  function renderExpenses() {
    const list = document.getElementById('expensesList');
    if (!list) return;
    const filtered = filteredExpenses();
    const count = document.getElementById('financeExpenseCount');
    if (count) {
      count.textContent = filtered.length === expenses.length
        ? `${filtered.length} lançamento(s)`
        : `${filtered.length} de ${expenses.length} lançamento(s)`;
    }
    if (!expenses.length) {
      list.innerHTML = '<p class="finance-empty">Nenhum gasto cadastrado. Use o formulário acima para lançar a primeira saída.</p>';
      return;
    }
    if (!filtered.length) {
      list.innerHTML = '<p class="finance-empty">Nenhum gasto encontrado para este período ou filtro.</p>';
      return;
    }
    const total = filtered.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    list.innerHTML = filtered.map((e) => {
      const notes = e.notes ? ' · ' + escapeHtml(e.notes) : '';
      return `
        <article class="finance-row">
          <div class="finance-row__main">
            <strong>${escapeHtml(expenseTitle(e))}</strong>
            <span>${escapeHtml(e.category || 'Outros')} · ${escapeHtml(e.paymentMethod || 'Outro')}${notes}</span>
          </div>
          <span class="finance-row__date">${fmtDay(e.date)}</span>
          <strong class="finance-row__amount">${fmtMoney(e.amount)}</strong>
          <div class="finance-row__actions">
            <button type="button" class="btn btn--ghost btn--xs js-expense-edit" data-id="${escapeHtml(e.id)}">Editar</button>
            <button type="button" class="btn btn--ghost btn--xs js-expense-del" data-id="${escapeHtml(e.id)}">Excluir</button>
          </div>
        </article>`;
    }).join('') + `<div class="finance-list__total">Total filtrado <strong>${fmtMoney(total)}</strong></div>`;
  }

  function setExpenseFormMode(editing) {
    const title = document.getElementById('expenseFormTitle');
    const submit = document.getElementById('expenseSubmit');
    const cancel = document.getElementById('expenseCancelEdit');
    const hint = document.getElementById('expenseFormHint');
    if (title) title.textContent = editing ? 'Editar gasto' : 'Novo gasto';
    if (submit) submit.textContent = editing ? 'Salvar alterações' : 'Lançar gasto';
    if (cancel) cancel.hidden = !editing;
    if (hint) hint.textContent = editing
      ? 'Altere os dados e salve. A lista e o lucro são atualizados na hora.'
      : 'O valor é salvo em reais e entra no cálculo do lucro do período.';
  }

  function resetExpenseForm() {
    editingExpenseId = '';
    const form = document.getElementById('expenseForm');
    if (form) form.reset();
    const id = document.getElementById('expenseId');
    if (id) id.value = '';
    const date = document.getElementById('expenseDate');
    if (date) date.value = todayISO();
    const category = document.getElementById('expenseCategory');
    if (category) category.selectedIndex = 0;
    const payment = document.getElementById('expensePayment');
    if (payment) payment.value = 'Pix';
    setExpenseFormMode(false);
  }

  function startEditExpense(id) {
    const expense = expenses.find((e) => e.id === id);
    if (!expense) return;
    editingExpenseId = id;
    const idInput = document.getElementById('expenseId');
    const date = document.getElementById('expenseDate');
    const category = document.getElementById('expenseCategory');
    const desc = document.getElementById('expenseDesc');
    const amount = document.getElementById('expenseAmount');
    const payment = document.getElementById('expensePayment');
    const notes = document.getElementById('expenseNotes');
    if (idInput) idInput.value = id;
    if (date) date.value = expense.date || todayISO();
    if (category) category.value = expense.category || 'Outros';
    if (desc) desc.value = expenseTitle(expense);
    if (amount) amount.value = Number(expense.amount || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (payment) payment.value = expense.paymentMethod || 'Outro';
    if (notes) notes.value = expense.notes || '';
    setExpenseFormMode(true);
    const form = document.getElementById('expenseForm');
    if (form) form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function saveExpense(ev) {
    ev.preventDefault();
    const date = (document.getElementById('expenseDate') || {}).value || '';
    const category = (document.getElementById('expenseCategory') || {}).value || 'Outros';
    const description = ((document.getElementById('expenseDesc') || {}).value || '').trim();
    const amount = parseMoneyInput((document.getElementById('expenseAmount') || {}).value || '');
    const paymentMethod = (document.getElementById('expensePayment') || {}).value || 'Outro';
    const notes = ((document.getElementById('expenseNotes') || {}).value || '').trim();
    if (!description) return showAlert('Informe a descrição do gasto.', 'error');
    if (!date) return showAlert('Informe a data do gasto.', 'error');
    if (amount === null || !Number.isFinite(amount) || amount <= 0) {
      return showAlert('Valor do gasto inválido. Use um número como 49,90.', 'error');
    }
    const submit = document.getElementById('expenseSubmit');
    if (submit) submit.disabled = true;
    try {
      const payload = { date, category, title: description, description, amount, paymentMethod, notes };
      if (editingExpenseId) {
        await api('/api/expenses', { method: 'PATCH', body: JSON.stringify({ id: editingExpenseId, ...payload }) });
        showAlert('Gasto atualizado.', 'success');
      } else {
        await api('/api/expenses', { method: 'POST', body: JSON.stringify(payload) });
        showAlert('Gasto lançado.', 'success');
      }
      resetExpenseForm();
      await loadExpenses();
    } catch (err) {
      showAlert(err.message, 'error');
    } finally {
      if (submit) submit.disabled = false;
    }
  }

  async function deleteExpense(id) {
    const expense = expenses.find((e) => e.id === id);
    if (!expense) return;
    if (!window.confirm(`Excluir o gasto “${expenseTitle(expense)}” de ${fmtMoney(expense.amount)}?`)) return;
    try {
      await api('/api/expenses?id=' + encodeURIComponent(id), { method: 'DELETE' });
      if (editingExpenseId === id) resetExpenseForm();
      await loadExpenses();
      showAlert('Gasto excluído.', 'success');
    } catch (err) {
      showAlert(err.message, 'error');
    }
  }

  function csvCell(v) {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function csvMoney(v) {
    return Number(v || 0).toFixed(2).replace('.', ',');
  }

  function pushFinanceSummary(rows, month) {
    const totals = financeTotalsFor(month);
    rows.push(['Resumo financeiro', periodTextFor(month)]);
    rows.push(['Entradas realizadas (R$)', csvMoney(totals.revenue)]);
    rows.push(['Gastos / saídas (R$)', csvMoney(totals.expenseTotal)]);
    rows.push(['Lucro líquido (R$)', csvMoney(totals.profit)]);
    rows.push(['Repasses oficiais pagos (R$)', csvMoney(totals.fees)]);
    rows.push(['A receber em aberto (R$)', csvMoney(totals.pending)]);
    rows.push(['Observação', 'A receber é previsão e não entra no lucro realizado.']);
    rows.push([]);
  }

  function pushExpenseRows(rows, list) {
    rows.push(['Gastos / saídas']);
    rows.push(['Data', 'Descrição', 'Categoria', 'Forma de pagamento', 'Valor (R$)', 'Observações']);
    list.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).forEach((e) => {
      rows.push([
        e.date || '', expenseTitle(e), e.category || 'Outros', e.paymentMethod || 'Outro',
        csvMoney(e.amount), e.notes || '',
      ]);
    });
  }

  function exportCsv() {
    const month = financeMonth;
    const totals = financeTotalsFor(month);
    const rows = [];
    pushFinanceSummary(rows, month);
    rows.push(['Pedidos']);
    rows.push(['Tipo', 'Protocolo', 'Data', 'Cliente', 'WhatsApp', 'E-mail', 'Serviço', 'Status funil', 'Pagamento', 'Valor serviço', 'Repasse', 'Total', 'Nota']);
    allOrders
      .filter((o) => !month || monthOf(o.createdAt) === month || monthOf(o.paidAt) === month)
      .forEach((o) => {
        rows.push([
          'Pedido', o.protocol, String(o.createdAt || '').slice(0, 10), o.customerName || '', o.whatsapp || '', o.email || '',
          (o.items || []).map((i) => `${i.qty}x ${i.name}`).join(' | '),
          statusLabel(o.status), paymentLabel(o), csvMoney(orderServiceValue(o)),
          csvMoney(o.officialFee || 0), csvMoney(orderTotal(o)), o.adminNote || '',
        ]);
      });
    rows.push([]);
    pushExpenseRows(rows, totals.periodExpenses);
    const csv = '\ufeff' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `koura-financeiro-${month || 'todos'}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showAlert('CSV do período gerado.', 'success');
  }

  function exportClientsCsv() {
    const rows = [];
    rows.push(['Nome', 'E-mail', 'WhatsApp', 'Origem', 'Pedidos', 'Pagos', 'Em aberto', 'Gasto confirmado', 'Saldo pendente', 'Último pedido', 'Protocolos']);
    buildContacts().forEach((c) => {
      rows.push([
        c.name || '', c.email || '', c.phone || '',
        c.registered ? 'Cadastro' : 'Só pedido',
        c.total, c.paidCount, c.unpaidCount,
        String(c.spent).replace('.', ','), String(c.balance).replace('.', ','),
        c.lastAt ? String(c.lastAt).slice(0, 10) : '',
        (c.protocols || []).join(' | '),
      ]);
    });
    const csv = '\ufeff' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'koura-clientes.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showAlert('CSV de clientes gerado.', 'success');
  }

  function exportAllCsv() {
    const rows = [];
    pushFinanceSummary(rows, '');
    rows.push(['Pedidos']);
    rows.push(['Tipo', 'Protocolo', 'Data', 'Cliente', 'WhatsApp', 'E-mail', 'Serviço', 'Status funil', 'Pagamento', 'Forma', 'Valor serviço', 'Repasse', 'Total', 'Pago (sinal)', 'Arquivado', 'Nota']);
    allOrders.forEach((o) => {
      rows.push([
        o.source === 'legacy' ? 'Legado' : 'Pedido', o.protocol, String(o.createdAt || '').slice(0, 10), o.customerName || '',
        o.whatsapp || '', o.email || '', (o.items || []).map((i) => `${i.qty}x ${i.name}`).join(' | '),
        statusLabel(o.status), paymentLabel(o), methodLabel(methodOf(o)),
        csvMoney(orderServiceValue(o)), csvMoney(o.officialFee || 0),
        csvMoney(orderTotal(o)), csvMoney(o.paidAmount || 0), o.archived ? 'Sim' : 'Não', o.adminNote || '',
      ]);
    });
    rows.push([]);
    pushExpenseRows(rows, expenses);
    const csv = '\ufeff' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'koura-financeiro-todos.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showAlert('Exportação completa gerada.', 'success');
  }

  /* ---------------- Cobrança em lote ---------------- */

  function openBulkCharge() {
    const dialog = document.getElementById('bulkChargeDialog');
    const content = document.getElementById('bulkChargeContent');
    if (!dialog || !content) return;
    const pixKey = (window.SITE_CONFIG && window.SITE_CONFIG.pixKey) ? String(window.SITE_CONFIG.pixKey) : '';
    const list = buildContacts().filter((c) => c.balance > 0 && c.phone);
    if (!list.length) {
      showAlert('Nenhum contato com saldo em aberto.', 'info');
      return;
    }
    content.innerHTML = `
      <div class="admin-profile">
        <div class="admin-profile__head">
          <div>
            <span class="eyebrow">Cobrança em lote</span>
            <h2 id="bulkChargeTitle">${list.length} contato(s) com saldo</h2>
            <p class="account-muted">Abra um por vez; o envio é assistido (sem disparo automático).</p>
          </div>
          <button type="button" class="js-close-bulk" aria-label="Fechar">×</button>
        </div>
        <ul class="admin-profile__list">
          ${list.map((c) => {
            const msg = `Olá${c.name ? ', ' + c.name : ''}! Sobre seus pedidos na Kōura Impressões: saldo em aberto de ${fmtMoney(c.balance)}. ${pixKey ? 'Chave Pix: ' + pixKey + '. ' : ''}Pode enviar o comprovante por aqui. Atendimento seg a sex, 8:30 às 18h; sáb, 9h às 13h.`;
            return `<li><span>${escapeHtml(c.name || 'Cliente')}<br/><small>${escapeHtml(formatPhoneBR(c.phone))} · Saldo ${fmtMoney(c.balance)}</small></span><a class="btn btn--whatsapp btn--xs" href="${waLink(c.phone, msg)}" target="_blank" rel="noopener">Cobrar</a></li>`;
          }).join('')}
        </ul>
        <div class="admin-profile__actions"><button type="button" class="btn btn--primary btn--sm js-close-bulk">Fechar</button></div>
      </div>`;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  /* ---------------- Importar contatos ---------------- */

  function parseCsvLine(line, delim) {
    const out = [];
    let cur = '';
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') { cur += '"'; i += 1; }
        else quoted = !quoted;
      } else if (ch === delim && !quoted) {
        out.push(cur); cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out.map((s) => s.trim());
  }

  async function importLegacyCsv(file) {
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (!lines.length) { showAlert('CSV vazio.', 'error'); return; }
    const delim = lines[0].includes(';') ? ';' : ',';
    let rows = lines.map((l) => parseCsvLine(l, delim));
    if (/nome/i.test(rows[0][0] || '') && rows[0].join(' ').toLowerCase().includes('whats')) rows = rows.slice(1);

    let ok = 0;
    let fail = 0;
    for (const row of rows.slice(0, 200)) {
      const [name, whatsapp, email, date, service, valueRaw, payRaw] = row;
      if (!name || String(whatsapp || '').replace(/\D/g, '').length < 10) { fail += 1; continue; }
      const value = valueRaw ? Number(String(valueRaw).replace(',', '.')) : null;
      const pay = /pago/i.test(payRaw || '') && !/n[aã]o/i.test(payRaw || '') ? 'paid'
        : /parcial|sinal/i.test(payRaw || '') ? 'partial' : 'unpaid';
      try {
        await api('/api/orders', {
          method: 'POST',
          body: JSON.stringify({
            name,
            whatsapp,
            email: email || '',
            notes: 'Importado do histórico de contatos',
            items: [{ id: 'legacy-' + (service || 'servico').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24), name: service || 'Serviço legado', qty: 1, unitPrice: Number.isFinite(value) ? value : null, unit: '' }],
            serviceValue: Number.isFinite(value) ? value : null,
            paymentStatus: pay,
            paymentMethod: pay === 'paid' ? 'pix' : '',
            status: 'concluido',
            archived: true,
            source: 'legacy',
            createdAt: date && !Number.isNaN(Date.parse(date)) ? new Date(date).toISOString() : undefined,
          }),
        });
        ok += 1;
      } catch {
        fail += 1;
      }
    }
    showAlert(`Importação: ${ok} pedido(s) criado(s), ${fail} ignorado(s).`, ok ? 'success' : 'error');
    await loadOrders();
    await loadExpenses();
  }

  /* ---------------- Ficha do cliente ---------------- */

  function openClientForm(data = {}) {
    const dialog = document.getElementById('clientFormDialog');
    const form = document.getElementById('clientForm');
    const title = document.getElementById('clientFormTitle');
    if (!dialog || !form) return;
    form.reset();
    form.mode.value = data.mode === 'edit' ? 'edit' : 'create';
    form.name.value = data.name || '';
    form.email.value = data.email || '';
    form.whatsapp.value = data.whatsapp || '';
    form.notes.value = data.notes || '';
    if (title) title.textContent = data.mode === 'edit' ? 'Editar cliente' : 'Novo cliente';
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    form.name.focus();
  }

  function closeClientForm() {
    const dialog = document.getElementById('clientFormDialog');
    if (dialog && typeof dialog.close === 'function' && dialog.open) dialog.close();
    else if (dialog) dialog.removeAttribute('open');
  }

  async function submitClientForm(ev) {
    ev.preventDefault();
    const form = document.getElementById('clientForm');
    if (!form) return;
    const name = form.name.value.trim();
    const email = form.email.value.trim().toLowerCase();
    const whatsapp = form.whatsapp.value.replace(/\D/g, '');
    const notes = form.notes.value.trim();
    if (name.length < 2) return showAlert('Informe o nome do cliente.', 'error');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showAlert('Informe um e-mail válido.', 'error');
    if (whatsapp && whatsapp.length < 10) return showAlert('Informe o WhatsApp com DDD.', 'error');
    const btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      await api('/api/customers', {
        method: 'PATCH',
        body: JSON.stringify({ email, name, whatsapp, notes }),
      });
      closeClientForm();
      showAlert(form.mode.value === 'edit' ? 'Cadastro do cliente atualizado.' : 'Cliente cadastrado.', 'success');
      await loadClients();
    } catch (err) {
      showAlert(err.message, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function openClientProfile(btn) {
    const name = btn.getAttribute('data-name') || 'Cliente';
    const phone = btn.getAttribute('data-phone') || '';
    const email = (btn.getAttribute('data-email') || '').toLowerCase();
    const ph = normalizePhone(phone);
    const mine = allOrders.filter((o) => {
      if (email && String(o.email || '').toLowerCase() === email) return true;
      return ph && normalizePhone(o.whatsapp) === ph;
    });

    let profile = null;
    if (email) {
      try {
        const data = await api('/api/customers?email=' + encodeURIComponent(email));
        profile = data.customer;
      } catch { profile = null; }
    }

    const paid = mine.filter((o) => simplePaymentStatus(o) === 'paid');
    const ticket = paid.length ? paid.reduce((sum, o) => sum + orderTotal(o), 0) / paid.length : 0;
    const serviceCount = {};
    mine.forEach((o) => (o.items || []).forEach((i) => {
      serviceCount[i.name] = (serviceCount[i.name] || 0) + Number(i.qty || 1);
    }));
    const top = Object.entries(serviceCount).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const notes = [];
    if (profile && profile.notes) notes.push('Cadastro: ' + profile.notes);
    mine.forEach((o) => { if (o.notes) notes.push(o.protocol + ': ' + o.notes); });
    const legacy = mine.filter((o) => o.source === 'legacy' || o.source === 'rb').length;

    const dialog = document.getElementById('clientProfile');
    const content = document.getElementById('clientProfileContent');
    if (!dialog || !content) return;
    content.innerHTML = `
      <div class="admin-profile">
        <div class="admin-profile__head">
          <div>
            <span class="eyebrow">Ficha do cliente</span>
            <h2 id="clientProfileTitle">${escapeHtml(name)}</h2>
            <p class="account-muted">${escapeHtml(formatPhoneBR(phone))}${email ? ' · ' + escapeHtml(email) : ''}</p>
          </div>
          <button type="button" class="js-close-profile" aria-label="Fechar">×</button>
        </div>
        <div class="admin-profile__stats">
          <div><strong>${mine.length}</strong><span>atendimentos</span></div>
          <div><strong>${mine.filter((o) => o.status === 'concluido').length}</strong><span>concluídos</span></div>
          <div><strong>${fmtMoney(ticket)}</strong><span>ticket médio</span></div>
          <div><strong>${legacy}</strong><span>importados</span></div>
        </div>
        <h3>Serviços mais pedidos</h3>
        ${top.length ? `<ul class="admin-profile__list">${top.map(([n, q]) => `<li><span>${escapeHtml(n)}</span><strong>${q}x</strong></li>`).join('')}</ul>` : '<p class="account-muted">Sem itens registrados.</p>'}
        <h3>Observações</h3>
        ${notes.length ? `<ul class="admin-profile__notes">${notes.slice(0, 6).map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul>` : '<p class="account-muted">Nenhuma observação.</p>'}
        <div class="admin-profile__actions">
          <button type="button" class="btn btn--ghost btn--sm js-profile-history" data-phone="${escapeHtml(phone)}">Ver histórico</button>
          ${phone ? `<a class="btn btn--whatsapp btn--sm" href="${waLink(phone, 'Olá! Falo sobre seus pedidos na Kōura Impressões.')}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
          ${canCap('customers:write') ? `<button type="button" class="btn btn--ghost btn--sm js-edit-client" data-email="${escapeHtml(email)}" data-name="${escapeHtml(name)}" data-phone="${escapeHtml(phone)}" data-notes="${escapeHtml(profile && profile.notes ? profile.notes : '')}">Editar cadastro</button>` : ''}
          ${email ? `<button type="button" class="btn btn--ghost btn--sm js-delete-client" data-email="${escapeHtml(email)}">Excluir dados (LGPD)</button>` : ''}
          <button type="button" class="btn btn--primary btn--sm js-close-profile">Fechar</button>
        </div>
      </div>`;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    const editClient = content.querySelector('.js-edit-client');
    if (editClient) {
      editClient.addEventListener('click', () => {
        if (typeof dialog.close === 'function' && dialog.open) dialog.close();
        else dialog.removeAttribute('open');
        openClientForm({
          mode: 'edit',
          email,
          name,
          whatsapp: phone,
          notes: profile && profile.notes ? profile.notes : '',
        });
      });
    }
  }

  /* ---------------- Pedido manual ---------------- */

  function parseManualItems(text) {
    return String(text || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line, idx) => {
        const parts = line.split(';').map((p) => p.trim());
        const qty = Math.max(1, Math.min(99, Number(parts[0]) || 1));
        const name = parts.length > 1 ? parts[1] : parts[0];
        const unit = parts.length > 2 && parts[2] !== '' ? Number(String(parts[2]).replace(',', '.')) : null;
        return {
          id: 'manual-' + idx + '-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30),
          name: name.slice(0, 160),
          qty,
          unitPrice: Number.isFinite(unit) ? unit : null,
          unit: '',
        };
      })
      .filter((i) => i.name);
  }

  async function submitManualOrder(ev) {
    ev.preventDefault();
    const items = parseManualItems(document.getElementById('moItems').value);
    if (!items.length) return showAlert('Informe ao menos um item.', 'error');
    const payload = {
      name: document.getElementById('moName').value.trim(),
      whatsapp: document.getElementById('moPhone').value.trim(),
      email: document.getElementById('moEmail').value.trim(),
      notes: document.getElementById('moNotes').value.trim(),
      items,
      serviceValue: document.getElementById('moServiceValue').value || null,
      officialFee: document.getElementById('moOfficialFee').value || null,
      paymentStatus: document.getElementById('moPayment').value,
      paymentMethod: document.getElementById('moPaymentMethod').value,
      paymentMode: document.getElementById('moPaymentMode')?.value || 'online',
      paidAmount: document.getElementById('moPaidAmount').value || null,
      status: document.getElementById('moStatus').value,
      source: 'manual',
      autoCharge: (document.getElementById('moPaymentMode')?.value || 'online') !== 'store' &&
        Boolean(document.getElementById('moAutoCharge') && document.getElementById('moAutoCharge').checked),
      telegramChatId: (document.getElementById('moTelegramChatId')?.value || '').trim(),
    };
    if (!payload.name || payload.name.length < 2) return showAlert('Informe o nome do cliente.', 'error');
    if (digits(payload.whatsapp).length < 10) return showAlert('Informe o WhatsApp com DDD.', 'error');
    try {
      const data = await api('/api/orders', { method: 'POST', body: JSON.stringify(payload) });
      const proto = data.order && data.order.protocol ? data.order.protocol : '';
      if (data.payment && data.payment.checkoutUrl) {
        if (data.payment.whatsappUrl) {
          window.open(data.payment.whatsappUrl, '_blank', 'noopener');
          showAlert('Pedido ' + proto + ' criado, cobrança gerada e WhatsApp aberto.', 'success');
        } else {
          showAlert('Pedido ' + proto + ' criado e cobrança Mercado Pago gerada.', 'success');
        }
      } else if (data.paymentError) {
        showAlert('Pedido ' + proto + ' criado, mas a cobrança falhou: ' + data.paymentError, 'error');
      } else {
        showAlert('Pedido manual criado: ' + proto, 'success');
      }
      document.getElementById('manualOrderForm').reset();
      document.getElementById('manualOrderForm').hidden = true;
      await loadOrders();
      await loadExpenses();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  }

  /* ---------------- Fornecedores ---------------- */

  function supplierById(id) {
    return suppliers.find((s) => s.id === id) || null;
  }

  async function loadSuppliers(force = false) {
    if (suppliersLoaded && !force) return suppliers;
    try {
      const data = await api('/api/suppliers');
      suppliers = Array.isArray(data.suppliers) ? data.suppliers : [];
      suppliersLoaded = true;
    } catch (err) {
      suppliers = [];
      suppliersLoaded = false;
      if (err.status !== 401) showAlert('Não foi possível carregar fornecedores: ' + err.message, 'error');
    }
    const badge = document.getElementById('navBadgeSuppliers');
    if (badge) badge.textContent = String(suppliers.length);
    renderSuppliers();
    return suppliers;
  }

  function renderSuppliers() {
    const wrap = document.getElementById('suppliersList');
    if (!wrap) return;
    const q = (document.getElementById('suppliersSearch')?.value || '').trim().toLowerCase();
    const list = suppliers.filter((s) => !q || `${s.name} ${s.doc} ${s.contact} ${s.phone} ${s.email} ${s.leadTime}`.toLowerCase().includes(q));
    if (!suppliers.length) {
      wrap.innerHTML = '<p class="account-muted">Nenhum fornecedor cadastrado. Use “+ Novo fornecedor”.</p>';
      return;
    }
    if (!list.length) {
      wrap.innerHTML = '<p class="account-muted">Nenhum fornecedor encontrado.</p>';
      return;
    }
    wrap.innerHTML = list.map((s) => {
      const meta = [s.doc, s.contact, s.phone, s.email].filter(Boolean).map(escapeHtml).join(' · ');
      return `<article class="contact-card ${s.active === false ? 'is-legacy' : 'is-registered'}">
        <div class="contact-card__head">
          <div><strong>${escapeHtml(s.name)}</strong><span class="contact-origin ${s.active === false ? '' : 'is-registered'}">${s.active === false ? 'Inativo' : 'Ativo'}</span></div>
          <span class="contact-card__last">${escapeHtml(s.leadTime || 'Prazo não informado')}</span>
        </div>
        <p class="contact-card__meta">${meta || 'Sem dados de contato'}</p>
        <div class="contact-card__stats">
          <span>Pagamento: <strong>${escapeHtml(s.paymentTerms || '—')}</strong></span>
          ${s.notes ? `<span>${escapeHtml(String(s.notes).slice(0, 80))}</span>` : ''}
        </div>
        <div class="contact-card__actions">
          <button type="button" class="btn btn--ghost btn--xs js-supplier-edit" data-id="${escapeHtml(s.id)}">Editar</button>
          <button type="button" class="btn btn--ghost btn--xs js-supplier-delete" data-id="${escapeHtml(s.id)}">Excluir</button>
        </div>
      </article>`;
    }).join('');
  }

  function openSupplierDialog(id) {
    const dialog = document.getElementById('supplierDialog');
    const form = document.getElementById('supplierForm');
    if (!dialog || !form) return;
    const s = id ? supplierById(id) : null;
    const field = (name) => form.querySelector(`[name="${name}"]`);
    form.reset();
    field('id').value = s ? s.id : '';
    field('name').value = s ? (s.name || '') : '';
    field('doc').value = s ? (s.doc || '') : '';
    field('contact').value = s ? (s.contact || '') : '';
    field('phone').value = s ? (s.phone || '') : '';
    field('email').value = s ? (s.email || '') : '';
    field('leadTime').value = s ? (s.leadTime || '') : '';
    field('paymentTerms').value = s ? (s.paymentTerms || '') : '';
    field('notes').value = s ? (s.notes || '') : '';
    field('active').checked = !s || s.active !== false;
    const title = document.getElementById('supplierDialogTitle');
    if (title) title.textContent = s ? 'Editar fornecedor' : 'Novo fornecedor';
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    field('name').focus();
  }

  function closeSupplierDialog() {
    const dialog = document.getElementById('supplierDialog');
    if (dialog && typeof dialog.close === 'function' && dialog.open) dialog.close();
    else if (dialog) dialog.removeAttribute('open');
  }

  async function submitSupplierForm(ev) {
    ev.preventDefault();
    const form = ev.currentTarget;
    const field = (name) => form.querySelector(`[name="${name}"]`);
    const id = field('id').value;
    const payload = {
      name: field('name').value.trim(),
      doc: field('doc').value.trim(),
      contact: field('contact').value.trim(),
      phone: field('phone').value.trim(),
      email: field('email').value.trim().toLowerCase(),
      leadTime: field('leadTime').value.trim(),
      paymentTerms: field('paymentTerms').value.trim(),
      notes: field('notes').value.trim(),
      active: field('active').checked,
    };
    if (payload.name.length < 2) return showAlert('Informe o nome do fornecedor.', 'error');
    if (payload.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) return showAlert('E-mail do fornecedor inválido.', 'error');
    const btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      await api('/api/suppliers', {
        method: id ? 'PATCH' : 'POST',
        body: JSON.stringify(id ? { id, ...payload } : payload),
      });
      closeSupplierDialog();
      showAlert(id ? 'Fornecedor atualizado.' : 'Fornecedor cadastrado.', 'success');
      await loadSuppliers(true);
    } catch (err) {
      showAlert(err.message, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function deleteSupplier(id) {
    const s = supplierById(id);
    if (!s) return;
    if (!window.confirm(`Excluir o fornecedor “${s.name}”?`)) return;
    try {
      await api('/api/suppliers?id=' + encodeURIComponent(id), { method: 'DELETE' });
      showAlert('Fornecedor removido.', 'success');
      await loadSuppliers(true);
    } catch (err) {
      showAlert(err.message, 'error');
    }
  }

  /* ---------------- Contatos ---------------- */

  function clientPaidValue(o) {
    const total = orderTotal(o);
    if (paymentGroupOf(o) === 'paid') return Number(o.paidAmount) || total;
    return Math.min(Number(o.paidAmount) || 0, total);
  }

  function buildContacts() {
    const map = new Map();
    const byEmail = new Map();
    const byPhone = new Map();

    const register = (c) => {
      const email = String(c.email || '').toLowerCase();
      const phone = normalizePhone(c.phone || c.whatsapp || '');
      const id = c.id || (email ? 'e:' + email : 'p:' + (phone || c.whatsapp || 'sem-contato'));
      if (map.has(id)) return map.get(id);
      const item = {
        key: id,
        id,
        name: c.name || '',
        phone: c.phone || c.whatsapp || '',
        email,
        registered: c.registered === true,
        legacy: false,
        profile: c.profile || {},
        notes: c.notes || '',
        altEmails: c.altEmails || [],
        api: c,
        orders: [],
      };
      map.set(id, item);
      if (email) byEmail.set(email, item);
      if (phone) byPhone.set(phone, item);
      return item;
    };

    // 1) Base unificada vinda da API (cadastros + contatos que só pediram).
    (registeredCustomers || []).forEach((c) => register(c));

    // 2) Pedidos completos para histórico, cobrança e atalhos.
    allOrders.forEach((o) => {
      const email = String(o.email || '').toLowerCase();
      const phone = normalizePhone(o.whatsapp);
      let c = (email && byEmail.get(email)) || (phone && byPhone.get(phone)) || null;
      if (!c) {
        c = register({ email, phone, whatsapp: o.whatsapp || '', name: o.customerName || '', registered: false });
      }
      if (!c.name && o.customerName) c.name = o.customerName;
      if (!c.email && email) { c.email = email; byEmail.set(email, c); }
      if (!c.phone && o.whatsapp) { c.phone = o.whatsapp; const ph = normalizePhone(o.whatsapp); if (ph) byPhone.set(ph, c); }
      c.orders.push(o);
      if (o.source === 'legacy' || o.source === 'rb') c.legacy = true;
    });

    return Array.from(map.values()).map((c) => {
      const orders = c.orders.slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      const active = orders.filter((o) => o.status !== 'cancelado');
      const paid = active.filter((o) => paymentGroupOf(o) === 'paid');
      const open = active.filter((o) => paymentGroupOf(o) !== 'paid');
      const spent = active.reduce((sum, o) => sum + clientPaidValue(o), 0);
      const balance = active.reduce((sum, o) => sum + receivableBalanceOf(o), 0);
      const archived = orders.filter((o) => o.archived === true).length;
      const last = orders[0] || null;
      return {
        ...c,
        total: orders.length,
        paidCount: paid.length,
        unpaidCount: open.length,
        archivedCount: archived,
        spent,
        balance,
        lastAt: last ? last.createdAt : (c.api && c.api.updatedAt) || null,
        protocols: orders.map((o) => o.protocol).filter(Boolean),
      };
    }).sort((a, b) => {
      const la = String(a.lastAt || '');
      const lb = String(b.lastAt || '');
      if (la !== lb) return lb.localeCompare(la);
      return String(a.name || a.email).localeCompare(String(b.name || b.email), 'pt-BR');
    });
  }

  function renderClientsKpis(list) {
    const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
    const registered = list.filter((c) => c.registered).length;
    set('cliTotal', String(list.length));
    set('cliRegistered', String(registered));
    set('cliGuests', String(list.length - registered));
    set('cliSpent', fmtMoney(list.reduce((sum, c) => sum + c.spent, 0)));
    set('cliBalance', fmtMoney(list.reduce((sum, c) => sum + c.balance, 0)));
  }

  function renderContacts() {
    const wrap = document.getElementById('contactsList');
    if (!wrap) return;
    const q = (document.getElementById('contactsSearch').value || '').trim().toLowerCase();
    const filterEl = document.getElementById('clientsFilter');
    const filter = filterEl ? filterEl.value : 'all';
    const all = buildContacts();
    renderClientsKpis(all);
    setNavBadge('navBadgeClients', all.length);

    let list = all.slice();
    if (filter === 'balance') list = list.filter((c) => c.balance > 0);
    if (filter === 'registered') list = list.filter((c) => c.registered);
    if (q) {
      const qDigits = digits(q);
      list = list.filter((c) => {
        const hay = `${c.name} ${c.phone} ${c.email} ${(c.protocols || []).join(' ')} ${(c.altEmails || []).join(' ')}`.toLowerCase();
        if (hay.includes(q)) return true;
        if (qDigits.length >= 8 && normalizePhone(c.phone).includes(qDigits)) return true;
        return false;
      });
    }
    const bulkBtn = document.getElementById('bulkChargeBtn');
    const withBalance = all.filter((c) => c.balance > 0 && c.phone).length;
    if (bulkBtn) {
      bulkBtn.textContent = 'Cobrar em lote (' + withBalance + ')';
      bulkBtn.disabled = withBalance === 0;
    }

    if (!list.length) {
      wrap.innerHTML = '<p class="account-muted">Nenhum cliente encontrado neste filtro.</p>';
      return;
    }
    wrap.innerHTML = list.map((c) => {
      const origin = c.legacy ? 'Importado' : c.registered ? 'Cadastro' : 'Só pedido';
      const lastLabel = c.total
        ? 'Último: ' + fmtDate(c.lastAt)
        : c.lastAt ? 'Cadastro: ' + fmtDate(c.lastAt) : 'Sem pedidos';
      return `
      <article class="contact-card ${c.registered ? 'is-registered' : ''}">
        <div class="contact-card__head">
          <div>
            <strong>${escapeHtml(c.name || 'Sem nome')}</strong>
            <span class="contact-origin ${c.registered ? 'is-registered' : ''} ${c.legacy ? 'is-legacy' : ''}">${origin}</span>
          </div>
          <span class="contact-card__last">${lastLabel}</span>
        </div>
        <p class="contact-card__meta">${c.phone ? escapeHtml(formatPhoneBR(c.phone)) : 'Sem WhatsApp'}${c.email ? ' · ' + escapeHtml(c.email) : ''}</p>
        <div class="contact-card__stats">
          <span><strong>${c.total}</strong> pedidos</span>
          <span><strong>${c.paidCount}</strong> pagos</span>
          <span><strong>${c.unpaidCount}</strong> em aberto</span>
          <span>Gasto <strong>${fmtMoney(c.spent)}</strong></span>
          ${c.balance > 0 ? `<span class="contact-balance">Saldo <strong>${fmtMoney(c.balance)}</strong></span>` : ''}
        </div>
        <div class="contact-card__actions">
          ${c.phone ? `<a class="btn btn--whatsapp btn--xs" href="${waLink(c.phone, 'Olá' + (c.name ? ', ' + c.name : '') + '! Falo sobre seus pedidos na Kōura Impressões.')}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
          <button type="button" class="btn btn--ghost btn--xs js-contact-history" data-phone="${escapeHtml(c.phone)}" data-email="${escapeHtml(c.email)}">Pedidos</button>
          <button type="button" class="btn btn--ghost btn--xs js-client" data-phone="${escapeHtml(c.phone)}" data-email="${escapeHtml(c.email)}" data-name="${escapeHtml(c.name)}">Ficha</button>
          <button type="button" class="btn btn--ghost btn--xs js-client-generator" data-id="${escapeHtml(c.id)}">Gerador</button>
        </div>
      </article>`;
    }).join('');
  }

  async function loadClients() {
    try {
      const data = await api('/api/customers');
      registeredCustomers = data.customers || [];
      clientsLoaded = true;
    } catch (err) {
      clientsLoaded = false;
      if (err.status === 401) { showLogin(); return; }
      showAlert('Não foi possível carregar os cadastros: ' + err.message, 'error');
    }
    renderContacts();
    renderDashboard();
  }

  function updateHoursWarning() {
    const now = new Date();
    const minutes = now.getHours() * 60 + now.getMinutes();
    const day = now.getDay(); // 0 dom · 6 sáb
    const weekday = day >= 1 && day <= 5 && minutes >= 8 * 60 + 30 && minutes < 18 * 60;
    const saturday = day === 6 && minutes >= 9 * 60 && minutes < 13 * 60;
    const open = weekday || saturday;
    const warning = document.getElementById('hoursWarning');
    if (warning) warning.hidden = open;
    const chip = document.getElementById('adminHoursStatus');
    const label = document.getElementById('adminHoursLabel');
    if (chip) chip.classList.toggle('is-open', open);
    if (label) label.textContent = (open ? 'Atendimento ativo' : 'Fora do horário') + ' · seg a sex 8:30–18h · sáb 9–13h';
  }

  /* ---------------- Editar pedido ---------------- */

  function openEditOrder(protocol) {
    const order = allOrders.find((o) => o.protocol === protocol);
    const dialog = document.getElementById('editOrderDialog');
    const content = document.getElementById('editOrderContent');
    if (!order || !dialog || !content) return;
    const itemsText = (order.items || []).map((i) => `${i.qty}; ${i.name}; ${i.unitPrice != null ? i.unitPrice : ''}`).join('\n');
    content.innerHTML = `
      <div class="admin-profile">
        <div class="admin-profile__head">
          <div>
            <span class="eyebrow">Editar pedido</span>
            <h2 id="editOrderTitle">${escapeHtml(order.protocol)}</h2>
            <p class="account-muted">Itens no formato: quantidade; descrição; valor unitário</p>
          </div>
          <button type="button" class="js-close-edit" aria-label="Fechar">×</button>
        </div>
        <form id="editOrderForm" class="account-form">
          <label class="field"><span>Nome</span><input type="text" name="name" value="${escapeHtml(order.customerName || '')}" /></label>
          <label class="field"><span>WhatsApp (com DDD)</span><input type="tel" name="phone" value="${escapeHtml(order.whatsapp || '')}" /></label>
          <label class="field"><span>E-mail</span><input type="email" name="email" value="${escapeHtml(order.email || '')}" /></label>
          <div class="docgen__row">
            <label class="field"><span>Previsão de entrega</span><input type="date" name="expectedAt" value="${escapeHtml(order.expectedAt || '')}" /></label>
            <label class="field"><span>Rastreio (código ou link)</span><input type="text" name="tracking" value="${escapeHtml(order.trackingCode || order.trackingUrl || '')}" placeholder="Código ou https://…" /></label>
          </div>
          <label class="field"><span>Itens</span><textarea name="items" rows="4">${escapeHtml(itemsText)}</textarea></label>
          <div class="account-form__actions">
            <button type="submit" class="btn btn--primary btn--sm">Salvar pedido</button>
            <button type="button" class="btn btn--ghost btn--sm js-close-edit">Cancelar</button>
          </div>
        </form>
      </div>`;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    const form = document.getElementById('editOrderForm');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const items = parseManualItems(form.items.value);
      if (!items.length) return showAlert('Informe ao menos um item.', 'error');
      const payload = {
        protocol: order.protocol,
        customerName: form.name.value.trim(),
        whatsapp: form.phone.value.trim(),
        email: form.email.value.trim(),
        expectedAt: form.expectedAt.value || null,
        trackingCode: /^https?:\/\//i.test(form.tracking.value.trim()) ? '' : form.tracking.value.trim(),
        trackingUrl: /^https?:\/\//i.test(form.tracking.value.trim()) ? form.tracking.value.trim() : '',
        items,
      };
      try {
        const data = await api('/api/orders', { method: 'PATCH', body: JSON.stringify(payload) });
        const idx = allOrders.findIndex((o) => o.protocol === order.protocol);
        if (idx !== -1 && data.order) allOrders[idx] = data.order;
        if (typeof dialog.close === 'function' && dialog.open) dialog.close();
        showAlert('Pedido atualizado.', 'success');
        renderStats(allOrders);
        renderFinance();
        applyFilters();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });
  }

  /* ---------------- Entregável do pedido ---------------- */

  function openDeliverableDialog(protocol) {
    const order = allOrders.find((o) => o.protocol === protocol);
    const dialog = document.getElementById('deliverableDialog');
    const content = document.getElementById('deliverableContent');
    if (!order || !dialog || !content) return;
    const d = order.deliverable || {};
    const typeOpts = [
      ['curriculo', 'Currículo'], ['contrato', 'Contrato'], ['declaracao', 'Declaração'],
      ['recibo', 'Recibo'], ['produto', 'Produto digital'], ['outro', 'Outro'],
    ].map(([v, l]) => `<option value="${v}" ${d.type === v ? 'selected' : ''}>${l}</option>`).join('');
    const formatOpts = [['html', 'HTML (documento pronto)'], ['text', 'Texto'], ['link', 'Link externo']]
      .map(([v, l]) => `<option value="${v}" ${(d.format || 'html') === v ? 'selected' : ''}>${l}</option>`).join('');

    content.innerHTML = `
      <div class="admin-profile">
        <div class="admin-profile__head">
          <div>
            <span class="eyebrow">Entrega do pedido</span>
            <h2 id="deliverableTitle">${escapeHtml(order.protocol)}</h2>
            <p class="account-muted">O cliente verá o documento em /conta assim que publicado.</p>
          </div>
          <button type="button" class="js-close-deliverable" aria-label="Fechar">×</button>
        </div>
        <form id="deliverableForm" class="account-form">
          <div class="docgen__row">
            <label class="field"><span>Tipo</span><select name="type">${typeOpts}</select></label>
            <label class="field"><span>Formato</span><select name="format">${formatOpts}</select></label>
          </div>
          <label class="field"><span>Título</span><input type="text" name="title" value="${escapeHtml(d.title || '')}" placeholder="Ex.: Currículo Objetivo — Maria" /></label>
          <label class="field" data-field="content"><span>Conteúdo HTML/texto</span>
            <textarea name="content" rows="6" placeholder="Cole o HTML do documento ou o texto.">${escapeHtml(d.content || '')}</textarea>
          </label>
          <label class="field" data-field="url" hidden><span>Link (https://…)</span>
            <input type="text" name="url" value="${escapeHtml(d.url || '')}" />
          </label>
          <label class="field"><span>Observação para o cliente (opcional)</span><input type="text" name="note" value="${escapeHtml(d.note || '')}" /></label>
          <label class="checkout-check"><input type="checkbox" name="published" ${d.published === false ? '' : 'checked'} /> Publicado (visível no painel do cliente)</label>
          <div class="account-form__actions">
            <button type="submit" class="btn btn--primary btn--sm">Salvar entrega</button>
            ${order.deliverable ? '<button type="button" class="btn btn--ghost btn--sm js-remove-deliverable">Remover entrega</button>' : ''}
            <button type="button" class="btn btn--ghost btn--sm js-close-deliverable">Cancelar</button>
          </div>
        </form>
      </div>`;

    const form = document.getElementById('deliverableForm');
    const syncFormat = () => {
      const fmt = form.format.value;
      form.querySelector('[data-field="content"]').hidden = fmt === 'link';
      form.querySelector('[data-field="url"]').hidden = fmt !== 'link';
    };
    form.format.addEventListener('change', syncFormat);
    syncFormat();

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        protocol: order.protocol,
        deliverable: {
          type: form.type.value,
          title: form.title.value.trim(),
          format: form.format.value,
          content: form.content.value,
          url: form.url.value.trim(),
          note: form.note.value.trim(),
          published: form.published.checked,
        },
      };
      try {
        const data = await api('/api/orders', { method: 'PATCH', body: JSON.stringify(payload) });
        const idx = allOrders.findIndex((o) => o.protocol === order.protocol);
        if (idx !== -1 && data.order) allOrders[idx] = data.order;
        if (typeof dialog.close === 'function' && dialog.open) dialog.close();
        showAlert('Entrega salva e disponível para o cliente.', 'success');
        renderStats(allOrders);
        applyFilters();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    const removeBtn = form.querySelector('.js-remove-deliverable');
    if (removeBtn) removeBtn.addEventListener('click', async () => {
      if (!window.confirm('Remover a entrega deste pedido?')) return;
      try {
        const data = await api('/api/orders', { method: 'PATCH', body: JSON.stringify({ protocol: order.protocol, deliverable: null }) });
        const idx = allOrders.findIndex((o) => o.protocol === order.protocol);
        if (idx !== -1 && data.order) allOrders[idx] = data.order;
        if (typeof dialog.close === 'function' && dialog.open) dialog.close();
        showAlert('Entrega removida.', 'info');
        applyFilters();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  /* ---------------- Catálogo ---------------- */

  async function loadCatalogAdmin() {
    try {
      const data = await api('/api/catalog');
      catalogOverrides = data.overrides || data.items || [];
      catalogSnapshot = Array.isArray(data.catalog) ? data.catalog : [];
    } catch (err) {
      catalogOverrides = [];
      catalogSnapshot = [];
      showAlert(err.message, 'error');
    }
    renderCatalogAdmin();
    renderDashboard();
    window.dispatchEvent(new CustomEvent('koura-library-refresh'));
  }

  /* ---------------- Mercado Livre (OAuth do importador) ---------------- */

  let mlConnection = null;

  async function loadMercadoLivreStatus() {
    const card = document.getElementById('mlConnectCard');
    if (!card) return;
    const statusEl = document.getElementById('mlConnectStatus');
    const connectBtn = document.getElementById('mlConnectBtn');
    const disconnectBtn = document.getElementById('mlDisconnectBtn');
    const refreshBtn = document.getElementById('mlRefreshBtn');
    try {
      const data = await api('/api/mercadolivre/status');
      const c = data.connection || {};
      mlConnection = c;
      card.classList.toggle('is-connected', Boolean(c.connected));
      card.classList.toggle('is-error', c.needsReconnect === true);
      if (statusEl) {
        if (c.connected) {
          const who = c.nickname || c.email || c.mlUserId || 'conta conectada';
          const exp = c.expiresAt ? ` · token até ${new Date(c.expiresAt).toLocaleString('pt-BR')}` : '';
          statusEl.textContent = `Conectado como ${who}${exp}. A renovação do token é automática.`;
        } else if (c.needsReconnect) {
          statusEl.textContent = c.lastError || 'A conexão expirou. Reconecte a conta do Mercado Livre.';
        } else if (!c.configured) {
          statusEl.textContent = 'Aguardando as credenciais da aplicação do Mercado Livre na Vercel. Depois clique em Conectar.';
        } else {
          statusEl.textContent = 'Nenhuma conta conectada. Clique em Conectar Mercado Livre para autorizar.';
        }
      }
      const write = canCap('catalog:write');
      if (connectBtn) connectBtn.hidden = !write || !c.configured || (c.connected && !c.needsReconnect);
      if (disconnectBtn) disconnectBtn.hidden = !write || !c.connected;
      if (refreshBtn) refreshBtn.hidden = !write || !c.connected || c.needsReconnect === true;
    } catch (err) {
      card.classList.add('is-error');
      if (statusEl) statusEl.textContent = 'Não foi possível verificar a conexão: ' + err.message;
      [connectBtn, disconnectBtn, refreshBtn].forEach((btn) => { if (btn) btn.hidden = true; });
    }
  }

  async function connectMercadoLivre() {
    const btn = document.getElementById('mlConnectBtn');
    if (btn) btn.disabled = true;
    try {
      const data = await api('/api/mercadolivre/oauth/start');
      if (!data.url) throw new Error('O Mercado Livre não retornou a URL de autorização.');
      window.location.assign(data.url);
    } catch (err) {
      showAlert(err.message, 'error');
      if (btn) btn.disabled = false;
    }
  }

  async function disconnectMercadoLivre() {
    if (!window.confirm('Desconectar a conta do Mercado Livre? O importador ficará indisponível até reconectar.')) return;
    const btn = document.getElementById('mlDisconnectBtn');
    if (btn) btn.disabled = true;
    try {
      await api('/api/mercadolivre/disconnect', { method: 'POST', body: '{}' });
      showAlert('Conta do Mercado Livre desconectada.', 'success');
      await loadMercadoLivreStatus();
    } catch (err) {
      showAlert(err.message, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function refreshMercadoLivre() {
    const btn = document.getElementById('mlRefreshBtn');
    if (btn) btn.disabled = true;
    try {
      await api('/api/mercadolivre/refresh', { method: 'POST', body: '{}' });
      showAlert('Token do Mercado Livre renovado.', 'success');
      await loadMercadoLivreStatus();
    } catch (err) {
      showAlert(err.message, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  /* ---------------- Indicações / Ofertas Parceiras ---------------- */

  let affiliatesAdmin = [];
  let affiliateClicksAdmin = [];

  function renderAffiliatesAdmin() {
    const wrap = document.getElementById('affiliateAdminList');
    const badge = document.getElementById('navBadgeAffiliates');
    if (badge) {
      badge.textContent = String(affiliatesAdmin.filter((item) => item.active !== false).length);
      badge.hidden = false;
    }
    if (!wrap) return;
    if (!affiliatesAdmin.length) {
      wrap.innerHTML = '<p class="account-muted">Nenhuma indicação cadastrada. Clique em <b>+ Nova indicação</b>.</p>';
      return;
    }
    wrap.innerHTML = affiliatesAdmin.map((item) => {
      const images = Array.isArray(item.images) && item.images.length ? item.images : (item.image ? [item.image] : []);
      const main = images[0] || '';
      return `
      <article class="affiliate-admin-card ${item.active === false ? 'is-hidden' : ''}">
        <div class="affiliate-admin-card__media">
          ${main ? `<img src="${escapeHtml(main)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : '<span class="affiliate-admin-card__placeholder">Sem foto</span>'}
          ${images.length > 1 ? `<span class="affiliate-admin-card__photos">${images.length} fotos</span>` : ''}
        </div>
        <div class="affiliate-admin-card__body">
          <div class="affiliate-admin-card__head">
            <strong>${escapeHtml(item.title || '')}</strong>
            <span class="affiliate-status ${item.active === false ? 'is-hidden' : ''}">${item.active === false ? 'Oculto' : 'Ativo'}</span>
          </div>
          <p class="account-muted">${escapeHtml(item.description || '')}</p>
          <p class="affiliate-admin-card__meta">
            ${item.category ? `<span class="affiliate-chip">${escapeHtml(item.category)}</span>` : ''}
            <span class="affiliate-clicks"><span data-icon="chart"></span> ${Number(item.clickCount) || 0} clique(s)</span>
          </p>
          ${item.priceNote ? `<p class="affiliate-admin-card__price">${escapeHtml(item.priceNote)}</p>` : ''}
          <p class="affiliate-admin-card__url"><a href="${escapeHtml(item.affiliateUrl || '#')}" target="_blank" rel="sponsored noopener noreferrer">${escapeHtml(item.affiliateUrl || '')}</a></p>
          <div class="admin-order-actions">
            <button type="button" class="btn btn--ghost btn--xs js-edit-affiliate" data-id="${escapeHtml(item.id)}">Editar</button>
            <button type="button" class="btn btn--ghost btn--xs js-delete-affiliate" data-id="${escapeHtml(item.id)}">Excluir</button>
          </div>
        </div>
      </article>`;
    }).join('');

    wrap.querySelectorAll('.js-edit-affiliate').forEach((btn) => {
      btn.addEventListener('click', () => openAffiliateDialog(btn.getAttribute('data-id')));
    });
    wrap.querySelectorAll('.js-delete-affiliate').forEach((btn) => {
      btn.addEventListener('click', () => deleteAffiliate(btn.getAttribute('data-id')));
    });
  }

  function renderAffiliateClicks() {
    const wrap = document.getElementById('affiliateClickHistory');
    if (!wrap) return;
    if (!affiliateClicksAdmin.length) {
      wrap.innerHTML = '<p class="account-muted">Nenhum clique registrado ainda.</p>';
      return;
    }
    wrap.innerHTML = `
      <div class="affiliate-click-list">
        ${affiliateClicksAdmin.map((click) => `
          <div class="affiliate-click-row">
            <div>
              <strong>${escapeHtml(click.title || click.id || 'Oferta')}</strong>
              <span class="account-muted">${escapeHtml(click.customerName || 'Visitante anônimo')}${click.customerEmail ? ' · ' + escapeHtml(click.customerEmail) : ''}</span>
            </div>
            <time datetime="${escapeHtml(click.at || '')}">${click.at ? new Date(click.at).toLocaleString('pt-BR') : '—'}</time>
          </div>`).join('')}
      </div>`;
  }

  async function loadAffiliatesAdmin() {
    try {
      const data = await api('/api/affiliates');
      affiliatesAdmin = Array.isArray(data.items) ? data.items : [];
      affiliateClicksAdmin = Array.isArray(data.clicks) ? data.clicks : [];
    } catch (err) {
      affiliatesAdmin = [];
      affiliateClicksAdmin = [];
      showAlert(err.message, 'error');
    }
    renderAffiliatesAdmin();
    renderAffiliateClicks();
  }

  function closeAffiliateDialog() {
    const dialog = document.getElementById('affiliateDialog');
    if (dialog && typeof dialog.close === 'function' && dialog.open) dialog.close();
    else if (dialog) dialog.removeAttribute('open');
  }

  function openAffiliateDialog(id) {
    const dialog = document.getElementById('affiliateDialog');
    const form = document.getElementById('affiliateForm');
    const title = document.getElementById('affiliateDialogTitle');
    if (!dialog || !form) return;
    const item = id ? affiliatesAdmin.find((entry) => entry.id === id) : null;
    form.reset();
    form.id.value = item ? item.id : '';
    form.title.value = item ? item.title || '' : '';
    form.affiliateUrl.value = item ? item.affiliateUrl || item.url || '' : '';
    form.imagesText.value = item
      ? (Array.isArray(item.images) && item.images.length ? item.images : (item.image ? [item.image] : [])).join('\n')
      : '';
    form.description.value = item ? item.description || '' : '';
    form.category.value = item ? item.category || '' : '';
    form.priceNote.value = item ? item.priceNote || '' : '';
    form.badge.value = item ? item.badge || '' : '';
    form.order.value = item && item.order != null ? item.order : '';
    form.active.checked = item ? item.active !== false : true;
    const lookup = document.getElementById('affiliateMlLookup');
    if (lookup) lookup.value = '';
    const lookupStatus = document.getElementById('affiliateMlLookupStatus');
    if (lookupStatus) lookupStatus.textContent = '';
    const imageStatus = document.getElementById('affiliateImageStatus');
    if (imageStatus) imageStatus.textContent = '';
    if (title) title.textContent = item ? 'Editar indicação' : 'Nova indicação';
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    form.title.focus();
  }

  async function submitAffiliate(ev) {
    ev.preventDefault();
    const form = document.getElementById('affiliateForm');
    if (!form) return;
    const id = String(form.id.value || '').trim();
    const payload = {
      id: id || undefined,
      title: form.title.value.trim(),
      affiliateUrl: form.affiliateUrl.value.trim(),
      imagesText: form.imagesText ? form.imagesText.value : '',
      description: form.description.value.trim(),
      category: form.category.value.trim(),
      priceNote: form.priceNote.value.trim(),
      badge: form.badge.value.trim(),
      order: form.order.value === '' ? null : Number(form.order.value),
      active: form.active.checked,
    };
    if (!payload.title || payload.title.length < 2) {
      showAlert('Informe um título para a indicação.', 'error');
      return;
    }
    if (!/^https:\/\//i.test(payload.affiliateUrl)) {
      showAlert('Informe um link https oficial do Mercado Livre.', 'error');
      return;
    }
    const btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      await api('/api/affiliates', { method: 'POST', body: JSON.stringify(payload) });
      closeAffiliateDialog();
      showAlert(id ? 'Indicação atualizada.' : 'Indicação criada.', 'success');
      await loadAffiliatesAdmin();
    } catch (err) {
      showAlert(err.message, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function deleteAffiliate(id) {
    const item = affiliatesAdmin.find((entry) => entry.id === id);
    if (!item) return;
    if (!window.confirm(`Excluir a indicação “${item.title}”?`)) return;
    try {
      await api('/api/affiliates?id=' + encodeURIComponent(id), { method: 'DELETE' });
      showAlert('Indicação removida.', 'success');
      await loadAffiliatesAdmin();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  }

  function mergedCatalog() {
    // O GET /api/catalog do admin já devolve base + overrides normalizados.
    if (catalogSnapshot.length) {
      return catalogSnapshot.map((s) => ({
        ...s,
        base: s.base !== false,
        active: s.active !== false,
        hidden: s.hidden === true,
        archived: s.archived === true,
      }));
    }
    const base = (window.SERVICES || []).map((s) => ({ ...s, base: true, active: s.active !== false }));
    const map = new Map(base.map((s) => [s.id, s]));
    catalogOverrides.forEach((o) => {
      if (map.has(o.id) || o.base) {
        const current = map.get(o.id) || {};
        map.set(o.id, { ...current, ...o, base: true, active: o.active !== false });
      } else {
        map.set(o.id, { ...o, base: false, active: o.active !== false });
      }
    });
    return Array.from(map.values());
  }

  const CATALOG_ICONS = [
    'star', 'printer', 'monitor', 'smartphone', 'landmark', 'fileBadge', 'briefcase',
    'calculator', 'book', 'resume', 'contract', 'idcard', 'passport', 'scan', 'seal',
    'shieldstar', 'shieldcheck', 'barcode', 'bolt', 'car', 'fish', 'accessory',
    'layers', 'a3', 'lock', 'search', 'spark', 'clock', 'mail', 'call', 'pin',
  ];

  /* Um único estado por item: ativo, oculto ou arquivado. */
  function catalogStatus(item) {
    if (item && item.archived === true) return 'archived';
    if (item && (item.active === false || item.hidden === true)) return 'hidden';
    return 'active';
  }

  function catalogStatusLabel(status) {
    return status === 'archived' ? 'Arquivado' : status === 'hidden' ? 'Oculto' : 'Ativo';
  }

  function parseDecimal(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return null;
    let s = raw.replace(/[^\d,.-]/g, '');
    if (!s) return NaN;
    if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
    else if (s.includes(',')) s = s.replace(',', '.');
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  /* Monta o payload completo — necessário para personalizar itens da base. */
  function catalogPayload(item) {
    const status = catalogStatus(item);
    const featured = item.featured === true;
    return {
      id: item.id,
      name: item.name || '',
      category: item.category || '',
      price: item.price == null || item.price === '' ? null : item.price,
      unit: item.unit || '',
      icon: item.icon || 'star',
      short: item.short || '',
      desc: item.desc || '',
      details: Array.isArray(item.details) ? item.details : [],
      image: item.image || '',
      badge: item.badge || '',
      featured,
      featuredOrder: featured && item.featuredOrder != null ? item.featuredOrder : null,
      active: status === 'active',
      hidden: status === 'hidden',
      archived: status === 'archived',
      base: item.base === true,
    };
  }

  async function saveCatalogItem(item, message) {
    const data = await api('/api/catalog', { method: 'POST', body: JSON.stringify(catalogPayload(item)) });
    if (data && data.item) {
      const saved = { ...item, ...data.item, base: data.item.base === true };
      const idx = catalogOverrides.findIndex((o) => o.id === saved.id);
      if (idx === -1) catalogOverrides.push(saved);
      else catalogOverrides[idx] = { ...catalogOverrides[idx], ...saved };
      const snapIdx = catalogSnapshot.findIndex((o) => o.id === saved.id);
      if (snapIdx === -1) catalogSnapshot.push(saved);
      else catalogSnapshot[snapIdx] = { ...catalogSnapshot[snapIdx], ...saved };
      renderCatalogAdmin();
    }
    if (message) showAlert(message, 'success');
    await loadCatalogAdmin();
  }

  function renderCatalogCategoryFilters(items) {
    const wrap = document.getElementById('catalogCategoryFilters');
    if (!wrap) return;
    const categories = (window.CATEGORIES || []).filter((c) => c.id !== 'livros');
    const counts = new Map();
    items.forEach((item) => counts.set(item.category, (counts.get(item.category) || 0) + 1));
    const options = [{ id: 'all', name: 'Todos', count: items.length }].concat(
      categories.map((c) => ({ id: c.id, name: c.name, count: counts.get(c.id) || 0 })).filter((c) => c.count > 0)
    );
    wrap.innerHTML = options.map((c) => `<button type="button" class="admin-scope${catalogCategory === c.id ? ' is-active' : ''}" data-catalog-category="${escapeHtml(c.id)}">${escapeHtml(c.name)} <span>${c.count}</span></button>`).join('');
  }


  function openMlImport(category) {
    const dialog = document.getElementById('mlImportDialog');
    const form = document.getElementById('mlImportForm');
    if (!dialog || !form) return;
    form.reset();
    const cat = document.getElementById('mlImportCategory');
    if (cat) cat.value = category === 'livros' ? 'livros' : 'produtos';
    const margin = document.getElementById('mlImportMarginValue');
    if (margin) margin.value = '25';
    const mode = document.getElementById('mlImportMarginMode');
    if (mode) mode.value = 'percent';
    const stock = document.getElementById('mlImportStockMode');
    if (stock) stock.value = 'on_demand';
    const lead = document.getElementById('mlImportLeadTime');
    if (lead) lead.value = '3 a 7 dias úteis após confirmação do pagamento';
    const pickup = document.getElementById('mlImportPickup');
    if (pickup) pickup.checked = true;
    const status = document.getElementById('mlImportStatus');
    if (status) status.textContent = '';
    const hint = document.getElementById('mlImportConnectHint');
    if (hint) {
      const notConnected = mlConnection && mlConnection.connected !== true;
      hint.hidden = !notConnected;
      if (notConnected) {
        hint.innerHTML = 'A conta do Mercado Livre ainda não está conectada. Feche esta janela e clique em <b>Conectar Mercado Livre</b> no card acima.';
      }
    }
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    const input = document.getElementById('mlImportUrl');
    if (input) input.focus();
  }

  async function submitMlImport(ev) {
    ev.preventDefault();
    const btn = document.getElementById('mlImportSubmit');
    const status = document.getElementById('mlImportStatus');
    const url = (document.getElementById('mlImportUrl')?.value || '').trim();
    if (!url) {
      if (status) status.textContent = 'Informe o link ou ID MLB.';
      return;
    }
    if (btn) btn.disabled = true;
    if (status) status.textContent = 'Consultando o Mercado Livre…';
    try {
      const data = await api('/api/catalog', {
        method: 'POST',
        body: JSON.stringify({
          action: 'import',
          url,
          category: document.getElementById('mlImportCategory')?.value || 'produtos',
          marginMode: document.getElementById('mlImportMarginMode')?.value || 'percent',
          marginValue: document.getElementById('mlImportMarginValue')?.value || '25',
          stockMode: document.getElementById('mlImportStockMode')?.value || 'on_demand',
          leadTime: document.getElementById('mlImportLeadTime')?.value || '',
          pickup: Boolean(document.getElementById('mlImportPickup')?.checked),
        }),
      });
      const dialog = document.getElementById('mlImportDialog');
      if (dialog && typeof dialog.close === 'function' && dialog.open) dialog.close();
      await loadCatalogAdmin();
      if (data.item) {
        showAlert(`Rascunho importado: ${data.item.name} · ${fmtMoney(data.item.price)}. Revise e publique.`, 'success');
        openCatalogDialog(data.item);
      } else {
        showAlert('Rascunho importado. Revise no catálogo antes de publicar.', 'success');
      }
    } catch (err) {
      if (status) status.textContent = err.message || 'Não foi possível importar.';
      if (err.status === 409 && err.data && err.data.itemId) {
        const dialog = document.getElementById('mlImportDialog');
        if (dialog && typeof dialog.close === 'function' && dialog.open) dialog.close();
        await loadCatalogAdmin();
        openCatalogDialog(err.data.itemId);
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function renderCatalogAdmin() {
    const wrap = document.getElementById('catalogList');
    if (!wrap) return;
    const allItems = mergedCatalog().filter((s) => s.book !== true);
    setNavBadge('navBadgeCatalog', allItems.filter((s) => catalogStatus(s) === 'active').length);
    renderCatalogCategoryFilters(allItems);
    const term = String(catalogQuery || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const items = allItems.filter((s) => {
      const status = catalogStatus(s);
      if (catalogCategory !== 'all' && s.category !== catalogCategory) return false;
      if (term) {
        const hay = `${s.name} ${s.id} ${s.short || ''} ${s.desc || ''}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (!hay.includes(term)) return false;
      }
      if (catalogFilter === 'archived') return status === 'archived';
      if (status === 'archived') return false;
      if (catalogFilter === 'featured') return s.featured === true;
      if (catalogFilter === 'active') return status === 'active';
      if (catalogFilter === 'hidden') return status === 'hidden';
      return true;
    });
    if (!items.length) {
      wrap.innerHTML = '<p class="account-muted">Nenhum item neste filtro.</p>';
      const more = document.getElementById('catalogMore');
      if (more) more.hidden = true;
      return;
    }
    const catLabel = (id) => {
      const c = (window.CATEGORIES || []).find((x) => x.id === id);
      return c ? c.name : id;
    };
    const visible = items.slice(0, catalogLimit);
    wrap.innerHTML = visible.map((s) => {
      const hasOverride = catalogOverrides.some((o) => o.id === s.id);
      const status = catalogStatus(s);
      const hidden = status === 'hidden';
      const archived = status === 'archived';
      const badge = catalogStatusLabel(status);
      const badgeClass = archived ? 'is-archived' : hidden ? 'is-off' : 'is-on';
      const statusHint = archived ? 'fora da loja' : hidden ? 'fora da vitrine' : 'na loja';
      const linkedSupplier = s.supplierId ? supplierById(s.supplierId) : null;
      const supplierLabel = linkedSupplier ? ' · ' + escapeHtml(linkedSupplier.name) : '';
      const supplierInfo = s.supplierSource === 'mercadolivre'
        ? `MLB ${escapeHtml(s.mlItemId || '')}${s.supplierCost != null ? ' · custo ' + fmtMoney(s.supplierCost) : ''}${s.active === false ? ' · Rascunho' : ''}${supplierLabel}`
        : `${s.base ? 'Base' : 'Novo'}${s.active === false ? ' · Rascunho' : ''}${supplierLabel}`;
      const svcAudit = isServicoAuditoria(s.id) ? validateServicoAuditoria(s) : null;
      const svcAuditNote = svcAudit
        ? (svcAudit.valid ? 'auditoria ✓' : `auditoria: pendente (${svcAudit.missing.join(', ')})`)
        : '';
      return `
      <article class="catalog-row ${archived ? 'is-archived' : hidden ? 'is-paused' : ''}">
        <div class="catalog-row__id">
          <strong>${escapeHtml(s.name)}</strong>
          <span>${escapeHtml(catLabel(s.category))} · ${s.price == null ? 'Sob consulta' : fmtMoney(s.price)} · ${statusHint}</span>
          ${svcAuditNote ? `<span class="catalog-audit-note">${svcAuditNote}</span>` : ''}
        </div>
        <span class="catalog-badge ${badgeClass}">${badge}</span>
        <span class="catalog-origin">${supplierInfo}${s.featured ? ' · ★ Destaque' : ''}</span>
        <div class="catalog-row__actions">
          <button type="button" class="btn btn--ghost btn--xs js-catalog-edit" data-id="${escapeHtml(s.id)}">Editar</button>
          ${archived ? '' : `<button type="button" class="btn btn--ghost btn--xs js-catalog-feature" data-id="${escapeHtml(s.id)}" data-featured="${s.featured ? '1' : '0'}">${s.featured ? 'Remover destaque' : 'Destacar'}</button>`}
          ${archived ? '' : `<button type="button" class="btn btn--ghost btn--xs js-catalog-toggle" data-id="${escapeHtml(s.id)}" data-status="${status}">${hidden ? 'Exibir' : 'Ocultar'}</button>`}
          ${archived
            ? `<button type="button" class="btn btn--ghost btn--xs js-catalog-archive" data-id="${escapeHtml(s.id)}" data-archived="1">Desarquivar</button>`
            : `<button type="button" class="btn btn--ghost btn--xs js-catalog-archive" data-id="${escapeHtml(s.id)}" data-archived="0">Arquivar</button>`}
          ${s.base
            ? (hasOverride ? `<button type="button" class="btn btn--ghost btn--xs js-catalog-reset" data-id="${escapeHtml(s.id)}">Restaurar</button>` : '')
            : `<button type="button" class="btn btn--ghost btn--xs js-catalog-remove" data-id="${escapeHtml(s.id)}" data-base="0">Apagar</button>`}
        </div>
      </article>`;
    }).join('') + (items.length > visible.length ? `<p class="account-muted">Mostrando ${visible.length} de ${items.length}. Use a busca ou categoria para refinar.</p>` : '');
    const more = document.getElementById('catalogMore');
    if (more) more.hidden = items.length <= visible.length;
  }

  function catalogItemById(id, { includeBase = true } = {}) {
    const current = mergedCatalog().find((s) => s.id === id);
    if (current) return current;
    if (!includeBase) return null;
    const base = (window.SERVICES || []).find((s) => s.id === id);
    return base ? { ...base, base: true, active: true } : null;
  }

  async function openCatalogDialog(idOrItem) {
    if (!suppliersLoaded) await loadSuppliers();
    const item = idOrItem && typeof idOrItem === "object"
      ? idOrItem
      : (idOrItem ? catalogItemById(idOrItem) : null);
    const dialog = document.getElementById('catalogDialog');
    const content = document.getElementById('catalogContent');
    if (!dialog || !content) return;
    const isBook = Boolean(item && item.book === true);
    const cats = (window.CATEGORIES || [])
      .filter((c) => c.id !== 'livros' || isBook)
      .map((c) => `<option value="${c.id}" ${item && item.category === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`)
      .join('');
    const supplierOptions = ['<option value="">— Sem fornecedor vinculado —</option>']
      .concat(suppliers.map((sup) => `<option value="${escapeHtml(sup.id)}" ${item && item.supplierId === sup.id ? 'selected' : ''}>${escapeHtml(sup.name)}${sup.active === false ? ' (inativo)' : ''}</option>`))
      .join('');
    const details = item && Array.isArray(item.details) ? item.details.join('\n') : '';
    // Biblioteca de imagens locais: serviços e categorias, sem repetir caminhos.
    const imageLibrary = [];
    const seenImages = new Set();
    const addImage = (src, label) => {
      const value = String(src || '').trim();
      if (!value || seenImages.has(value)) return;
      seenImages.add(value);
      imageLibrary.push({ src: value, label: String(label || value) });
    };
    (window.SERVICES || []).forEach((s) => addImage(s.image, s.name));
    (window.CATEGORIES || []).forEach((c) => addImage(c.image, c.name));
    const imageOptions = imageLibrary.map(({ src }) => `<option value="${escapeHtml(src)}"></option>`).join('');
    const imagePickOptions = imageLibrary.map(({ src, label }) =>
      `<option value="${escapeHtml(src)}" ${item && item.image === src ? 'selected' : ''}>${escapeHtml(label)} — ${escapeHtml(src.split('/').pop())}</option>`
    ).join('');
    const status = item ? catalogStatus(item) : 'active';
    const currentIcon = item && item.icon ? item.icon : 'star';
    const iconNames = CATALOG_ICONS.includes(currentIcon) ? CATALOG_ICONS : [currentIcon, ...CATALOG_ICONS];
    const iconOptions = iconNames.map((name) => `<option value="${escapeHtml(name)}" ${name === currentIcon ? 'selected' : ''}>${escapeHtml(name)}</option>`).join('');
    content.innerHTML = `
      <div class="admin-profile">
        <div class="admin-profile__head">
          <div>
            <span class="eyebrow">${isBook ? 'Livraria' : 'Catálogo'}</span>
            <h2 id="catalogTitle">${item ? (isBook ? 'Editar livro' : 'Editar item') : 'Novo item'}</h2>
            <p class="account-muted">${item ? escapeHtml(item.id) : 'O ID será gerado pelo nome.'}</p>
          </div>
          <button type="button" class="js-close-catalog" aria-label="Fechar">×</button>
        </div>
        <form id="catalogForm" class="account-form">
          <label class="field"><span>Nome</span><input type="text" name="name" required maxlength="120" value="${item ? escapeHtml(item.name) : ''}" /></label>
          <div class="docgen__row">
            <label class="field"><span>Categoria</span><select name="category">${cats}</select></label>
            <label class="field"><span>Preço (R$)</span><input type="text" name="price" inputmode="decimal" value="${item && item.price != null ? escapeHtml(String(item.price).replace('.', ',')) : ''}" placeholder="17,50 — vazio = sob consulta" /></label>
          </div>
          <div class="docgen__row">
            <label class="field"><span>Tipo de produto</span>
              <select name="subcategory">
                <option value="" ${!item || !item.subcategory ? 'selected' : ''}>— Nenhum (serviço) —</option>
                <option value="material-escolar" ${item && item.subcategory === 'material-escolar' ? 'selected' : ''}>Material escolar</option>
                <option value="eletronicos" ${item && item.subcategory === 'eletronicos' ? 'selected' : ''}>Eletrônicos</option>
                <option value="informatica" ${item && item.subcategory === 'informatica' ? 'selected' : ''}>Informática</option>
                <option value="audio" ${item && item.subcategory === 'audio' ? 'selected' : ''}>Áudio</option>
                <option value="celular" ${item && item.subcategory === 'celular' ? 'selected' : ''}>Celular e acessórios</option>
                <option value="escritorio" ${item && item.subcategory === 'escritorio' ? 'selected' : ''}>Escritório</option>
                <option value="utilidades" ${item && item.subcategory === 'utilidades' ? 'selected' : ''}>Utilidades</option>
                <option value="outros" ${item && item.subcategory === 'outros' ? 'selected' : ''}>Outros</option>
              </select>
              <small>Aparece como filtro na página Produtos e Acessórios. Para serviços, deixe “Nenhum”.</small>
            </label>
          </div>
          <div class="docgen__row">
            <label class="field"><span>Unidade</span><input type="text" name="unit" maxlength="60" value="${item ? escapeHtml(item.unit || '') : ''}" placeholder="unidade, página…" /></label>
            <label class="field"><span>Ícone</span>
              <select name="icon">${iconOptions}</select>
              <small id="catalogIconPreview" aria-hidden="true"></small>
            </label>
          </div>
          <div id="catalogBookFields" class="catalog-book-fields" hidden>
            <p class="account-muted">Campos da livraria física. Preencha preço, condição e estoque para o livro aparecer disponível.</p>
            <div class="docgen__row">
              <label class="field"><span>Condição do exemplar</span>
                <select name="condition">
                  <option value="a-confirmar" ${item && item.condition === 'a-confirmar' ? 'selected' : ''}>A confirmar</option>
                  <option value="novo" ${item && item.condition === 'novo' ? 'selected' : ''}>Novo</option>
                  <option value="usado" ${item && item.condition === 'usado' ? 'selected' : ''}>Usado</option>
                </select>
              </label>
              <label class="field"><span>Estoque físico</span><input type="number" name="stock" min="0" max="100000" step="1" value="${item && item.stock != null ? item.stock : 0}" /></label>
            </div>
            <div class="docgen__row">
              <label class="field"><span>SKU</span><input type="text" name="sku" maxlength="40" value="${item ? escapeHtml(item.sku || '') : ''}" placeholder="LIV-001" /></label>
              <label class="field"><span>Localização</span><input type="text" name="location" maxlength="80" value="${item ? escapeHtml(item.location || '') : ''}" placeholder="Prateleira A3" /></label>
            </div>
          </div>

          <details class="catalog-supplier" ${item && item.mlItemId ? 'open' : ''}>
            <summary>Fornecedor / Mercado Livre (visível apenas no admin)</summary>
            <label class="field"><span>Fornecedor cadastrado</span>
              <select name="supplierId" id="catalogSupplierId">${supplierOptions}</select>
              <small>Gerencie em <b>Fornecedores</b>. O vínculo é interno e não aparece na loja.</small>
            </label>
            <div class="docgen__row">
              <label class="field"><span>Custo do fornecedor (R$)</span><input type="text" name="supplierCost" inputmode="decimal" value="${item && item.supplierCost != null ? escapeHtml(String(item.supplierCost).replace('.', ',')) : ''}" placeholder="0,00" /></label>
              <label class="field"><span>MLB ID</span><input type="text" name="mlItemId" maxlength="40" value="${item ? escapeHtml(item.mlItemId || '') : ''}" ${item && item.mlItemId ? 'readonly' : ''} placeholder="MLB1234567890" /></label>
            </div>
            <div class="docgen__row">
              <label class="field"><span>Margem</span>
                <select name="marginMode">
                  <option value="percent" ${!item || item.marginMode !== 'fixed' ? 'selected' : ''}>Percentual (%)</option>
                  <option value="fixed" ${item && item.marginMode === 'fixed' ? 'selected' : ''}>Valor fixo (R$)</option>
                </select>
              </label>
              <label class="field"><span>Valor da margem</span><input type="number" name="marginValue" min="0" step="0.01" value="${item && item.marginValue != null ? escapeHtml(String(item.marginValue)) : 25}" /></label>
            </div>
            <label class="field"><span>Prazo estimado</span><input type="text" name="leadTime" maxlength="120" value="${item ? escapeHtml(item.leadTime || '3 a 7 dias úteis após confirmação do pagamento') : '3 a 7 dias úteis após confirmação do pagamento'}" /></label>
            <div class="docgen__row">
              <label class="field"><span>Estoque</span>
                <select name="stockMode">
                  <option value="on_demand" ${!item || item.stockMode !== 'in_stock' ? 'selected' : ''}>Sob encomenda</option>
                  <option value="in_stock" ${item && item.stockMode === 'in_stock' ? 'selected' : ''}>Em estoque</option>
                </select>
              </label>
              <label class="checkout-check"><input type="checkbox" name="pickup" ${!item || item.pickup !== false ? 'checked' : ''} /> Permite retirada na loja</label>
            </div>
            ${item && item.mlItemId ? `<p class="account-muted">Anúncio <b>${escapeHtml(item.mlItemId)}</b>${item.mlStatus ? ` · status ${escapeHtml(item.mlStatus)}` : ''}${item.mlSyncedAt ? ` · sincronizado ${fmtDate(item.mlSyncedAt)}` : ''}. <a href="${escapeHtml(item.mlUrl || '#')}" target="_blank" rel="noopener">Abrir anúncio original</a> · <button type="button" class="btn btn--ghost btn--xs" id="mlSyncBtn">Re-sincronizar custo/preço</button></p>` : ''}
          </details>
          <label class="field"><span>Resumo curto</span><input type="text" name="short" maxlength="160" value="${item ? escapeHtml(item.short || '') : ''}" placeholder="Aparece no card da loja." /></label>
          <label class="field"><span>Descrição</span><textarea name="desc" rows="3" maxlength="600">${item ? escapeHtml(item.desc || '') : ''}</textarea></label>
          <label class="field"><span>Itens necessários (um por linha)</span><textarea name="details" rows="3">${escapeHtml(details)}</textarea></label>
          <label class="field"><span>${isBook ? 'Capa do livro (URL oficial ou foto)' : 'Imagem do serviço'}</span>
            <select id="catalogImagePick">
              <option value="">Escolher imagem do catálogo…</option>
              ${imagePickOptions}
            </select>
            <input type="text" name="image" list="catalogImages" value="${item ? escapeHtml(item.image || '') : ''}" placeholder="assets/img/services/… ou https://…" />
            <datalist id="catalogImages">${imageOptions}</datalist>
            <small>${isBook ? 'Cole a URL da capa oficial do distribuidor ou envie uma foto do exemplar físico.' : 'Escolha uma foto da biblioteca, informe um caminho/URL ou envie do computador.'}</small>
            <img id="catalogImagePreview" class="catalog-image-preview" alt="" ${item && item.image ? `src="${escapeHtml(item.image)}"` : 'hidden'} />
            <div class="upload-row">
              <input type="file" id="catalogImageFile" accept="image/jpeg,image/png,image/webp" />
              <span class="upload-status" id="catalogImageStatus" role="status" aria-live="polite"></span>
            </div>
            <small>JPG, PNG ou WebP. A imagem é redimensionada para até 1600 px e guardada no banco.</small>
          </label>
          <label class="field"><span>Galeria de fotos (uma URL por linha, até 8)</span>
            <textarea name="imagesText" rows="3" placeholder="https://…&#10;https://…">${item && Array.isArray(item.images) ? escapeHtml(item.images.join('\n')) : ''}</textarea>
            <small>A primeira foto vira a principal se o campo acima estiver vazio. Fotos importadas do anúncio entram aqui automaticamente.</small>
          </label>
          <div class="docgen__row">
            <label class="field"><span>Ordem em destaque (menor aparece antes)</span><input type="number" name="featuredOrder" min="0" max="999" step="1" value="${item && item.featuredOrder != null ? item.featuredOrder : ''}" placeholder="0" /></label>
            <label class="field"><span>Selo curto (ex.: Carro-Chefe, Mais Pedido)</span><input type="text" name="badge" maxlength="40" value="${item ? escapeHtml(item.badge || '') : ''}" placeholder="Carro-Chefe" /></label>
          </div>
          <label class="checkout-check"><input type="checkbox" name="featured" ${item && item.featured ? 'checked' : ''} /> ${isBook ? 'Exibir em Destaques da Kōura, no topo da Livraria e na seção de destaques do catálogo em /novidades' : 'Exibir em Serviços em Destaque na loja e na seção de destaques do catálogo em /novidades'} (a ordem também controla a sequência dos destaques)</label>
          <label class="field"><span>Status na loja</span>
            <select name="status">
              <option value="active" ${status === 'active' ? 'selected' : ''}>Ativo — aparece na loja</option>
              <option value="hidden" ${status === 'hidden' ? 'selected' : ''}>Oculto — sai da vitrine, cadastro mantido</option>
              <option value="archived" ${status === 'archived' ? 'selected' : ''}>Arquivado — fora da loja e dos destaques</option>
            </select>
          </label>
          <div class="account-form__actions">
            <button type="submit" class="btn btn--primary btn--sm">Salvar</button>
            <button type="button" class="btn btn--ghost btn--sm js-close-catalog">Cancelar</button>
          </div>
        </form>
      </div>`;
    const form = document.getElementById('catalogForm');
    const bookFields = document.getElementById('catalogBookFields');
    const syncBookFields = () => {
      if (bookFields) bookFields.hidden = form.category.value !== 'livros';
    };
    form.category.addEventListener('change', syncBookFields);
    syncBookFields();
    const imageInput = form.image;
    const imagePick = document.getElementById('catalogImagePick');
    const preview = document.getElementById('catalogImagePreview');
    const syncPreview = () => {
      const src = imageInput.value.trim();
      if (!src) { preview.hidden = true; preview.removeAttribute('src'); return; }
      preview.hidden = false;
      preview.src = src;
      preview.onerror = () => { preview.hidden = true; };
    };
    const syncImagePick = () => {
      if (!imagePick) return;
      const src = imageInput.value.trim();
      imagePick.value = seenImages.has(src) ? src : '';
    };
    if (imagePick) {
      imagePick.addEventListener('change', () => {
        if (!imagePick.value) return;
        imageInput.value = imagePick.value;
        syncPreview();
      });
    }
    imageInput.addEventListener('input', () => {
      syncImagePick();
      syncPreview();
    });
    const imageFile = document.getElementById('catalogImageFile');
    const imageStatus = document.getElementById('catalogImageStatus');
    if (imageFile) imageFile.addEventListener('change', async () => {
      const file = imageFile.files && imageFile.files[0];
      if (!file) return;
      imageFile.disabled = true;
      try {
        const url = await uploadImageFile(file, imageStatus);
        imageInput.value = url;
        syncPreview();
        syncImagePick();
        showAlert('Imagem enviada. Clique em Salvar para gravar o item.', 'success');
      } catch (err) {
        if (imageStatus) imageStatus.textContent = err.message;
      } finally {
        imageFile.disabled = false;
        imageFile.value = '';
      }
    });
    syncImagePick();
    syncPreview();

    const iconPreview = document.getElementById('catalogIconPreview');
    const syncIcon = () => {
      if (!iconPreview) return;
      const name = form.icon.value || 'star';
      iconPreview.innerHTML = (typeof window.icon === 'function' ? window.icon(name) : '') + ' ' + escapeHtml(name);
    };
    form.icon.addEventListener('change', syncIcon);
    syncIcon();

    const syncFeaturedOrder = () => { form.featuredOrder.disabled = !form.featured.checked; };
    form.featured.addEventListener('change', syncFeaturedOrder);
    syncFeaturedOrder();

    const mlSyncBtn = document.getElementById('mlSyncBtn');
    if (mlSyncBtn) mlSyncBtn.addEventListener('click', async () => {
      if (!item || !item.mlItemId) return;
      mlSyncBtn.disabled = true;
      try {
        const data = await api('/api/catalog', {
          method: 'POST',
          body: JSON.stringify({ action: 'ml-sync', id: item.id, apply: false }),
        });
        const c = data.comparison || {};
        const fromCost = c.cost && c.cost.from != null ? fmtMoney(c.cost.from) : '—';
        const toCost = c.cost && c.cost.to != null ? fmtMoney(c.cost.to) : '—';
        const fromPrice = c.price && c.price.from != null ? fmtMoney(c.price.from) : '—';
        const toPrice = c.price && c.price.suggested != null ? fmtMoney(c.price.suggested) : '—';
        const fromStock = c.stock ? c.stock.from : '—';
        const toStock = c.stock ? c.stock.to : '—';
        const ok = window.confirm(
          'Variação no Mercado Livre:\n\n' +
          'Custo: ' + fromCost + ' → ' + toCost + '\n' +
          'Preço sugerido: ' + fromPrice + ' → ' + toPrice + '\n' +
          'Estoque: ' + fromStock + ' → ' + toStock + '\n\n' +
          'Aplicar custo e preço sugeridos?'
        );
        if (!ok) return;
        await api('/api/catalog', {
          method: 'POST',
          body: JSON.stringify({ action: 'ml-sync', id: item.id, apply: true }),
        });
        showAlert('Item re-sincronizado. Revise e salve se necessário.', 'success');
        if (typeof dialog.close === 'function' && dialog.open) dialog.close();
        await loadCatalogAdmin();
        openCatalogDialog(item.id);
      } catch (err) {
        showAlert(err.message, 'error');
      } finally {
        mlSyncBtn.disabled = false;
      }
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const price = parseDecimal(form.price.value);
      if (price !== null && (!Number.isFinite(price) || price < 0)) {
        showAlert('Preço inválido. Use um número como 17,50 ou deixe vazio para “sob consulta”.', 'error');
        return;
      }
      const status = form.status.value;
      const featured = form.featured.checked;
      const payload = {
        id: item ? item.id : undefined,
        name: form.name.value.trim(),
        category: form.category.value,
        price,
        unit: form.unit.value.trim(),
        icon: form.icon.value || 'star',
        short: form.short.value.trim(),
        desc: form.desc.value.trim(),
        details: form.details.value.split('\n').map((x) => x.trim()).filter(Boolean),
        image: form.image.value.trim(),
        imagesText: form.imagesText ? form.imagesText.value : '',
        featured,
        featuredOrder: featured && form.featuredOrder.value !== '' ? Number(form.featuredOrder.value) : null,
        badge: form.badge.value.trim(),
        active: status === 'active',
        hidden: status === 'hidden',
        archived: status === 'archived',
        base: item ? Boolean(item.base) : false,
        supplierCost: form.supplierCost && form.supplierCost.value.trim() !== '' ? parseDecimal(form.supplierCost.value) : null,
        marginMode: form.marginMode ? form.marginMode.value : undefined,
        marginValue: form.marginValue ? Number(form.marginValue.value) : undefined,
        subcategory: form.subcategory ? form.subcategory.value : undefined,
        leadTime: form.leadTime ? form.leadTime.value.trim() : undefined,
        stockMode: form.stockMode ? form.stockMode.value : undefined,
        pickup: form.pickup ? form.pickup.checked : undefined,
        mlItemId: form.mlItemId ? form.mlItemId.value.trim() : undefined,
        supplierId: form.supplierId ? form.supplierId.value : undefined,
      };
      if (form.category.value === 'livros') {
        payload.book = true;
        payload.condition = form.condition.value;
        payload.stock = form.stock.value === '' ? 0 : Number(form.stock.value);
        payload.sku = form.sku.value.trim();
        payload.location = form.location.value.trim();
      }
      if (item) payload.id = item.id;
      try {
        await api('/api/catalog', { method: 'POST', body: JSON.stringify(payload) });
        if (typeof dialog.close === 'function' && dialog.open) dialog.close();
        showAlert('Item salvo no catálogo.', 'success');
        await loadCatalogAdmin();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  /* ---------------- Novidades & Banners ---------------- */

  function newsTypeLabel(type) {
    return NEWS_TYPE_LABEL[type] || 'Novidade';
  }

  function newsImageOptions() {
    const set = new Set();
    (window.SERVICES || []).forEach((s) => s.image && set.add(s.image));
    (window.CATEGORIES || []).forEach((c) => c.image && set.add(c.image));
    if (newsData.banner && newsData.banner.image) set.add(newsData.banner.image);
    (newsData.items || []).forEach((i) => i.image && set.add(i.image));
    return Array.from(set).map((u) => `<option value="${escapeHtml(u)}"></option>`).join('');
  }

  function populateNewsImages() {
    const dl = document.getElementById('newsImages');
    if (dl) dl.innerHTML = newsImageOptions();
  }

  function renderNewsBanner() {
    const form = document.getElementById('newsBannerForm');
    if (!form) return;
    const f = form.elements;
    const b = newsData.banner || {};
    f.badge.value = b.badge || '';
    f.title.value = b.title || '';
    f.subtitle.value = b.subtitle || '';
    f.image.value = b.image || '';
    try { f.image.dispatchEvent(new Event('input', { bubbles: true })); } catch { /* ignore */ }
    f.ctaType.value = b.ctaType || 'whatsapp';
    f.ctaLabel.value = b.ctaLabel || '';
    f.ctaUrl.value = b.ctaUrl || '';
    f.active.checked = b.active !== false;
    syncNewsCta(form, document.getElementById('newsBannerCtaHint'), document.getElementById('newsBannerCtaLabel'));
  }

  function renderNewsAdmin() {
    const wrap = document.getElementById('newsList');
    if (!wrap) return;
    populateNewsImages();
    setNavBadge('navBadgeNews', (newsData.items || []).filter((i) => i.active !== false && i.archived !== true).length);
    const items = (newsData.items || []).filter((i) => {
      if (newsFilter === 'archived') return i.archived === true;
      if (i.archived === true) return false;
      if (newsFilter === 'active') return i.active !== false;
      if (newsFilter === 'paused') return i.active === false;
      return true;
    });
    if (!items.length) {
      wrap.innerHTML = '<p class="account-muted">Nenhuma publicação neste filtro. Use “+ Nova publicação”.</p>';
      return;
    }
    const sorted = items.slice().sort((a, b) => {
      const oa = a.order == null ? 999 : Number(a.order);
      const ob = b.order == null ? 999 : Number(b.order);
      if (oa !== ob) return oa - ob;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
    wrap.innerHTML = sorted.map((i) => {
      const archived = i.archived === true;
      const paused = !archived && i.active === false;
      const badge = archived ? 'Arquivado' : paused ? 'Oculto' : 'Publicado';
      const badgeClass = archived ? 'is-archived' : paused ? 'is-off' : 'is-on';
      const valid = i.validUntil ? ' · válido até ' + i.validUntil.split('-').reverse().join('/') : '';
      return `
      <article class="catalog-row news-row ${archived ? 'is-archived' : paused ? 'is-paused' : ''}">
        <div class="catalog-row__id">
          <strong>${escapeHtml(i.title)}</strong>
          <span>${escapeHtml(newsTypeLabel(i.type))}${valid} · ordem ${i.order == null ? 0 : i.order}${i.badge ? ' · ' + escapeHtml(i.badge) : ''}${i.showcase ? ' · Publicidade' : ''}</span>
        </div>
        <span class="catalog-badge ${badgeClass}">${badge}</span>
        <span class="catalog-origin">${i.ctaType === 'whatsapp' ? 'WhatsApp' : i.ctaType === 'link' ? 'Link' : 'Sem CTA'}</span>
        <div class="catalog-row__actions">
          <button type="button" class="btn btn--ghost btn--xs js-news-edit" data-id="${escapeHtml(i.id)}">Editar</button>
          ${archived ? '' : `<button type="button" class="btn btn--ghost btn--xs js-news-toggle" data-id="${escapeHtml(i.id)}" data-active="${i.active === false ? '0' : '1'}">${i.active === false ? 'Publicar' : 'Ocultar'}</button>`}
          <button type="button" class="btn btn--ghost btn--xs js-news-archive" data-id="${escapeHtml(i.id)}" data-archived="${archived ? '1' : '0'}">${archived ? 'Desarquivar' : 'Arquivar'}</button>
          <button type="button" class="btn btn--ghost btn--xs js-news-delete" data-id="${escapeHtml(i.id)}">Apagar</button>
        </div>
      </article>`;
    }).join('');
  }

  async function loadNewsAdmin(includeBanner = true) {
    const wrap = document.getElementById('newsList');
    if (wrap) wrap.innerHTML = '<div class="admin-skeleton" aria-hidden="true"><div class="admin-skeleton__row"></div><div class="admin-skeleton__row"></div><div class="admin-skeleton__row"></div></div>';
    try {
      const data = await api('/api/news');
      newsData = { banner: data.banner || null, items: data.items || [] };
    } catch (err) {
      newsData = { banner: null, items: [] };
      showAlert(err.message, 'error');
    }
    renderNewsAdmin();
    if (includeBanner) renderNewsBanner();
  }

  function syncNewsCta(form, hint, label) {
    if (!form) return;
    const type = form.ctaType.value;
    const urlInput = form.ctaUrl;
    if (urlInput) {
      urlInput.placeholder = type === 'link'
        ? 'https://… ou /servicos'
        : type === 'whatsapp'
          ? 'Olá! Quero saber mais sobre a novidade.'
          : 'Sem botão — este campo é ignorado';
      urlInput.disabled = type === 'none';
    }
    if (label) label.textContent = type === 'link' ? 'URL do link' : type === 'whatsapp' ? 'Mensagem do WhatsApp' : 'Mensagem / link';
    if (hint) {
      hint.textContent = type === 'link'
        ? 'Use https://… (externo) ou um caminho interno como /servicos. O link abre na mesma aba para páginas do site.'
        : type === 'whatsapp'
          ? 'Escreva a mensagem que já vem pronta na conversa do WhatsApp. O botão abre o wa.me em nova aba.'
          : 'Escolha “WhatsApp” ou “Link” para exibir um botão no card.';
    }
  }

  function openNewsDialog(id) {
    const item = id ? (newsData.items || []).find((i) => i.id === id) : null;
    const dialog = document.getElementById('newsDialog');
    const content = document.getElementById('newsContent');
    if (!dialog || !content) return;
    const typeOptions = Object.keys(NEWS_TYPE_LABEL).map((t) => `<option value="${t}" ${item && item.type === t ? 'selected' : (!item && t === 'news' ? 'selected' : '')}>${NEWS_TYPE_LABEL[t]}</option>`).join('');
    const ctaTypes = [['whatsapp', 'WhatsApp'], ['link', 'Link interno/externo'], ['none', 'Sem botão']]
      .map(([v, label]) => `<option value="${v}" ${item && item.ctaType === v ? 'selected' : (!item && v === 'whatsapp' ? 'selected' : '')}>${label}</option>`).join('');
    content.innerHTML = `
      <div class="admin-profile">
        <div class="admin-profile__head">
          <div>
            <span class="eyebrow">Novidades</span>
            <h2 id="newsItemTitle">${item ? 'Editar publicação' : 'Nova publicação'}</h2>
            <p class="account-muted">${item ? escapeHtml(item.id) : 'Aparece em /novidades após atualizar a página.'}</p>
          </div>
          <button type="button" class="js-close-news" aria-label="Fechar">×</button>
        </div>
        <form id="newsForm" class="account-form">
          <div class="docgen__row">
            <label class="field"><span>Tipo</span><select name="type">${typeOptions}</select></label>
            <label class="field"><span>Ordem (menor aparece antes)</span><input type="number" name="order" min="0" max="999" step="1" value="${item && item.order != null ? item.order : 0}" /></label>
          </div>
          <label class="field"><span>Título</span><input type="text" name="title" required maxlength="120" value="${item ? escapeHtml(item.title) : ''}" /></label>
          <label class="field"><span>Descrição</span><textarea name="description" rows="3" maxlength="800">${item ? escapeHtml(item.description || '') : ''}</textarea></label>
          <div class="docgen__row">
            <label class="field"><span>Imagem (assets/… ou URL https)</span><input type="text" name="image" list="newsImages" value="${item ? escapeHtml(item.image || '') : ''}" placeholder="assets/img/services/curriculo.webp" /></label>
            <label class="field"><span>Selo curto (opcional)</span><input type="text" name="badge" maxlength="40" value="${item ? escapeHtml(item.badge || '') : ''}" placeholder="Promoção" /></label>
          </div>
          <div class="upload-box">
            <label class="field"><span>Enviar imagem do computador</span><input type="file" id="newsImageFile" accept="image/jpeg,image/png,image/webp" /></label>
            <img id="newsImagePreview" class="catalog-image-preview" alt="" ${item && item.image ? `src="${escapeHtml(item.image)}"` : 'hidden'} />
            <span class="upload-status" id="newsImageStatus" role="status" aria-live="polite"></span>
            <small class="account-muted">JPG, PNG ou WebP. Redimensionamos para até 1600 px e guardamos no banco.</small>
          </div>
          <div class="docgen__row">
            <label class="field"><span>Preço da promoção (opcional)</span><input type="text" inputmode="decimal" name="price" value="${item && item.price != null ? escapeHtml(String(item.price).replace('.', ',')) : ''}" placeholder="Ex.: 49,90" /></label>
            <label class="field"><span>Preço antigo riscado (opcional)</span><input type="text" inputmode="decimal" name="oldPrice" value="${item && item.oldPrice != null ? escapeHtml(String(item.oldPrice).replace('.', ',')) : ''}" placeholder="Ex.: 79,90" /></label>
          </div>
          <label class="field"><span>Itens do kit (opcional — um por linha)</span><textarea name="kitItems" rows="4" maxlength="800" placeholder="Kit volta às aulas&#10;1 caderno universitário&#10;1 estojo completo">${item && Array.isArray(item.kitItems) ? escapeHtml(item.kitItems.join('\n')) : ''}</textarea></label>
          <div class="docgen__row">
            <label class="field"><span>Validade (opcional)</span><input type="date" name="validUntil" value="${item ? escapeHtml(item.validUntil || '') : ''}" /></label>
            <label class="field"><span>Ação do botão</span><select name="ctaType">${ctaTypes}</select></label>
          </div>
          <div class="docgen__row">
            <label class="field"><span>Texto do botão</span><input type="text" name="ctaLabel" maxlength="60" value="${item ? escapeHtml(item.ctaLabel || '') : ''}" placeholder="Falar no WhatsApp" /></label>
            <label class="field"><span id="newsItemCtaLabel">Mensagem do WhatsApp</span><input type="text" name="ctaUrl" maxlength="500" value="${item ? escapeHtml(item.ctaUrl || '') : ''}" placeholder="Olá! Quero aproveitar a promoção." /></label>
          </div>
          <p class="account-muted field__hint" id="newsItemCtaHint"></p>
          <label class="checkout-check"><input type="checkbox" name="showcase" ${item && item.showcase ? 'checked' : ''} /> Exibir também na seção de publicidade em destaque de /novidades</label>
          <label class="field"><span>Status em /novidades</span>
            <select name="status">
              <option value="active" ${!item || (item.active !== false && !item.archived) ? 'selected' : ''}>Publicado — aparece na página</option>
              <option value="hidden" ${item && item.active === false && !item.archived ? 'selected' : ''}>Oculto — não aparece, cadastro mantido</option>
              <option value="archived" ${item && item.archived ? 'selected' : ''}>Arquivado — fora da página e das listas</option>
            </select>
          </label>
          <div class="account-form__actions">
            <button type="submit" class="btn btn--primary btn--sm">Salvar</button>
            <button type="button" class="btn btn--ghost btn--sm js-close-news">Cancelar</button>
          </div>
        </form>
      </div>`;
    const form = document.getElementById('newsForm');
    const newsImagePreview = document.getElementById('newsImagePreview');
    const newsImageStatus = document.getElementById('newsImageStatus');
    const syncNewsImagePreview = () => {
      if (!newsImagePreview) return;
      const src = form.image.value.trim();
      if (!src) { newsImagePreview.hidden = true; newsImagePreview.removeAttribute('src'); return; }
      newsImagePreview.hidden = false;
      newsImagePreview.src = src;
      newsImagePreview.onerror = () => { newsImagePreview.hidden = true; };
    };
    form.image.addEventListener('input', syncNewsImagePreview);
    syncNewsImagePreview();
    const newsImageFile = document.getElementById('newsImageFile');
    if (newsImageFile) newsImageFile.addEventListener('change', async () => {
      const file = newsImageFile.files && newsImageFile.files[0];
      if (!file) return;
      newsImageFile.disabled = true;
      try {
        const url = await uploadImageFile(file, newsImageStatus);
        form.image.value = url;
        syncNewsImagePreview();
        showAlert('Imagem enviada. Clique em Salvar para publicar.', 'success');
      } catch (err) {
        if (newsImageStatus) newsImageStatus.textContent = err.message;
      } finally {
        newsImageFile.disabled = false;
        newsImageFile.value = '';
      }
    });
    const ctaHint = document.getElementById('newsItemCtaHint');
    const ctaLabel = document.getElementById('newsItemCtaLabel');
    const syncCta = () => syncNewsCta(form, ctaHint, ctaLabel);
    form.ctaType.addEventListener('change', syncCta);
    syncCta();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = form.elements;
      const status = f.status.value;
      const payload = {
        type: f.type.value,
        order: f.order.value === '' ? 0 : Number(f.order.value),
        title: f.title.value.trim(),
        description: f.description.value.trim(),
        image: f.image.value.trim(),
        badge: f.badge.value.trim(),
        price: f.price.value.trim(),
        oldPrice: f.oldPrice.value.trim(),
        kitItems: f.kitItems.value.split(/\r?\n/).map((v) => v.trim()).filter(Boolean).slice(0, 8),
        validUntil: f.validUntil.value,
        ctaType: f.ctaType.value,
        ctaLabel: f.ctaLabel.value.trim(),
        ctaUrl: f.ctaUrl.value.trim(),
        active: status === 'active' || status === 'archived',
        archived: status === 'archived',
        showcase: f.showcase ? f.showcase.checked : false,
      };
      if (item) payload.id = item.id;
      try {
        await api('/api/news', { method: item ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
        if (typeof dialog.close === 'function' && dialog.open) dialog.close();
        showAlert(item ? 'Publicação atualizada.' : 'Publicação criada.', 'success');
        await loadNewsAdmin();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  /* ---------------- Eventos ---------------- */
  function bind() {
    bindPasswordToggles();

    const loginForm = $('#adminLoginForm');
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();
      const email = String(loginForm.email.value || '').trim().toLowerCase();
      const password = loginForm.password.value;
      if (!email) return showAlert('Digite o e-mail do administrador.', 'error');
      if (!password) return showAlert('Digite a senha.', 'error');
      const btn = loginForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const session = await api('/api/auth', { method: 'POST', body: JSON.stringify({ action: 'login', email, password }) });
        staff = {
          email: session.email || email,
          role: session.role || 'admin',
          name: session.name || '',
          capabilities: session.capabilities || [],
        };
        setAdminEmail(session.email || email);
        loginForm.reset();
        showCrm();
        await loadOrders();
      } catch (err) {
        showAlert(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });

    logoutBtn.addEventListener('click', async () => {
      try { await api('/api/auth', { method: 'POST', body: JSON.stringify({ action: 'logout' }) }); } catch {}
      if (healthTimer) { clearInterval(healthTimer); healthTimer = null; }
      showLogin();
      showAlert('Você saiu do painel.', 'info');
    });

    $('#refreshAdminOrdersBtn').addEventListener('click', () => { loadOrders(); loadClients(); loadExpenses(); checkHealth(); });
    $('#adminSearch').addEventListener('input', applyFilters);
    $('#adminStatusFilter').addEventListener('change', applyFilters);

    const btnOverview = $('#tabBtnOverview');
    const btnFinance = $('#tabBtnFinance');
    const btnOrders = $('#tabBtnOrders');
    const btnDocs = $('#tabBtnDocs');
    const btnContacts = $('#tabBtnContacts');
    const btnCatalog = $('#tabBtnCatalog');
    const btnNews = $('#tabBtnNews');
    const btnAudit = $('#tabBtnAudit');
    const btnTeam = $('#tabBtnTeam');
    const btnHelp = $('#tabBtnHelp');
    const btnSettings = $('#tabBtnSettings');
    const btnPrices = $('#tabBtnPrices');
    const btnLibrary = $('#tabBtnLibrary');
    const btnMercadopago = $('#tabBtnMercadopago');
    if (btnOverview) btnOverview.addEventListener('click', () => showTab('overview'));
    if (btnFinance) btnFinance.addEventListener('click', () => showTab('finance'));
    if (btnOrders) btnOrders.addEventListener('click', () => showTab('orders'));
    if (btnDocs) btnDocs.addEventListener('click', () => showTab('docs'));
    if (btnContacts) btnContacts.addEventListener('click', () => showTab('contacts'));
    if (btnCatalog) btnCatalog.addEventListener('click', () => showTab('catalog'));
    const btnSuppliers = $('#tabBtnSuppliers');
    if (btnSuppliers) btnSuppliers.addEventListener('click', () => showTab('suppliers'));
    if (btnNews) btnNews.addEventListener('click', () => showTab('news'));
    if (btnAudit) btnAudit.addEventListener('click', () => showTab('audit'));
    if (btnTeam) btnTeam.addEventListener('click', () => showTab('team'));
    if (btnHelp) btnHelp.addEventListener('click', () => showTab('help'));
    if (btnSettings) btnSettings.addEventListener('click', () => showTab('settings'));
    if (btnPrices) btnPrices.addEventListener('click', () => showTab('prices'));
    if (btnLibrary) btnLibrary.addEventListener('click', () => showTab('library'));
    if (btnMercadopago) btnMercadopago.addEventListener('click', () => showTab('mercadopago'));
    const btnAffiliatesTab = document.getElementById('tabBtnAffiliates');
    if (btnAffiliatesTab) btnAffiliatesTab.addEventListener('click', () => showTab('affiliates'));

    const mpRefreshBtn = document.getElementById('mpRefreshBtn');
    if (mpRefreshBtn) mpRefreshBtn.addEventListener('click', () => loadMercadoPago());
    const mpConnectBtn = document.getElementById('mpConnectBtn');
    if (mpConnectBtn) mpConnectBtn.addEventListener('click', connectMercadoPago);
    const mpDisconnectBtn = document.getElementById('mpDisconnectBtn');
    if (mpDisconnectBtn) mpDisconnectBtn.addEventListener('click', disconnectMercadoPago);
    const mpChargeBtn = document.getElementById('mpChargeBtn');
    if (mpChargeBtn) mpChargeBtn.addEventListener('click', generateMpCharge);
    const mpChargeCopy = document.getElementById('mpChargeCopy');
    if (mpChargeCopy) mpChargeCopy.addEventListener('click', copyMpChargeLink);
    window.__kouraShowTab = showTab;

    const openPricesBtn = document.getElementById('openPricesBtn');
    if (openPricesBtn) openPricesBtn.addEventListener('click', () => showTab('prices'));

    const newUserBtn = document.getElementById('newUserBtn');
    if (newUserBtn) newUserBtn.addEventListener('click', () => openUserDialog(''));
    const refreshUsersBtn = document.getElementById('refreshUsersBtn');
    if (refreshUsersBtn) refreshUsersBtn.addEventListener('click', () => loadUsers());

    const refreshAuditBtn = document.getElementById('refreshAuditBtn');
    if (refreshAuditBtn) refreshAuditBtn.addEventListener('click', () => loadAudit());
    const exportAuditBtn = document.getElementById('exportAuditBtn');
    if (exportAuditBtn) exportAuditBtn.addEventListener('click', exportAuditCsv);
    const auditSearch = document.getElementById('auditSearch');
    if (auditSearch) {
      let auditSearchTimer = null;
      auditSearch.addEventListener('input', () => {
        if (auditSearchTimer) clearTimeout(auditSearchTimer);
        auditSearchTimer = setTimeout(() => loadAudit(), 300);
      });
    }
    const auditActionFilter = document.getElementById('auditActionFilter');
    if (auditActionFilter) auditActionFilter.addEventListener('change', () => loadAudit());
    const auditEntityFilter = document.getElementById('auditEntityFilter');
    if (auditEntityFilter) auditEntityFilter.addEventListener('change', () => loadAudit());

    document.addEventListener('click', (e) => {
      const helpLink = e.target.closest('[data-help-tab]');
      if (!helpLink) return;
      e.preventDefault();
      const tab = helpLink.getAttribute('data-help-tab');
      if (tab) {
        showTab(tab);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    /* ---------- Ajuda: busca, papéis, checklist, guias e gaveta ---------- */
    const helpSearch = document.getElementById('helpSearch');
    const helpEmpty = document.getElementById('helpEmpty');
    const helpRoleFilter = document.getElementById('helpRoleFilter');
    const helpProgress = document.getElementById('helpProgress');
    const helpChecks = $$('[data-help-check]');
    const helpModules = $$('#tabHelp .help-module');
    const helpFaqs = $$('#tabHelp .help-faq-item');
    const helpGuideButtons = $$('#helpGuides [data-help-guide]');
    const helpGuidePanels = $$('#tabHelp [data-help-guide-panel]');
    let helpRole = 'all';

    const helpNorm = (value) => String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const helpMatches = (el, query) => {
      if (!query) return true;
      return helpNorm(el.textContent + ' ' + (el.getAttribute('data-help-keywords') || '')).includes(query);
    };
    const helpRoleOk = (el) => {
      const roles = String(el.getAttribute('data-help-roles') || 'all').split(',').map((r) => r.trim());
      if (helpRole !== 'all') return roles.includes('all') || roles.includes(helpRole);
      return roles.includes('all') || roles.includes(staff.role) || staff.role === 'admin';
    };
    let activeHelpGuide = 'pedidos';
    const showHelpGuide = (key) => {
      activeHelpGuide = key || activeHelpGuide;
      helpGuideButtons.forEach((btn) => {
        const active = btn.getAttribute('data-help-guide') === activeHelpGuide;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      helpGuidePanels.forEach((panel) => { panel.hidden = panel.getAttribute('data-help-guide-panel') !== activeHelpGuide; });
    };
    const updateHelpProgress = () => {
      if (!helpProgress) return;
      const visible = helpChecks.filter((cb) => !cb.closest('.help-check').hidden);
      const done = visible.filter((cb) => cb.checked).length;
      helpProgress.textContent = `${done} de ${visible.length}`;
    };
    const applyHelpFilters = () => {
      const q = helpNorm(helpSearch && helpSearch.value);
      helpModules.forEach((el) => { el.hidden = !helpRoleOk(el) || !helpMatches(el, q); });
      helpFaqs.forEach((el) => { el.hidden = !helpMatches(el, q); });
      helpChecks.forEach((cb) => { cb.closest('.help-check').hidden = !helpRoleOk(cb.closest('.help-check')) || !helpMatches(cb.closest('.help-check'), q); });
      $$('#tabHelp [data-help-roles]').forEach((el) => {
        if (el.classList.contains('help-module') || el.classList.contains('help-check') || el.classList.contains('help-admin-only')) return;
        el.hidden = !helpRoleOk(el);
      });
      $$('#tabHelp .help-admin-only').forEach((el) => { el.hidden = !helpRoleOk(el); });
      if (q) {
        const panel = helpGuidePanels.find((p) => helpNorm(p.textContent + ' ' + (p.getAttribute('data-help-keywords') || '')).includes(q));
        if (panel) showHelpGuide(panel.getAttribute('data-help-guide-panel'));
        else helpGuidePanels.forEach((p) => { p.hidden = true; });
      } else {
        showHelpGuide(activeHelpGuide);
      }
      const visibleModules = helpModules.filter((el) => !el.hidden).length;
      const visibleFaqs = helpFaqs.filter((el) => !el.hidden).length;
      const visibleGuide = helpGuidePanels.some((panel) => !panel.hidden);
      if (helpEmpty) helpEmpty.hidden = !(q && !visibleModules && !visibleFaqs && !visibleGuide);
      updateHelpProgress();
    };
    window.__kouraApplyHelpFilters = applyHelpFilters;

    if (helpRoleFilter) {
      helpRoleFilter.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-help-role]');
        if (!btn) return;
        helpRole = btn.getAttribute('data-help-role');
        helpRoleFilter.querySelectorAll('[data-help-role]').forEach((b) => b.classList.toggle('is-active', b === btn));
        applyHelpFilters();
      });
    }
    if (helpSearch) {
      helpSearch.addEventListener('input', applyHelpFilters);
      $$('#tabHelp [data-help-search]').forEach((btn) => {
        btn.addEventListener('click', () => {
          helpSearch.value = btn.getAttribute('data-help-search');
          applyHelpFilters();
          helpSearch.focus();
        });
      });
    }
    helpGuideButtons.forEach((btn) => btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-help-guide');
      showHelpGuide(key);
      const panel = document.querySelector(`#tabHelp [data-help-guide-panel="${key}"]`);
      if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
    $$('[data-help-guide]').forEach((btn) => {
      if (helpGuideButtons.includes(btn)) return;
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-help-guide');
        showHelpGuide(key);
        const panel = document.querySelector(`#tabHelp [data-help-guide-panel="${key}"]`);
        if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    const HELP_CHECK_KEY = 'koura-help-checklist';
    let helpDone = [];
    try { helpDone = JSON.parse(localStorage.getItem(HELP_CHECK_KEY) || '[]'); } catch { helpDone = []; }
    helpChecks.forEach((cb) => {
      cb.checked = helpDone.includes(cb.getAttribute('data-help-check'));
      cb.addEventListener('change', () => {
        helpDone = helpChecks.filter((x) => x.checked).map((x) => x.getAttribute('data-help-check'));
        try { localStorage.setItem(HELP_CHECK_KEY, JSON.stringify(helpDone)); } catch { /* ignore */ }
        updateHelpProgress();
      });
    });

    const helpQuick = document.getElementById('adminHelpQuick');
    const helpQuickDialog = document.getElementById('helpQuickDialog');
    const helpQuickTitle = document.getElementById('helpQuickTitle');
    const helpQuickBody = document.getElementById('helpQuickBody');
    const helpQuickGo = document.getElementById('helpQuickGo');
    const HELP_CONTEXT = {
      tabBtnOverview: ['overview', 'Visão Geral', 'Acompanhe pedidos, receita, valores a receber e clientes. Use os filtros e os gráficos para entender o mês.'],
      tabBtnFinance: ['finance', 'Gastos & Lucro', 'Lance despesas, confira entradas realizadas e veja o lucro líquido do período.'],
      tabBtnOrders: ['orders', 'Pedidos & CRM', 'Atualize status e pagamento, use a calculadora, envie mensagens e anexe documentos.'],
      tabBtnPrices: ['prices', 'Calculadora & Preços', 'Simule impressões e edite a tabela usada pela loja. Salve para aplicar.'],
      tabBtnCatalog: ['catalog', 'Produtos & Serviços', 'Crie, edite, pause, destaque ou arquive itens do catálogo.'],
      tabBtnLibrary: ['library', 'Livraria', 'Ative a livraria na loja e acompanhe preço, estoque e condição dos livros físicos.'],
      tabBtnMercadopago: ['mercadopago', 'Pagamentos', 'Conecte a conta do Mercado Pago via OAuth e acompanhe a comissão da plataforma.'],
      tabBtnNews: ['news', 'Novidades & Banners', 'Publique novidades, promoções e o banner principal.'],
      tabBtnAffiliates: ['affiliates', 'Indicações', 'Cadastre links oficiais de afiliado do Mercado Livre, fora do carrinho. Acompanhe cliques no painel.'],
      tabBtnDocs: ['docs', 'Gerador de Documentos', 'Escolha o cliente, o modelo A4, preencha, imprima e anexe ao pedido.'],
      tabBtnAudit: ['audit', 'Auditoria', 'Veja quem alterou pedidos, catálogo, clientes, gastos e usuários.'],
      tabBtnTeam: ['team', 'Equipe', 'Crie acessos individuais e defina papéis.'],
      tabBtnContacts: ['contacts', 'Clientes', 'Abra a ficha, veja histórico, saldo e pedidos.'],
      tabBtnHelp: ['help', 'Ajuda', 'Use a busca, os guias por fluxo e o manual em PDF.'],
    };
    const openHelpQuick = () => {
      if (!helpQuickDialog) return;
      const active = document.querySelector('#adminNav .admin-nav__item.is-active');
      const ctx = HELP_CONTEXT[active && active.id] || HELP_CONTEXT.tabBtnOverview;
      if (helpQuickTitle) helpQuickTitle.textContent = ctx[1];
      if (helpQuickBody) helpQuickBody.innerHTML = `<p>${ctx[2]}</p><p class="account-muted">Precisa de mais detalhes? Abra a aba ou consulte o manual em PDF.</p>`;
      if (helpQuickGo) helpQuickGo.setAttribute('data-help-tab', ctx[0]);
      if (typeof helpQuickDialog.showModal === 'function') helpQuickDialog.showModal();
      else helpQuickDialog.setAttribute('open', '');
    };
    if (helpQuick) helpQuick.addEventListener('click', openHelpQuick);
    document.addEventListener('keydown', (e) => {
      if (e.key !== '?' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      e.preventDefault();
      openHelpQuick();
    });
    if (helpQuickDialog) {
      helpQuickDialog.querySelectorAll('.js-close-help-quick').forEach((btn) => btn.addEventListener('click', () => {
        if (typeof helpQuickDialog.close === 'function' && helpQuickDialog.open) helpQuickDialog.close();
        else helpQuickDialog.removeAttribute('open');
      }));
      if (helpQuickGo) helpQuickGo.addEventListener('click', () => {
        if (typeof helpQuickDialog.close === 'function' && helpQuickDialog.open) helpQuickDialog.close();
        else helpQuickDialog.removeAttribute('open');
      });
    }
    applyHelpFilters();

    const adminNav = document.getElementById('adminNav');
    if (adminNav) {
      const syncAdminNavOrientation = () => {
        adminNav.setAttribute('aria-orientation', window.matchMedia('(max-width: 1100px)').matches ? 'horizontal' : 'vertical');
      };
      syncAdminNavOrientation();
      window.addEventListener('resize', syncAdminNavOrientation);
      adminNav.addEventListener('keydown', (e) => {
        const tabs = [...adminNav.querySelectorAll('[role="tab"]')];
        const current = tabs.indexOf(document.activeElement);
        if (current < 0) return;
        let next = current;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (current + 1) % tabs.length;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (current - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = tabs.length - 1;
        else return;
        e.preventDefault();
        tabs[next].focus();
        tabs[next].click();
      });
      adminNav.addEventListener('wheel', (e) => {
        if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
        if (adminNav.scrollWidth <= adminNav.clientWidth + 2) return;
        const before = adminNav.scrollLeft;
        adminNav.scrollLeft += e.deltaY;
        if (adminNav.scrollLeft !== before) e.preventDefault();
      }, { passive: false });
    }

    const adminShell = document.querySelector('.admin-shell');
    const navToggle = document.getElementById('adminNavToggle');
    const applyNavCollapsed = (collapsed, persist = true) => {
      if (!adminShell) return;
      adminShell.classList.toggle('is-nav-collapsed', collapsed);
      if (navToggle) {
        navToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        const label = navToggle.querySelector('.admin-nav-toggle__text');
        if (label) label.textContent = collapsed ? 'Expandir menu' : 'Recolher menu';
      }
      if (persist) {
        try { localStorage.setItem('koura-admin-nav-collapsed', collapsed ? '1' : '0'); } catch { /* ignore */ }
      }
    };
    try {
      applyNavCollapsed(localStorage.getItem('koura-admin-nav-collapsed') === '1', false);
    } catch { /* ignore */ }
    const fitAdminTopbar = () => {
      const tb = document.querySelector('.admin-topbar');
      if (tb) document.documentElement.style.setProperty('--admin-topbar-h', tb.getBoundingClientRect().height + 'px');
    };
    fitAdminTopbar();
    addEventListener('resize', fitAdminTopbar);
    if (navToggle) navToggle.addEventListener('click', () => {
      applyNavCollapsed(!(adminShell && adminShell.classList.contains('is-nav-collapsed')));
    });

    if (adminRefreshAllBtn) adminRefreshAllBtn.addEventListener('click', async () => {
      adminRefreshAllBtn.disabled = true;
      try {
        await loadOrders();
        if (canCap('customers:read')) await loadClients();
        if (canCap('catalog:read')) await loadCatalogAdmin();
        if (canCap('news:read')) await loadNewsAdmin();
        if (canCap('*')) await loadSiteSettings();
        if (canCap('finance:read')) await loadExpenses();
        checkHealth();
        showAlert('Dados atualizados.', 'success');
      } finally {
        adminRefreshAllBtn.disabled = false;
      }
    });

    const newNews = document.getElementById('newNewsItem');
    if (newNews) newNews.addEventListener('click', () => openNewsDialog(null));
    const seedShowcaseBtn = document.getElementById('seedShowcaseBtn');
    if (seedShowcaseBtn) seedShowcaseBtn.addEventListener('click', async () => {
      const seedItems = [
        { id: 'site-institucional', type: 'news', title: 'Criação de site institucional', description: 'Site profissional responsivo para empresas, com páginas essenciais e botão de WhatsApp.', image: 'assets/img/novidades/Koura-site-institucional-desktop.webp', badge: 'Site Institucional', ctaType: 'whatsapp', ctaLabel: 'Pedir orçamento', ctaUrl: 'Olá! Quero um orçamento de site institucional para minha empresa.', showcase: true, active: true, order: 1 },
        { id: 'loja-virtual', type: 'news', title: 'Criação de loja virtual e catálogo online', description: 'Loja virtual ou catálogo online com carrinho e pedidos pelo WhatsApp.', image: 'assets/img/novidades/Koura-loja-virtual-catalogo.webp', badge: 'Loja Virtual', ctaType: 'whatsapp', ctaLabel: 'Pedir orçamento', ctaUrl: 'Olá! Quero criar uma loja virtual/catálogo online para meu negócio.', showcase: true, active: true, order: 2 },
        { id: 'landing-page', type: 'news', title: 'Criação de landing page de alta conversão', description: 'Página única e rápida para divulgar produto, serviço ou campanha.', image: 'assets/img/novidades/Koura-landing-page-campanha.webp', badge: 'Landing Page', ctaType: 'whatsapp', ctaLabel: 'Pedir orçamento', ctaUrl: 'Olá! Preciso de uma landing page para divulgar meu produto/serviço.', showcase: true, active: true, order: 3 },
      ];
      seedShowcaseBtn.disabled = true;
      try {
        for (const payload of seedItems) await api('/api/news', { method: 'POST', body: JSON.stringify(payload) });
        showAlert('Publicidade Criação Digital Web adicionada às publicações.', 'success');
        await loadNewsAdmin();
      } catch (err) {
        showAlert(err.message, 'error');
      } finally {
        seedShowcaseBtn.disabled = false;
      }
    });
    const seedCarroChefeBtn = document.getElementById('seedCarroChefeBtn');
    if (seedCarroChefeBtn) seedCarroChefeBtn.addEventListener('click', async () => {
      const exists = (newsData.items || []).some((i) => i.id === 'carro-chefe-a3' || String(i.title || '').trim().toLowerCase() === 'impressão a laser tamanho a3');
      if (exists) {
        showAlert('O carro-chefe Impressão A3 já está cadastrado. Use “Editar” para alterar.', 'success');
        return;
      }
      const payload = {
        id: 'carro-chefe-a3', type: 'promo', title: 'Impressão a laser tamanho A3',
        description: 'Impressão A3 em preto e branco ou colorida, com envio de arquivo pelo WhatsApp.',
        image: 'assets/img/services/laser-a3.webp', badge: 'Carro-Chefe',
        ctaType: 'whatsapp', ctaLabel: 'Falar no WhatsApp',
        ctaUrl: 'Olá! Quero um orçamento de impressão com a Kōura Impressões.',
        showcase: false, active: true, order: 0,
      };
      seedCarroChefeBtn.disabled = true;
      try {
        await api('/api/news', { method: 'POST', body: JSON.stringify(payload) });
        showAlert('Carro-chefe Impressão A3 adicionado às publicações.', 'success');
        await loadNewsAdmin();
      } catch (err) {
        showAlert(err.message, 'error');
      } finally {
        seedCarroChefeBtn.disabled = false;
      }
    });
    const refreshNews = document.getElementById('refreshNewsBtn');
    if (refreshNews) refreshNews.addEventListener('click', () => loadNewsAdmin());
    const clearNewsBanner = document.getElementById('clearNewsBanner');
    if (clearNewsBanner) clearNewsBanner.addEventListener('click', () => {
      if (!window.confirm('Remover o banner principal de /novidades?')) return;
      api('/api/news?banner=1', { method: 'DELETE' })
        .then(() => { showAlert('Banner removido.', 'success'); loadNewsAdmin(); })
        .catch((err) => showAlert(err.message, 'error'));
    });

    $$('#newsFilters [data-news-filter]').forEach((b) => {
      b.addEventListener('click', () => {
        newsFilter = b.getAttribute('data-news-filter') || 'all';
        $$('#newsFilters [data-news-filter]').forEach((x) => x.classList.toggle('is-active', x === b));
        renderNewsAdmin();
      });
    });

    const newsBannerForm = document.getElementById('newsBannerForm');
    if (newsBannerForm) {
      const syncBanner = () => syncNewsCta(newsBannerForm, document.getElementById('newsBannerCtaHint'), document.getElementById('newsBannerCtaLabel'));
      newsBannerForm.ctaType.addEventListener('change', syncBanner);
      syncBanner();
      const bannerPreview = document.getElementById('bannerImagePreview');
      const bannerStatus = document.getElementById('bannerImageStatus');
      const syncBannerPreview = () => {
        if (!bannerPreview) return;
        const src = newsBannerForm.image.value.trim();
        if (!src) { bannerPreview.hidden = true; bannerPreview.removeAttribute('src'); return; }
        bannerPreview.hidden = false;
        bannerPreview.src = src;
        bannerPreview.onerror = () => { bannerPreview.hidden = true; };
      };
      newsBannerForm.image.addEventListener('input', syncBannerPreview);
      syncBannerPreview();
      const bannerFile = document.getElementById('bannerImageFile');
      if (bannerFile) bannerFile.addEventListener('change', async () => {
        const file = bannerFile.files && bannerFile.files[0];
        if (!file) return;
        bannerFile.disabled = true;
        try {
          const url = await uploadImageFile(file, bannerStatus);
          newsBannerForm.image.value = url;
          syncBannerPreview();
          showAlert('Imagem enviada. Clique em Salvar banner para publicar.', 'success');
        } catch (err) {
          if (bannerStatus) bannerStatus.textContent = err.message;
        } finally {
          bannerFile.disabled = false;
          bannerFile.value = '';
        }
      });
    }
    if (newsBannerForm) newsBannerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = newsBannerForm.elements;
      try {
        await api('/api/news', {
          method: 'POST',
          body: JSON.stringify({
            banner: {
              badge: f.badge.value.trim(),
              title: f.title.value.trim(),
              subtitle: f.subtitle.value.trim(),
              image: f.image.value.trim(),
              ctaType: f.ctaType.value,
              ctaLabel: f.ctaLabel.value.trim(),
              ctaUrl: f.ctaUrl.value.trim(),
              active: f.active.checked,
            },
          }),
        });
        showAlert('Banner salvo. A página /novidades reflete após atualizar.', 'success');
        await loadNewsAdmin();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    $$('#catalogFilters [data-catalog-filter]').forEach((b) => {
      b.addEventListener('click', () => {
        catalogFilter = b.getAttribute('data-catalog-filter') || 'all';
        catalogLimit = 60;
        $$('#catalogFilters [data-catalog-filter]').forEach((x) => x.classList.toggle('is-active', x === b));
        renderCatalogAdmin();
      });
    });

    const catalogSearch = document.getElementById('catalogSearch');
    if (catalogSearch) catalogSearch.addEventListener('input', () => {
      catalogQuery = catalogSearch.value;
      catalogLimit = 60;
      renderCatalogAdmin();
    });
    const catalogCategoryFilters = document.getElementById('catalogCategoryFilters');
    if (catalogCategoryFilters) catalogCategoryFilters.addEventListener('click', (event) => {
      const button = event.target.closest('[data-catalog-category]');
      if (!button) return;
      catalogCategory = button.getAttribute('data-catalog-category') || 'all';
      catalogLimit = 60;
      renderCatalogAdmin();
    });
    const catalogMore = document.getElementById('catalogMore');
    if (catalogMore) catalogMore.addEventListener('click', () => {
      catalogLimit += 60;
      renderCatalogAdmin();
    });

    const newCatalog = document.getElementById('newCatalogItem');
    if (newCatalog) newCatalog.addEventListener('click', () => openCatalogDialog(null));
    const importMl = document.getElementById('importMlBtn');
    if (importMl) importMl.addEventListener('click', () => openMlImport('produtos'));
    const importMlLibrary = document.getElementById('importMlLibraryBtn');
    if (importMlLibrary) importMlLibrary.addEventListener('click', () => openMlImport('livros'));
    const mlImportForm = document.getElementById('mlImportForm');
    if (mlImportForm) mlImportForm.addEventListener('submit', submitMlImport);
    const mlImportCancel = document.getElementById('mlImportCancel');
    if (mlImportCancel) mlImportCancel.addEventListener('click', () => {
      const dialog = document.getElementById('mlImportDialog');
      if (dialog && typeof dialog.close === 'function' && dialog.open) dialog.close();
      else if (dialog) dialog.removeAttribute('open');
    });
    document.querySelectorAll('.js-close-ml-import').forEach((btn) => btn.addEventListener('click', () => {
      const dialog = document.getElementById('mlImportDialog');
      if (dialog && typeof dialog.close === 'function' && dialog.open) dialog.close();
      else if (dialog) dialog.removeAttribute('open');
    }));
    // ======== CONFIGURAÇÕES DO SITE ========
    const siteSettingsForm = document.getElementById('siteSettingsForm');
    const siteSettingsStatus = document.getElementById('siteSettingsStatus');
    const librarySettingsForm = document.getElementById('librarySettingsForm');
    const libraryEnabledInput = document.getElementById('libraryEnabledInput');
    const librarySettingsStatus = document.getElementById('librarySettingsStatus');
    const newsTextsForm = document.getElementById('newsTextsForm');
    const newsTextsStatus = document.getElementById('newsTextsStatus');
    const newsShowFallbackInput = document.getElementById('newsShowFallbackInput');
    const NEWS_TEXT_KEYS = [
      'newsPubEyebrow', 'newsPubTitle', 'newsPubDescription',
      'newsFeedEyebrow', 'newsFeedTitle', 'newsFeedDescription', 'newsCatalogLabel',
      'newsGroupPromoTitle', 'newsGroupPromoDesc',
      'newsGroupNewsTitle', 'newsGroupNewsDesc',
      'newsGroupAdTitle', 'newsGroupAdDesc',
    ];

    function setSiteSettingsStatus(msg, err) {
      if (!siteSettingsStatus) return;
      siteSettingsStatus.textContent = msg || '';
      siteSettingsStatus.style.color = err ? '#b42318' : '';
    }
    function setLibrarySettingsStatus(msg, err) {
      if (!librarySettingsStatus) return;
      librarySettingsStatus.textContent = msg || '';
      librarySettingsStatus.style.color = err ? '#b42318' : '';
    }

    async function loadSiteSettings() {
      try {
        const res = await fetch('/api/settings', { cache: 'no-store', credentials: 'same-origin' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Falha ao carregar.');
        const st = data.settings || {};
        if (siteSettingsForm) {
          ['brand','whatsapp','whatsappDisplay','email','address','hours','instagram','pixKey','defaultMessage','footerNote'].forEach((k) => {
            const el = siteSettingsForm.elements.namedItem(k);
            const fallback = (window.SITE_CONFIG && typeof window.SITE_CONFIG[k] === 'string') ? window.SITE_CONFIG[k] : '';
            if (el) el.value = (typeof st[k] === 'string' ? st[k] : fallback);
          });
        }
        if (newsTextsForm) {
          NEWS_TEXT_KEYS.forEach((k) => {
            const el = newsTextsForm.elements.namedItem(k);
            const fallback = (window.SITE_CONFIG && typeof window.SITE_CONFIG[k] === 'string') ? window.SITE_CONFIG[k] : '';
            if (el) el.value = (typeof st[k] === 'string' ? st[k] : fallback);
          });
          if (newsShowFallbackInput) {
            newsShowFallbackInput.checked = st.newsShowFallback !== false;
          }
        }
        if (libraryEnabledInput) libraryEnabledInput.checked = st.livrariaEnabled === true;
        setSiteSettingsStatus('Configurações carregadas.');
        setLibrarySettingsStatus('');
      } catch (err) {
        setSiteSettingsStatus('Não foi possível carregar: ' + err.message, true);
      }
    }

    window.__kouraLoadSiteSettings = loadSiteSettings;

    if (siteSettingsForm) siteSettingsForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = siteSettingsForm.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      setSiteSettingsStatus('Salvando…');
      try {
        const fd = new FormData(siteSettingsForm);
        const body = {};
        ['brand','whatsapp','whatsappDisplay','email','address','hours','instagram','pixKey','defaultMessage','footerNote'].forEach((k) => { body[k] = String(fd.get(k) || '').trim(); });
        const res = await fetch('/api/settings', { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Falha ao salvar.');
        setSiteSettingsStatus('Configurações salvas. O site público já vai usar esses dados.');
      } catch (err) {
        setSiteSettingsStatus('Erro: ' + err.message, true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    if (newsTextsForm) newsTextsForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = newsTextsForm.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      if (newsTextsStatus) { newsTextsStatus.textContent = 'Salvando…'; newsTextsStatus.style.color = ''; }
      try {
        const fd = new FormData(newsTextsForm);
        const body = { newsShowFallback: Boolean(newsShowFallbackInput && newsShowFallbackInput.checked) };
        NEWS_TEXT_KEYS.forEach((k) => { body[k] = String(fd.get(k) || '').trim(); });
        const res = await fetch('/api/settings', { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Falha ao salvar.');
        if (newsTextsStatus) newsTextsStatus.textContent = 'Textos salvos. Atualize /novidades para ver.';
      } catch (err) {
        if (newsTextsStatus) { newsTextsStatus.textContent = 'Erro: ' + err.message; newsTextsStatus.style.color = '#b42318'; }
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    if (librarySettingsForm) librarySettingsForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = librarySettingsForm.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      setLibrarySettingsStatus('Salvando…');
      try {
        const res = await fetch('/api/settings', { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ livrariaEnabled: Boolean(libraryEnabledInput && libraryEnabledInput.checked) }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Falha ao salvar.');
        setLibrarySettingsStatus(data.settings && data.settings.livrariaEnabled ? 'Livraria ativada no site.' : 'Livraria ocultada do site.');
      } catch (err) {
        setLibrarySettingsStatus('Erro: ' + err.message, true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    const refreshCatalog = document.getElementById('refreshCatalogBtn');
    if (refreshCatalog) refreshCatalog.addEventListener('click', () => { loadCatalogAdmin(); loadMercadoLivreStatus(); });
    const mlConnectBtn = document.getElementById('mlConnectBtn');
    if (mlConnectBtn) mlConnectBtn.addEventListener('click', connectMercadoLivre);
    const mlDisconnectBtn = document.getElementById('mlDisconnectBtn');
    if (mlDisconnectBtn) mlDisconnectBtn.addEventListener('click', disconnectMercadoLivre);
    const mlRefreshBtn = document.getElementById('mlRefreshBtn');
    if (mlRefreshBtn) mlRefreshBtn.addEventListener('click', refreshMercadoLivre);
    const newAffiliateBtn = document.getElementById('newAffiliateBtn');
    if (newAffiliateBtn) newAffiliateBtn.addEventListener('click', () => openAffiliateDialog(null));
    const refreshAffiliatesBtn = document.getElementById('refreshAffiliatesBtn');
    if (refreshAffiliatesBtn) refreshAffiliatesBtn.addEventListener('click', loadAffiliatesAdmin);
    document.querySelectorAll('.js-close-affiliate').forEach((btn) => btn.addEventListener('click', closeAffiliateDialog));
    const affiliateForm = document.getElementById('affiliateForm');
    if (affiliateForm) affiliateForm.addEventListener('submit', submitAffiliate);
    const affiliateMlLookupBtn = document.getElementById('affiliateMlLookupBtn');
    if (affiliateMlLookupBtn) affiliateMlLookupBtn.addEventListener('click', async () => {
      const form = document.getElementById('affiliateForm');
      const input = document.getElementById('affiliateMlLookup');
      const status = document.getElementById('affiliateMlLookupStatus');
      const query = input ? input.value.trim() : '';
      if (!form || !query) {
        if (status) status.textContent = 'Informe um MLB... ou o link do produto.';
        return;
      }
      affiliateMlLookupBtn.disabled = true;
      if (status) status.textContent = 'Consultando o Mercado Livre…';
      try {
        const data = await api('/api/affiliates?action=ml-preview', {
          method: 'POST',
          body: JSON.stringify({ query }),
        });
        if (data.title && (!form.title.value.trim() || window.confirm('Substituir o título atual pelo título do anúncio?'))) {
          form.title.value = data.title;
        }
        if (Array.isArray(data.images) && data.images.length) {
          const current = form.imagesText.value.split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
          const merged = [...new Set([...data.images, ...current])].slice(0, 6);
          form.imagesText.value = merged.join('\n');
        }
        if (data.price != null && form.priceNote && !form.priceNote.value.trim()) {
          form.priceNote.value = Number(data.price).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
        }
        if (status) status.textContent = `Dados carregados${data.title ? ': ' + data.title : ''}. O link de afiliado não foi alterado.`;
      } catch (err) {
        if (status) status.textContent = err.message;
      } finally {
        affiliateMlLookupBtn.disabled = false;
      }
    });
    const affiliateImageFile = document.getElementById('affiliateImageFile');
    if (affiliateImageFile) affiliateImageFile.addEventListener('change', async () => {
      const file = affiliateImageFile.files && affiliateImageFile.files[0];
      const status = document.getElementById('affiliateImageStatus');
      const form = document.getElementById('affiliateForm');
      if (!file || !form) return;
      affiliateImageFile.disabled = true;
      try {
        const url = await uploadImageFile(file, status);
        const current = form.imagesText.value.split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
        if (!current.includes(url)) current.push(url);
        form.imagesText.value = current.slice(0, 6).join('\n');
        if (status) status.textContent = 'Foto enviada. Clique em Salvar indicação.';
      } catch (err) {
        if (status) status.textContent = err.message;
      } finally {
        affiliateImageFile.disabled = false;
        affiliateImageFile.value = '';
      }
    });

    /* ---------- Livraria: ativação e resumo ---------- */
    const libraryEnabled = document.getElementById('libraryEnabled');
    const libraryStatus = document.getElementById('libraryStatus');
    const libraryStats = document.getElementById('libraryStats');
    const libraryBookList = document.getElementById('libraryBookList');
    const librarySearch = document.getElementById('librarySearch');
    const libraryCategoryFilters = document.getElementById('libraryCategoryFilters');
    const libraryMore = document.getElementById('libraryMore');
    const navBadgeLibrary = document.getElementById('navBadgeLibrary');
    const libraryCategoryAdmin = document.getElementById('libraryCategoryAdmin');
    let libraryCategory = 'all';
    let libraryLimit = 60;
    let librarySettings = {
      livrariaEnabled: false,
      livrariaHiddenCategories: [],
      livrariaFeaturedCategories: [],
    };
    let librarySettingsSaving = false;
    const libraryCategoryName = (id) => {
      const found = (window.LIVRARIA_CATEGORIES || []).find((category) => category.id === id);
      return found ? found.name : (id || 'Livraria');
    };
    const renderLibraryCategoryFilters = (allBooks) => {
      if (!libraryCategoryFilters) return;
      const counts = new Map();
      allBooks.forEach((book) => counts.set(book.bookCategory, (counts.get(book.bookCategory) || 0) + 1));
      const hidden = new Set(librarySettings.livrariaHiddenCategories || []);
      const options = [{ id: 'all', name: 'Todos', count: allBooks.length }].concat(
        (window.LIVRARIA_CATEGORIES || [])
          .map((category) => ({
            id: category.id,
            name: category.name + (hidden.has(category.id) ? ' · oculta' : ''),
            count: counts.get(category.id) || 0,
          }))
          .filter((category) => category.count > 0)
      );
      libraryCategoryFilters.innerHTML = options.map((category) => `<button type="button" class="admin-scope${libraryCategory === category.id ? ' is-active' : ''}" data-library-category="${escapeHtml(category.id)}">${escapeHtml(category.name)} <span>${category.count}</span></button>`).join('');
    };
    const renderLibraryCategoryAdmin = () => {
      if (!libraryCategoryAdmin) return;
      const books = mergedCatalog().filter((item) => item.book === true);
      const counts = new Map();
      books.forEach((book) => counts.set(book.bookCategory, (counts.get(book.bookCategory) || 0) + 1));
      const hidden = new Set(librarySettings.livrariaHiddenCategories || []);
      const featured = new Set(librarySettings.livrariaFeaturedCategories || []);
      const categories = (window.LIVRARIA_CATEGORIES || []).slice().sort((a, b) => {
        const fa = featured.has(a.id) ? 0 : 1;
        const fb = featured.has(b.id) ? 0 : 1;
        return fa - fb || a.name.localeCompare(b.name, 'pt-BR');
      });
      const disabled = librarySettingsSaving ? ' disabled' : '';
      libraryCategoryAdmin.innerHTML = categories.map((category) => {
        const count = counts.get(category.id) || 0;
        const isHidden = hidden.has(category.id);
        const isFeatured = featured.has(category.id);
        return `<div class="library-category-admin__row${isHidden ? ' is-hidden' : ''}">
          <div class="library-category-admin__info">
            <strong>${escapeHtml(category.name)}</strong>
            <small>${count} ${count === 1 ? 'livro' : 'livros'}${isHidden ? ' · oculta na loja' : ''}${isFeatured ? ' · em destaque' : ''}</small>
          </div>
          <div class="library-category-admin__actions">
            <button type="button" class="btn btn--ghost btn--xs${isFeatured ? ' is-on' : ''}" data-library-feature="${escapeHtml(category.id)}" aria-pressed="${isFeatured}"${disabled}>${isFeatured ? '★ Em destaque' : '☆ Destacar'}</button>
            <button type="button" class="btn btn--ghost btn--xs${isHidden ? ' is-on' : ''}" data-library-hide="${escapeHtml(category.id)}" aria-pressed="${isHidden}"${disabled}>${isHidden ? 'Mostrar' : 'Ocultar'}</button>
          </div>
        </div>`;
      }).join('');
    };
    const renderLibraryBooks = () => {
      if (!libraryBookList) return;
      const term = String(librarySearch && librarySearch.value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      const allBooks = mergedCatalog().filter((item) => item.book === true);
      renderLibraryCategoryFilters(allBooks);
      const books = allBooks
        .filter((book) => libraryCategory === 'all' || book.bookCategory === libraryCategory)
        .filter((book) => {
          if (!term) return true;
          const hay = `${book.name} ${book.author || ''} ${book.sku || ''} ${libraryCategoryName(book.bookCategory)}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          return hay.includes(term);
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      if (!books.length) {
        libraryBookList.innerHTML = '<p class="account-muted">Nenhum livro encontrado.</p>';
        if (libraryMore) libraryMore.hidden = true;
        return;
      }
      const visible = books.slice(0, libraryLimit);
      libraryBookList.innerHTML = visible.map((book) => {
        const price = book.price == null ? 'Sob consulta' : fmtMoney(book.price);
        const condition = book.condition === 'novo' ? 'Novo' : book.condition === 'usado' ? 'Usado' : 'A confirmar';
        return `
          <article class="library-admin__row">
            <img src="${escapeHtml(book.image || '')}" data-fallback="${escapeHtml(book.imageFallback || book.image || '')}" alt="" width="52" height="74" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src=this.dataset.fallback;" />
            <div class="library-admin__info">
              <strong>${escapeHtml(book.name)}</strong>
              <span>${escapeHtml(book.author || '')} · ${escapeHtml(libraryCategoryName(book.bookCategory))}</span>
              <small>${escapeHtml(book.sku || '')} ${book.stock ? `· ${book.stock} em estoque` : '· sem estoque'}</small>
            </div>
            <span class="library-admin__price">${price}</span>
            <span class="library-admin__condition">${condition}</span>
            <button type="button" class="btn btn--ghost btn--xs js-library-edit" data-id="${escapeHtml(book.id)}">Editar</button>
          </article>`;
      }).join('') + (books.length > visible.length ? `<p class="account-muted">Mostrando ${visible.length} de ${books.length} livros. Use a busca ou categoria para refinar.</p>` : '');
      if (libraryMore) libraryMore.hidden = books.length <= visible.length;
    };
    const renderLibraryStats = () => {
      const books = mergedCatalog().filter((item) => item.book === true);
      if (navBadgeLibrary) navBadgeLibrary.textContent = String(books.length);
      if (!libraryStats) return;
      const priced = books.filter((book) => book.price != null).length;
      const stock = books.reduce((total, book) => total + Number(book.stock || 0), 0);
      const categories = new Set(books.map((book) => book.bookCategory).filter(Boolean)).size;
      libraryStats.innerHTML = `
        <div class="admin-stat"><strong>${books.length}</strong><span>Livros cadastrados</span></div>
        <div class="admin-stat"><strong>${priced}</strong><span>Com preço definido</span></div>
        <div class="admin-stat"><strong>${stock}</strong><span>Exemplares em estoque</span></div>
        <div class="admin-stat"><strong>${categories}</strong><span>Categorias</span></div>`;
    };
    const loadLibraryAdmin = async () => {
      renderLibraryStats();
      renderLibraryBooks();
      renderLibraryCategoryAdmin();
      try {
        const res = await fetch('/api/settings', { cache: 'no-store', credentials: 'same-origin' });
        if (!res.ok) return;
        const data = await res.json();
        const settings = data.settings || {};
        librarySettings = {
          livrariaEnabled: settings.livrariaEnabled === true,
          livrariaHiddenCategories: Array.isArray(settings.livrariaHiddenCategories) ? settings.livrariaHiddenCategories : [],
          livrariaFeaturedCategories: Array.isArray(settings.livrariaFeaturedCategories) ? settings.livrariaFeaturedCategories : [],
        };
        if (libraryEnabled) libraryEnabled.checked = librarySettings.livrariaEnabled;
        renderLibraryCategoryAdmin();
        renderLibraryBooks();
        if (libraryStatus && !libraryStatus.textContent) {
          libraryStatus.textContent = libraryEnabled && libraryEnabled.checked
            ? 'Página /livraria ativa.'
            : 'Página /livraria desativada. O endereço redireciona para a home.';
        }
      } catch (err) {
        if (libraryStatus) libraryStatus.textContent = 'Não foi possível carregar a configuração.';
      }
    };
    const librarySave = document.getElementById('librarySave');
    if (librarySave) librarySave.addEventListener('click', async () => {
      librarySave.disabled = true;
      if (libraryStatus) libraryStatus.textContent = 'Salvando…';
      try {
        const res = await fetch('/api/settings', {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ livrariaEnabled: Boolean(libraryEnabled && libraryEnabled.checked) }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Falha ao salvar.');
        if (data.settings) {
          librarySettings = {
            livrariaEnabled: data.settings.livrariaEnabled === true,
            livrariaHiddenCategories: Array.isArray(data.settings.livrariaHiddenCategories) ? data.settings.livrariaHiddenCategories : [],
            livrariaFeaturedCategories: Array.isArray(data.settings.livrariaFeaturedCategories) ? data.settings.livrariaFeaturedCategories : [],
          };
          renderLibraryCategoryAdmin();
        }
        if (libraryStatus) {
          libraryStatus.textContent = data.settings && data.settings.livrariaEnabled
            ? 'Página /livraria ativada e publicada na loja.'
            : 'Página /livraria desativada. O endereço redireciona para a home.';
        }
        renderLibraryStats();
      } catch (err) {
        if (libraryStatus) libraryStatus.textContent = err.message;
      } finally {
        librarySave.disabled = false;
      }
    });
    const refreshLibrary = document.getElementById('refreshLibraryBtn');
    if (refreshLibrary) refreshLibrary.addEventListener('click', loadLibraryAdmin);
    const libraryTab = document.getElementById('tabBtnLibrary');
    if (libraryTab) libraryTab.addEventListener('click', loadLibraryAdmin);
    if (librarySearch) librarySearch.addEventListener('input', () => {
      libraryLimit = 60;
      renderLibraryBooks();
    });
    if (libraryCategoryFilters) libraryCategoryFilters.addEventListener('click', (event) => {
      const button = event.target.closest('[data-library-category]');
      if (!button) return;
      libraryCategory = button.getAttribute('data-library-category') || 'all';
      libraryLimit = 60;
      renderLibraryBooks();
    });
    if (libraryCategoryAdmin) libraryCategoryAdmin.addEventListener('click', async (event) => {
      if (librarySettingsSaving) return;
      const featureButton = event.target.closest('[data-library-feature]');
      const hideButton = event.target.closest('[data-library-hide]');
      if (!featureButton && !hideButton) return;
      const id = (featureButton || hideButton).getAttribute(featureButton ? 'data-library-feature' : 'data-library-hide');
      const previousHidden = [...(librarySettings.livrariaHiddenCategories || [])];
      const previousFeatured = [...(librarySettings.livrariaFeaturedCategories || [])];
      const hidden = new Set(previousHidden);
      const featured = new Set(previousFeatured);
      if (featureButton) {
        if (featured.has(id)) featured.delete(id);
        else featured.add(id);
      } else if (hidden.has(id)) {
        hidden.delete(id);
      } else {
        hidden.add(id);
      }
      // Atualiza a interface imediatamente e bloqueia novos cliques até o servidor responder.
      librarySettings = {
        ...librarySettings,
        livrariaHiddenCategories: [...hidden],
        livrariaFeaturedCategories: [...featured],
      };
      librarySettingsSaving = true;
      renderLibraryCategoryAdmin();
      try {
        const res = await fetch('/api/settings', {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            livrariaHiddenCategories: [...hidden],
            livrariaFeaturedCategories: [...featured],
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Falha ao salvar categorias.');
        if (data.settings) {
          librarySettings = {
            livrariaEnabled: data.settings.livrariaEnabled === true,
            livrariaHiddenCategories: Array.isArray(data.settings.livrariaHiddenCategories) ? data.settings.livrariaHiddenCategories : [],
            livrariaFeaturedCategories: Array.isArray(data.settings.livrariaFeaturedCategories) ? data.settings.livrariaFeaturedCategories : [],
          };
        }
        renderLibraryBooks();
        showAlert('Categorias da livraria atualizadas.', 'success');
      } catch (err) {
        librarySettings = {
          ...librarySettings,
          livrariaHiddenCategories: previousHidden,
          livrariaFeaturedCategories: previousFeatured,
        };
        showAlert(err.message, 'error');
      } finally {
        librarySettingsSaving = false;
        renderLibraryCategoryAdmin();
      }
    });
    if (libraryMore) libraryMore.addEventListener('click', () => {
      libraryLimit += 60;
      renderLibraryBooks();
    });
    if (libraryBookList) libraryBookList.addEventListener('click', (event) => {
      const button = event.target.closest('.js-library-edit');
      if (!button) return;
      const id = button.getAttribute('data-id');
      const item = mergedCatalog().find((book) => book.id === id);
      if (item) openCatalogDialog(item);
    });
    window.addEventListener('koura-library-refresh', () => {
      renderLibraryStats();
      renderLibraryBooks();
    });
    loadLibraryAdmin();

    $$('#orderScopes .admin-scope').forEach((b) => {
      b.addEventListener('click', () => {
        orderScope = b.getAttribute('data-scope') || 'active';
        $$('#orderScopes .admin-scope').forEach((x) => x.classList.toggle('is-active', x === b));
        applyFilters();
      });
    });

    const contactsSearch = $('#contactsSearch');
    if (contactsSearch) contactsSearch.addEventListener('input', renderContacts);
    const clientsFilter = $('#clientsFilter');
    if (clientsFilter) clientsFilter.addEventListener('change', renderContacts);
    const refreshContacts = $('#refreshContactsBtn');
    if (refreshContacts) refreshContacts.addEventListener('click', async () => { await loadOrders(); await loadClients(); showAlert('Clientes e pedidos atualizados.', 'success'); });
    const newClientBtn = $('#newClientBtn');
    if (newClientBtn) newClientBtn.addEventListener('click', () => openClientForm({ mode: 'create' }));
    $$('.js-close-client-form').forEach((btn) => btn.addEventListener('click', closeClientForm));
    const clientForm = document.getElementById('clientForm');
    if (clientForm) clientForm.addEventListener('submit', submitClientForm);
    const newSupplierBtn = $('#newSupplierBtn');
    if (newSupplierBtn) newSupplierBtn.addEventListener('click', () => openSupplierDialog(''));
    const refreshSuppliersBtn = $('#refreshSuppliersBtn');
    if (refreshSuppliersBtn) refreshSuppliersBtn.addEventListener('click', () => loadSuppliers(true));
    const suppliersSearch = $('#suppliersSearch');
    if (suppliersSearch) suppliersSearch.addEventListener('input', renderSuppliers);
    $$('.js-close-supplier').forEach((btn) => btn.addEventListener('click', closeSupplierDialog));
    const supplierForm = document.getElementById('supplierForm');
    if (supplierForm) supplierForm.addEventListener('submit', submitSupplierForm);
    const exportClients = $('#exportClientsBtn');
    if (exportClients) exportClients.addEventListener('click', exportClientsCsv);

    const refreshDashboard = $('#refreshDashboardBtn');
    if (refreshDashboard) refreshDashboard.addEventListener('click', async () => {
      await loadOrders();
      await loadClients();
      showAlert('Painel atualizado.', 'success');
    });

    const bulkBtn = document.getElementById('bulkChargeBtn');
    if (bulkBtn) bulkBtn.addEventListener('click', openBulkCharge);

    const legacyBtn = document.getElementById('legacyImportBtn');
    if (legacyBtn) legacyBtn.addEventListener('click', async () => {
      const input = document.getElementById('legacyCsv');
      const file = input && input.files && input.files[0];
      if (!file) return showAlert('Escolha um arquivo CSV.', 'error');
      legacyBtn.disabled = true;
      try { await importLegacyCsv(file); } catch (err) { showAlert(err.message, 'error'); }
      finally { legacyBtn.disabled = false; input.value = ''; }
    });

    const fm = document.getElementById('financeMonth');
    const expenseDate = document.getElementById('expenseDate');
    if (expenseDate && !expenseDate.value) expenseDate.value = todayISO();
    if (fm) {
      fm.value = financeMonth;
      fm.addEventListener('change', () => {
        financeMonth = fm.value || '';
        renderFinance();
        renderExpenses();
      });
    }
    const clearFinanceMonth = document.getElementById('clearFinanceMonth');
    if (clearFinanceMonth) clearFinanceMonth.addEventListener('click', () => {
      financeMonth = '';
      expenseSearch = '';
      expenseCategoryFilter = 'all';
      if (fm) fm.value = '';
      const search = document.getElementById('expenseSearch');
      if (search) search.value = '';
      const category = document.getElementById('expenseFilterCategory');
      if (category) category.value = 'all';
      renderFinance();
      renderExpenses();
    });
    const exportBtn = document.getElementById('exportCsvBtn');
    if (exportBtn) exportBtn.addEventListener('click', exportCsv);
    const exportAllBtn = document.getElementById('exportAllBtn');
    if (exportAllBtn) exportAllBtn.addEventListener('click', exportAllCsv);
    const expenseForm = document.getElementById('expenseForm');
    if (expenseForm) expenseForm.addEventListener('submit', saveExpense);
    const cancelExpenseEdit = document.getElementById('expenseCancelEdit');
    if (cancelExpenseEdit) cancelExpenseEdit.addEventListener('click', resetExpenseForm);
    const expenseSearchInput = document.getElementById('expenseSearch');
    if (expenseSearchInput) expenseSearchInput.addEventListener('input', () => {
      expenseSearch = expenseSearchInput.value;
      renderExpenses();
    });
    const expenseFilterCategory = document.getElementById('expenseFilterCategory');
    if (expenseFilterCategory) expenseFilterCategory.addEventListener('change', () => {
      expenseCategoryFilter = expenseFilterCategory.value || 'all';
      renderExpenses();
    });
    const refreshExpensesBtn = document.getElementById('refreshExpensesBtn');
    if (refreshExpensesBtn) refreshExpensesBtn.addEventListener('click', () => loadExpenses());
    const expensesList = document.getElementById('expensesList');
    if (expensesList) expensesList.addEventListener('click', (e) => {
      const edit = e.target.closest('.js-expense-edit');
      if (edit) { startEditExpense(edit.getAttribute('data-id')); return; }
      const del = e.target.closest('.js-expense-del');
      if (del) { deleteExpense(del.getAttribute('data-id')); return; }
    });
    resetExpenseForm();

    const toggleManual = document.getElementById('toggleManualOrder');
    const manualForm = document.getElementById('manualOrderForm');
    if (toggleManual && manualForm) {
      toggleManual.addEventListener('click', () => {
        manualForm.hidden = !manualForm.hidden;
        if (!manualForm.hidden) {
          const d = document.getElementById('expenseDate');
          if (d && !d.value) d.value = todayISO();
          manualForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    }
    const cancelManual = document.getElementById('cancelManualOrder');
    if (cancelManual && manualForm) cancelManual.addEventListener('click', () => { manualForm.hidden = true; });
    if (manualForm) manualForm.addEventListener('submit', submitManualOrder);
    const moPaymentMode = document.getElementById('moPaymentMode');
    if (moPaymentMode) {
      moPaymentMode.addEventListener('change', () => {
        const wrap = document.getElementById('moAutoChargeWrap');
        if (wrap) wrap.hidden = moPaymentMode.value === 'store' || !canCap('finance:write');
      });
    }

    const moPaymentSelect = document.getElementById('moPayment');
    if (moPaymentSelect) {
      moPaymentSelect.addEventListener('change', () => {
        const paid = document.getElementById('moPaidAmount');
        const value = document.getElementById('moServiceValue');
        if (!paid) return;
        if (moPaymentSelect.value === 'unpaid') paid.value = '';
        else if (moPaymentSelect.value === 'paid' && value && value.value) paid.value = Number(value.value).toFixed(2);
      });
    }
    const moServiceInput = document.getElementById('moServiceValue');
    if (moServiceInput) {
      moServiceInput.addEventListener('input', () => {
        const paid = document.getElementById('moPaidAmount');
        const payment = document.getElementById('moPayment');
        if (paid && payment && payment.value === 'paid' && moServiceInput.value) paid.value = Number(moServiceInput.value).toFixed(2);
      });
    }

    /* ---------- Calculadora & Preços (aba dedicada) ---------- */
    const pcPriceFields = document.getElementById('pcPriceFields');
    if (pcPriceFields && window.KouraPrintQuote) {
      const pcPriceStatus = document.getElementById('pcPriceStatus');
      const pcFields = ['pcPaper', 'pcColor', 'pcSides', 'pcFinish', 'pcPages', 'pcCopies'];
      const readPcQuote = () => window.KouraPrintQuote.calculate({
        paper: document.getElementById('pcPaper').value,
        color: document.getElementById('pcColor').value,
        sides: document.getElementById('pcSides').value,
        finish: document.getElementById('pcFinish').value,
        pages: document.getElementById('pcPages').value,
        copies: document.getElementById('pcCopies').value,
      });
      const updatePcQuote = () => {
        const q = readPcQuote();
        const total = document.getElementById('pcTotal');
        if (total) total.textContent = window.KouraPrintQuote.money(q.total);
        return q;
      };
      pcFields.forEach((id) => {
        const el = document.getElementById(id);
        if (el) { el.addEventListener('input', updatePcQuote); el.addEventListener('change', updatePcQuote); }
      });

      const pcPriceState = document.getElementById('pcPriceState');
      const setPriceState = (custom) => {
        if (!pcPriceState) return;
        pcPriceState.textContent = custom ? 'Tabela personalizada' : 'Tabela padrão';
        pcPriceState.classList.toggle('is-custom', Boolean(custom));
      };
      const renderPcPriceEditor = () => {
        const prices = window.KouraPrintQuote.PRICES;
        const html = [];

        html.push(`<section class="price-group">
          <h3>1. Papel e impressão</h3>
          <p>Valor por página impressa, em reais.</p>
          <div class="price-table">
            <div class="price-table__head"><span>Papel</span><span>P&amp;B</span><span>Colorido</span></div>`);
        Object.keys(prices.paper).forEach((key) => {
          const paper = prices.paper[key];
          html.push(`<div class="price-row">
            <strong>${paper.label}</strong>
            <label class="price-input"><span>R$</span><input type="number" min="0" step="0.01" id="pp-paper-${key}-bw" value="${paper.bw.toFixed(2)}" aria-label="${paper.label} preto e branco" /></label>
            <label class="price-input"><span>R$</span><input type="number" min="0" step="0.01" id="pp-paper-${key}-color" value="${paper.color.toFixed(2)}" aria-label="${paper.label} colorido" /></label>
          </div>`);
        });
        html.push('</div></section>');

        html.push(`<section class="price-group">
          <h3>2. Frente e verso</h3>
          <p>Multiplicador aplicado ao valor da página. Ex.: <b>1,70</b> = 70% a mais.</p>
          <div class="price-row price-row--single">
            <strong>Fator de frente e verso</strong>
            <label class="price-input"><input type="number" min="1" max="3" step="0.01" id="pp-sides" value="${prices.sides.double.factor.toFixed(2)}" aria-label="Fator de frente e verso" /><span>x</span></label>
          </div>
        </section>`);

        html.push(`<section class="price-group">
          <h3>3. Acabamentos</h3>
          <p>Valor por cópia, exceto plastificação, que é por página.</p>
          <div class="price-table price-table--finish">
            <div class="price-table__head"><span>Acabamento</span><span>Valor</span><span>Cobrança</span></div>`);
        Object.keys(prices.finish).forEach((key) => {
          const finish = prices.finish[key];
          if (key === 'none') {
            html.push(`<div class="price-row"><strong>${finish.label}</strong><span class="price-fixed">Incluído</span><span class="price-unit">—</span></div>`);
            return;
          }
          html.push(`<div class="price-row">
            <strong>${finish.label}</strong>
            <label class="price-input"><span>R$</span><input type="number" min="0" step="0.01" id="pp-finish-${key}" value="${finish.price.toFixed(2)}" aria-label="${finish.label}" /></label>
            <span class="price-unit">${key === 'plastificar' ? 'por página' : 'por cópia'}</span>
          </div>`);
        });
        html.push('</div></section>');

        html.push(`<section class="price-group">
          <h3>4. Descontos por volume</h3>
          <p>Percentual de desconto sobre a impressão a partir da quantidade de páginas.</p>
          <div class="price-table price-table--discount">
            <div class="price-table__head"><span>A partir de</span><span>Desconto</span><span></span></div>`);
        prices.quantity.forEach((tier) => {
          if (tier.min === 1) return;
          html.push(`<div class="price-row">
            <strong>${tier.min} páginas</strong>
            <label class="price-input"><input type="number" min="0" max="100" step="1" id="pp-qty-${tier.min}" value="${Math.round(tier.factor * 100)}" aria-label="Desconto a partir de ${tier.min} páginas" /><span>%</span></label>
            <span class="price-unit">desconto</span>
          </div>`);
        });
        html.push('</div></section>');

        html.push(`<section class="price-group">
          <h3>5. Pedido mínimo</h3>
          <p>Valor mínimo cobrado por um pedido de impressão.</p>
          <div class="price-row price-row--single">
            <strong>Valor mínimo do pedido</strong>
            <label class="price-input"><span>R$</span><input type="number" min="0" step="0.01" id="pp-minimum" value="${prices.minimum.toFixed(2)}" aria-label="Pedido mínimo" /></label>
          </div>
        </section>`);

        pcPriceFields.innerHTML = html.join('');
      };
      const readPcPriceEditor = () => {
        const prices = window.KouraPrintQuote.PRICES;
        const out = { paper: {}, sidesDouble: 1, finish: {}, quantity: {}, minimum: prices.minimum };
        Object.keys(prices.paper).forEach((key) => {
          const bw = document.getElementById('pp-paper-' + key + '-bw');
          const color = document.getElementById('pp-paper-' + key + '-color');
          out.paper[key] = { bw: Number(bw && bw.value), color: Number(color && color.value) };
        });
        const sides = document.getElementById('pp-sides');
        out.sidesDouble = Number(sides && sides.value);
        Object.keys(prices.finish).forEach((key) => {
          const input = document.getElementById('pp-finish-' + key);
          out.finish[key] = Number(input && input.value);
        });
        prices.quantity.forEach((tier) => {
          if (tier.min === 1) return;
          const input = document.getElementById('pp-qty-' + tier.min);
          out.quantity[String(tier.min)] = Number(input && input.value) / 100;
        });
        const min = document.getElementById('pp-minimum');
        out.minimum = Number(min && min.value);
        return out;
      };
      const setPcStatus = (text) => { if (pcPriceStatus) pcPriceStatus.textContent = text; };
      renderPcPriceEditor();

      const pcSave = document.getElementById('pcPriceSave');
      if (pcSave) pcSave.addEventListener('click', async () => {
        pcSave.disabled = true;
        try {
          const res = await fetch('/api/print-orders?prices=1', {
            method: 'PUT',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prices: readPcPriceEditor() }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || 'Falha ao salvar.');
          window.KouraPrintQuote.applyPrices(data.prices);
          renderPcPriceEditor();
          updatePcQuote();
          window.dispatchEvent(new Event('koura-prices-changed'));
          setPcStatus('Tabela salva e aplicada na loja.');
          setPriceState(true);
        } catch (err) {
          setPcStatus('Erro: ' + err.message);
        } finally {
          pcSave.disabled = false;
        }
      });
      const pcReset = document.getElementById('pcPriceReset');
      if (pcReset) pcReset.addEventListener('click', async () => {
        if (!window.confirm('Restaurar a tabela de preços padrão?')) return;
        pcReset.disabled = true;
        try {
          const res = await fetch('/api/print-orders?prices=1', { method: 'DELETE', credentials: 'same-origin' });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || 'Falha ao restaurar.');
          window.KouraPrintQuote.applyPrices(data.prices || window.KouraPrintQuote.DEFAULTS);
          renderPcPriceEditor();
          updatePcQuote();
          window.dispatchEvent(new Event('koura-prices-changed'));
          setPcStatus('Tabela restaurada ao padrão.');
          setPriceState(false);
        } catch (err) {
          setPcStatus('Erro: ' + err.message);
        } finally {
          pcReset.disabled = false;
        }
      });
      window.addEventListener('koura-prices-loaded', (event) => {
        renderPcPriceEditor();
        updatePcQuote();
        if (event && event.detail && typeof event.detail.custom === 'boolean') setPriceState(event.detail.custom);
      });
      fetch('/api/print-orders?prices=1', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => { if (data && typeof data.custom === 'boolean') setPriceState(data.custom); })
        .catch(() => {});
      updatePcQuote();
    }

    document.addEventListener('click', (e) => {
      const userEdit = e.target.closest('.js-user-edit');
      if (userEdit) { openUserDialog(userEdit.getAttribute('data-email')); return; }
      const userDelete = e.target.closest('.js-user-delete');
      if (userDelete) { deleteUser(userDelete.getAttribute('data-email'), userDelete.getAttribute('data-name')); return; }

      const supplierEdit = e.target.closest('.js-supplier-edit');
      if (supplierEdit) { openSupplierDialog(supplierEdit.getAttribute('data-id')); return; }
      const supplierDelete = e.target.closest('.js-supplier-delete');
      if (supplierDelete) { deleteSupplier(supplierDelete.getAttribute('data-id')); return; }

      const clientBtn = e.target.closest('.js-client');
      if (clientBtn) { openClientProfile(clientBtn); return; }

      const archiveBtn = e.target.closest('.js-archive');
      if (archiveBtn) {
        const protocol = archiveBtn.getAttribute('data-protocol');
        const isArchived = archiveBtn.getAttribute('data-archived') === '1';
        const group = archiveBtn.getAttribute('data-group');
        if (!isArchived && group !== 'paid') {
          if (!window.confirm('Este pedido não está pago. Arquivar mesmo assim?')) return;
        }
        archiveBtn.disabled = true;
        api('/api/orders', { method: 'PATCH', body: JSON.stringify({ protocol, archived: !isArchived }) })
          .then((data) => {
            const o = allOrders.find((x) => x.protocol === protocol);
            if (o) o.archived = !isArchived;
            showAlert(!isArchived ? 'Pedido arquivado.' : 'Pedido devolvido à fila.', 'success');
            applyFilters();
          })
          .catch((err) => showAlert(err.message, 'error'))
          .finally(() => { archiveBtn.disabled = false; });
        return;
      }

      const notifyBtn = e.target.closest('.js-notify');
      if (notifyBtn) {
        const protocol = notifyBtn.getAttribute('data-protocol');
        const type = notifyBtn.getAttribute('data-type');
        api('/api/orders', { method: 'PATCH', body: JSON.stringify({ protocol, notification: type }) })
          .then((data) => {
            const o = allOrders.find((x) => x.protocol === protocol);
            if (o && data.order) {
              o.notifications = data.order.notifications;
              o.lastNotification = data.order.lastNotification;
            }
            applyFilters();
          })
          .catch(() => {});
        return;
      }

      const catEdit = e.target.closest('.js-catalog-edit');
      const newsEdit = e.target.closest('.js-news-edit');
      if (newsEdit) { openNewsDialog(newsEdit.getAttribute('data-id')); return; }
      if (e.target.closest('.js-close-news')) {
        const dlg = document.getElementById('newsDialog');
        if (dlg) { if (typeof dlg.close === 'function' && dlg.open) dlg.close(); else dlg.removeAttribute('open'); }
        return;
      }
      const newsToggle = e.target.closest('.js-news-toggle');
      if (newsToggle) {
        const id = newsToggle.getAttribute('data-id');
        const active = newsToggle.getAttribute('data-active') === '1';
        api('/api/news', { method: 'PATCH', body: JSON.stringify({ id, active: !active }) })
          .then(() => { showAlert(!active ? 'Publicação exibida.' : 'Publicação oculta.', 'success'); loadNewsAdmin(false); })
          .catch((err) => showAlert(err.message, 'error'));
        return;
      }
      const newsArchive = e.target.closest('.js-news-archive');
      if (newsArchive) {
        const id = newsArchive.getAttribute('data-id');
        const archived = newsArchive.getAttribute('data-archived') === '1';
        api('/api/news', { method: 'PATCH', body: JSON.stringify({ id, archived: !archived }) })
          .then(() => { showAlert(!archived ? 'Publicação arquivada.' : 'Publicação desarquivada.', 'success'); loadNewsAdmin(false); })
          .catch((err) => showAlert(err.message, 'error'));
        return;
      }
      const newsDelete = e.target.closest('.js-news-delete');
      if (newsDelete) {
        const id = newsDelete.getAttribute('data-id');
        if (!window.confirm('Apagar esta publicação? Esta ação não pode ser desfeita.')) return;
        api('/api/news?id=' + encodeURIComponent(id), { method: 'DELETE' })
          .then(() => { showAlert('Publicação apagada.', 'success'); loadNewsAdmin(false); })
          .catch((err) => showAlert(err.message, 'error'));
        return;
      }

      const catFeature = e.target.closest('.js-catalog-feature');
      if (catFeature) {
        const id = catFeature.getAttribute('data-id');
        const featured = catFeature.getAttribute('data-featured') === '1';
        const current = mergedCatalog().find((s) => s.id === id);
        if (!current) return;
        catFeature.disabled = true;
        saveCatalogItem({ ...current, featured: !featured }, !featured ? 'Item marcado como destaque.' : 'Item removido dos destaques.')
          .catch((err) => showAlert(err.message, 'error'))
          .finally(() => { catFeature.disabled = false; });
        return;
      }
      if (catEdit) { openCatalogDialog(catEdit.getAttribute('data-id')); return; }
      if (e.target.closest('.js-close-catalog')) {
        const dlg = document.getElementById('catalogDialog');
        if (dlg) { if (typeof dlg.close === 'function' && dlg.open) dlg.close(); else dlg.removeAttribute('open'); }
        return;
      }
      const catArchive = e.target.closest('.js-catalog-archive');
      if (catArchive) {
        const id = catArchive.getAttribute('data-id');
        const archived = catArchive.getAttribute('data-archived') === '1';
        const current = mergedCatalog().find((s) => s.id === id);
        if (!current) return;
        catArchive.disabled = true;
        saveCatalogItem({ ...current, archived: !archived }, !archived ? 'Item arquivado.' : 'Item desarquivado.')
          .catch((err) => showAlert(err.message, 'error'))
          .finally(() => { catArchive.disabled = false; });
        return;
      }
      const catToggle = e.target.closest('.js-catalog-toggle');
      if (catToggle) {
        const id = catToggle.getAttribute('data-id');
        const status = catToggle.getAttribute('data-status') || 'active';
        const current = mergedCatalog().find((s) => s.id === id);
        if (!current) return;
        catToggle.disabled = true;
        const show = status !== 'active';
        saveCatalogItem(
          { ...current, active: show, hidden: !show, archived: false },
          show ? 'Item exibido na loja.' : 'Item oculto na loja.'
        ).catch((err) => showAlert(err.message, 'error'))
          .finally(() => { catToggle.disabled = false; });
        return;
      }
      const catReset = e.target.closest('.js-catalog-reset');
      if (catReset) {
        const id = catReset.getAttribute('data-id');
        if (!window.confirm('Restaurar o item original da loja?')) return;
        api('/api/catalog?id=' + encodeURIComponent(id), { method: 'DELETE' })
          .then(() => { showAlert('Item restaurado ao original.', 'success'); loadCatalogAdmin(); })
          .catch((err) => showAlert(err.message, 'error'));
        return;
      }
      const catRemove = e.target.closest('.js-catalog-remove');
      if (catRemove) {
        const id = catRemove.getAttribute('data-id');
        if (!window.confirm('Remover este item do catálogo? Esta ação não pode ser desfeita.')) return;
        catRemove.disabled = true;
        api('/api/catalog?id=' + encodeURIComponent(id), { method: 'DELETE' })
          .then(() => { showAlert('Item removido.', 'success'); loadCatalogAdmin(); })
          .catch((err) => showAlert(err.message, 'error'))
          .finally(() => { catRemove.disabled = false; });
        return;
      }

      const deliverableBtn = e.target.closest('.js-deliverable');
      if (deliverableBtn) { openDeliverableDialog(deliverableBtn.getAttribute('data-protocol')); return; }
      if (e.target.closest('.js-close-deliverable')) {
        const dlg = document.getElementById('deliverableDialog');
        if (dlg) { if (typeof dlg.close === 'function' && dlg.open) dlg.close(); else dlg.removeAttribute('open'); }
        return;
      }

      const editBtn = e.target.closest('.js-edit-order');
      if (editBtn) { openEditOrder(editBtn.getAttribute('data-protocol')); return; }
      if (e.target.closest('.js-close-edit')) {
        const dlg = document.getElementById('editOrderDialog');
        if (dlg) { if (typeof dlg.close === 'function' && dlg.open) dlg.close(); else dlg.removeAttribute('open'); }
        return;
      }

      if (e.target.closest('.js-close-bulk')) {
        const dlg = document.getElementById('bulkChargeDialog');
        if (dlg) { if (typeof dlg.close === 'function' && dlg.open) dlg.close(); else dlg.removeAttribute('open'); }
        return;
      }

      const deleteClient = e.target.closest('.js-delete-client');
      if (deleteClient) {
        const emailDel = deleteClient.getAttribute('data-email');
        if (!window.confirm('Excluir o cadastro e anonimizar os pedidos deste cliente? Esta ação não pode ser desfeita.')) return;
        api('/api/customers?email=' + encodeURIComponent(emailDel) + '&anonymize=1', { method: 'DELETE' })
          .then(() => {
            const dlg = document.getElementById('clientProfile');
            if (dlg && typeof dlg.close === 'function' && dlg.open) dlg.close();
            showAlert('Dados do cliente excluídos e pedidos anonimizados.', 'success');
            loadOrders();
          })
          .catch((err) => showAlert(err.message, 'error'));
        return;
      }

      const contactHistory = e.target.closest('.js-contact-history');
      if (contactHistory) {
        const phone = contactHistory.getAttribute('data-phone') || '';
        const email = contactHistory.getAttribute('data-email') || '';
        orderScope = 'active';
        $$('.admin-scope').forEach((x) => x.classList.toggle('is-active', x.getAttribute('data-scope') === 'active'));
        document.getElementById('adminSearch').value = phone || email;
        document.getElementById('adminStatusFilter').value = '';
        showTab('orders');
        applyFilters();
        showAlert('Mostrando os pedidos de ' + (phone || email) + '.', 'info');
        return;
      }

      const clientGenerator = e.target.closest('.js-client-generator');
      if (clientGenerator) {
        const id = clientGenerator.getAttribute('data-id');
        if (window.__kouraSelectClient) {
          window.__kouraSelectClient(id).then((ok) => {
            if (!ok) showAlert('Cliente não encontrado no seletor do gerador.', 'error');
          }).catch(() => showAlert('Não foi possível abrir o gerador.', 'error'));
        }
        return;
      }
      const del = e.target.closest('.js-exp-del');
      if (del) { deleteExpense(del.getAttribute('data-id')); return; }
      if (e.target.closest('.js-close-profile')) {
        const dlg = document.getElementById('clientProfile');
        if (dlg) { if (typeof dlg.close === 'function' && dlg.open) dlg.close(); else dlg.removeAttribute('open'); }
        return;
      }
      const hist = e.target.closest('.js-profile-history');
      if (hist) {
        const phone = hist.getAttribute('data-phone');
        const dlg = document.getElementById('clientProfile');
        if (dlg && typeof dlg.close === 'function' && dlg.open) dlg.close();
        document.getElementById('adminSearch').value = phone;
        document.getElementById('adminStatusFilter').value = '';
        applyFilters();
        showAlert('Mostrando o histórico de ' + phone + '.', 'info');
      }
    });
  }

  /* ---------- Mercado Pago (OAuth / split) ---------- */
  function mpAlert(message, type = 'info') {
    const el = document.getElementById('mpAlert');
    if (!el) return;
    el.textContent = message;
    el.className = `account-alert is-${type}`;
    el.hidden = !message;
  }

  function mpDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  }

  let mpChargeLink = '';

  async function generateMpCharge() {
    const input = document.getElementById('mpChargeProtocol');
    const btn = document.getElementById('mpChargeBtn');
    const result = document.getElementById('mpChargeResult');
    const actions = document.getElementById('mpChargeActions');
    const wa = document.getElementById('mpChargeWhatsapp');
    const protocol = String((input && input.value) || '').trim().toUpperCase();
    if (!protocol) {
      showAlert('Informe o protocolo do pedido (KOU-...).', 'error');
      if (input) input.focus();
      return;
    }
    if (btn) btn.disabled = true;
    if (result) result.textContent = 'Gerando link…';
    if (actions) actions.hidden = true;
    try {
      const data = await api('/api/mercadopago/checkout', {
        method: 'POST',
        body: JSON.stringify({ protocol }),
      });
      if (!data.initPoint) throw new Error('O Mercado Pago não retornou o link de cobrança.');
      mpChargeLink = data.initPoint;
      if (result) {
        result.textContent = `Pedido ${data.protocol} · ${fmtMoney(data.balance || 0)} · comissão ${fmtMoney(data.fee || 0)} (${Number(data.feePercentage || 0).toLocaleString('pt-BR')}%).`;
      }
      if (actions) actions.hidden = false;
      if (wa) {
        wa.href = data.whatsappUrl || '#';
        wa.hidden = !data.whatsappUrl;
      }
      try {
        await navigator.clipboard.writeText(mpChargeLink);
        showAlert(`Cobrança de ${protocol} gerada. Link copiado.`, 'success');
      } catch {
        showAlert(`Cobrança de ${protocol} gerada. Use "Copiar link" para enviar.`, 'success');
      }
    } catch (err) {
      if (result) result.textContent = '';
      showAlert(err.message || 'Não foi possível gerar a cobrança.', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function copyMpChargeLink() {
    if (!mpChargeLink) {
      showAlert('Gere uma cobrança primeiro.', 'error');
      return;
    }
    try {
      await navigator.clipboard.writeText(mpChargeLink);
      showAlert('Link de cobrança copiado.', 'success');
    } catch {
      window.prompt('Copie o link de cobrança:', mpChargeLink);
    }
  }

  async function loadMpCheckoutAvailability() {
    try {
      const res = await fetch('/api/mercadopago/config', { cache: 'no-store', credentials: 'same-origin' });
      const data = await res.json().catch(() => ({}));
      mpCheckoutAvailable = Boolean(res.ok && data.available);
    } catch {
      mpCheckoutAvailable = false;
    }
  }

  async function chargeWithMercadoPago(protocol, btn) {
    if (!protocol) return;
    if (btn) btn.disabled = true;
    try {
      const data = await api('/api/mercadopago/checkout', {
        method: 'POST',
        body: JSON.stringify({ protocol }),
      });
      if (!data.initPoint) throw new Error('O Mercado Pago não retornou o link de cobrança.');
      let copied = false;
      try {
        await navigator.clipboard.writeText(data.initPoint);
        copied = true;
      } catch { /* clipboard pode estar bloqueado */ }
      if (data.whatsappUrl) {
        window.open(data.whatsappUrl, '_blank', 'noopener');
      } else {
        window.prompt('Link de cobrança do pedido ' + protocol + ':', data.initPoint);
      }
      showAlert(
        `Cobrança gerada para ${protocol}` +
        (data.balance != null ? ` (${fmtMoney(data.balance)})` : '') +
        (copied ? '. Link copiado.' : '.'),
        'success'
      );
    } catch (err) {
      showAlert(err.message || 'Não foi possível gerar a cobrança.', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function loadMercadoPago() {
    const stateEl = document.getElementById('mpConnectionState');
    if (stateEl) stateEl.textContent = 'Carregando…';
    try {
      const data = await api('/api/mercadopago/status', { method: 'GET' });
      const connection = data.connection || {};
      const config = data.config || {};
      const connected = Boolean(connection.connected) && !connection.needsReconnect;
      if (stateEl) stateEl.textContent = connected
        ? (connection.liveMode ? 'Conectado (produção)' : 'Conectado (teste)')
        : connection.needsReconnect
          ? 'Reconexão necessária'
          : 'Não conectado';
      const details = document.getElementById('mpConnectionDetails');
      if (details) {
        details.textContent = connected
          ? `Conta Mercado Pago ${connection.mpUserId || '—'}${connection.source === 'env'
            ? ' · token de ambiente (OAuth pendente, sem renovação automática)'
            : connection.source === 'imported'
              ? ' · conexão importada (reconecte via OAuth para renovação automática)'
              : ` · conectada em ${mpDate(connection.connectedAt)} · token expira em ${mpDate(connection.expiresAt)}`}${connection.connectedBy ? ' · por ' + connection.connectedBy : ''}`
          : (connection.lastError || 'Conecte a conta do vendedor para habilitar o pagamento online.');
      }
      const connectBtn = document.getElementById('mpConnectBtn');
      const disconnectBtn = document.getElementById('mpDisconnectBtn');
      const isOwner = canCap('*');
      const needsOAuth = connected && connection.source === 'imported';
      if (connectBtn) {
        connectBtn.hidden = !isOwner || (connected && !needsOAuth);
        connectBtn.textContent = needsOAuth ? 'Reconectar minha conta Mercado Pago' : 'Conectar minha conta Mercado Pago';
        connectBtn.disabled = !config.oauth;
        connectBtn.title = config.oauth ? '' : 'Configure MERCADOPAGO_CLIENT_ID, MERCADOPAGO_CLIENT_SECRET e MERCADOPAGO_TOKEN_ENCRYPTION_KEY na Vercel.';
      }
      if (disconnectBtn) disconnectBtn.hidden = !isOwner || !connection.connected;

      const redirectEl = document.getElementById('mpRedirectUri');
      if (redirectEl) redirectEl.textContent = config.redirectUri || '—';
      const webhookEl = document.getElementById('mpWebhookUrl');
      if (webhookEl) webhookEl.textContent = config.webhookUrl || '—';
      const feeEl = document.getElementById('mpFee');
      if (feeEl) feeEl.textContent = `${Number(config.feePercentage || 0).toLocaleString('pt-BR')}%`;
      const envEl = document.getElementById('mpEnvStatus');
      if (envEl) {
        envEl.textContent = `OAuth ${config.oauth ? 'configurado' : 'pendente'} · webhook ${config.webhook ? 'configurado' : 'pendente'}.`;
      }
      mpAlert(
        !isOwner
          ? 'Somente o administrador pode conectar, reconectar ou desconectar a conta recebedora.'
          : config.oauth
            ? (connected
              ? (connection.source === 'imported'
                ? 'Pagamento online ativo. A conexão foi importada; reconecte via OAuth para renovação automática.'
                : 'Pagamento online ativo para novos checkouts.')
              : 'Aplicativo configurado. Conecte a conta do vendedor para ativar o pagamento online.')
            : 'Antes de conectar, configure MERCADOPAGO_CLIENT_ID, MERCADOPAGO_CLIENT_SECRET e MERCADOPAGO_TOKEN_ENCRYPTION_KEY na Vercel.',
        !isOwner ? 'info' : (config.oauth ? 'info' : 'error')
      );
    } catch (err) {
      if (stateEl) stateEl.textContent = 'Erro ao carregar';
      mpAlert(err.message || 'Não foi possível consultar a conexão.', 'error');
    }
  }

  async function connectMercadoPago() {
    const btn = document.getElementById('mpConnectBtn');
    if (btn) btn.disabled = true;
    try {
      const data = await api('/api/mercadopago/oauth/url', { method: 'GET' });
      if (!data.url) throw new Error('O Mercado Pago não retornou a URL de autorização.');
      window.location.assign(data.url);
    } catch (err) {
      mpAlert(err.message || 'Não foi possível iniciar a conexão.', 'error');
      if (btn) btn.disabled = false;
    }
  }

  async function disconnectMercadoPago() {
    if (!window.confirm('Desconectar a conta do Mercado Pago? Novos pagamentos online deixarão de funcionar até reconectar.')) return;
    const btn = document.getElementById('mpDisconnectBtn');
    if (btn) btn.disabled = true;
    try {
      await api('/api/mercadopago/oauth/disconnect', { method: 'POST', body: JSON.stringify({}) });
      await loadMercadoPago();
      showAlert('Conta do Mercado Pago desconectada.', 'info');
    } catch (err) {
      mpAlert(err.message || 'Não foi possível desconectar.', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function handleMercadoPagoReturn() {
    let params;
    try { params = new URLSearchParams(window.location.search); } catch { return; }
    const state = params.get('mp');
    if (!state) return;
    showTab('mercadopago');
    if (state === 'connected') {
      showAlert('Mercado Pago conectado com sucesso.', 'success');
    } else if (state === 'error') {
      const reason = params.get('reason') || '';
      const detail = params.get('detail') || '';
      showAlert(
        'Não foi possível conectar o Mercado Pago' +
        (reason || detail ? ` (${[reason, detail].filter(Boolean).join(': ')})` : '') +
        '. Confira a URL de redirecionamento e as credenciais do aplicativo.',
        'error'
      );
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('mp');
      url.searchParams.delete('reason');
      url.searchParams.delete('detail');
      history.replaceState({}, '', url.pathname + (url.searchParams.toString() ? '?' + url.searchParams.toString() : ''));
    } catch { /* ignore */ }
  }

  function init() {
    renderIcons();
    bind();
    checkHealth();
    checkSession();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

/* =========================================================
   GERADOR DE DOCUMENTOS — aba "Modelos & Gerador PDF"
   (roda só dentro do /admin, depois do login)
   ========================================================= */
(function () {
  const $ = (s, ctx = document) => ctx.querySelector(s);
  const $$ = (s, ctx = document) => Array.from(ctx.querySelectorAll(s));

  const preview = $('#docPreview');
  const statusEl = $('#docDraftStatus');
  if (!preview) return;

  const DRAFT_KEY = 'koura-doc-drafts-v1';
  let accent = '#0b1b33';
  let photoData = '';
  let currentDocProtocol = '';
  let prefillAt = 0;
  let activeTemplate = 'classic';

  const el = {
    template: $('#docTemplate'),
    name: $('#docName'), city: $('#docCity'), phone: $('#docPhone'), email: $('#docEmail'), linkedin: $('#docLinkedin'), document: $('#docDocument'),
    objetivo: $('#docObjetivo'), resumo: $('#docResumo'), experiencia: $('#docExperiencia'),
    formacao: $('#docFormacao'), competencias: $('#docCompetencias'),
    fjObjetivo: $('#docFjObjetivo'), fjCursos: $('#docFjCursos'),
    fjDisponibilidade: $('#docFjDisponibilidade'), fjHabilidades: $('#docFjHabilidades'),
    declType: $('#docDeclType'), declBody: $('#docDeclBody'), declDoc: $('#docDeclDoc'),
    declCity: $('#docDeclCity'), declDate: $('#docDeclDate'),
    declYear: $('#docDeclYear'), declPeriod: $('#docDeclPeriod'),
    cvEmpresa: $('#docCvEmpresa'), cvVaga: $('#docCvVaga'), cvBody: $('#docCvBody'),
    cvCity: $('#docCvCity'), cvDate: $('#docCvDate'),
    ctContratante: $('#docCtContratante'), ctDoc: $('#docCtDoc'), ctEndereco: $('#docCtEndereco'), ctEmail: $('#docCtEmail'),
    ctContratadaNome: $('#docCtContratadaNome'), ctContratadaDoc: $('#docCtContratadaDoc'), ctContratadaEnd: $('#docCtContratadaEnd'),
    ctObjeto: $('#docCtObjeto'), ctEscopo: $('#docCtEscopo'), ctValor: $('#docCtValor'), ctPagamento: $('#docCtPagamento'),
    ctPrazo: $('#docCtPrazo'), ctInicio: $('#docCtInicio'), ctMulta: $('#docCtMulta'), ctForo: $('#docCtForo'), ctRescisao: $('#docCtRescisao'),
    ctCity: $('#docCtCity'), ctDate: $('#docCtDate'),
    t21Job: $('#doc21Job'), t21Birth: $('#doc21Birth'), t21Address: $('#doc21Address'),
    t21Site: $('#doc21Site'), t21Linkedin: $('#doc21Linkedin'), t21Github: $('#doc21Github'),
    t21Skype: $('#doc21Skype'), t21Stack: $('#doc21Stack'), t21Phone: $('#doc21Phone'),
    t21About: $('#doc21About'), t21Other: $('#doc21Other'), t21QrUrl: $('#doc21QrUrl'),
    docFontFamily: $('#docFontFamily'), docFontSize: $('#docFontSize'),
    protocol: $('#docProtocol'), serviceDesc: $('#docServiceDesc'), amount: $('#docAmount'),
    pay: $('#docPay'), recCity: $('#docRecCity'), recDate: $('#docRecDate'),
    procOutorganteDoc: $('#docProcOutorganteDoc'), procOutorgado: $('#docProcOutorgado'), procOutorgadoDoc: $('#docProcOutorgadoDoc'),
    procPoderes: $('#docProcPoderes'), procFinalidade: $('#docProcFinalidade'), procCity: $('#docProcCity'), procDate: $('#docProcDate'),
    vincEmpresa: $('#docVincEmpresa'), vincCnpj: $('#docVincCnpj'), vincCpf: $('#docVincCpf'), vincCargo: $('#docVincCargo'),
    vincAdmissao: $('#docVincAdmissao'), vincJornada: $('#docVincJornada'), vincSalario: $('#docVincSalario'), vincCity: $('#docVincCity'), vincDate: $('#docVincDate'),
    demEmpresa: $('#docDemEmpresa'), demCargo: $('#docDemCargo'), demAdmissao: $('#docDemAdmissao'), demUltimoDia: $('#docDemUltimoDia'),
    demAviso: $('#docDemAviso'), demMotivo: $('#docDemMotivo'), demCity: $('#docDemCity'), demDate: $('#docDemDate'),
    locLocador: $('#docLocLocador'), locLocadorDoc: $('#docLocLocadorDoc'), locLocadorEnd: $('#docLocLocadorEnd'), locLocadorEmail: $('#docLocLocadorEmail'),
    locLocatario: $('#docLocLocatario'), locLocatarioDoc: $('#docLocLocatarioDoc'), locLocatarioEnd: $('#docLocLocatarioEnd'),
    locImovel: $('#docLocImovel'), locMatricula: $('#docLocMatricula'), locFinalidade: $('#docLocFinalidade'),
    locPrazo: $('#docLocPrazo'), locInicio: $('#docLocInicio'), locFim: $('#docLocFim'), locAluguel: $('#docLocAluguel'),
    locVencimento: $('#docLocVencimento'), locReajuste: $('#docLocReajuste'), locEncargos: $('#docLocEncargos'),
    locGarantia: $('#docLocGarantia'), locGarantiaDetalhe: $('#docLocGarantiaDetalhe'), locMulta: $('#docLocMulta'), locVistoria: $('#docLocVistoria'),
    locForo: $('#docLocForo'), locCity: $('#docLocCity'), locDate: $('#docLocDate'),
    reqOrgao: $('#docReqOrgao'), reqDoc: $('#docReqDoc'), reqAssunto: $('#docReqAssunto'), reqTexto: $('#docReqTexto'), reqAnexos: $('#docReqAnexos'), reqCity: $('#docReqCity'), reqDate: $('#docReqDate'),
    ndaParte1: $('#docNdaParte1'), ndaParte1Doc: $('#docNdaParte1Doc'), ndaParte1End: $('#docNdaParte1End'),
    ndaParte2: $('#docNdaParte2'), ndaParte2Doc: $('#docNdaParte2Doc'), ndaParte2End: $('#docNdaParte2End'),
    ndaTipo: $('#docNdaTipo'), ndaObjeto: $('#docNdaObjeto'), ndaFinalidade: $('#docNdaFinalidade'), ndaPrazo: $('#docNdaPrazo'), ndaMulta: $('#docNdaMulta'), ndaForo: $('#docNdaForo'), ndaCity: $('#docNdaCity'), ndaDate: $('#docNdaDate'),
    loiDestinatario: $('#docLoiDestinatario'), loiDestinatarioDoc: $('#docLoiDestinatarioDoc'), loiObjeto: $('#docLoiObjeto'),
    loiCondicoes: $('#docLoiCondicoes'), loiExclusividade: $('#docLoiExclusividade'), loiPrazo: $('#docLoiPrazo'), loiForo: $('#docLoiForo'), loiCity: $('#docLoiCity'), loiDate: $('#docLoiDate'),
    notNotificanteDoc: $('#docNotNotificanteDoc'), notNotificanteEnd: $('#docNotNotificanteEnd'),
    notDestinatario: $('#docNotDestinatario'), notDestinatarioDoc: $('#docNotDestinatarioDoc'), notDestinatarioEnd: $('#docNotDestinatarioEnd'),
    notContrato: $('#docNotContrato'), notBase: $('#docNotBase'), notValor: $('#docNotValor'),
    notFatos: $('#docNotFatos'), notPedido: $('#docNotPedido'), notPrazo: $('#docNotPrazo'), notAnexos: $('#docNotAnexos'), notCity: $('#docNotCity'), notDate: $('#docNotDate'),
    ofNumero: $('#docOfNumero'), ofDestinatario: $('#docOfDestinatario'), ofOrgao: $('#docOfOrgao'), ofCargo: $('#docOfCargo'),
    ofAssunto: $('#docOfAssunto'), ofTexto: $('#docOfTexto'), ofAnexos: $('#docOfAnexos'), ofContato: $('#docOfContato'), ofCity: $('#docOfCity'), ofDate: $('#docOfDate'),
    repRepresentada: $('#docRepRepresentada'), repRepresentadaDoc: $('#docRepRepresentadaDoc'), repRepresentadaEnd: $('#docRepRepresentadaEnd'),
    repRepresentante: $('#docRepRepresentante'), repRepresentanteDoc: $('#docRepRepresentanteDoc'), repRepresentanteEnd: $('#docRepRepresentanteEnd'),
    repProdutos: $('#docRepProdutos'), repZona: $('#docRepZona'), repExclusividade: $('#docRepExclusividade'), repPoderes: $('#docRepPoderes'),
    repComissao: $('#docRepComissao'), repPagamento: $('#docRepPagamento'), repPrazo: $('#docRepPrazo'), repIndenizacao: $('#docRepIndenizacao'),
    repAviso: $('#docRepAviso'), repObrigacoes: $('#docRepObrigacoes'), repForo: $('#docRepForo'), repCity: $('#docRepCity'), repDate: $('#docRepDate'),
    compraVendedor: $('#docCompraVendedor'), compraVendedorDoc: $('#docCompraVendedorDoc'), compraVendedorEnd: $('#docCompraVendedorEnd'), compraVendedorEmail: $('#docCompraVendedorEmail'),
    compraComprador: $('#docCompraComprador'), compraCompradorDoc: $('#docCompraCompradorDoc'), compraCompradorEnd: $('#docCompraCompradorEnd'),
    compraTipo: $('#docCompraTipo'), compraBem: $('#docCompraBem'), compraVeiculoDados: $('#docCompraVeiculoDados'),
    compraValor: $('#docCompraValor'), compraPagamento: $('#docCompraPagamento'), compraEntrega: $('#docCompraEntrega'),
    compraOnus: $('#docCompraOnus'), compraGarantia: $('#docCompraGarantia'), compraForo: $('#docCompraForo'), compraCity: $('#docCompraCity'), compraDate: $('#docCompraDate'),
  };

  const COMMON = ['name', 'city', 'phone', 'email', 'linkedin', 'document', 'docFontFamily', 'docFontSize'];
  const NEW_DATE_IDS = ['procDate', 'vincDate', 'demDate', 'locDate', 'reqDate', 'ndaDate', 'loiDate', 'notDate', 'ofDate', 'repDate', 'compraDate', 'ctInicio'];

  const TEMPLATE_FIELDS = {
    classic: ['objetivo', 'resumo', 'experiencia', 'formacao', 'competencias'],
    modern: ['objetivo', 'resumo', 'experiencia', 'formacao', 'competencias'],
    firstjob: ['fjObjetivo', 'fjCursos', 'fjDisponibilidade', 'fjHabilidades'],
    cover: ['cvEmpresa', 'cvVaga', 'cvBody', 'cvCity', 'cvDate'],
    declaration: ['declType', 'declBody', 'declDoc', 'declCity', 'declDate', 'declYear', 'declPeriod'],
    contract: ['ctContratante', 'ctDoc', 'ctEndereco', 'ctEmail', 'ctContratadaNome', 'ctContratadaDoc', 'ctContratadaEnd', 'ctObjeto', 'ctEscopo', 'ctValor', 'ctPagamento', 'ctPrazo', 'ctInicio', 'ctMulta', 'ctForo', 'ctRescisao', 'ctCity', 'ctDate'],
    twenty: ['t21Job', 't21Birth', 't21Address', 't21Site', 't21Linkedin', 't21Github', 't21Skype', 't21Stack', 't21Phone', 't21About', 't21Other', 't21QrUrl'],
    receipt: ['protocol', 'serviceDesc', 'amount', 'pay', 'recCity', 'recDate'],
    procuracao: ['procOutorganteDoc', 'procOutorgado', 'procOutorgadoDoc', 'procPoderes', 'procFinalidade', 'procCity', 'procDate'],
    vinculo: ['vincEmpresa', 'vincCnpj', 'vincCpf', 'vincCargo', 'vincAdmissao', 'vincJornada', 'vincSalario', 'vincCity', 'vincDate'],
    demissao: ['demEmpresa', 'demCargo', 'demAdmissao', 'demUltimoDia', 'demAviso', 'demMotivo', 'demCity', 'demDate'],
    locacao: ['locLocador', 'locLocadorDoc', 'locLocadorEnd', 'locLocadorEmail', 'locLocatario', 'locLocatarioDoc', 'locLocatarioEnd', 'locImovel', 'locMatricula', 'locFinalidade', 'locPrazo', 'locInicio', 'locFim', 'locAluguel', 'locVencimento', 'locReajuste', 'locEncargos', 'locGarantia', 'locGarantiaDetalhe', 'locMulta', 'locVistoria', 'locForo', 'locCity', 'locDate'],
    requerimento: ['reqOrgao', 'reqDoc', 'reqAssunto', 'reqTexto', 'reqAnexos', 'reqCity', 'reqDate'],
    nda: ['ndaParte1', 'ndaParte1Doc', 'ndaParte1End', 'ndaParte2', 'ndaParte2Doc', 'ndaParte2End', 'ndaTipo', 'ndaObjeto', 'ndaFinalidade', 'ndaPrazo', 'ndaMulta', 'ndaForo', 'ndaCity', 'ndaDate'],
    loi: ['loiDestinatario', 'loiDestinatarioDoc', 'loiObjeto', 'loiCondicoes', 'loiExclusividade', 'loiPrazo', 'loiForo', 'loiCity', 'loiDate'],
    notificacao: ['notNotificanteDoc', 'notNotificanteEnd', 'notDestinatario', 'notDestinatarioDoc', 'notDestinatarioEnd', 'notContrato', 'notBase', 'notValor', 'notFatos', 'notPedido', 'notPrazo', 'notAnexos', 'notCity', 'notDate'],
    oficio: ['ofNumero', 'ofDestinatario', 'ofOrgao', 'ofCargo', 'ofAssunto', 'ofTexto', 'ofAnexos', 'ofContato', 'ofCity', 'ofDate'],
    'compra-venda': ['compraVendedor', 'compraVendedorDoc', 'compraVendedorEnd', 'compraVendedorEmail', 'compraComprador', 'compraCompradorDoc', 'compraCompradorEnd', 'compraTipo', 'compraBem', 'compraVeiculoDados', 'compraValor', 'compraPagamento', 'compraEntrega', 'compraOnus', 'compraGarantia', 'compraForo', 'compraCity', 'compraDate'],
    representacao: ['repRepresentada', 'repRepresentadaDoc', 'repRepresentadaEnd', 'repRepresentante', 'repRepresentanteDoc', 'repRepresentanteEnd', 'repProdutos', 'repZona', 'repExclusividade', 'repPoderes', 'repComissao', 'repPagamento', 'repPrazo', 'repIndenizacao', 'repAviso', 'repObrigacoes', 'repForo', 'repCity', 'repDate'],
  };

  /* ---------- utilidades ---------- */
  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function val(key) { return el[key] ? String(el[key].value || '').trim() : ''; }
  function setVal(key, v) { if (el[key]) el[key].value = v == null ? '' : String(v); }
  function lines(text) {
    return String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  }
  function splitList(text) {
    return String(text || '').split(',').map((s) => s.trim()).filter(Boolean);
  }
  function parseNumber(value) {
    if (value == null || value === '') return null;
    let s = String(value).trim().replace(/[^\d,.-]/g, '');
    if (!s) return null;
    if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
    else if (s.includes(',')) s = s.replace(',', '.');
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }
  function money(v) {
    const n = parseNumber(v);
    return Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }
  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function shortDate(iso) {
    if (!iso) return '';
    const [y, m, d] = String(iso).split('-');
    if (!y || !m || !d) return iso;
    return `${d}/${m}/${y}`;
  }
  function longDate(iso) {
    if (!iso) return '';
    const [y, m, d] = String(iso).split('-').map(Number);
    if (!y || !m || !d) return iso;
    try {
      return new Date(y, m - 1, d).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
    } catch { return shortDate(iso); }
  }
  function setStatus(msg) { if (statusEl) statusEl.textContent = msg || ''; }
  function accentStyle() { return '--cv-accent:' + accent + ';'; }
  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function mixHex(hex, withHex, weight) {
    const a = hexToRgb(hex); const b = hexToRgb(withHex);
    if (!a || !b) return String(hex || '#0b1b33').replace('#', '').toUpperCase();
    const w = Math.max(0, Math.min(1, Number(weight) || 0));
    return a.map((v, i) => Math.round(v * w + b[i] * (1 - w)))
      .map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  function photoTag(cls, alt) {
    if (!photoData) return '';
    return `<img class="${cls}" src="${photoData}" alt="${esc(alt || 'Foto do currículo')}" />`;
  }
  function updatePhotoUI() {
    const img = $('#docPhotoPreview');
    const rm = $('#docPhotoRemove');
    if (img) {
      img.hidden = !photoData;
      if (photoData) img.src = photoData;
      else img.removeAttribute('src');
    }
    if (rm) rm.hidden = !photoData;
  }
  function setAccent(hex) {
    accent = hex || '#0b1b33';
    const custom = $('#docAccentCustom');
    if (custom) custom.value = accent;
    $$('#docSwatches [data-accent]').forEach((b) => {
      const active = String(b.getAttribute('data-accent')).toLowerCase() === accent.toLowerCase();
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    render();
    saveDraft();
  }
  function setPhoto(dataUrl) {
    photoData = dataUrl || '';
    updatePhotoUI();
    render();
    saveDraft();
  }
  function readPhotoFile(file) {
    if (!file || !file.type || file.type.indexOf('image/') !== 0) {
      setStatus('Escolha um arquivo de imagem (JPG/PNG).');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setStatus('Imagem muito grande (máx. 6 MB).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const max = 600;
        const scale = Math.min(1, max / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        setPhoto(canvas.toDataURL('image/jpeg', 0.85));
        setStatus('Foto carregada.');
      };
      image.onerror = () => setStatus('Não foi possível ler a imagem.');
      image.src = String(reader.result || '');
    };
    reader.onerror = () => setStatus('Não foi possível ler o arquivo.');
    reader.readAsDataURL(file);
  }
  function addItemRow(it) {
    const wrap = document.querySelector('#docItemsRows');
    if (!wrap) return;
    const row = document.createElement('div');
    row.className = 'docgen__item-row';
    row.innerHTML = `
      <input type="number" class="js-item-qty" min="1" max="99" value="${it && it.qty ? it.qty : 1}" aria-label="Quantidade" />
      <input type="text" class="js-item-desc" value="${esc(it && it.desc ? it.desc : '')}" placeholder="Item / serviço" aria-label="Descrição do item" />
      <input type="text" class="js-item-unit" inputmode="decimal" value="${it && it.unit != null ? esc(String(it.unit).replace('.', ',')) : ''}" placeholder="R$ unit." aria-label="Valor unitário" />
      <button type="button" class="js-item-remove" aria-label="Remover item">×</button>`;
    wrap.appendChild(row);
    row.querySelector('.js-item-remove').addEventListener('click', () => { row.remove(); updateItemsTotal(); saveDraft(); render(); });
    wrap.dataset.empty = 'false';
    updateItemsTotal();
  }
  function setItems(items) {
    const wrap = document.querySelector('#docItemsRows');
    if (!wrap) return;
    wrap.innerHTML = '';
    (Array.isArray(items) ? items : []).forEach((it) => addItemRow(it));
  }
  function readItems() {
    return $$('#docItemsRows .docgen__item-row').map((row) => {
      const qty = Math.max(1, Math.min(99, Number(row.querySelector('.js-item-qty').value) || 1));
      const desc = row.querySelector('.js-item-desc').value.trim();
      const unit = parseNumber(row.querySelector('.js-item-unit').value);
      return { qty, desc, unit: Number.isFinite(unit) ? unit : null };
    }).filter((it) => it.desc);
  }
  function itemsTotal() {
    return readItems().reduce((sum, it) => sum + (it.unit != null ? it.unit * it.qty : 0), 0);
  }
  function updateItemsTotal() {
    const elTotal = document.querySelector('#docItemsTotal');
    if (elTotal) elTotal.textContent = money(itemsTotal());
  }
  function fmtPhone(v) {
    const d = String(v || '').replace(/\D/g, '');
    if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return String(v || '');
  }

  const REPEAT_SETS = {
    edu: { wrap: '#docEduRows', fields: [
      { k: 'period', ph: '1990 - 1995' }, { k: 'title', ph: 'Curso / título' },
      { k: 'org', ph: 'Instituição' }, { k: 'desc', ph: 'Descrição (opcional)', area: true },
    ] },
    cert: { wrap: '#docCertRows', fields: [
      { k: 'period', ph: 'desde 2020' }, { k: 'desc', ph: 'Certificação / curso' }, { k: 'org', ph: 'Instituição' },
    ] },
    award: { wrap: '#docAwardRows', fields: [
      { k: 'period', ph: '2024' }, { k: 'text', ph: 'Prêmio / conquista', area: true },
    ] },
    exp: { wrap: '#docExpRows', fields: [
      { k: 'period', ph: 'desde 2019' }, { k: 'title', ph: 'Cargo' },
      { k: 'org', ph: 'Empresa' }, { k: 'focus', ph: 'Focus: foco da atuação' },
      { k: 'desc', ph: 'Atividades e resultados', area: true },
    ] },
    skill: { wrap: '#docSkillRows', fields: [
      { k: 'name', ph: 'Habilidade' }, { k: 'level', ph: '0-6', type: 'number', min: 0, max: 6, step: 0.5 },
    ] },
    lang: { wrap: '#docLangRows', fields: [
      { k: 'name', ph: 'Idioma' }, { k: 'level', ph: '0-6', type: 'number', min: 0, max: 6, step: 0.5 },
      { k: 'note', ph: 'Nível (ex.: fluente, intermediário)' },
    ] },
    project: { wrap: '#docProjectRows', fields: [
      { k: 'period', ph: '2024' }, { k: 'title', ph: 'Projeto' },
      { k: 'org', ph: 'Cliente / contexto' }, { k: 'desc', ph: 'Descrição e resultados', area: true },
    ] },
    avail: { wrap: '#docAvailRows', fields: [
      { k: 'title', ph: 'Disponibilidade' }, { k: 'text', ph: 'Detalhe (ex.: remoto, híbrido, manhã)', area: true },
    ] },
    side: { wrap: '#docSideRows', fields: [
      { k: 'title', ph: 'Título da seção' }, { k: 'text', ph: 'Conteúdo', area: true },
    ] },
    declIncome: { wrap: '#docDeclIncomeRows', fields: [
      { k: 'desc', ph: 'Origem / tipo de rendimento' }, { k: 'value', ph: 'R$ 0,00' },
    ] },
  };
  const TWENTY_SETS = ['edu', 'cert', 'award', 'exp', 'skill', 'lang', 'project', 'avail', 'side'];

  function addRepeatRow(setKey, data) {
    const cfg = REPEAT_SETS[setKey];
    if (!cfg) return;
    const wrap = document.querySelector(cfg.wrap);
    if (!wrap) return;
    const row = document.createElement('div');
    row.className = 'docgen__repeat-row';
    row.dataset.set = setKey;
    cfg.fields.forEach((f) => {
      const v = data && data[f.k] != null ? data[f.k] : '';
      if (f.area) {
        const ta = document.createElement('textarea');
        ta.rows = 2;
        ta.dataset.k = f.k;
        ta.placeholder = f.ph;
        ta.value = v;
        row.appendChild(ta);
      } else {
        const inp = document.createElement('input');
        inp.type = f.type || 'text';
        if (f.min != null) inp.min = f.min;
        if (f.max != null) inp.max = f.max;
        if (f.step != null) inp.step = f.step;
        inp.dataset.k = f.k;
        inp.placeholder = f.ph;
        inp.value = v;
        if (f.k === 'level') inp.classList.add('js-skill-level');
        row.appendChild(inp);
      }
    });
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'js-repeat-remove';
    rm.setAttribute('aria-label', 'Remover item');
    rm.textContent = '×';
    rm.addEventListener('click', () => { row.remove(); render(); saveDraft(); });
    row.appendChild(rm);
    wrap.appendChild(row);
  }

  function readRows(setKey) {
    const cfg = REPEAT_SETS[setKey];
    if (!cfg) return [];
    return $$(cfg.wrap + ' .docgen__repeat-row').map((row) => {
      const out = {};
      $$('[data-k]', row).forEach((el) => {
        let v = String(el.value || '').trim();
        if (el.dataset.k === 'level') {
          const n = Number(v);
          v = Number.isFinite(n) ? Math.max(0, Math.min(6, n)) : 0;
        }
        out[el.dataset.k] = v;
      });
      return out;
    }).filter((r) => Object.values(r).some((v) => String(v).trim() !== ''));
  }

  function setRows(setKey, arr) {
    const cfg = REPEAT_SETS[setKey];
    if (!cfg) return;
    const wrap = document.querySelector(cfg.wrap);
    if (!wrap) return;
    wrap.innerHTML = '';
    (Array.isArray(arr) ? arr : []).forEach((item) => addRepeatRow(setKey, item));
  }

  /* ---------- rascunhos ---------- */
  function readDrafts() {
    try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}') || {}; } catch { return {}; }
  }
  function writeDrafts(d) {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); } catch { /* ignore */ }
  }
  function collect(template) {
    const tpl = template || currentTemplate();
    const common = {};
    COMMON.forEach((k) => { common[k] = val(k); });
    common.accent = accent;
    common.photo = photoData;
    const fields = {};
    (TEMPLATE_FIELDS[tpl] || []).forEach((k) => { fields[k] = val(k); });
    return { common, fields };
  }
  function saveDraft(manual, template) {
    const tpl = template || currentTemplate();
    const d = readDrafts();
    const { common, fields } = collect(tpl);
    d.common = common;
    if (tpl === 'receipt') fields.items = readItems();
    if (tpl === 'declaration') fields.declIncome = readRows('declIncome');
    if (tpl === 'twenty') {
      TWENTY_SETS.forEach((k) => { fields[k] = readRows(k); });
    }
    d[tpl] = fields;
    d[tpl + ':at'] = Date.now();
    writeDrafts(d);
    if (manual) setStatus('Rascunho salvo no navegador.');
  }
  function loadDraft(silent) {
    const tpl = currentTemplate();
    const d = readDrafts();
    const stale = Boolean(prefillAt && (!d[tpl + ':at'] || d[tpl + ':at'] < prefillAt));
    // Nunca deixa campos do modelo anterior presos no formulário.
    (TEMPLATE_FIELDS[tpl] || []).forEach((k) => setVal(k, ''));
    if (tpl === 'receipt') setItems([]);
    if (tpl === 'declaration') setRows('declIncome', []);
    if (tpl === 'twenty') {
      TWENTY_SETS.forEach((k) => setRows(k, []));
    }
    if (d.common && !stale) COMMON.forEach((k) => setVal(k, d.common[k]));
    if (d.common && d.common.accent) {
      accent = d.common.accent;
      const custom = $('#docAccentCustom');
      if (custom) custom.value = accent;
      $$('#docSwatches [data-accent]').forEach((b) => {
        const active = String(b.getAttribute('data-accent')).toLowerCase() === accent.toLowerCase();
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
    photoData = d.common && typeof d.common.photo === 'string' ? d.common.photo : '';
    updatePhotoUI();
    const fields = d[tpl];
    if (fields && !stale) (TEMPLATE_FIELDS[tpl] || []).forEach((k) => setVal(k, fields[k]));
    if (!stale && tpl === 'receipt' && Array.isArray(fields && fields.items)) {
      setItems(fields.items);
    }
    if (!stale && tpl === 'declaration' && fields) {
      setRows('declIncome', fields.declIncome);
    }
    if (!stale && tpl === 'twenty' && fields) {
      TWENTY_SETS.forEach((k) => setRows(k, fields[k]));
    }
    if (el.declDate && !el.declDate.value) el.declDate.value = todayISO();
    if (el.recDate && !el.recDate.value) el.recDate.value = todayISO();
    if (el.cvDate && !el.cvDate.value) el.cvDate.value = todayISO();
    if (el.ctDate && !el.ctDate.value) el.ctDate.value = todayISO();
    NEW_DATE_IDS.forEach((k) => { if (el[k] && !el[k].value) el[k].value = todayISO(); });
    if (!silent) setStatus(stale ? 'Modelo em branco para o cliente selecionado.' : (fields ? 'Rascunho restaurado.' : 'Nenhum rascunho salvo para este modelo.'));
    render();
  }

  function clearTemplateFields() {
    const seen = new Set();
    Object.values(TEMPLATE_FIELDS).forEach((list) => list.forEach((k) => {
      if (!seen.has(k)) { seen.add(k); setVal(k, ''); }
    }));
    setItems([]);
    setRows('declIncome', []);
    TWENTY_SETS.forEach((k) => setRows(k, []));
    if (el.declDate) el.declDate.value = todayISO();
    if (el.recDate) el.recDate.value = todayISO();
    if (el.cvDate) el.cvDate.value = todayISO();
    if (el.ctDate) el.ctDate.value = todayISO();
    NEW_DATE_IDS.forEach((k) => { if (el[k]) el[k].value = todayISO(); });
  }

  function clearAllDocFields() {
    COMMON.forEach((k) => setVal(k, ''));
    clearTemplateFields();
    setPhoto('');
    setVal('docFontFamily', 'Inter');
    setVal('docFontSize', '10.5pt');
    setAccent('#0b1b33');
  }

  /* Campos indispensáveis para a validade e a clareza de cada minuta. */
  const LEGAL_REQUIRED = {
    contract: [['ctContratante', 'Contratante'], ['ctObjeto', 'Objeto'], ['ctValor', 'Valor'], ['ctPrazo', 'Prazo']],
    locacao: [['locLocador', 'Locador'], ['locLocatario', 'Locatário'], ['locImovel', 'Imóvel'], ['locAluguel', 'Aluguel'], ['locPrazo', 'Prazo']],
    'compra-venda': [['compraVendedor', 'Vendedor'], ['compraComprador', 'Comprador'], ['compraBem', 'Bem'], ['compraValor', 'Valor']],
    nda: [['ndaParte1', 'Parte 1'], ['ndaParte2', 'Parte 2'], ['ndaObjeto', 'Objeto']],
    loi: [['name', 'Remetente'], ['loiDestinatario', 'Destinatário'], ['loiObjeto', 'Objeto']],
    notificacao: [['name', 'Notificante'], ['notDestinatario', 'Notificado'], ['notFatos', 'Fatos']],
    oficio: [['name', 'Remetente'], ['ofDestinatario', 'Destinatário'], ['ofAssunto', 'Assunto'], ['ofTexto', 'Texto']],
    representacao: [['repRepresentada', 'Representada'], ['repRepresentante', 'Representante'], ['repProdutos', 'Produtos'], ['repZona', 'Zona'], ['repComissao', 'Comissão'], ['repPrazo', 'Prazo']],
  };

  /* Campos monetários que precisam ser numéricos para não gerar valores zerados. */
  const LEGAL_MONEY = {
    contract: [['ctValor', 'Valor do contrato']],
    locacao: [['locAluguel', 'Aluguel']],
    'compra-venda': [['compraValor', 'Valor da compra e venda']],
    nda: [['ndaMulta', 'Multa do NDA']],
    notificacao: [['notValor', 'Valor em aberto']],
  };

  /* Valida valores numéricos digitados com vírgula/ponto antes de gerar. */
  function validateDoc() {
    const tpl = currentTemplate();
    const missing = (LEGAL_REQUIRED[tpl] || []).filter(([key]) => !val(key)).map(([, label]) => label);
    if (missing.length) {
      setStatus('Preencha os campos obrigatórios: ' + missing.join(', ') + '.');
      return false;
    }
    const valueFields = tpl === 'receipt' ? [['amount', 'Valor do recibo']] : (LEGAL_MONEY[tpl] || []);
    for (const [key, label] of valueFields) {
      const raw = val(key);
      const n = parseNumber(raw);
      if (raw !== '' && (n === null || !Number.isFinite(n) || n < 0)) {
        setStatus(label + ' inválido. Use um número como 150,00.');
        return false;
      }
    }
    if (tpl === 'receipt') {
      const bad = readItems().find((it) => it.unit != null && (!Number.isFinite(it.unit) || it.unit < 0));
      if (bad) {
        setStatus('Valor unitário inválido em “' + (bad.desc || 'item') + '”. Use um número como 17,50.');
        return false;
      }
    }
    return true;
  }

  /* ---------- modelo ---------- */
  function currentTemplate() { return el.template.value; }

  function seedNewTemplateFields() {
    const name = val('name');
    const city = val('city') || 'São Paulo/SP';
    const doc = val('document');
    const party = { ctContratante: name, locLocatario: name, ndaParte1: name, repRepresentante: name, compraComprador: name };
    const partyDoc = { ctDoc: doc, procOutorganteDoc: doc, vincCpf: doc, reqDoc: doc, ndaParte1Doc: doc, compraCompradorDoc: doc, locLocatarioDoc: doc, repRepresentanteDoc: doc };
    Object.keys(partyDoc).forEach((k) => { if (!val(k) && partyDoc[k]) setVal(k, partyDoc[k]); });
    Object.keys(party).forEach((k) => { if (!val(k) && party[k]) setVal(k, party[k]); });
    if (!val('ctEmail') && val('email')) setVal('ctEmail', val('email'));
    ['procCity', 'vincCity', 'demCity', 'locCity', 'reqCity', 'ndaCity', 'loiCity', 'notCity', 'ofCity', 'repCity', 'compraCity']
      .forEach((k) => { if (!val(k)) setVal(k, city); });
    if (!val('docFontFamily')) setVal('docFontFamily', 'Inter');
    if (!val('docFontSize')) setVal('docFontSize', '10.5pt');
  }

  function filterTemplates(query) {
    const sel = el.template;
    const norm = String(query || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    let first = null;
    [...sel.options].forEach((opt) => {
      const text = opt.textContent.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const match = !norm || (norm.length <= 3
        ? text.split(/[^a-z0-9]+/).filter(Boolean).some((t) => t.startsWith(norm))
        : text.includes(norm));
      opt.hidden = !match;
      if (match && !first) first = opt;
    });
    [...sel.querySelectorAll('optgroup')].forEach((group) => {
      group.hidden = ![...group.querySelectorAll('option')].some((o) => !o.hidden);
    });
    if (sel.selectedOptions[0] && sel.selectedOptions[0].hidden && first) {
      sel.value = first.value;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function applyVisibility() {
    const t = currentTemplate();
    const isCv = t === 'classic' || t === 'modern' || t === 'firstjob' || t === 'twenty';
    $$('[data-doc-group]').forEach((fs) => {
      const g = fs.getAttribute('data-doc-group');
      if (g === 'cv') fs.hidden = !isCv;
      else if (g === 'classic') fs.hidden = !(t === 'classic' || t === 'modern');
      else fs.hidden = g !== t;
    });
    const docxBtn = document.getElementById('docDownloadDocxBtn');
    if (docxBtn) docxBtn.hidden = t !== 'twenty';
  }

  function render() {
    const t = currentTemplate();
    applyVisibility();
    syncDeclIncomeUI();
    const html = t === 'classic' ? renderClassic()
      : t === 'modern' ? renderModern()
      : t === 'twenty' ? renderTwenty()
      : t === 'firstjob' ? renderFirstJob()
      : t === 'cover' ? renderCover()
      : t === 'declaration' ? renderDeclaration()
      : t === 'contract' ? renderContract()
      : t === 'procuracao' ? renderProcuracao()
      : t === 'vinculo' ? renderVinculo()
      : t === 'demissao' ? renderDemissao()
      : t === 'locacao' ? renderLocacao()
      : t === 'requerimento' ? renderRequerimento()
      : t === 'nda' ? renderNda()
      : t === 'loi' ? renderLoi()
      : t === 'notificacao' ? renderNotificacao()
      : t === 'oficio' ? renderOficio()
      : t === 'compra-venda' ? renderCompraVenda()
      : t === 'representacao' ? renderRepresentacao()
      : renderReceipt();
    updateItemsTotal();
    preview.innerHTML = html;
    if (t === 'twenty') fitTwentySheets();
  }

  /* Mantém o currículo de 2 colunas dentro das 2 páginas A4: se a coluna
     lateral da página 1 passar da altura, move os cartões marcados para a
     página 2; se ainda faltar espaço, aplica o modo compacto. */
  function fitTwentySheets() {
    const sheets = preview.querySelectorAll('.doc-sheet.doc-21');
    if (sheets.length < 2) return;
    const side1 = sheets[0].querySelector('.doc-21__side');
    const side2 = sheets[1].querySelector('.doc-21__side');
    const footer2 = side2 ? side2.querySelector('.doc-21__footer') : null;
    if (side1 && side2 && footer2 && side1.clientHeight > 0) {
      const movable = $$('[data-cv-move]', side1);
      const moved = [];
      for (let i = movable.length - 1; i >= 0; i -= 1) {
        if (side1.scrollHeight <= side1.clientHeight + 1) break;
        moved.unshift(movable[i]);
        movable[i].remove();
      }
      const anchor = side2.querySelector('.doc-21__card--anchor') || footer2;
      moved.forEach((card) => side2.insertBefore(card, anchor));
    }
    [side1, side2].forEach((side) => {
      if (side && side.clientHeight > 0 && side.scrollHeight > side.clientHeight + 1) side.classList.add('is-dense');
    });
    sheets.forEach((sheet) => {
      const main = sheet.querySelector('.doc-21__main');
      if (main && main.clientHeight > 0 && main.scrollHeight > main.clientHeight + 1) main.classList.add('is-dense');
    });
  }
  window.__kouraFitTwentySheets = fitTwentySheets;

  function contactSpans() {
    return [val('city'), fmtPhone(val('phone')), val('email'), val('linkedin')]
      .filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('');
  }

  function renderClassic() {
    const name = val('name') || 'Nome do Cliente';
    const objetivo = val('objetivo');
    const resumo = val('resumo');
    const exp = lines(val('experiencia'));
    const form = lines(val('formacao'));
    const skills = splitList(val('competencias'));

    const expHtml = exp.map((line) => {
      const m = line.match(/^(.{2,90}?)\s+[—–-]\s+(.+)$/);
      return m ? `<p><strong>${esc(m[1])}</strong> — ${esc(m[2])}</p>` : `<p>${esc(line)}</p>`;
    }).join('');

    return `
      <article class="doc-sheet doc-classic" style="${accentStyle()}${cvFontStyle()}">
        <header class="doc-head-row">
          <div class="doc-head-row__main">
            <h1>${esc(name)}</h1>
            <p class="doc-classic__contact">${contactSpans()}</p>
          </div>
          ${photoTag('doc-photo', 'Foto de ' + name)}
        </header>
        ${objetivo ? `<section><h2>Objetivo Profissional</h2><p>${esc(objetivo)}</p></section>` : ''}
        ${resumo ? `<section><h2>Resumo</h2><p>${esc(resumo)}</p></section>` : ''}
        ${exp.length ? `<section><h2>Experiência Profissional</h2><div class="doc-classic__entries">${expHtml}</div></section>` : ''}
        ${form.length ? `<section><h2>Formação Acadêmica</h2><div class="doc-classic__entries">${form.map((l) => `<p>${esc(l)}</p>`).join('')}</div></section>` : ''}
        ${skills.length ? `<section><h2>Competências</h2><ul class="doc-classic__skills">${skills.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></section>` : ''}
      </article>`;
  }

  function renderModern() {
    const name = val('name') || 'Nome do Cliente';
    const objetivo = val('objetivo');
    const resumo = val('resumo');
    const exp = lines(val('experiencia'));
    const form = lines(val('formacao'));
    const skills = splitList(val('competencias'));
    const contact = [val('city'), fmtPhone(val('phone')), val('email'), val('linkedin')]
      .filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('');

    const entries = (arr) => arr.map((line) => {
      const m = line.match(/^(.{2,90}?)\s+[—–-]\s+(.+)$/);
      return m ? `<p><strong>${esc(m[1])}</strong> — ${esc(m[2])}</p>` : `<p>${esc(line)}</p>`;
    }).join('');

    return `
      <article class="doc-sheet doc-modern" style="${accentStyle()}${cvFontStyle()}">
        <header class="doc-modern__head doc-head-row">
          <div class="doc-head-row__main">
            <h1>${esc(name)}</h1>
            <p class="doc-modern__contact">${contact}</p>
          </div>
          ${photoTag('doc-photo', 'Foto de ' + name)}
        </header>
        ${objetivo ? `<section class="doc-modern__row"><h2>Objetivo</h2><div><p>${esc(objetivo)}</p></div></section>` : ''}
        ${resumo ? `<section class="doc-modern__row"><h2>Resumo</h2><div><p>${esc(resumo)}</p></div></section>` : ''}
        ${exp.length ? `<section class="doc-modern__row"><h2>Experiência</h2><div class="doc-classic__entries">${entries(exp)}</div></section>` : ''}
        ${form.length ? `<section class="doc-modern__row"><h2>Formação</h2><div class="doc-classic__entries">${entries(form)}</div></section>` : ''}
        ${skills.length ? `<section class="doc-modern__row"><h2>Competências</h2><div><ul class="doc-classic__skills">${skills.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></section>` : ''}
      </article>`;
  }

  // Aspas simples: o stack entra em um atributo style="..." e aspas duplas
  // quebrariam o valor antes de --cv-font-size.
  const CV_FONT_STACKS = {
    Inter: "Inter, 'Segoe UI', Arial, sans-serif",
    Arial: 'Arial, Helvetica, sans-serif',
    Georgia: "Georgia, 'Times New Roman', serif",
    "'Times New Roman', Times, serif": "'Times New Roman', Times, serif",
  };
  function cvFontStyle() {
    const family = CV_FONT_STACKS[val('docFontFamily')] || CV_FONT_STACKS.Inter;
    const size = /^[0-9.]+pt$/.test(val('docFontSize')) ? val('docFontSize') : '10.5pt';
    return `--cv-font:${family};--cv-font-size:${size};`;
  }
  function cvUrl(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    if (/^(https?:|mailto:|tel:)/i.test(raw)) return raw;
    return 'https://' + raw.replace(/^\/+/, '');
  }
  function cvDisplayUrl(value) {
    return String(value || '').replace(/^https?:\/\//i, '').replace(/\/$/, '');
  }
  /* Número brasileiro -> wa.me. Aceita +55, DDD e máscara. Só considera que
     o número já tem o país quando passa de 11 dígitos (evita confundir DDD 55). */
  function cvWaNumber(value) {
    const digits = String(value || '').replace(/\D/g, '');
    if (digits.length < 10) return '';
    if (digits.length >= 12 && digits.startsWith('55')) return digits;
    return '55' + digits;
  }
  function cvWaLink(value) {
    const number = cvWaNumber(value);
    return number ? 'https://wa.me/' + number : '';
  }
  const CV_ICONS = {
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
    pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>',
    linkedin: '<rect x="3" y="9" width="4" height="12"/><circle cx="5" cy="5" r="2"/><path d="M11 21v-7a4 4 0 0 1 8 0v7"/><path d="M11 9h4v2"/>',
    github: '<path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.9a3.4 3.4 0 0 0-1-2.6c3.1-.3 6.5-1.5 6.5-7A5.4 5.4 0 0 0 20 3.8 5 5 0 0 0 19.9 1S18.6.6 16 2.4a13.3 13.3 0 0 0-7 0C6.4.6 5.1 1 5.1 1A5 5 0 0 0 5 3.8a5.4 5.4 0 0 0-1.5 3.7c0 5.5 3.4 6.7 6.5 7a3.4 3.4 0 0 0-1 2.6V22"/>',
    chat: '<path d="M21 11.5a8.4 8.4 0 0 1-9 8.5 9.5 9.5 0 0 1-4-.9L3 21l1.9-4.5A8.4 8.4 0 0 1 3 11.5 8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5z"/>',
    layers: '<path d="m12 2 9 5-9 5-9-5 9-5z"/><path d="m3 12 9 5 9-5M3 17l9 5 9-5"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3A5 5 0 0 0 13.5 3l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3A5 5 0 0 0 10.5 21l1.7-1.7"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  };
  function cvIcon(name) {
    const body = CV_ICONS[name] || CV_ICONS.link;
    return `<svg class="doc-21__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }
  function cvContact(kind, label, value, href) {
    if (!value) return '';
    const link = href && /^(https?:|mailto:|tel:)/i.test(href);
    const external = /^https?:/i.test(href || '');
    const inner = `${cvIcon(kind)}<span class="doc-21__contact-copy"><small>${esc(label)}</small><strong>${esc(value)}</strong></span>`;
    return link
      ? `<a class="doc-21__contact" href="${esc(href)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${inner}</a>`
      : `<div class="doc-21__contact">${inner}</div>`;
  }
  function cvQr(url, label) {
    const target = cvUrl(url) || 'https://kouradigital.com';
    if (typeof qrcode !== 'function') return '';
    try {
      const qr = qrcode(0, 'M');
      qr.addData(target);
      qr.make();
      const caption = label || cvDisplayUrl(target);
      return `<div class="doc-21__qr"><a href="${esc(target)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir ${esc(caption)}" title="${esc(caption)}">${qr.createSvgTag({ cellSize: 3, margin: 1, scalable: true, alt: 'QR code para ' + target })}</a><span>${esc(caption)}</span></div>`;
    } catch { return ''; }
  }
  function cvHead(pt, alt) {
    return `<h2>${esc(pt)}<span class="doc-21__h2-alt">${esc(alt)}</span></h2>`;
  }
  function cvEntry(it, opts) {
    const o = opts || {};
    const title = it.title || (o.titleFromDesc ? it.desc : '') || '';
    const desc = it.title ? it.desc : (o.descFallback ? it.desc : '');
    return `<div class="doc-21__entry">
      <span class="doc-21__period">${esc(it.period || '')}</span>
      <div class="doc-21__entry-body">
        ${title ? `<strong class="doc-21__entry-title">${esc(title)}</strong>` : ''}
        ${it.org ? `<span class="doc-21__org">${esc(it.org)}</span>` : ''}
        ${it.focus ? `<p class="doc-21__focus"><strong>Foco:</strong> ${esc(it.focus)}</p>` : ''}
        ${desc ? `<p class="doc-21__desc">${esc(desc)}</p>` : ''}
        ${it.text ? `<p class="doc-21__desc">${esc(it.text)}</p>` : ''}
      </div>
    </div>`;
  }
  function cvBars(name, level, note) {
    const lvl = Math.max(0, Math.min(6, Number(level) || 0));
    const full = Math.floor(lvl);
    const half = lvl - full >= 0.5;
    let cells = '';
    for (let i = 0; i < 6; i += 1) {
      const cls = i < full ? ' is-on' : (i === full && half ? ' is-half' : '');
      cells += `<i class="${cls.trim()}"></i>`;
    }
    return `<div class="doc-21__skill"><div class="doc-21__skill-top"><span>${esc(name)}</span>${note ? `<small>${esc(note)}</small>` : ''}</div><span class="doc-21__bar" role="img" aria-label="${esc(name)}: ${lvl} de 6">${cells}</span></div>`;
  }

  function renderTwenty() {
    const name = val('name') || 'Nome do Cliente';
    const job = val('t21Job');
    const about = val('t21About');
    const other = val('t21Other');
    const mail = val('email');
    const phone = val('t21Phone') || fmtPhone(val('phone'));
    const address = val('t21Address');
    const site = val('t21Site');
    const linkedin = val('t21Linkedin');
    const github = val('t21Github');
    const skype = val('t21Skype');
    const stack = val('t21Stack');
    const birth = val('t21Birth');
    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
    const waLink = cvWaLink(phone);

    const edu = readRows('edu').filter((r) => r.title || r.org || r.desc || r.period);
    const exp = readRows('exp').filter((r) => r.title || r.org || r.desc || r.period || r.focus);
    const cert = readRows('cert').filter((r) => r.desc || r.org || r.period);
    const awards = readRows('award').filter((r) => r.text || r.period);
    const skills = readRows('skill').filter((s) => s.name);
    const langs = readRows('lang').filter((s) => s.name);
    const projects = readRows('project').filter((p) => p.title || p.desc || p.org);
    const avail = readRows('avail').filter((a) => a.title || a.text);
    const sides = readRows('side').filter((s) => s.title || s.text);

    const expPage1 = exp.slice(0, 3);
    const expPage2 = exp.slice(3);
    const eduPage1 = edu.slice(0, 2);
    const eduPage2 = edu.slice(2);

    const qrInput = val('t21QrUrl');
    const qrInputIsPhone = Boolean(qrInput) && /^[+\d\s().-]+$/.test(qrInput) && Boolean(cvWaNumber(qrInput));
    let qrTarget = '';
    let qrLabel = '';
    if (qrInput && qrInputIsPhone) { qrTarget = cvWaLink(qrInput); qrLabel = 'WhatsApp'; }
    else if (qrInput) { qrTarget = cvUrl(qrInput); qrLabel = cvDisplayUrl(qrTarget); }
    else if (waLink) { qrTarget = waLink; qrLabel = 'WhatsApp'; }
    else { qrTarget = cvUrl(site) || cvUrl(linkedin) || 'https://kouradigital.com'; qrLabel = cvDisplayUrl(qrTarget); }

    const contacts = [
      phone ? cvContact('phone', 'Telefone / WhatsApp', phone, waLink) : '',
      mail ? cvContact('mail', 'E-mail', mail, 'mailto:' + mail) : '',
      birth ? cvContact('calendar', 'Nascimento', birth, '') : '',
      address ? cvContact('pin', 'Endereço', address, 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address)) : '',
      site ? cvContact('globe', 'Site', cvDisplayUrl(site), cvUrl(site)) : '',
      linkedin ? cvContact('linkedin', 'LinkedIn', cvDisplayUrl(linkedin), cvUrl(linkedin)) : '',
      github ? cvContact('github', 'GitHub', cvDisplayUrl(github), cvUrl(github)) : '',
      skype ? cvContact('chat', 'Skype', skype, cvUrl(skype)) : '',
      stack ? cvContact('layers', 'Stack Overflow', stack, cvUrl(stack)) : '',
    ].filter(Boolean).join('');

    const footer = (n) => `<div class="doc-21__footer"><span>${esc(name)} · Currículo</span><span>Página ${n} de 2</span></div>`;
    const photo = photoData
      ? `<div class="doc-21__photo"><img src="${photoData}" alt="Foto de ${esc(name)}" /></div>`
      : `<div class="doc-21__photo doc-21__photo--initials" aria-hidden="true">${esc(initials || 'K')}</div>`;

    const page1Main = `
      ${expPage1.length ? `<section class="doc-21__section">${cvHead('Experiências', 'Experiences')}${expPage1.map((it) => cvEntry(it)).join('')}</section>` : ''}
      ${eduPage1.length ? `<section class="doc-21__section">${cvHead('Formação', 'Education')}${eduPage1.map((it) => cvEntry(it, { titleFromDesc: true })).join('')}</section>` : ''}
      ${!expPage1.length && !eduPage1.length ? `<section class="doc-21__section">${cvHead('Experiências', 'Experiences')}<p class="doc-21__empty">Preencha experiências, formação e habilidades no formulário ao lado. O modelo mantém duas páginas A4 com colunas independentes.</p></section>` : ''}`;

    const page2Main = `
      ${cert.length ? `<section class="doc-21__section">${cvHead('Certificações', 'Certifications')}${cert.map((it) => cvEntry(it, { titleFromDesc: true })).join('')}</section>` : ''}
      ${projects.length ? `<section class="doc-21__section">${cvHead('Projetos', 'Projects')}${projects.map((it) => cvEntry(it)).join('')}</section>` : ''}
      ${expPage2.length ? `<section class="doc-21__section">${cvHead('Experiências', 'Experiences')}${expPage2.map((it) => cvEntry(it)).join('')}</section>` : ''}
      ${eduPage2.length ? `<section class="doc-21__section">${cvHead('Formação', 'Education')}${eduPage2.map((it) => cvEntry(it, { titleFromDesc: true })).join('')}</section>` : ''}
      ${awards.length ? `<section class="doc-21__section">${cvHead('Prêmios', 'Awards')}${awards.map((it) => cvEntry(it, { titleFromDesc: true })).join('')}</section>` : ''}
      ${other ? `<section class="doc-21__section">${cvHead('Outras informações', 'Other information')}<p class="doc-21__desc">${esc(other).replace(/\n/g, '<br/>')}</p></section>` : ''}
      ${!cert.length && !projects.length && !expPage2.length && !eduPage2.length && !awards.length && !other ? `<section class="doc-21__section">${cvHead('Certificações', 'Certifications')}<p class="doc-21__empty">Adicione certificações, projetos e experiências complementares para preencher a página 2.</p></section>` : ''}`;

    const page2Side = `
      ${avail.length ? `<section class="doc-21__card">${cvHead('Disponibilidade', 'Availability')}${avail.map((a) => `<p class="doc-21__avail"><strong>${esc(a.title || '')}</strong>${a.text ? `<br/>${esc(a.text)}` : ''}</p>`).join('')}</section>` : ''}
      ${sides.map((s) => `<section class="doc-21__card">${cvHead(s.title || 'Informação', 'Info')}<p class="doc-21__desc">${esc(s.text || '')}</p></section>`).join('')}
      ${contacts ? `<section class="doc-21__card doc-21__card--anchor"><h2>Contato</h2><div class="doc-21__contacts">${contacts}</div></section>` : ''}
      ${!contacts && !avail.length && !sides.length ? `<section class="doc-21__card">${cvHead('Habilidades', 'Skills')}<p class="doc-21__empty">Inclua habilidades e idiomas com nível de 0 a 6 para exibir as barras nesta página.</p></section>` : ''}
      ${footer(2)}`;

    return `
      <article class="doc-sheet doc-21" style="${accentStyle()}${cvFontStyle()}">
        <aside class="doc-21__side">
          ${photo}
          <span class="doc-21__kicker">Currículo</span>
          <h1>${esc(name)}</h1>
          ${job ? `<p class="doc-21__job">${esc(job)}</p>` : ''}
          ${about ? `<section class="doc-21__card"><h2>Sobre mim</h2><p class="doc-21__desc">${esc(about)}</p></section>` : ''}
          ${skills.length ? `<section class="doc-21__card" data-cv-move>${cvHead('Habilidades', 'Skills')}${skills.map((s) => cvBars(s.name, s.level)).join('')}</section>` : ''}
          ${langs.length ? `<section class="doc-21__card" data-cv-move>${cvHead('Idiomas', 'Languages')}${langs.map((s) => cvBars(s.name, s.level, s.note)).join('')}</section>` : ''}
          ${contacts ? `<section class="doc-21__card doc-21__card--anchor"><h2>Contato</h2><div class="doc-21__contacts">${contacts}</div></section>` : ''}
          ${footer(1)}
        </aside>
        <main class="doc-21__main">${page1Main}</main>
      </article>
      <article class="doc-sheet doc-21" style="${accentStyle()}${cvFontStyle()}">
        <aside class="doc-21__side">${page2Side}</aside>
        <main class="doc-21__main doc-21__main--p2">
          <div class="doc-21__p2top">
            <div class="doc-21__p2id">
              <span class="doc-21__kicker">Currículo · Página 2</span>
              <h1>${esc(name)}</h1>
              ${job ? `<p class="doc-21__job">${esc(job)}</p>` : ''}
            </div>
            ${cvQr(qrTarget, qrLabel)}
          </div>
          ${page2Main}
        </main>
      </article>`;
  }

  function renderFirstJob() {
    const name = val('name') || 'Nome do Cliente';
    const objetivo = val('fjObjetivo');
    const cursos = lines(val('fjCursos'));
    const disp = val('fjDisponibilidade');
    const hab = splitList(val('fjHabilidades'));

    return `
      <article class="doc-sheet doc-fj" style="${accentStyle()}${cvFontStyle()}">
        <header class="doc-head-row">
          <div class="doc-head-row__main">
            <h1>${esc(name)}</h1>
            <p class="doc-classic__contact">${contactSpans()}</p>
          </div>
          ${photoTag('doc-photo', 'Foto de ' + name)}
        </header>
        ${objetivo ? `<section class="doc-fj__obj"><h2>Objetivo</h2><p>${esc(objetivo)}</p></section>` : ''}
        ${cursos.length ? `<section><h2>Cursos Complementares</h2><ul>${cursos.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></section>` : ''}
        ${disp ? `<section><h2>Disponibilidade</h2><span class="doc-fj__avail">${esc(disp)}</span></section>` : ''}
        ${hab.length ? `<section><h2>Habilidades Práticas</h2><ul class="doc-fj__skills">${hab.map((h) => `<li>${esc(h)}</li>`).join('')}</ul></section>` : ''}
      </article>`;
  }

  function isIncomeTaxDecl() {
    return val('declType') === 'Declaração de Imposto de Renda';
  }
  function declIncomeTotal() {
    return readRows('declIncome').reduce((sum, r) => {
      const n = parseNumber(r.value);
      return sum + (Number.isFinite(n) ? n : 0);
    }, 0);
  }
  function updateDeclIncomeTotal() {
    const elTotal = document.getElementById('docDeclIncomeTotal');
    if (elTotal) elTotal.textContent = money(declIncomeTotal());
  }
  function syncDeclIncomeUI() {
    const wrap = document.getElementById('docDeclIncomeWrap');
    if (wrap) wrap.hidden = !isIncomeTaxDecl();
    updateDeclIncomeTotal();
  }

  function renderDeclaration() {
    const title = val('declType') || 'Declaração';
    const body = lines(val('declBody'));
    const name = val('name') || 'Nome do Cliente';
    const doc = val('declDoc');
    const city = val('declCity') || 'São Paulo/SP';
    const date = shortDate(val('declDate'));

    if (isIncomeTaxDecl()) {
      const rows = readRows('declIncome').filter((r) => r.desc || r.value);
      const total = declIncomeTotal();
      const year = val('declYear');
      const period = val('declPeriod');
      const intro = body.length
        ? body.map((p) => `<p class="doc-decl__body">${esc(p)}</p>`).join('')
        : `<p class="doc-decl__body">Declaro, para os devidos fins, que os rendimentos e valores relacionados a seguir são de minha inteira responsabilidade e encontram-se declarados conforme a legislação vigente.</p>`;
      const periodLine = (year || period)
        ? `<p class="doc-decl__body"><strong>Exercício:</strong> ${esc(year || '—')}${period ? ` &nbsp;·&nbsp; <strong>Período:</strong> ${esc(period)}` : ''}</p>`
        : '';
      const valueRows = rows.length
        ? rows.map((r) => `<tr><td>${esc(r.desc || '—')}</td><td class="doc-num">${esc(r.value || '—')}</td></tr>`).join('')
        : '<tr><td colspan="2" class="doc-muted">Nenhum valor informado. Adicione valores no formulário.</td></tr>';
      return `
      <article class="doc-sheet doc-decl">
        <h1 class="doc-decl__title">DECLARAÇÃO DE IMPOSTO DE RENDA</h1>
        ${intro}
        ${periodLine}
        <table class="doc-receipt__items">
          <thead><tr><th>Origem / tipo de rendimento</th><th class="doc-num">Valor</th></tr></thead>
          <tbody>${valueRows}</tbody>
          <tfoot><tr><th>Total declarado</th><th class="doc-num">${money(total)}</th></tr></tfoot>
        </table>
        <p class="doc-decl__body doc-muted">Documento informativo de preenchimento manual. Não substitui a declaração oficial apresentada à Receita Federal.</p>
        <p class="doc-decl__city">${esc(city)}, ${esc(date)}.</p>
        <div class="doc-decl__sign">
          <span class="doc-decl__line"></span>
          <strong>${esc(name)}</strong>
          ${doc ? `<span>${esc(doc)}</span>` : ''}
        </div>
      </article>`;
    }

    return `
      <article class="doc-sheet doc-decl">
        <h1 class="doc-decl__title">${esc(title.toUpperCase())}</h1>
        ${body.length ? body.map((p) => `<p class="doc-decl__body">${esc(p)}</p>`).join('') : '<p class="doc-decl__body doc-muted">Preencha o corpo da declaração no formulário.</p>'}
        <p class="doc-decl__city">${esc(city)}, ${esc(date)}.</p>
        <div class="doc-decl__sign">
          <span class="doc-decl__line"></span>
          <strong>${esc(name)}</strong>
          ${doc ? `<span>${esc(doc)}</span>` : ''}
        </div>
      </article>`;
  }

  function renderReceipt() {
    const name = val('name') || 'Cliente';
    const phone = val('phone');
    const protocol = val('protocol');
    const items = readItems();
    const obs = lines(val('serviceDesc'));
    const amount = val('amount');
    const pay = val('pay');
    const city = val('recCity') || 'São Paulo/SP';
    const date = shortDate(val('recDate'));
    const amountNumber = parseNumber(amount);
    const total = amount !== '' && Number.isFinite(amountNumber) ? amountNumber : itemsTotal();

    const itemRows = items.map((it) => {
      const line = it.unit != null ? money(it.unit * it.qty) : '—';
      const unit = it.unit != null ? money(it.unit) : '—';
      return `<tr><td>${esc(it.desc)}</td><td class="doc-num">${it.qty}</td><td class="doc-num">${unit}</td><td class="doc-num">${line}</td></tr>`;
    }).join('');

    const table = items.length
      ? `<table class="doc-receipt__items">
          <thead><tr><th>Descrição</th><th class="doc-num">Qtd</th><th class="doc-num">Valor unit.</th><th class="doc-num">Total</th></tr></thead>
          <tbody>${itemRows}</tbody>
        </table>`
      : `<table><tbody><tr><th>Serviço prestado</th><td>${obs.length ? obs.map((d) => esc(d)).join('<br/>') : '—'}</td></tr></tbody></table>`;

    return `
      <article class="doc-sheet doc-receipt">
        <header class="doc-receipt__head">
          <div class="doc-receipt__brand">KŌURA IMPRESSÕES<span>Serviços de Auxílio Digital à População & Presentes</span></div>
          <div class="doc-receipt__phone">+55 11 99542-5863<br/>Atendimento exclusivo via WhatsApp</div>
        </header>

        <h1 class="doc-receipt__title">Recibo de Serviço</h1>

        <div class="doc-receipt__parties">
          <div>
            <span>De</span>
            <strong>Kōura Impressões</strong>
            +55 11 99542-5863<br/>Atendimento via WhatsApp
          </div>
          <div>
            <span>Para</span>
            <strong>${esc(name)}</strong>
            ${esc(fmtPhone(phone) || '—')}${val('email') ? '<br/>' + esc(val('email')) : ''}
          </div>
        </div>

        <p class="doc-receipt__meta"><strong>Protocolo:</strong> ${protocol ? esc(protocol) : '—'} &nbsp;·&nbsp; <strong>Data:</strong> ${esc(date)}</p>

        ${table}

        <div class="doc-receipt__total"><span>Valor pago</span><strong>${total ? money(total) : 'R$ —'}</strong></div>
        <p class="doc-receipt__meta">Forma de pagamento: ${esc(pay || '—')}</p>
        ${obs.length && items.length ? `<p class="doc-receipt__meta">${obs.map((d) => esc(d)).join('<br/>')}</p>` : ''}

        <p class="doc-receipt__city">${esc(city)}, ${esc(date)}.</p>

        <div class="doc-receipt__sign">
          <span class="doc-decl__line"></span>
          Kōura Impressões · +55 11 99542-5863
        </div>
      </article>`;
  }

  function renderCover() {
    const name = val('name') || 'Nome do Cliente';
    const empresa = val('cvEmpresa');
    const vaga = val('cvVaga');
    const body = lines(val('cvBody'));
    const city = val('cvCity') || 'São Paulo/SP';
    const date = shortDate(val('cvDate'));

    return `
      <article class="doc-sheet doc-cover">
        <header class="doc-cover__head">
          <h1>${esc(name)}</h1>
          <p class="doc-classic__contact">${contactSpans()}</p>
        </header>

        <p class="doc-cover__date">${esc(city)}, ${esc(date)}.</p>

        ${(empresa || vaga) ? `<div class="doc-cover__to">
          ${empresa ? `<strong>${esc(empresa)}</strong>` : ''}
          ${vaga ? `<span>Ref.: ${esc(vaga)}</span>` : ''}
        </div>` : ''}

        <p>Prezado(a)${empresa ? ' responsável pela ' + esc(empresa) : ''},</p>

        ${body.length ? body.map((p) => `<p>${esc(p)}</p>`).join('') : '<p>Escreva aqui sua apresentação e motivação para a vaga.</p>'}

        <p class="doc-cover__close">Atenciosamente,</p>
        <p class="doc-cover__sign"><strong>${esc(name)}</strong><br/>${esc(fmtPhone(val('phone')))} · ${esc(val('email'))}</p>
      </article>`;
  }

  /* ---------- base dos documentos legais ---------- */
  function legalText(html, cls) {
    return `<p class="${cls || 'doc-legal__text'}">${html}</p>`;
  }
  function legalClause(num, title, html) {
    return `<section class="doc-legal__clause"><h2>${esc(num)}. ${esc(title)}</h2>${html}</section>`;
  }
  function legalList(items) {
    const list = (items || []).filter(Boolean);
    return list.length ? `<ul class="doc-legal__list">${list.map((t) => `<li>${t}</li>`).join('')}</ul>` : '';
  }
  function legalParty(label, name, doc, address, email) {
    const bits = [];
    if (doc) bits.push('inscrito(a) no CPF/CNPJ sob nº ' + esc(doc));
    if (address) bits.push(esc(address));
    if (email) bits.push('e-mail ' + esc(email));
    return `<p class="doc-legal__text"><strong>${esc(label)}:</strong> ${esc(name || '—')}${bits.length ? ', ' + bits.join(', ') : ''}.</p>`;
  }
  function legalSign2(a, b) {
    const one = (p) => `<div><span class="doc-decl__line"></span><strong>${esc((p && p.name) || '—')}</strong>${p && p.doc ? `<span>${esc(p.doc)}</span>` : ''}${p && p.role ? `<span>${esc(p.role)}</span>` : ''}</div>`;
    return `<div class="doc-contract__sign doc-legal__sign2">${one(a || {})}${one(b || {})}</div>`;
  }
  function legalTitleBlock(title, subtitle) {
    return `<header class="doc-legal__head"><h1 class="doc-contract__title">${esc(title)}</h1>${subtitle ? `<p class="doc-legal__sub">${esc(subtitle)}</p>` : ''}</header>`;
  }
  function legalWitnesses() {
    return `<div class="doc-legal__witnesses"><p class="doc-legal__witness-title">TESTEMUNHAS</p><div class="doc-legal__witness-grid"><div><span class="doc-decl__line"></span><span>Nome: ______________________________</span><span>CPF: ____________________</span></div><div><span class="doc-decl__line"></span><span>Nome: ______________________________</span><span>CPF: ____________________</span></div></div></div>`;
  }

  function renderContract() {
    const contratante = val('ctContratante') || 'Contratante';
    const cDoc = val('ctDoc');
    const cEnd = val('ctEndereco');
    const cMail = val('ctEmail') || val('email');
    const contratada = val('ctContratadaNome') || 'Kōura Impressões';
    const kDoc = val('ctContratadaDoc');
    const kEnd = val('ctContratadaEnd');
    const objeto = val('ctObjeto');
    const escopo = val('ctEscopo');
    const valorText = val('ctValor') ? money(val('ctValor')) : 'valor a ser ajustado entre as partes';
    const pagamento = val('ctPagamento') || 'à vista, mediante aprovação do orçamento';
    const prazo = val('ctPrazo') || 'a ser definido entre as partes';
    const inicio = shortDate(val('ctInicio'));
    const multa = val('ctMulta') || '2% (dois por cento) sobre o valor total';
    const foro = val('ctForo') || val('ctCity') || 'São Paulo/SP';
    const rescisao = val('ctRescisao');
    const city = val('ctCity') || 'São Paulo/SP';
    const date = shortDate(val('ctDate')) || shortDate(todayISO());

    return `<article class="doc-sheet doc-contract doc-legal">
      ${legalTitleBlock('CONTRATO DE PRESTAÇÃO DE SERVIÇOS', 'Instrumento particular de prestação de serviços')}
      ${legalText('Pelo presente instrumento particular, as partes abaixo qualificadas celebram contrato de prestação de serviços, que se regerá pelos arts. 104, 107, 421, 422, 425 e 593 a 609 do Código Civil, pela Lei nº 8.078/1990 (CDC), quando aplicável, e pela Lei nº 13.709/2018 (LGPD).')}
      ${legalClause('1', 'DAS PARTES', `${legalParty('CONTRATANTE', contratante, cDoc, cEnd, cMail)}${legalParty('CONTRATADA', contratada, kDoc, kEnd, '')}${legalText('As partes declaram que são capazes e que possuem poderes para celebrar este contrato.')}`)}
      ${legalClause('2', 'DO OBJETO', `${legalText(`A CONTRATADA prestará à CONTRATANTE o serviço de <strong>${esc(objeto || '—')}</strong>.`)}${escopo ? legalText(`<strong>Escopo e entregáveis:</strong> ${esc(escopo)}`) : ''}`)}
      ${legalClause('3', 'DO PRAZO E DA EXECUÇÃO', `${legalText(`O prazo de execução é de <strong>${esc(prazo)}</strong>${inicio ? `, com início previsto em <strong>${esc(inicio)}</strong>` : ''}, contado do recebimento dos documentos e informações necessários, não podendo exceder 4 (quatro) anos, nos termos do art. 598 do Código Civil.`)}${legalText('Alterações de escopo serão previamente orçadas e somente produzirão efeitos após aprovação escrita da CONTRATANTE.')}`)}
      ${legalClause('4', 'DO PREÇO E DA FORMA DE PAGAMENTO', `${legalText(`Pelo serviço descrito, a CONTRATANTE pagará à CONTRATADA o valor de <strong>${esc(valorText)}</strong>, ${esc(pagamento)}.`)}${legalText('O atraso no pagamento sujeitará a parte inadimplente a correção monetária, juros de mora de 1% (um por cento) ao mês e multa de 2% (dois por cento), sem prejuízo de perdas e danos.')}`)}
      ${legalClause('5', 'DAS OBRIGAÇÕES DA CONTRATADA', legalList([
        'executar os serviços com diligência, qualidade e dentro do prazo ajustado;',
        'manter sigilo sobre as informações e os documentos da CONTRATANTE;',
        'tratar dados pessoais apenas para a finalidade deste contrato, adotando medidas de segurança, nos termos da LGPD;',
        'comunicar à CONTRATANTE eventuais impedimentos, atrasos ou necessidade de ajustes;',
        'entregar os arquivos finais na forma e no formato combinados;',
        'emitir recibo e/ou nota fiscal pelos valores recebidos.'
      ]))}
      ${legalClause('6', 'DAS OBRIGAÇÕES DA CONTRATANTE', legalList([
        'fornecer as informações, os documentos e os materiais necessários à execução dos serviços;',
        'efetuar o pagamento na forma e no prazo ajustados;',
        'conferir e aprovar os entregáveis dentro de prazo razoável;',
        'responder pela veracidade, legalidade e titularidade dos documentos e conteúdos fornecidos;',
        'não utilizar materiais de terceiros sem a devida autorização.'
      ]))}
      ${legalClause('7', 'DA PROPRIEDADE INTELECTUAL', legalText('Os materiais produzidos pela CONTRATADA serão entregues à CONTRATANTE para a finalidade deste contrato após o pagamento integral. A CONTRATADA poderá utilizar o trabalho em seu portfólio, salvo oposição escrita da CONTRATANTE. Materiais, marcas e conteúdos de terceiros permanecem de titularidade de seus respectivos donos.'))}
      ${legalClause('8', 'DA CONFIDENCIALIDADE E PROTEÇÃO DE DADOS', legalText('As partes manterão sigilo das informações confidenciais a que tiverem acesso e as utilizarão exclusivamente para a execução deste contrato. O tratamento de dados pessoais observará a Lei nº 13.709/2018 (LGPD), limitado às finalidades necessárias, com adoção de medidas técnicas e administrativas de segurança e comunicação de incidentes às partes e à autoridade competente, quando cabível.'))}
      ${legalClause('9', 'DA RESCISÃO', `${legalText(rescisao ? esc(rescisao) : 'Qualquer parte poderá rescindir este contrato mediante comunicação escrita com antecedência mínima de 15 (quinze) dias. Havendo descumprimento de obrigação essencial, a parte lesada poderá pleitear a resolução, nos termos dos arts. 474 e 475 do Código Civil, sem prejuízo de perdas e danos.')}${legalText('Em caso de rescisão por iniciativa da CONTRATANTE sem justa causa, os serviços já executados serão pagos proporcionalmente ao trabalho realizado.')}${legalText('Quando a contratação ocorrer fora do estabelecimento comercial e a CONTRATANTE for consumidora, ela poderá exercer o direito de arrependimento no prazo de 7 (sete) dias, nos termos do art. 49 do CDC, com restituição dos valores pagos na forma da lei.')}`)}
      ${legalClause('10', 'DA CLÁUSULA PENAL', legalText(`O descumprimento das obrigações deste contrato sujeitará a parte infratora ao pagamento de multa de <strong>${esc(multa)}</strong>, sem prejuízo de perdas e danos. A multa observará os arts. 408 a 416 do Código Civil e poderá ser reduzida pelo juiz, nos termos do art. 413, se manifestamente excessiva.`))}
      ${legalClause('11', 'DAS DISPOSIÇÕES GERAIS', legalList([
        'a tolerância de qualquer das partes quanto ao descumprimento de obrigação não importará novação ou renúncia;',
        'as comunicações por e-mail ou WhatsApp serão consideradas válidas para fins deste contrato, desde que comprovado o envio e a ciência;',
        'as partes admitem a assinatura eletrônica deste instrumento, nos termos do art. 10, §2º, da MP nº 2.200-2/2001;',
        'este contrato substitui os entendimentos anteriores sobre o mesmo objeto.'
      ]))}
      ${legalClause('12', 'DO FORO', legalText(`Fica eleito o foro da comarca de <strong>${esc(foro)}</strong> para dirimir eventuais controvérsias, ressalvada a competência legal do domicílio do consumidor, quando aplicável.`))}
      ${legalText(`${esc(city)}, ${esc(date)}.`, 'doc-decl__city')}
      ${legalSign2({ name: contratante, doc: cDoc, role: 'CONTRATANTE' }, { name: contratada, doc: kDoc, role: 'CONTRATADA' })}
      ${legalWitnesses()}
      ${legalText('Documento gerado eletronicamente. As partes declaram ter lido e aceito as condições acima.', 'doc-legal__small')}
    </article>`;
  }


  function legalTitle(text) {
    return `<h1 class="doc-decl__title">${esc(text)}</h1>`;
  }

  function legalParagraph(text, cls = 'doc-decl__body') {
    return `<p class="${cls}">${esc(text)}</p>`;
  }

  function legalEnding(city, date) {
    return `<p class="doc-decl__city">${esc(city || 'São Paulo/SP')}, ${esc(date || shortDate(todayISO()))}.</p>`;
  }

  function legalSign(name, doc, role) {
    return `<div class="doc-decl__sign">
      <span class="doc-decl__line"></span>
      <strong>${esc(name || '—')}</strong>
      ${doc ? `<span>${esc(doc)}</span>` : ''}
      ${role ? `<span>${esc(role)}</span>` : ''}
    </div>`;
  }

  function docMoney(value) {
    const n = parseNumber(value);
    return value !== '' && Number.isFinite(n) ? money(n) : '—';
  }

  function renderProcuracao() {
    const outorgante = val('name') || 'Outorgante';
    const outorganteDoc = val('procOutorganteDoc');
    const outorgado = val('procOutorgado') || 'Outorgado';
    const outorgadoDoc = val('procOutorgadoDoc');
    return `<article class="doc-sheet doc-decl doc-legal">
      ${legalTitle('PROCURAÇÃO')}
      <p class="doc-decl__body"><strong>OUTORGANTE:</strong> ${esc(outorgante)}${outorganteDoc ? ', documento ' + esc(outorganteDoc) : ''}.</p>
      <p class="doc-decl__body"><strong>OUTORGADO:</strong> ${esc(outorgado)}${outorgadoDoc ? ', documento ' + esc(outorgadoDoc) : ''}.</p>
      <p class="doc-decl__body">Pelo presente instrumento particular de procuração, o outorgante nomeia e constitui o outorgado como seu bastante procurador, com poderes para ${esc(val('procPoderes') || 'representar, requerer, assinar documentos, receber e dar quitação')}.</p>
      ${val('procFinalidade') ? `<p class="doc-decl__body">Finalidade: ${esc(val('procFinalidade'))}.</p>` : ''}
      ${legalEnding(val('procCity'), shortDate(val('procDate')))}
      ${legalSign(outorgante, outorganteDoc, 'OUTORGANTE')}
    </article>`;
  }

  function renderVinculo() {
    const empresa = val('vincEmpresa') || 'Empresa';
    const cnpj = val('vincCnpj');
    const empregado = val('name') || 'Empregado';
    const cpf = val('vincCpf');
    return `<article class="doc-sheet doc-decl doc-legal">
      ${legalTitle('DECLARAÇÃO DE VÍNCULO EMPREGATÍCIO')}
      <p class="doc-decl__body">Declaramos, para os devidos fins, que <strong>${esc(empregado)}</strong>${cpf ? ', CPF ' + esc(cpf) : ''}, é empregado(a) da empresa <strong>${esc(empresa)}</strong>${cnpj ? ', CNPJ ' + esc(cnpj) : ''}, desde ${esc(shortDate(val('vincAdmissao')) || '—')}, exercendo a função de <strong>${esc(val('vincCargo') || '—')}</strong>.</p>
      <p class="doc-decl__body">A jornada de trabalho é de ${esc(val('vincJornada') || '—')}, com remuneração mensal de <strong>${docMoney(val('vincSalario'))}</strong>.</p>
      ${legalEnding(val('vincCity'), shortDate(val('vincDate')))}
      ${legalSign(empresa, cnpj, 'EMPREGADOR')}
    </article>`;
  }

  function renderDemissao() {
    const empresa = val('demEmpresa') || 'Empresa';
    const empregado = val('name') || 'Empregado';
    return `<article class="doc-sheet doc-decl doc-legal">
      <p class="doc-decl__city">${esc(val('demCity') || 'São Paulo/SP')}, ${esc(shortDate(val('demDate')) || shortDate(todayISO()))}.</p>
      <p class="doc-decl__body"><strong>Ao(À)</strong><br/>${esc(empresa)}</p>
      ${legalTitle('CARTA DE DEMISSÃO')}
      <p class="doc-decl__body">Prezados,</p>
      <p class="doc-decl__body">Venho, por meio desta, comunicar meu pedido de demissão do cargo de <strong>${esc(val('demCargo') || '—')}</strong>, para o qual fui admitido(a) em ${esc(shortDate(val('demAdmissao')) || '—')}, tendo como último dia de trabalho ${esc(shortDate(val('demUltimoDia')) || '—')}.</p>
      <p class="doc-decl__body">Opto por ${esc(String(val('demAviso') || 'cumprir aviso prévio').toLowerCase())}.</p>
      ${val('demMotivo') ? `<p class="doc-decl__body">Observação: ${esc(val('demMotivo'))}</p>` : ''}
      <p class="doc-decl__body">Agradeço pela oportunidade e pelos anos de convivência profissional.</p>
      ${legalSign(empregado, '', 'EMPREGADO(A)')}
    </article>`;
  }

  function renderLocacao() {
    const locador = val('locLocador') || 'Locador';
    const lDoc = val('locLocadorDoc');
    const lEnd = val('locLocadorEnd');
    const lMail = val('locLocadorEmail');
    const locatario = val('locLocatario') || val('name') || 'Locatário';
    const tDoc = val('locLocatarioDoc');
    const tEnd = val('locLocatarioEnd');
    const imovel = val('locImovel');
    const matricula = val('locMatricula');
    const finalidade = val('locFinalidade') || 'Residencial';
    const comercial = /comercial/i.test(finalidade);
    const prazo = val('locPrazo') || '—';
    const inicio = shortDate(val('locInicio'));
    const fim = shortDate(val('locFim'));
    const aluguel = val('locAluguel') ? money(val('locAluguel')) : '—';
    const vencimento = val('locVencimento') || 'até o 5º dia útil do mês';
    const reajuste = val('locReajuste') || 'IPCA, anualmente, na data-base do contrato';
    const encargos = val('locEncargos') || 'IPTU (art. 22, VIII), despesas ordinárias de condomínio (art. 23, XII) e consumo de água, luz e gás (art. 23, VIII)';
    const garantia = val('locGarantia') || 'Sem garantia';
    const garantiaDet = val('locGarantiaDetalhe');
    const multa = val('locMulta') || 'multa proporcional ao período restante, nos termos do art. 4º da Lei nº 8.245/91';
    const vistoria = val('locVistoria');
    const foro = val('locForo') || val('locCity') || 'São Paulo/SP';
    const city = val('locCity') || 'São Paulo/SP';
    const date = shortDate(val('locDate')) || shortDate(todayISO());
    const caução = /cau[cç][aã]o/i.test(garantia);
    const fianca = /fiador|fian[cç]a/i.test(garantia);

    return `<article class="doc-sheet doc-contract doc-legal">
      ${legalTitleBlock('CONTRATO DE LOCAÇÃO DE IMÓVEL URBANO', `Locação ${comercial ? 'não residencial' : 'residencial'}`)}
      ${legalText('Pelo presente instrumento particular, as partes abaixo qualificadas celebram contrato de locação do imóvel adiante descrito, que se regerá pela Lei nº 8.245/1991 (Lei do Inquilinato) e, subsidiariamente, pelos arts. 565 a 578 do Código Civil.')}
      ${legalClause('1', 'DAS PARTES', `${legalParty('LOCADOR(A)', locador, lDoc, lEnd, lMail)}${legalParty('LOCATÁRIO(A)', locatario, tDoc, tEnd, '')}`)}
      ${legalClause('2', 'DO IMÓVEL', legalText(`O objeto da locação é o imóvel situado em <strong>${esc(imovel || '—')}</strong>${matricula ? `, matrícula/IPTU nº ${esc(matricula)}` : ''}, destinado ao uso <strong>${esc(finalidade.toLowerCase())}</strong>.`))}
      ${legalClause('3', 'DO PRAZO', `${legalText(`A locação vigorará por <strong>${esc(prazo)}</strong>${inicio ? `, com início em <strong>${esc(inicio)}</strong>` : ''}${fim ? ` e término em <strong>${esc(fim)}</strong>` : ''}.`)}${legalText('Findo o prazo, se o locatário permanecer no imóvel por mais de 30 (trinta) dias sem oposição do locador, a locação presumir-se-á prorrogada por prazo indeterminado, mantidas as demais condições, nos termos do art. 46, §1º, ou do art. 56, parágrafo único, da Lei nº 8.245/91, conforme a destinação do imóvel.')}`)}
      ${legalClause('4', 'DO ALUGUEL E DOS ENCARGOS', `${legalText(`O aluguel mensal é de <strong>${esc(aluguel)}</strong>, a ser pago <strong>${esc(vencimento)}</strong>.`)}${legalText(`Além do aluguel, incumbem ao locatário os seguintes encargos: ${esc(encargos)}.`)}${legalText('O atraso no pagamento sujeitará o locatário a multa, juros e correção monetária, nos termos da lei e deste contrato.')}`)}
      ${legalClause('5', 'DO REAJUSTE', legalText(`O aluguel será reajustado anualmente pelo índice <strong>${esc(reajuste)}</strong>, observada a periodicidade legal e a legislação aplicável, inclusive a Lei nº 10.192/2001.`))}
      ${legalClause('6', 'DA GARANTIA', `${legalText(`A garantia locatícia escolhida é <strong>${esc(garantia)}</strong>${garantiaDet ? `: ${esc(garantiaDet)}` : ''}.`)}${legalText('As partes declaram que foi ajustada uma única modalidade de garantia, sendo vedada a cumulação de mais de uma, sob pena de nulidade, nos termos do art. 37, parágrafo único, e do art. 43, II, da Lei nº 8.245/91.')}${caução ? legalText('A caução em dinheiro não poderá exceder o equivalente a 3 (três) meses de aluguel, nos termos do art. 38, §2º, da Lei nº 8.245/91.') : ''}${fianca ? legalText('Sendo a garantia fiança, o fiador casado deverá ter a assinatura do cônjuge, salvo regime de separação absoluta de bens, nos termos dos arts. 1.647, III, e 1.649 do Código Civil.') : ''}`)}
      ${legalClause('7', 'DAS OBRIGAÇÕES DO LOCADOR', legalText('O locador obriga-se, entre outros deveres, a entregar o imóvel em estado de servir ao uso convencionado, garantir o uso pacífico, responder pelos vícios anteriores à locação, fornecer recibo discriminado e cumprir o disposto no art. 22 da Lei nº 8.245/91.'))}
      ${legalClause('8', 'DAS OBRIGAÇÕES DO LOCATÁRIO', legalText('O locatário obriga-se a pagar pontualmente o aluguel e os encargos, usar o imóvel conforme sua destinação, conservá-lo como se seu fosse, restituí-lo no estado em que o recebeu, salvo desgaste natural, e cumprir o disposto no art. 23 da Lei nº 8.245/91.'))}
      ${legalClause('9', 'DA VISTORIA E CONSERVAÇÃO', `${legalText(vistoria ? esc(vistoria) : 'As partes realizarão vistoria de entrada e de saída do imóvel, com registro do estado de conservação e dos eventuais defeitos existentes.')}${legalText('O locatário não poderá modificar a forma interna ou externa do imóvel sem consentimento prévio e escrito do locador.')}`)}
      ${legalClause('10', 'DA RESCISÃO E DA MULTA', legalText(`A rescisão antecipada pelo locatário sujeitá-lo-á ao pagamento de ${esc(multa)}, sem prejuízo dos aluguéis e encargos vencidos. A rescisão por descumprimento de obrigação legal ou contratual observará o art. 9º da Lei nº 8.245/91 e os arts. 474 e 475 do Código Civil.`))}
      ${legalClause('11', 'DA DENÚNCIA E DA RENOVAÇÃO', legalText(comercial ? 'Nas locações não residenciais, aplicam-se as regras dos arts. 51 a 57 da Lei nº 8.245/91, inclusive o direito de renovação quando preenchidos os requisitos legais e observado o prazo para a ação renovatória.' : 'Nas locações residenciais, aplicam-se as regras dos arts. 46 a 50 da Lei nº 8.245/91, inclusive as hipóteses de denúncia e de retomada previstas em lei.'))}
      ${legalClause('12', 'DAS DISPOSIÇÕES GERAIS', legalList([
        'a tolerância de qualquer das partes não importará novação ou renúncia;',
        'as comunicações poderão ser feitas por escrito, inclusive por meio eletrônico, desde que comprovada a ciência;',
        'as partes admitem a assinatura eletrônica deste instrumento, nos termos do art. 10, §2º, da MP nº 2.200-2/2001;',
        'o locatário declara ter recebido o imóvel em condições de uso, ressalvado o que constar da vistoria.'
      ]))}
      ${legalClause('13', 'DO FORO', legalText(`Fica eleito o foro da comarca de <strong>${esc(foro)}</strong>, preferencialmente o do lugar da situação do imóvel, nos termos do art. 58, II, da Lei nº 8.245/91, ressalvadas as regras de competência legal.`))}
      ${legalText(`${esc(city)}, ${esc(date)}.`, 'doc-decl__city')}
      ${legalSign2({ name: locador, doc: lDoc, role: 'LOCADOR(A)' }, { name: locatario, doc: tDoc, role: 'LOCATÁRIO(A)' })}
      ${legalWitnesses()}
      ${legalText('Documento gerado eletronicamente. As partes declaram ter lido e aceito as condições acima.', 'doc-legal__small')}
    </article>`;
  }

  function renderRequerimento() {
    const nome = val('name') || 'Requerente';
    return `<article class="doc-sheet doc-decl doc-legal">
      <p class="doc-decl__body"><strong>À</strong><br/>${esc(val('reqOrgao') || 'Autoridade competente')}</p>
      ${legalTitle('REQUERIMENTO')}
      <p class="doc-decl__body"><strong>Requerente:</strong> ${esc(nome)}${val('reqDoc') ? ', documento ' + esc(val('reqDoc')) : ''}.</p>
      <p class="doc-decl__body"><strong>Assunto:</strong> ${esc(val('reqAssunto') || '—')}</p>
      ${val('reqTexto') ? lines(val('reqTexto')).map((t) => `<p class="doc-decl__body">${esc(t)}</p>`).join('') : '<p class="doc-decl__body">Descreva o pedido no formulário.</p>'}
      ${val('reqAnexos') ? `<p class="doc-decl__body"><strong>Anexos:</strong> ${esc(val('reqAnexos'))}</p>` : ''}
      <p class="doc-decl__body">Nestes termos, pede deferimento.</p>
      ${legalEnding(val('reqCity'), shortDate(val('reqDate')))}
      ${legalSign(nome, val('reqDoc'), 'REQUERENTE')}
    </article>`;
  }

  function renderNda() {
    const p1 = val('ndaParte1') || val('name') || 'Parte 1';
    const p1Doc = val('ndaParte1Doc');
    const p1End = val('ndaParte1End');
    const p2 = val('ndaParte2') || 'Parte 2';
    const p2Doc = val('ndaParte2Doc');
    const p2End = val('ndaParte2End');
    const bilateral = /bilateral|m[uú]tuo/i.test(val('ndaTipo'));
    const objeto = val('ndaObjeto') || 'avaliação de proposta, parceria ou projeto entre as partes';
    const finalidade = val('ndaFinalidade') || 'avaliar a viabilidade de negócio entre as partes';
    const prazo = val('ndaPrazo') || '5 (cinco) anos';
    const multa = val('ndaMulta');
    const foro = val('ndaForo') || val('ndaCity') || 'São Paulo/SP';
    const city = val('ndaCity') || 'São Paulo/SP';
    const date = shortDate(val('ndaDate')) || shortDate(todayISO());
    const obrigacoes = bilateral
      ? ['não divulgar as informações confidenciais a terceiros;', 'utilizá-las exclusivamente para a finalidade deste acordo;', 'adotar o mesmo zelo que dispensa às suas próprias informações confidenciais;', 'restringir o acesso às pessoas que efetivamente precisem conhecê-las;', 'não copiar, reproduzir ou explorar comercialmente as informações sem autorização escrita;', 'comunicar imediatamente a outra parte qualquer uso ou divulgação não autorizada.']
      : ['não divulgar as informações confidenciais a terceiros;', 'utilizá-las exclusivamente para a finalidade deste acordo;', 'adotar o mesmo zelo que dispensa às suas próprias informações confidenciais;', 'restringir o acesso às pessoas que efetivamente precisem conhecê-las;', 'não copiar, reproduzir ou explorar comercialmente as informações sem autorização escrita;', 'devolver ou destruir as informações ao término deste acordo.'];
    const partiesClause = bilateral
      ? `${legalParty('PARTE 1', p1, p1Doc, p1End, '')}${legalParty('PARTE 2', p2, p2Doc, p2End, '')}${legalText('As partes declaram que trocarão informações confidenciais e que as obrigações deste acordo são recíprocas.')}`
      : `${legalParty('PARTE DIVULGADORA', p1, p1Doc, p1End, '')}${legalParty('PARTE RECEBEDORA', p2, p2Doc, p2End, '')}${legalText('A PARTE DIVULGADORA poderá revelar à PARTE RECEBEDORA informações confidenciais, exclusivamente para a finalidade deste acordo.')}`;

    return `<article class="doc-sheet doc-contract doc-legal">
      ${legalTitleBlock('ACORDO DE CONFIDENCIALIDADE E NÃO DIVULGAÇÃO', 'NDA — instrumento particular')}
      ${legalText('Pelo presente instrumento particular, as partes abaixo qualificadas celebram acordo de confidencialidade, que se regerá pelos arts. 104, 186, 187, 421, 422 e 425 do Código Civil, pelos arts. 408 a 416 do Código Civil e, quando aplicável, pela Lei nº 9.279/1996 e pela Lei nº 13.709/2018 (LGPD).')}
      ${legalClause('1', 'DAS PARTES', partiesClause)}
      ${legalClause('2', 'DO CONTEXTO E DA FINALIDADE', legalText(`As partes pretendem ${esc(objeto)} e, para tanto, poderão trocar informações confidenciais com a finalidade exclusiva de ${esc(finalidade)}.`))}
      ${legalClause('3', 'DAS INFORMAÇÕES CONFIDENCIAIS', `${legalText('Consideram-se confidenciais as informações técnicas, comerciais, financeiras, estratégicas, operacionais, contratuais, cadastrais e de clientes, inclusive as contidas em documentos, e-mails, mensagens, sistemas, reuniões, apresentações, códigos-fonte, métodos e know-how, desde que identificadas como confidenciais ou que, pela sua natureza, devam ser assim tratadas.')}${legalList(['informações de domínio público ou que se tornem públicas sem culpa da parte receptora;', 'informações que a parte receptora já detinha legitimamente antes da revelação, comprovadas por registro;', 'informações obtidas de terceiro sem dever de sigilo;', 'informações cuja divulgação seja exigida por lei, ordem judicial ou autoridade competente, mediante comunicação prévia à outra parte, quando possível.'])}`)}
      ${legalClause('4', 'DAS OBRIGAÇÕES', `${legalText(bilateral ? 'As partes obrigam-se, reciprocamente, a:' : 'A PARTE RECEBEDORA obriga-se a:')}${legalList(obrigacoes)}`)}
      ${legalClause('5', 'DO PRAZO', legalText(`O dever de confidencialidade vigorará por <strong>${esc(prazo)}</strong>, contados da assinatura deste acordo, e permanecerá após o término das tratativas ou do contrato principal, enquanto a informação conservar caráter sigiloso.`))}
      ${legalClause('6', 'DA DEVOLUÇÃO OU DESTRUIÇÃO', legalText(bilateral ? 'Ao término das tratativas ou do contrato principal, ou quando solicitado por escrito, cada parte deverá devolver ou destruir as informações confidenciais recebidas, incluindo cópias e arquivos eletrônicos, confirmando a providência por escrito, ressalvadas as obrigações legais de retenção.' : 'Ao término das tratativas ou do contrato principal, ou quando solicitado por escrito, a PARTE RECEBEDORA deverá devolver ou destruir as informações confidenciais recebidas, incluindo cópias e arquivos eletrônicos, confirmando a providência por escrito, ressalvadas as obrigações legais de retenção.'))}
      ${legalClause('7', 'DA CLÁUSULA PENAL', multa ? legalText(`A violação de qualquer obrigação deste acordo sujeitará a parte infratora ao pagamento de multa de <strong>${money(multa)}</strong>, sem prejuízo de perdas e danos, observados os arts. 408 a 416 do Código Civil. A multa poderá ser reduzida pelo juiz, nos termos do art. 413, se manifestamente excessiva.` ) : legalText('A violação de qualquer obrigação deste acordo obriga a parte infratora a reparar integralmente as perdas e danos comprovados, sem prejuízo das medidas judiciais cabíveis, nos termos dos arts. 186, 187 e 927 do Código Civil.'))}
      ${legalClause('8', 'DA PROTEÇÃO DE DADOS', legalText('Quando as informações incluírem dados pessoais, as partes tratarão tais dados apenas para a finalidade deste acordo, em conformidade com a LGPD, adotando medidas de segurança e comunicando eventuais incidentes à outra parte e à autoridade competente, quando cabível. Este acordo não substitui as obrigações legais de cada parte como agente de tratamento.'))}
      ${legalClause('9', 'DAS DISPOSIÇÕES GERAIS', legalList([
        'este acordo não concede licença, cessão ou direito de propriedade intelectual sobre as informações;',
        'a revelação de informações não cria obrigação de celebrar qualquer contrato entre as partes;',
        'as partes admitem a assinatura eletrônica deste instrumento, nos termos do art. 10, §2º, da MP nº 2.200-2/2001;',
        'a tolerância de qualquer das partes não importará novação ou renúncia.'
      ]))}
      ${legalClause('10', 'DO FORO', legalText(`Fica eleito o foro da comarca de <strong>${esc(foro)}</strong> para dirimir eventuais controvérsias, ressalvada a competência legal.`))}
      ${legalText(`${esc(city)}, ${esc(date)}.`, 'doc-decl__city')}
      ${legalSign2({ name: p1, doc: p1Doc, role: bilateral ? 'PARTE 1' : 'PARTE DIVULGADORA' }, { name: p2, doc: p2Doc, role: bilateral ? 'PARTE 2' : 'PARTE RECEBEDORA' })}
      ${legalText('Documento gerado eletronicamente. As partes declaram ter lido e aceito as condições acima.', 'doc-legal__small')}
    </article>`;
  }

  function renderLoi() {
    const remetente = val('name') || 'Remetente';
    const destinatario = val('loiDestinatario') || 'Destinatário';
    const destDoc = val('loiDestinatarioDoc');
    const objeto = val('loiObjeto') || 'estabelecer uma parceria comercial';
    const condicoes = val('loiCondicoes');
    const exclusividade = val('loiExclusividade') || 'sem';
    const prazo = val('loiPrazo') || '30 (trinta) dias';
    const foro = val('loiForo') || val('loiCity') || 'São Paulo/SP';
    const city = val('loiCity') || 'São Paulo/SP';
    const date = shortDate(val('loiDate')) || shortDate(todayISO());
    return `<article class="doc-sheet doc-decl doc-legal">
      ${legalTitleBlock('CARTA DE INTENÇÃO (LOI)', 'Documento preliminar e não vinculante')}
      ${legalText(`<strong>De:</strong> ${esc(remetente)}<br/><strong>Para:</strong> ${esc(destinatario)}${destDoc ? `, inscrito(a) no CPF/CNPJ sob nº ${esc(destDoc)}` : ''}`)}
      ${legalText(`${esc(city)}, ${esc(date)}.`, 'doc-decl__city')}
      ${legalText('A presente carta é regida pelos arts. 421, 422 e 427 a 429 do Código Civil, sem prejuízo das demais normas aplicáveis.')}
      ${legalText('Prezados,')}
      ${legalText(`Manifestamos nosso interesse em <strong>${esc(objeto)}</strong>, nos termos e condições preliminares abaixo.`)}
      ${legalClause('1', 'DAS CONDIÇÕES PRELIMINARES', condicoes ? lines(condicoes).map((t) => legalText(esc(t))).join('') : legalText('As condições comerciais, técnicas e financeiras serão detalhadas nas negociações e, se aprovadas, formalizadas em contrato definitivo.'))}
      ${legalClause('2', 'DA NATUREZA NÃO VINCULANTE', legalText('Esta carta é uma manifestação preliminar de intenção e não constitui proposta irrevogável nem obrigação definitiva entre as partes, salvo quanto às cláusulas de confidencialidade, exclusividade, boa-fé e ressarcimento de despesas, que prevalecerão pelo prazo indicado. A eventual celebração de contrato dependerá de aprovação das partes e da documentação aplicável.'))}
      ${legalClause('3', 'DA EXCLUSIVIDADE', legalText(exclusividade === 'com' ? 'Durante o prazo de validade desta carta, as partes negociarão com exclusividade, comprometendo-se a não manter tratativas paralelas com terceiros sobre o mesmo objeto.' : 'Esta carta não confere exclusividade a nenhuma das partes, que permanecem livres para manter outras negociações.'))}
      ${legalClause('4', 'DA VALIDADE', legalText(`Esta carta é válida por <strong>${esc(prazo)}</strong>, contados da data desta carta, salvo prorrogação escrita.`))}
      ${legalClause('5', 'DAS DISPOSIÇÕES GERAIS', legalList([
        'as despesas de cada parte com a negociação serão suportadas pela própria parte, salvo ajuste escrito em contrário;',
        'as informações trocadas serão tratadas como confidenciais, nos termos dos arts. 421 e 422 do Código Civil;',
        'as partes admitem a assinatura eletrônica deste documento, nos termos do art. 10, §2º, da MP nº 2.200-2/2001.'
      ]))}
      ${legalClause('6', 'DO FORO', legalText(`Fica eleito o foro da comarca de <strong>${esc(foro)}</strong> para dirimir eventuais controvérsias, ressalvada a competência legal.`))}
      ${legalSign(remetente, '', 'REMETENTE')}
      ${legalText('Documento gerado eletronicamente. Esta carta não substitui a análise jurídica do caso concreto.', 'doc-legal__small')}
    </article>`;
  }

  function renderNotificacao() {
    const notificante = val('name') || 'Notificante';
    const nDoc = val('notNotificanteDoc') || val('document');
    const nEnd = val('notNotificanteEnd');
    const dest = val('notDestinatario') || '—';
    const dDoc = val('notDestinatarioDoc');
    const dEnd = val('notDestinatarioEnd');
    const contrato = val('notContrato');
    const base = val('notBase') || 'mora';
    const valor = val('notValor') ? money(val('notValor')) : '';
    const fatos = val('notFatos');
    const pedido = val('notPedido') || 'a regularização da situação';
    const prazo = val('notPrazo') || '5 (cinco) dias úteis';
    const anexos = val('notAnexos');
    const city = val('notCity') || 'São Paulo/SP';
    const date = shortDate(val('notDate')) || shortDate(todayISO());
    const baseText = base === 'rescisao'
      ? 'Nos termos dos arts. 474 e 475 do Código Civil, o descumprimento de obrigação essencial autoriza a parte lesada a pleitear a resolução do contrato ou exigir o seu cumprimento, com perdas e danos.'
      : base === 'denuncia'
      ? 'Nos termos do art. 473 do Código Civil, a resilição unilateral, nos casos em que a lei ou o contrato a permitem, opera mediante denúncia notificada à outra parte.'
      : base === 'mora'
      ? 'Nos termos do art. 397, parágrafo único, do Código Civil, não havendo termo certo, a mora se constitui mediante interpelação judicial ou extrajudicial.'
      : 'A presente notificação tem por base o contrato e a legislação aplicável.';

    return `<article class="doc-sheet doc-decl doc-legal">
      ${legalTitleBlock('NOTIFICAÇÃO EXTRAJUDICIAL', 'Interpelação e comunicação formal')}
      ${legalText(`${esc(city)}, ${esc(date)}.`, 'doc-decl__city')}
      ${legalClause('1', 'DO NOTIFICANTE', legalParty('NOTIFICANTE', notificante, nDoc, nEnd, ''))}
      ${legalClause('2', 'DO NOTIFICADO', legalParty('NOTIFICADO(A)', dest, dDoc, dEnd, ''))}
      ${legalClause('3', 'DO VÍNCULO E DA OBRIGAÇÃO', legalText(contrato ? `A presente notificação refere-se ao contrato/obrigação: <strong>${esc(contrato)}</strong>.` : 'A presente notificação refere-se à relação jurídica existente entre as partes.'))}
      ${legalClause('4', 'DOS FATOS', `${fatos ? lines(fatos).map((t) => legalText(esc(t))).join('') : legalText('Descreva os fatos, as datas e os valores envolvidos no formulário.')}${valor ? legalText(`O valor atualizado em aberto é de <strong>${esc(valor)}</strong>, sem prejuízo de correção e juros legais.`) : ''}`)}
      ${legalClause('5', 'DO FUNDAMENTO LEGAL', `${legalText(baseText)}${legalText('A presente notificação observa, conforme o caso, os arts. 397, 473, 474 e 475 do Código Civil, sem prejuízo das demais normas aplicáveis.')}`)}
      ${legalClause('6', 'DA PROVIDÊNCIA SOLICITADA', legalText(`Solicita-se que ${esc(pedido)} no prazo de <strong>${esc(prazo)}</strong>, contados do recebimento desta notificação.`))}
      ${legalClause('7', 'DAS CONSEQUÊNCIAS', `${legalText('O não atendimento poderá ensejar a adoção das medidas judiciais e extrajudiciais cabíveis, inclusive cobrança, resolução contratual e perdas e danos, sem que esta notificação importe renúncia a qualquer direito.')}${legalText('A presente notificação não interrompe a prescrição, salvo se houver reconhecimento inequívoco da dívida pelo devedor, nos termos do art. 202, VI, do Código Civil.', 'doc-legal__small')}`)}
      ${anexos ? legalClause('8', 'DOS ANEXOS', legalText(esc(anexos))) : ''}
      ${legalText('Atenciosamente,', 'doc-legal__text')}
      ${legalSign(notificante, nDoc, 'NOTIFICANTE')}
      ${legalText('Documento gerado eletronicamente. Recomenda-se enviar com comprovante de recebimento (AR, e-mail ou meio eletrônico idôneo).', 'doc-legal__small')}
    </article>`;
  }

  function renderOficio() {
    const remetente = val('name') || 'Remetente';
    const numero = val('ofNumero');
    const destinatario = val('ofDestinatario') || '—';
    const orgao = val('ofOrgao');
    const cargo = val('ofCargo');
    const assunto = val('ofAssunto') || '—';
    const texto = val('ofTexto');
    const anexos = val('ofAnexos');
    const contato = val('ofContato') || 'WhatsApp +55 11 99542-5863';
    const city = val('ofCity') || 'São Paulo/SP';
    const date = shortDate(val('ofDate')) || shortDate(todayISO());
    const titulo = numero ? `OFÍCIO Nº ${numero}` : 'OFÍCIO';
    return `<article class="doc-sheet doc-decl doc-legal">
      ${legalTitleBlock(titulo, 'Correspondência oficial')}
      ${legalText(`${esc(city)}, ${esc(date)}.`, 'doc-decl__city')}
      ${legalText(`<strong>Ao(À):</strong> ${esc(destinatario)}${orgao ? `<br/><strong>Órgão/empresa:</strong> ${esc(orgao)}` : ''}${cargo ? `<br/><strong>Cargo:</strong> ${esc(cargo)}` : ''}`)}
      ${legalText(`<strong>Assunto:</strong> ${esc(assunto)}`)}
      ${legalText('Senhor(a),')}
      ${texto ? lines(texto).map((t) => legalText(esc(t))).join('') : legalText('Escreva o texto do ofício no formulário.')}
      ${anexos ? legalText(`<strong>Anexos:</strong> ${esc(anexos)}`) : ''}
      ${legalText('Respeitosamente,', 'doc-legal__text')}
      ${legalSign(remetente, '', 'REMETENTE')}
      ${legalText(`Contato: ${esc(contato)}`, 'doc-legal__small')}
    </article>`;
  }

  function renderCompraVenda() {
    const vendedor = val('compraVendedor') || 'Vendedor';
    const vDoc = val('compraVendedorDoc');
    const vEnd = val('compraVendedorEnd');
    const vMail = val('compraVendedorEmail');
    const comprador = val('compraComprador') || val('name') || 'Comprador';
    const cDoc = val('compraCompradorDoc');
    const cEnd = val('compraCompradorEnd');
    const tipo = val('compraTipo') || 'outro';
    const bem = val('compraBem');
    const veiculo = tipo === 'veiculo' || /ve[ií]culo|carro|moto|autom[oó]vel/i.test(String(bem || ''));
    const veiculoDados = val('compraVeiculoDados');
    const valor = val('compraValor') ? money(val('compraValor')) : '—';
    const pagamento = val('compraPagamento') || 'a combinar entre as partes';
    const entrega = val('compraEntrega') || 'na data e no local combinados entre as partes';
    const onus = val('compraOnus');
    const garantia = val('compraGarantia');
    const foro = val('compraForo') || val('compraCity') || 'São Paulo/SP';
    const city = val('compraCity') || 'São Paulo/SP';
    const date = shortDate(val('compraDate')) || shortDate(todayISO());

    return `<article class="doc-sheet doc-contract doc-legal">
      ${legalTitleBlock('CONTRATO DE COMPRA E VENDA', 'Instrumento particular de compra e venda')}
      ${legalText('Pelo presente instrumento particular, as partes abaixo qualificadas celebram contrato de compra e venda, que se regerá pelos arts. 481 a 532 do Código Civil e, quando aplicável, pela Lei nº 8.078/1990 (CDC).')}
      ${legalClause('1', 'DAS PARTES', `${legalParty('VENDEDOR(A)', vendedor, vDoc, vEnd, vMail)}${legalParty('COMPRADOR(A)', comprador, cDoc, cEnd, '')}`)}
      ${legalClause('2', 'DO OBJETO', `${legalText(`O vendedor transfere ao comprador, e este adquire, o seguinte bem: <strong>${esc(bem || '—')}</strong>.`)}${veiculoDados ? legalText(`<strong>Dados do veículo:</strong> ${esc(veiculoDados)}`) : ''}`)}
      ${legalClause('3', 'DO PREÇO E DA FORMA DE PAGAMENTO', legalText(`O preço total é de <strong>${esc(valor)}</strong>, a ser pago da seguinte forma: ${esc(pagamento)}.`))}
      ${legalClause('4', 'DA ENTREGA E DA TRADIÇÃO', legalText(`A entrega do bem ocorrerá em <strong>${esc(entrega)}</strong>, momento em que se opera a tradição, nos termos do art. 1.267 do Código Civil. O vendedor entregará os documentos e acessórios de que dispuser.`))}
      ${legalClause('5', 'DAS DECLARAÇÕES E DOS ÔNUS', `${legalText(`O vendedor declara que o bem está livre de ônus, gravames, penhoras, alienações fiduciárias e débitos, salvo o que constar expressamente deste contrato${onus ? `: ${esc(onus)}` : '.'}`)}${veiculo ? legalText('O vendedor declara, ainda, que o veículo não possui restrições judiciais ou administrativas ocultas e que informou ao comprador o histórico de multas, sinistros e débitos de que tinha conhecimento.') : ''}`)}
      ${legalClause('6', 'DOS VÍCIOS E DA EVICÇÃO', `${legalText(garantia ? esc(garantia) : 'O comprador declara ter examinado o bem e o recebido no estado em que se encontra, ressalvados os vícios ocultos e os defeitos preexistentes que o vendedor conhecia ou deveria conhecer.')}${legalText('O vendedor responde pelos vícios redibitórios e pela evicção, nos termos dos arts. 441 a 446 e 447 a 457 do Código Civil, sem prejuízo das garantias legais e contratuais aplicáveis.')}`)}
      ${veiculo ? legalClause('7', 'DA TRANSFERÊNCIA DO VEÍCULO', legalText('O comprador compromete-se a providenciar a transferência do veículo perante o órgão de trânsito no prazo de 30 (trinta) dias, nos termos do art. 123, §1º, do Código de Trânsito Brasileiro. Se o comprador não o fizer, o vendedor comunicará a venda no prazo de 60 (sessenta) dias, nos termos do art. 134 do CTB. As despesas de tradição e de registro observarão o art. 490 do Código Civil, salvo ajuste em contrário.')) : legalClause('7', 'DO REGISTRO', legalText('As despesas de tradição e de registro observarão o art. 490 do Código Civil, salvo ajuste em contrário. Tratando-se de imóvel de valor superior a 30 (trinta) salários mínimos, será lavrada escritura pública, nos termos do art. 108 do Código Civil.'))}
      ${legalClause('8', 'DA RESCISÃO', legalText('O descumprimento de obrigação essencial autoriza a parte lesada a pleitear a resolução do contrato, nos termos dos arts. 474 e 475 do Código Civil, com restituição das prestações e perdas e danos, sem prejuízo da cláusula penal eventualmente ajustada.'))}
      ${legalClause('9', 'DAS DISPOSIÇÕES GERAIS', legalList([
        'a tolerância de qualquer das partes não importará novação ou renúncia;',
        'as partes admitem a assinatura eletrônica deste instrumento, nos termos do art. 10, §2º, da MP nº 2.200-2/2001;',
        'este contrato substitui os entendimentos anteriores sobre o mesmo objeto.'
      ]))}
      ${legalClause('10', 'DO FORO', legalText(`Fica eleito o foro da comarca de <strong>${esc(foro)}</strong> para dirimir eventuais controvérsias, ressalvada a competência legal do domicílio do consumidor, quando aplicável.`))}
      ${legalText(`${esc(city)}, ${esc(date)}.`, 'doc-decl__city')}
      ${legalSign2({ name: vendedor, doc: vDoc, role: 'VENDEDOR(A)' }, { name: comprador, doc: cDoc, role: 'COMPRADOR(A)' })}
      ${legalWitnesses()}
      ${legalText('Documento gerado eletronicamente. As partes declaram ter lido e aceito as condições acima.', 'doc-legal__small')}
    </article>`;
  }

  function renderRepresentacao() {
    const repda = val('repRepresentada') || 'Representada';
    const rDoc = val('repRepresentadaDoc');
    const rEnd = val('repRepresentadaEnd');
    const rep = val('repRepresentante') || val('name') || 'Representante';
    const pDoc = val('repRepresentanteDoc');
    const pEnd = val('repRepresentanteEnd');
    const produtos = val('repProdutos');
    const zona = val('repZona');
    const exclusividade = val('repExclusividade') || 'sem';
    const poderes = val('repPoderes') || 'agenciar propostas e representar a representada';
    const comissao = val('repComissao');
    const pagamento = val('repPagamento') || 'até o dia 15 do mês subsequente ao pagamento dos pedidos, nos termos do art. 32, §1º, da Lei nº 4.886/65';
    const prazo = val('repPrazo') || '12 (doze) meses';
    const indenizacao = val('repIndenizacao') || '1/12 (um doze avos) do total da retribuição auferida durante a representação, conforme art. 27, “j”, da Lei nº 4.886/65';
    const aviso = val('repAviso') || '30 (trinta) dias ou 1/3 (um terço) das comissões auferidas nos três meses anteriores, nos termos do art. 34 da Lei nº 4.886/65';
    const obrigacoes = val('repObrigacoes');
    const foro = val('repForo') || val('repCity') || 'São Paulo/SP';
    const city = val('repCity') || 'São Paulo/SP';
    const date = shortDate(val('repDate')) || shortDate(todayISO());

    return `<article class="doc-sheet doc-contract doc-legal">
      ${legalTitleBlock('CONTRATO DE REPRESENTAÇÃO COMERCIAL', 'Instrumento particular de representação comercial')}
      ${legalText('Pelo presente instrumento particular, as partes abaixo qualificadas celebram contrato de representação comercial, que se regerá pela Lei nº 4.886/1965, com as alterações da Lei nº 8.420/1992, e, subsidiariamente, pelo Código Civil.')}
      ${legalClause('1', 'DAS PARTES', `${legalParty('REPRESENTADA', repda, rDoc, rEnd, '')}${legalParty('REPRESENTANTE', rep, pDoc, pEnd, '')}`)}
      ${legalClause('2', 'DO OBJETO E DOS PRODUTOS', legalText(`O representante atuará na comercialização dos seguintes produtos/serviços da representada: <strong>${esc(produtos || '—')}</strong>, observadas as condições e os requisitos gerais da representação.`))}
      ${legalClause('3', 'DA ZONA E DA EXCLUSIVIDADE', `${legalText(`A representação será exercida na zona/território de <strong>${esc(zona || '—')}</strong>.`)}${legalText(exclusividade === 'com' ? 'A representação é concedida com exclusividade de zona, nos termos do art. 27, "e", e do art. 31 da Lei nº 4.886/65, fazendo jus o representante à comissão pelos negócios realizados na zona, ainda que diretamente pela representada ou por intermédio de terceiros.' : 'A representação é concedida sem exclusividade de zona, permanecendo a representada livre para negociar diretamente na área, nos termos do art. 27, "e", da Lei nº 4.886/65.')}`)}
      ${legalClause('4', 'DOS PODERES E LIMITES', legalText(`O representante terá poderes para ${esc(poderes)}, vedado conceder abatimentos, descontos ou dilatações sem autorização expressa da representada, nos termos do art. 29 da Lei nº 4.886/65.`))}
      ${legalClause('5', 'DA COMISSÃO E DO PAGAMENTO', `${legalText(`A remuneração do representante será de <strong>${esc(comissao || '—')}</strong>, calculada sobre os negócios efetivamente concluídos e pagos, nos termos do art. 32 da Lei nº 4.886/65.`)}${legalText(`O pagamento das comissões será efetuado ${esc(pagamento)}. As comissões pagas fora do prazo serão corrigidas monetariamente.`)}`)}
      ${legalClause('6', 'DAS OBRIGAÇÕES E RESPONSABILIDADES', `${legalText(obrigacoes ? esc(obrigacoes) : 'O representante obriga-se a divulgar os produtos, visitar clientes, transmitir pedidos e prestar contas dos negócios, agindo com diligência e boa-fé. A representada obriga-se a fornecer informações, preços e condições comerciais, analisar os pedidos e pagar as comissões devidas.')}${legalText('O representante não poderá representar produtos concorrentes diretos da representada durante a vigência deste contrato, salvo autorização escrita.')}`)}
      ${legalClause('7', 'DO PRAZO E DA RESCISÃO', `${legalText(`O contrato vigorará por <strong>${esc(prazo)}</strong>, contado da assinatura, podendo ser prorrogado por escrito.`)}${legalText(`A denúncia sem causa justificada observará o aviso prévio de <strong>${esc(aviso)}</strong>. Constituem justo motivo para rescisão as hipóteses do art. 35 e do art. 36 da Lei nº 4.886/65.`)}`)}
      ${legalClause('8', 'DA INDENIZAÇÃO', legalText(`Em caso de rescisão pela representada fora das hipóteses de justo motivo, o representante fará jus à indenização de <strong>${esc(indenizacao)}</strong>, sem prejuízo das comissões pendentes e do aviso prévio, nos termos dos arts. 27, “j”, e 34 da Lei nº 4.886/65. Nos contratos a prazo certo, aplica-se, ainda, o critério do art. 27, §1º, da mesma lei.`))}
      ${legalClause('9', 'DAS DISPOSIÇÕES GERAIS', legalList([
        'a tolerância de qualquer das partes não importará novação ou renúncia;',
        'as comunicações poderão ser feitas por escrito, inclusive por meio eletrônico, desde que comprovada a ciência;',
        'as partes admitem a assinatura eletrônica deste instrumento, nos termos do art. 10, §2º, da MP nº 2.200-2/2001;',
        'este contrato substitui os entendimentos anteriores sobre o mesmo objeto.'
      ]))}
      ${legalClause('10', 'DO FORO', legalText(`Fica eleito o foro da comarca de <strong>${esc(foro)}</strong> para dirimir eventuais controvérsias, ressalvada a competência legal.`))}
      ${legalText(`${esc(city)}, ${esc(date)}.`, 'doc-decl__city')}
      ${legalSign2({ name: repda, doc: rDoc, role: 'REPRESENTADA' }, { name: rep, doc: pDoc, role: 'REPRESENTANTE' })}
      ${legalWitnesses()}
      ${legalText('Documento gerado eletronicamente. As partes declaram ter lido e aceito as condições acima.', 'doc-legal__small')}
    </article>`;
  }

  const DOC_CSS = `
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; color: #16181c; }
body { font-family: Inter, "Segoe UI", Arial, sans-serif; font-size: 11pt; line-height: 1.45; }
.doc-sheet { width: 210mm; min-height: 297mm; padding: 16mm 15mm; margin: 0 auto; background: #fff; }
.doc-sheet h1, .doc-sheet h2, .doc-sheet p { margin: 0; }
.doc-sheet h1 { font-family: Urbanist, Inter, Arial, sans-serif; font-size: 24pt; line-height: 1.05; letter-spacing: -0.02em; }
.doc-sheet h2 { font-size: 9.5pt; text-transform: uppercase; letter-spacing: 0.09em; font-weight: 800; color: #0f4a3f; padding-bottom: 3px; border-bottom: 1.2px solid #cfdad7; margin: 0 0 8px; }
.doc-sheet section { margin-top: 15px; }
.doc-sheet ul { margin: 0; padding-left: 16px; }
.doc-sheet li { margin: 2px 0; }
.doc-muted { color: #4b5450; }
.doc-classic__contact { margin-top: 7px !important; color: #3c4541; font-size: 10pt; }
.doc-classic__contact span + span::before { content: " · "; color: #8a9793; }
.doc-classic__entries p { margin: 0 0 7px; }
.doc-classic__skills { display: flex; flex-wrap: wrap; gap: 5px 14px; padding: 0; list-style: none; }
.doc-fj__obj { background: #f1f7f4; border-left: 3px solid #1e6b5a; padding: 10px 12px; border-radius: 4px; }
.doc-fj__obj h2 { border-bottom: 0; margin-bottom: 4px; }
.doc-fj__skills { list-style: none; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
.doc-fj__skills li { border: 1px solid #cfe0da; background: #f6faf8; padding: 3px 9px; border-radius: 999px; font-size: 9.5pt; }
.doc-fj__avail { display: inline-block; border: 1px solid #cfe0da; padding: 3px 10px; border-radius: 999px; font-size: 9.5pt; }
.doc-decl__title { text-align: center; font-size: 15pt !important; letter-spacing: 0.08em; text-transform: uppercase; margin: 8mm 0 10mm !important; }
.doc-decl__body { text-align: justify; font-size: 11.5pt; line-height: 1.75; text-indent: 12mm; margin-bottom: 10px; }
.doc-decl__city { text-align: right; margin-top: 14mm !important; }
.doc-decl__sign { margin-top: 22mm; text-align: center; }
.doc-decl__line { display: block; width: 75mm; margin: 0 auto 3mm; border-top: 1px solid #1a1d22; }
.doc-decl__sign strong { display: block; }
.doc-decl__sign span { display: block; font-size: 9.5pt; color: #4b5450; }
.doc-receipt__head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; border-bottom: 2px solid #0f4a3f; padding-bottom: 8px; }
.doc-receipt__brand { font-family: Urbanist, Inter, Arial, sans-serif; font-weight: 800; font-size: 14pt; }
.doc-receipt__brand span { display: block; font-family: Inter, Arial, sans-serif; font-weight: 500; font-size: 8.5pt; color: #4b5450; }
.doc-receipt__phone { text-align: right; font-size: 9.5pt; color: #2c3532; }
.doc-receipt__title { text-align: center; font-size: 15pt !important; margin: 12mm 0 6mm !important; text-transform: uppercase; letter-spacing: 0.06em; }
.doc-receipt__protocol { text-align: center; color: #4b5450; font-size: 9.5pt; margin-bottom: 8mm !important; }
.doc-receipt__parties { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; margin-bottom: 4mm; }
.doc-receipt__parties span { display: block; font-size: 8pt; text-transform: uppercase; letter-spacing: 0.08em; color: #0f4a3f; font-weight: 800; margin-bottom: 2px; }
.doc-receipt__parties strong { display: block; font-size: 10.5pt; }
.doc-receipt table { width: 100%; border-collapse: collapse; margin: 4mm 0; }
.doc-receipt th, .doc-receipt td { text-align: left; padding: 7px 8px; border-bottom: 1px solid #d8e0dd; font-size: 10pt; vertical-align: top; }
.doc-receipt th { font-size: 8.5pt; text-transform: uppercase; letter-spacing: 0.06em; color: #0f4a3f; background: #f3f8f6; }
.doc-receipt .doc-num { text-align: right; white-space: nowrap; }
.doc-receipt__total { display: flex; justify-content: space-between; align-items: baseline; margin-top: 5mm; padding: 9px 10px; background: #f3f8f6; border-radius: 4px; font-size: 11pt; }
.doc-receipt__total strong { font-size: 14pt; }
.doc-receipt__meta { margin-top: 3mm !important; font-size: 9.5pt; color: #3c4541; }
.doc-receipt__city { margin-top: 10mm !important; text-align: right; font-size: 10pt; }
.doc-receipt__sign { margin-top: 16mm; text-align: center; font-size: 10pt; }
.doc-cover__head { border-bottom: 1px solid #cfdad7; padding-bottom: 8px; }
.doc-cover__head h1 { font-size: 20pt; color: #0a3d35; }
.doc-cover__date { text-align: right; margin-top: 12mm !important; font-size: 10pt; color: #3c4541; }
.doc-cover__to { margin: 8mm 0 6mm; }
.doc-cover__to strong { display: block; font-size: 11pt; }
.doc-cover__to span { font-size: 10pt; color: #3c4541; }
.doc-cover p { margin: 0 0 10px; text-align: justify; line-height: 1.65; }
.doc-cover__close { margin-top: 12mm !important; }
.doc-cover__sign { margin-top: 5mm !important; }
.doc-contract { font-size: 10.6pt; }
.doc-contract__title { text-align: center; font-size: 14pt !important; letter-spacing: .05em; margin-bottom: 8mm !important; }
.doc-contract h2 { margin-top: 9mm; }
.doc-contract p { margin: 0 0 8px; text-align: justify; line-height: 1.6; }
.doc-contract__city { margin-top: 12mm !important; }
.doc-contract__sign { display: grid; grid-template-columns: 1fr 1fr; gap: 14mm; margin-top: 18mm; text-align: center; font-size: 9.5pt; }
.doc-contract__sign .doc-decl__line { width: 100%; margin-bottom: 2mm; }
.doc-contract__sign strong { display: block; }
.doc-contract__sign span:last-child { color: #4b5450; font-size: 8.5pt; letter-spacing: .06em; }
.doc-legal { font-size: 10.4pt; }
.doc-legal__head { text-align: center; margin-bottom: 5mm; }
.doc-legal__sub { text-align: center; color: #4b5450; font-size: 9.4pt; margin-top: 2mm !important; }
.doc-legal .doc-legal__text { text-align: justify; line-height: 1.55; margin: 0 0 2.2mm !important; }
.doc-legal .doc-legal__clause { margin-top: 4.2mm; break-inside: avoid; }
.doc-legal .doc-legal__clause h2 { margin-top: 0; margin-bottom: 1.6mm; }
.doc-legal .doc-legal__list { margin: 1mm 0 2mm; padding-left: 5mm; }
.doc-legal .doc-legal__list li { margin: 0.8mm 0; text-align: justify; line-height: 1.5; }
.doc-legal .doc-legal__small { font-size: 8.4pt; color: #5b6663; margin-top: 3mm !important; }
.doc-legal .doc-legal__sign2 { margin-top: 12mm; break-inside: avoid; }
.doc-legal .doc-legal__witnesses { margin-top: 9mm; break-inside: avoid; }
.doc-legal .doc-legal__witness-title { font-size: 8.4pt; letter-spacing: .08em; font-weight: 800; color: #4b5450; margin: 0 0 2mm !important; }
.doc-legal .doc-legal__witness-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10mm; }
.doc-legal .doc-legal__witness-grid .doc-decl__line { width: 100%; margin-bottom: 2mm; }
.doc-legal .doc-legal__witness-grid span { display: block; font-size: 8.4pt; color: #4b5450; }
.doc-legal .doc-decl__city { margin-top: 8mm !important; }
.doc-modern__head { border-bottom: 3px solid #0f4a3f; padding-bottom: 8px; }
.doc-modern__head h1 { font-size: 23pt; color: #0a3d35; }
.doc-modern__contact { margin-top: 6px !important; color: #3c4541; font-size: 9.8pt; }
.doc-modern__contact span + span::before { content: " · "; color: #8a9793; }
.doc-modern__row { display: grid; grid-template-columns: 34mm minmax(0,1fr); gap: 6mm; margin-top: 13px; }
.doc-modern__row h2 { border-bottom: 0; margin: 0; padding: 0; font-size: 8.8pt; color: #1e6b5a; letter-spacing: .1em; }
.doc-modern__row p { margin: 0 0 4px; }
.doc-21 { display: grid; grid-template-columns: 64mm minmax(0,1fr); padding: 0; }
.doc-21__side { background: #f1f7f4; padding: 14mm 8mm; }
.doc-21__avatar { width: 24mm; height: 24mm; border-radius: 50%; background: #0f4a3f; color: #fff; display: grid; place-items: center; font-family: Urbanist, Inter, Arial, sans-serif; font-size: 18pt; font-weight: 800; margin-bottom: 6mm; }
.doc-21__side h1 { font-size: 18pt; color: #0a3d35; line-height: 1.1; }
.doc-21__job { color: #1e6b5a; font-weight: 600; font-size: 9.5pt; margin-top: 2mm !important; }
.doc-21__block { margin-top: 6mm; }
.doc-21__block h2 { font-size: 8pt; border-bottom: 1px solid #cfdad7; color: #0f4a3f; margin-bottom: 3mm; }
.doc-21__contacts { list-style: none; padding: 0; margin: 0; display: grid; gap: 2mm; font-size: 8.6pt; }
.doc-21__contacts span { display: block; color: #6a7a76; font-size: 7.2pt; text-transform: uppercase; letter-spacing: .06em; }
.doc-21__contacts strong { font-weight: 600; word-break: break-word; }
.doc-21__skill { display: grid; gap: 1mm; margin-bottom: 2.4mm; font-size: 8.4pt; }
.doc-21__bar { display: block; height: 2.2mm; background: #dbe7e3; border-radius: 99px; overflow: hidden; }
.doc-21__bar i { display: block; height: 100%; background: #1e6b5a; }
.doc-21__main { padding: 14mm 10mm; }
.doc-21__section { margin-bottom: 6mm; }
.doc-21__section h2 { font-size: 9pt; border-bottom: 1.2px solid #cfdad7; color: #0f4a3f; margin-bottom: 3mm; }
.doc-21__entry { display: grid; grid-template-columns: 22mm minmax(0,1fr); gap: 3mm; margin-bottom: 3mm; font-size: 9pt; }
.doc-21__period { color: #6a7a76; font-size: 8pt; }
.doc-21__org { display: block; color: #1e6b5a; font-size: 8.6pt; font-weight: 600; }
.doc-21__entry p { margin: 1mm 0 0; }
.doc-head-row { display: flex; justify-content: space-between; gap: 8mm; align-items: flex-start; }
.doc-head-row__main { min-width: 0; }
.doc-photo { width: 28mm; height: 36mm; object-fit: cover; border-radius: 3mm; border: 1px solid #cfdad7; flex: none; }
.doc-21__avatar--photo { overflow: hidden; }
.doc-21__avatar--photo img { width: 100%; height: 100%; object-fit: cover; display: block; }
.doc-sheet { --cv-accent: #0b1b33; }
.doc-sheet h2 { color: var(--cv-accent); }
.doc-classic h1, .doc-fj h1 { color: var(--cv-accent); }
.doc-modern__head { border-bottom-color: var(--cv-accent); }
.doc-modern__row h2 { color: var(--cv-accent); }
.doc-fj__obj { border-left-color: var(--cv-accent); }
.doc-21__avatar { background: var(--cv-accent); }
.doc-21__block h2 { color: var(--cv-accent); }
.doc-21__bar i { background: var(--cv-accent); }
.doc-21__org { color: var(--cv-accent); }
.doc-classic, .doc-modern, .doc-fj, .doc-21 { --cv-accent: #0b1b33; background: #ffffff; }
.doc-classic h1, .doc-classic h2, .doc-modern h1, .doc-modern h2,
.doc-fj h1, .doc-fj h2, .doc-21 h1, .doc-21 h2, .doc-21 h3 { color: var(--cv-accent); }
.doc-classic h2, .doc-modern h2, .doc-fj h2, .doc-21 h2 { border-bottom-color: color-mix(in srgb, var(--cv-accent) 22%, #ffffff); }
.doc-head-row, .doc-modern__head { border-bottom-color: color-mix(in srgb, var(--cv-accent) 30%, #ffffff); }
.doc-photo { border-color: color-mix(in srgb, var(--cv-accent) 30%, #ffffff); }
.doc-fj__obj { background: color-mix(in srgb, var(--cv-accent) 6%, #ffffff); border-left-color: var(--cv-accent); }
.doc-fj__skills li, .doc-fj__avail { border-color: color-mix(in srgb, var(--cv-accent) 24%, #ffffff); background: color-mix(in srgb, var(--cv-accent) 4%, #ffffff); }
.doc-21__side { background: linear-gradient(180deg, color-mix(in srgb, var(--cv-accent) 7%, #ffffff) 0%, color-mix(in srgb, var(--cv-accent) 4%, #f3f4f6) 100%); }
.doc-21__avatar { background: var(--cv-accent); }
.doc-21 .doc-21__job { color: var(--cv-accent); }
.doc-21__block h2, .doc-21__section h2 { color: var(--cv-accent); border-bottom-color: color-mix(in srgb, var(--cv-accent) 22%, #ffffff); }
.doc-21__contacts span { color: color-mix(in srgb, var(--cv-accent) 60%, #6a7a76); }
.doc-21__org { color: var(--cv-accent); }
.doc-21__bar { background: color-mix(in srgb, var(--cv-accent) 15%, #ffffff); }
.doc-21__bar i { background: var(--cv-accent); }
@media print { @page { size: A4; margin: 14mm; } body { background: #fff; } .doc-sheet { width: auto; min-height: auto; margin: 0; padding: 0; } .doc-sheet section { break-inside: avoid; } }
`;

  function downloadHtml() {
    if (!validateDoc()) return;
    render();
    const safeName = (val('name') || 'documento').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
    const html = '<!DOCTYPE html>\n<html lang="pt-BR">\n<head>\n<meta charset="utf-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1" />\n<title>' +
      esc((val('name') || 'Documento') + ' — Kōura Impressões') +
      '</title>\n<style>' + DOC_CSS + '</style>\n</head>\n<body>\n' + preview.innerHTML + '\n</body>\n</html>\n';
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'koura-' + currentTemplate() + (safeName ? '-' + safeName : '') + '.html';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    setStatus('HTML do modelo baixado — abre em qualquer navegador e imprime em A4.');
  }

  /* ---------- DOCX (Currículo Twenty One Seconds) ---------- */
  let docxActiveFont = 'Arial';
  let docxTypeScale = 1;
  function docxEscape(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }
  function docxPara(text, opts) {
    const o = opts || {};
    const pPr = [];
    if (o.align) pPr.push(`<w:jc w:val="${o.align}"/>`);
    if (o.before != null || o.after != null) pPr.push(`<w:spacing w:before="${o.before || 0}" w:after="${o.after || 0}" w:line="240" w:lineRule="auto"/>`);
    if (o.border) pPr.push('<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="D9DEE7"/></w:pBdr>');
    if (o.keepNext) pPr.push('<w:keepNext/>');
    const rPr = [];
    if (o.bold) rPr.push('<w:b/>');
    if (o.italic) rPr.push('<w:i/>');
    if (o.color) rPr.push(`<w:color w:val="${o.color}"/>`);
    const font = o.font || docxActiveFont;
    if (o.size) {
      const half = Math.max(10, Math.round(o.size * docxTypeScale));
      rPr.push(`<w:sz w:val="${half}"/><w:szCs w:val="${half}"/>`);
    }
    rPr.push(`<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/>`);
    const raw = String(text == null ? '' : text);
    const runs = raw.split('\n').map((line, idx) => `${idx ? '<w:br/>' : ''}<w:t xml:space="preserve">${docxEscape(line)}</w:t>`).join('');
    return `<w:p><w:pPr>${pPr.join('')}</w:pPr><w:r><w:rPr>${rPr.join('')}</w:rPr>${runs}</w:r></w:p>`;
  }
  function docxImage(dataUrl, relId, widthEmu, heightEmu, align, shape) {
    if (!dataUrl) return '';
    return `<w:p><w:pPr><w:jc w:val="${align || 'center'}"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${widthEmu}" cy="${heightEmu}"/><wp:docPr id="${relId}" name="${relId}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${relId}" name="${relId}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${widthEmu}" cy="${heightEmu}"/></a:xfrm><a:prstGeom prst="${shape || 'rect'}"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  }
  function docxCard(paragraphs, width) {
    const w = width || 3100;
    return `<w:tbl><w:tblPr><w:tblW w:w="${w}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders><w:tblCellMar><w:top w:w="90" w:type="dxa"/><w:left w:w="140" w:type="dxa"/><w:bottom w:w="90" w:type="dxa"/><w:right w:w="140" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="${w}"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="FFFFFF"/></w:tcPr>${paragraphs}</w:tc></w:tr></w:tbl>`;
  }
  function docxPage(leftXml, rightXml, sideFill) {
    return `<w:tbl><w:tblPr><w:tblW w:w="11906" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="3931"/><w:gridCol w:w="7975"/></w:tblGrid><w:tr><w:trHeight w:val="16838" w:hRule="exact"/><w:tc><w:tcPr><w:tcW w:w="3931" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${sideFill || 'F3F6F4'}"/><w:tcMar><w:top w:w="480" w:type="dxa"/><w:left w:w="380" w:type="dxa"/><w:bottom w:w="300" w:type="dxa"/><w:right w:w="380" w:type="dxa"/></w:tcMar></w:tcPr>${leftXml}</w:tc><w:tc><w:tcPr><w:tcW w:w="7975" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="FFFFFF"/><w:tcMar><w:top w:w="480" w:type="dxa"/><w:left w:w="520" w:type="dxa"/><w:bottom w:w="300" w:type="dxa"/><w:right w:w="520" w:type="dxa"/></w:tcMar></w:tcPr>${rightXml}</w:tc></w:tr></w:tbl>`;
  }
  function docxEntry(it, opts) {
    const o = opts || {};
    const ink = o.ink || '0F2544';
    const title = it.title || (o.titleFromDesc ? it.desc : '');
    const desc = it.title ? it.desc : (o.descFallback ? it.desc : '');
    let out = '';
    if (it.period) out += docxPara(it.period, { size: 16, color: '6B7788', before: 40, after: 0 });
    if (title) out += docxPara(title, { bold: true, size: 20, color: ink, before: 20, after: 0 });
    if (it.org) out += docxPara(it.org, { size: 17, color: '44546A', after: 0 });
    if (it.focus) out += docxPara('Foco: ' + it.focus, { bold: false, italic: true, size: 17, color: ink, after: 0 });
    if (desc) out += docxPara(desc, { size: 17, color: '334155', after: 60 });
    if (it.text) out += docxPara(it.text, { size: 17, color: '334155', after: 60 });
    return out;
  }
  function docxSection(title, alt, rows, opts) {
    if (!rows.length) return '';
    const ink = (opts && opts.ink) || '0F2544';
    return docxPara(title + '  ·  ' + alt, { bold: true, size: 18, color: ink, before: 150, after: 60, border: true, keepNext: true })
      + rows.map((it) => docxEntry(it, opts)).join('');
  }
  function crc32(bytes) {
    if (!crc32.table) {
      crc32.table = new Uint32Array(256);
      for (let n = 0; n < 256; n += 1) {
        let c = n;
        for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
        crc32.table[n] = c >>> 0;
      }
    }
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i += 1) crc = crc32.table[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  function zipStore(files) {
    const enc = new TextEncoder();
    const chunks = [];
    const central = [];
    let offset = 0;
    files.forEach((file) => {
      const name = enc.encode(file.name);
      const data = typeof file.data === 'string' ? enc.encode(file.data) : file.data;
      const crc = crc32(data);
      const local = new Uint8Array(30 + name.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034B50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, 0, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, name.length, true);
      lv.setUint16(28, 0, true);
      local.set(name, 30);
      chunks.push(local, data);
      const cd = new Uint8Array(46 + name.length);
      const cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014B50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, name.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      cd.set(name, 46);
      central.push(cd);
      offset += local.length + data.length;
    });
    const centralSize = central.reduce((sum, c) => sum + c.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054B50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);
    const all = [...chunks, ...central, end];
    const total = all.reduce((sum, c) => sum + c.length, 0);
    const out = new Uint8Array(total);
    let pos = 0;
    all.forEach((c) => { out.set(c, pos); pos += c.length; });
    return out;
  }
  function dataUrlPart(dataUrl) {
    const m = /^data:([^;]+);base64,(.*)$/.exec(String(dataUrl || ''));
    if (!m) return null;
    const bin = atob(m[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return { mime: m[1], bytes };
  }
  function downloadDocx() {
    if (!validateDoc()) return;
    if (currentTemplate() !== 'twenty') {
      setStatus('O .docx está disponível para o modelo Twenty One Seconds.');
      return;
    }
    render();
    const fontKey = val('docFontFamily');
    docxActiveFont = fontKey === 'Georgia'
      ? 'Georgia'
      : fontKey.indexOf('Times New Roman') !== -1 ? 'Times New Roman' : (fontKey || 'Arial');
    const sizeMatch = /^([0-9.]+)pt$/.exec(val('docFontSize'));
    docxTypeScale = sizeMatch ? Math.max(0.8, Math.min(1.25, Number(sizeMatch[1]) / 10.5)) : 1;
    const accentSafe = /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#0b1b33';
    const docxSideFill = mixHex(accentSafe, '#ffffff', 0.09);
    const docxInk = mixHex(accentSafe, '#0b1220', 0.6);
    const name = val('name') || 'Currículo';
    const job = val('t21Job');
    const about = val('t21About');
    const other = val('t21Other');
    const mail = val('email');
    const phone = val('t21Phone') || fmtPhone(val('phone'));
    const waLink = cvWaLink(phone);
    const address = val('t21Address');
    const site = val('t21Site');
    const linkedin = val('t21Linkedin');
    const github = val('t21Github');
    const skype = val('t21Skype');
    const stack = val('t21Stack');
    const birth = val('t21Birth');
    const edu = readRows('edu').filter((r) => r.title || r.org || r.desc || r.period);
    const exp = readRows('exp').filter((r) => r.title || r.org || r.desc || r.period || r.focus);
    const cert = readRows('cert').filter((r) => r.desc || r.org || r.period);
    const awards = readRows('award').filter((r) => r.text || r.period);
    const skills = readRows('skill').filter((s) => s.name);
    const langs = readRows('lang').filter((s) => s.name);
    const projects = readRows('project').filter((p) => p.title || p.desc || p.org);
    const avail = readRows('avail').filter((a) => a.title || a.text);
    const sides = readRows('side').filter((s) => s.title || s.text);
    const expPage1 = exp.slice(0, 3);
    const expPage2 = exp.slice(3);
    const eduPage1 = edu.slice(0, 2);
    const eduPage2 = edu.slice(2);
    const qrInput = val('t21QrUrl');
    const qrInputIsPhone = Boolean(qrInput) && /^[+\d\s().-]+$/.test(qrInput) && Boolean(cvWaNumber(qrInput));
    let qrTarget = '';
    if (qrInput) qrTarget = qrInputIsPhone ? cvWaLink(qrInput) : cvUrl(qrInput);
    if (!qrTarget) qrTarget = waLink || cvUrl(site) || cvUrl(linkedin) || 'https://kouradigital.com';
    let qrData = '';
    if (typeof qrcode === 'function') {
      try {
        const qr = qrcode(0, 'M');
        qr.addData(qrTarget);
        qr.make();
        qrData = qr.createDataURL(4, 0);
      } catch { qrData = ''; }
    }
    const photo = dataUrlPart(photoData);
    const qrPic = dataUrlPart(qrData);
    const contacts = [
      phone ? 'Telefone / WhatsApp: ' + phone : '',
      mail ? 'E-mail: ' + mail : '',
      birth ? 'Nascimento: ' + birth : '',
      address ? 'Endereço: ' + address : '',
      site ? 'Site: ' + cvDisplayUrl(site) : '',
      linkedin ? 'LinkedIn: ' + cvDisplayUrl(linkedin) : '',
      github ? 'GitHub: ' + cvDisplayUrl(github) : '',
      skype ? 'Skype: ' + skype : '',
      stack ? 'Stack Overflow: ' + stack : '',
    ].filter(Boolean);
    const footer = (n) => docxPara(`${name} · Currículo          Página ${n} de 2`, { size: 14, color: '9AA8BC', before: 180, after: 0, align: 'center' });
    const skillsXml = skills.length ? docxCard(docxPara('HABILIDADES · SKILLS', { bold: true, size: 15, color: docxInk, after: 40 }) + skills.map((s) => {
      const lvl = Math.max(0, Math.min(6, Number(s.level) || 0));
      return docxPara(`${s.name}  ${'■'.repeat(Math.round(lvl))}${'□'.repeat(6 - Math.round(lvl))}`, { size: 16, color: '1E293B', after: 30 });
    }).join('')) : '';
    const langsXml = langs.length ? docxCard(docxPara('IDIOMAS · LANGUAGES', { bold: true, size: 15, color: docxInk, after: 40 }) + langs.map((s) => {
      const lvl = Math.max(0, Math.min(6, Number(s.level) || 0));
      return docxPara(`${s.name}${s.note ? ' · ' + s.note : ''}  ${'■'.repeat(Math.round(lvl))}${'□'.repeat(6 - Math.round(lvl))}`, { size: 16, color: '1E293B', after: 30 });
    }).join('')) : '';
    const contactXml = contacts.length ? docxCard(docxPara('CONTATO', { bold: true, size: 15, color: docxInk, after: 40 }) + contacts.map((c) => docxPara(c, { size: 15, color: '1E293B', after: 30 })).join('')) : '';
    const left1 = `${photo ? docxImage(photoData, 'rIdPhoto', 1020000, 1020000, 'center', 'ellipse') : ''}
      ${docxPara(name, { bold: true, size: 36, color: docxInk, before: 100, after: 20 })}
      ${job ? docxPara(job, { size: 19, color: '475569', after: 80 }) : ''}
      ${about ? docxCard(docxPara('SOBRE MIM', { bold: true, size: 15, color: docxInk, after: 40 }) + docxPara(about, { size: 17, color: '1E293B' })) : ''}
      ${skillsXml}
      ${langsXml}
      ${contactXml}
      ${footer(1)}`;
    const right1 = `${docxSection('EXPERIÊNCIAS', 'Experiences', expPage1, { ink: docxInk })}
      ${docxSection('FORMAÇÃO', 'Education', eduPage1, { titleFromDesc: true, ink: docxInk })}`;
    const left2 = `${avail.length ? docxCard(docxPara('DISPONIBILIDADE · AVAILABILITY', { bold: true, size: 15, color: docxInk, after: 40 }) + avail.map((a) => docxPara(`${a.title || ''}${a.text ? ' — ' + a.text : ''}`, { size: 16, color: '1E293B', after: 30 })).join('')) : ''}
      ${sides.map((s) => docxCard(docxPara(String(s.title || 'INFORMAÇÃO').toUpperCase(), { bold: true, size: 15, color: docxInk, after: 40 }) + docxPara(s.text || '', { size: 16, color: '1E293B' }))).join('')}
      ${contactXml}
      ${footer(2)}`;
    const right2 = `<w:tbl><w:tblPr><w:tblW w:w="6975" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="5250"/><w:gridCol w:w="1725"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="5250" w:type="dxa"/></w:tcPr>${docxPara('CURRÍCULO · PÁGINA 2', { size: 15, color: '6B7788', after: 20 })}${docxPara(name, { bold: true, size: 30, color: docxInk, after: 20 })}${job ? docxPara(job, { size: 18, color: '44546A' }) : ''}</w:tc><w:tc><w:tcPr><w:tcW w:w="1725" w:type="dxa"/></w:tcPr>${qrPic ? docxImage(qrData, 'rIdQr', 680000, 680000, 'right') : ''}</w:tc></w:tr></w:tbl>
      ${docxSection('CERTIFICAÇÕES', 'Certifications', cert, { titleFromDesc: true, ink: docxInk })}
      ${docxSection('PROJETOS', 'Projects', projects, { ink: docxInk })}
      ${docxSection('EXPERIÊNCIAS', 'Experiences', expPage2, { ink: docxInk })}
      ${docxSection('FORMAÇÃO', 'Education', eduPage2, { titleFromDesc: true, ink: docxInk })}
      ${docxSection('PRÊMIOS', 'Awards', awards, { titleFromDesc: true, ink: docxInk })}
      ${other ? docxPara('OUTRAS INFORMAÇÕES · OTHER INFORMATION', { bold: true, size: 18, color: docxInk, before: 150, after: 60, border: true, keepNext: true }) + docxPara(other, { size: 17, color: '334155' }) : ''}`;
    const body = `${docxPage(left1, right1, docxSideFill)}<w:p><w:r><w:br w:type="page"/></w:r></w:p>${docxPage(left2, right2, docxSideFill)}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0" w:header="0" w:footer="0" w:gutter="0"/><w:cols w:space="0"/><w:docGrid w:linePitch="360"/></w:sectPr>`;
    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}</w:body></w:document>`;
    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${docxActiveFont}" w:hAnsi="${docxActiveFont}" w:cs="${docxActiveFont}"/><w:sz w:val="21"/><w:szCs w:val="21"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>`;
    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`;
    const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
    const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${photo ? '<Relationship Id="rIdPhoto" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/photo.jpg"/>' : ''}${qrPic ? '<Relationship Id="rIdQr" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/qr.gif"/>' : ''}</Relationships>`;
    const files = [
      { name: '[Content_Types].xml', data: contentTypes },
      { name: '_rels/.rels', data: rootRels },
      { name: 'word/document.xml', data: documentXml },
      { name: 'word/styles.xml', data: stylesXml },
      { name: 'word/_rels/document.xml.rels', data: docRels },
    ];
    if (photo) files.push({ name: 'word/media/photo.jpg', data: photo.bytes });
    if (qrPic) files.push({ name: 'word/media/qr.gif', data: qrPic.bytes });
    const zip = zipStore(files);
    const blob = new Blob([zip], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
    a.href = url;
    a.download = 'koura-curriculo' + (safeName ? '-' + safeName : '') + '.docx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    setStatus('DOCX do currículo baixado — 2 páginas A4 com a mesma estrutura do PDF.');
  }

  /* ---------- impressão ---------- */
  function printDoc() {
    const root = document.getElementById('printRoot');
    if (!root) return;
    if (!validateDoc()) return;
    render();
    // Só as folhas: evita que o "papel" da prévia (fundo, borda, altura máxima
    // e barra de zoom) seja impresso junto e corte o documento.
    const sheets = preview.querySelectorAll('.doc-sheet');
    root.innerHTML = '';
    sheets.forEach((sheet) => root.appendChild(sheet.cloneNode(true)));
    const isCv = currentTemplate() === 'twenty';
    let pageStyle = document.getElementById('printPageStyle');
    if (isCv) {
      if (!pageStyle) {
        pageStyle = document.createElement('style');
        pageStyle.id = 'printPageStyle';
        document.head.appendChild(pageStyle);
      }
      // Currículo de 2 páginas: margem zero para a coluna lateral encostar na borda.
      pageStyle.textContent = '@page { size: A4; margin: 0; }';
    }
    const oldTitle = document.title;
    document.title = (val('name') || 'Currículo') + ' — Currículo';
    const cleanup = () => {
      root.innerHTML = '';
      document.title = oldTitle;
      if (pageStyle) pageStyle.remove();
    };
    window.addEventListener('afterprint', () => window.setTimeout(cleanup, 60), { once: true });
    window.print();
    window.setTimeout(cleanup, 4000);
  }

  /* ---------- abas ---------- */
  function showTab(which) {
    if (window.__kouraShowTab) window.__kouraShowTab(which);
  }

  /* ---------- preencher a partir de um pedido ---------- */
  function prefillFromOrder(order) {
    if (!order) return;
    prefillAt = Date.now();
    saveDraft(false, activeTemplate);
    el.template.value = 'receipt';
    activeTemplate = 'receipt';
    try { localStorage.setItem('koura-doc-template', 'receipt'); } catch { /* ignore */ }
    clearTemplateFields();
    setVal('name', order.customerName || '');
    setVal('phone', order.whatsapp || '');
    setVal('email', order.email || '');
    setVal('t21Phone', order.whatsapp || '');
    setVal('protocol', order.protocol || '');
    setItems((order.items || []).map((i) => ({ qty: i.qty || 1, desc: i.name, unit: i.unitPrice != null ? i.unitPrice : null })));
    setVal('serviceDesc', '');
    const value = order.finalPrice != null ? order.finalPrice : (order.total || '');
    setVal('amount', value === '' || value == null ? '' : String(value).replace('.', ','));
    setVal('recDate', todayISO());
    ['recCity', 'declCity', 'ctCity', 'cvCity'].forEach((key) => {
      if (!val(key)) setVal(key, 'São Paulo/SP');
    });
    applyVisibility();
    seedNewTemplateFields();
    render();
    saveDraft();
    currentDocProtocol = order.protocol || '';
    const attachBtn = document.getElementById('docAttachBtn');
    if (attachBtn) attachBtn.hidden = !currentDocProtocol;
    showTab('docs');
    setStatus('Documento preenchido a partir do pedido ' + (order.protocol || '') + '. Confira, imprima e anexe ao pedido.');
    const form = $('.docgen__form');
    if (form) form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------- cliente cadastrado -> formulário ---------- */

  let clientsCache = [];
  let lastClientEmail = '';

  function fillProfileFields(client) {
    const prof = (client && client.profile) || {};
    setVal('city', prof.city || '');
    setVal('objetivo', prof.objective || '');
    setVal('resumo', prof.summary || '');
    setVal('experiencia', prof.experience || '');
    setVal('formacao', prof.education || '');
    setVal('competencias', prof.skills || '');
    setVal('t21Address', prof.city || '');
    setVal('t21About', prof.summary || '');
    setVal('t21Job', prof.objective || '');
    if (prof.city) {
      ['cvCity', 'ctCity', 'declCity', 'recCity'].forEach((key) => {
        if (!val(key)) setVal(key, prof.city);
      });
    }
  }

  function fillFromClient(client) {
    if (!client) return;
    prefillAt = Date.now();
    lastClientEmail = client.email || '';
    setVal('name', client.name || '');
    setVal('phone', client.whatsapp || '');
    setVal('email', client.email || '');
    setVal('t21Phone', client.whatsapp || '');
    fillProfileFields(client);
    seedNewTemplateFields();
    applyVisibility();
    render();
    setStatus('Dados de ' + (client.name || client.email) + ' carregados do cadastro.');
  }

  function findClient(email, phone) {
    const e = String(email || '').toLowerCase();
    const p = String(phone || '').replace(/\D/g, '').replace(/^55/, '');
    return clientsCache.find((c) => {
      if (e && String(c.email || '').toLowerCase() === e) return true;
      const cp = String(c.whatsapp || '').replace(/\D/g, '').replace(/^55/, '');
      return Boolean(p && cp && cp === p);
    }) || null;
  }

  async function loadClientsOptions() {
    const select = document.getElementById('docClientSelect');
    if (!select) return;
    const current = select.value;
    try {
      const res = await fetch('/api/customers', { credentials: 'same-origin' });
      const data = await res.json().catch(() => ({}));
      clientsCache = res.ok ? (data.customers || []) : [];
    } catch {
      clientsCache = [];
    }
    const orders = (window.__kouraOrders || []).slice(0, 50);
    const clientOpts = clientsCache
      .slice()
      .sort((a, b) => Number(b.registered === true) - Number(a.registered === true) || String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'))
      .map((c) => {
        const id = c.id || c.email || c.phone || c.whatsapp || '';
        return `<option value="c:${encodeURIComponent(id)}">${esc(c.name || c.email || c.whatsapp || 'Cliente')} — ${esc(c.whatsapp || c.email || 'sem contato')}${c.registered === false ? ' (só pedido)' : ''}</option>`;
      }).join('');
    const orderOpts = orders.map((o) => `<option value="o:${encodeURIComponent(o.protocol)}">${esc(o.protocol)} — ${esc(o.customerName || '')}</option>`).join('');
    select.innerHTML = '<option value="">— selecione —</option>' +
      (clientOpts ? '<optgroup label="Clientes cadastrados">' + clientOpts + '</optgroup>' : '') +
      (orderOpts ? '<optgroup label="Pedidos recentes">' + orderOpts + '</optgroup>' : '');
    if (current) select.value = current;
  }

  window.__kouraSelectClient = async (id) => {
    const tab = document.getElementById('tabBtnDocs');
    if (tab) tab.click();
    await new Promise((resolve) => setTimeout(resolve, 250));
    await loadClientsOptions();
    const select = document.getElementById('docClientSelect');
    if (!select) return false;
    const value = 'c:' + encodeURIComponent(id);
    const opt = [...select.options].find((o) => o.value === value);
    if (!opt) return false;
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  };

  async function saveClientProfile(silent) {
    const email = (val('email') || lastClientEmail || '').trim().toLowerCase();
    if (!email) {
      if (!silent) setStatus('Informe o e-mail para salvar no cadastro.');
      return false;
    }
    const payload = {
      email,
      name: val('name'),
      whatsapp: val('phone'),
      profile: {
        city: val('city') || val('t21Address'),
        objective: val('objetivo') || val('t21Job'),
        summary: val('resumo') || val('t21About'),
        experience: val('experiencia'),
        education: val('formacao'),
        skills: val('competencias'),
      },
    };
    try {
      const res = await fetch('/api/customers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Falha ao salvar.');
      lastClientEmail = email;
      if (data.customer) {
        const idx = clientsCache.findIndex((c) => String(c.email).toLowerCase() === email);
        if (idx !== -1) clientsCache[idx] = data.customer;
        else clientsCache.push(data.customer);
      }
      if (!silent) setStatus('Cadastro do cliente atualizado.');
      return true;
    } catch (err) {
      if (!silent) setStatus('Falha ao salvar cadastro: ' + err.message);
      return false;
    }
  }

  window.__kouraLoadClients = loadClientsOptions;

  /* ---------- eventos ---------- */
  function bind() {
    el.template.addEventListener('change', () => {
      // Salva o modelo que estava ativo antes de trocar (o value já mudou aqui).
      saveDraft(false, activeTemplate);
      const next = currentTemplate();
      activeTemplate = next;
      try { localStorage.setItem('koura-doc-template', next); } catch { /* ignore */ }
      loadDraft(true);
      seedNewTemplateFields();
      if (next === 'twenty') {
        if (!readRows('edu').length) addRepeatRow('edu');
        if (!readRows('exp').length) addRepeatRow('exp');
      }
      render();
      saveDraft();
      setStatus('Modelo alterado. Os campos do modelo anterior foram salvos no rascunho.');
      const groupKey = next === 'modern' ? 'classic' : next;
      const group = document.querySelector(`[data-doc-group="${groupKey}"]`);
      if (group) {
        setTimeout(() => {
          const rect = group.getBoundingClientRect();
          const inView = rect.top >= 70 && rect.top <= window.innerHeight - 120;
          if (!inView) group.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 80);
      }
    });

    const templateSearch = $('#docTemplateSearch');
    if (templateSearch) templateSearch.addEventListener('input', () => filterTemplates(templateSearch.value));

    const zoomLabel = $('#docZoomLabel');
    let docZoom = 1;
    let docZoomFit = false;
    const fitZoomValue = () => Math.min(1, Math.max(240, preview.clientWidth - 52 - 15) / 794);
    const fitPaneZoom = () => fitZoomValue();
    const applyDocZoom = (value, fit = false) => {
      const maxZoom = Math.max(0.4, fitZoomValue());
      const floorZoom = fit ? 0.2 : 0.4;
      docZoom = Math.max(floorZoom, Math.min(maxZoom, Number(value) || 1));
      docZoomFit = fit;
      preview.dataset.mode = fit ? 'fit' : 'zoom';
      preview.style.setProperty('--doc-zoom', String(docZoom));
      if (zoomLabel) zoomLabel.textContent = Math.round(docZoom * 100) + '%';
    };
    const fitDocZoom = () => {
      applyDocZoom(fitPaneZoom(), true);
    };
    $$('[data-doc-zoom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-doc-zoom');
        if (action === 'fit') fitDocZoom();
        else if (action === 'in') applyDocZoom(docZoom + 0.1);
        else if (action === 'out') applyDocZoom(docZoom - 0.1);
        else applyDocZoom(Number(action));
      });
    });
    window.addEventListener('resize', () => { if (docZoomFit) fitDocZoom(); else applyDocZoom(docZoom); });
    // A prévia sempre começa ajustada à coluna: a folha A4 (210mm) nunca
    // estoura para fora do painel. Os botões de zoom continuam valendo.
    window.__kouraFitDocZoom = () => { if (docZoomFit) fitDocZoom(); };
    fitDocZoom();

    // salva ao sair do campo (garante rascunho mesmo sem esperar o debounce)
    $('#tabDocs').addEventListener('focusout', (e) => {
      if (e.target && e.target.closest('#tabDocs')) saveDraft();
    });
    $('#tabDocs').addEventListener('change', () => saveDraft());

    // auto-render + auto-save
    let renderTimer = null;
    let saveTimer = null;
    const onInput = (e) => {
      if (!e.target.closest('#tabDocs')) return;
      applyVisibility();
      clearTimeout(renderTimer);
      renderTimer = setTimeout(render, 120);
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => saveDraft(), 600);
    };
    $('#tabDocs').addEventListener('input', onInput);
    $('#tabDocs').addEventListener('change', onInput);

    const swatches = $('#docSwatches');
    if (swatches) {
      swatches.addEventListener('click', (e) => {
        const b = e.target.closest('[data-accent]');
        if (!b) return;
        setAccent(b.getAttribute('data-accent'));
      });
    }
    const customColor = $('#docAccentCustom');
    if (customColor) customColor.addEventListener('input', () => setAccent(customColor.value));

    const photoFile = $('#docPhotoFile');
    if (photoFile) photoFile.addEventListener('change', () => {
      const f = photoFile.files && photoFile.files[0];
      if (f) readPhotoFile(f);
      photoFile.value = '';
    });
    const photoRemove = $('#docPhotoRemove');
    if (photoRemove) photoRemove.addEventListener('click', () => { setPhoto(''); setStatus('Foto removida.'); });

    const addItemBtn = $('#docItemAdd');
    if (addItemBtn) addItemBtn.addEventListener('click', () => { addItemRow(); render(); saveDraft(); });

    const addIncomeBtn = $('#docDeclIncomeAdd');
    if (addIncomeBtn) addIncomeBtn.addEventListener('click', () => {
      addRepeatRow('declIncome');
      updateDeclIncomeTotal();
      render();
      saveDraft();
    });

    $('#docPrintBtn').addEventListener('click', printDoc);
    const downloadBtn = $('#docDownloadBtn');
    if (downloadBtn) downloadBtn.addEventListener('click', downloadHtml);
    const docxBtn = $('#docDownloadDocxBtn');
    if (docxBtn) docxBtn.addEventListener('click', downloadDocx);

    const clientSelect = $('#docClientSelect');
    if (clientSelect) {
      clientSelect.addEventListener('change', () => {
        const v = clientSelect.value;
        if (!v) return;
        const sep = v.indexOf(':');
        const kind = v.slice(0, sep);
        const key = decodeURIComponent(v.slice(sep + 1));
        if (kind === 'c') {
          const client = clientsCache.find((c) => (c.id || c.email || c.phone) === key || c.email === key);
          if (client) fillFromClient(client);
        } else if (kind === 'o') {
          const order = (window.__kouraOrders || []).find((o) => o.protocol === key);
          if (order) {
            prefillFromOrder(order);
            const client = findClient(order.email, order.whatsapp);
            if (client) { lastClientEmail = client.email; fillProfileFields(client); render(); }
          }
        }
      });
    }
    const clientRefresh = $('#docClientRefresh');
    if (clientRefresh) clientRefresh.addEventListener('click', loadClientsOptions);
    const saveProfileBtn = $('#docSaveProfileBtn');
    if (saveProfileBtn) saveProfileBtn.addEventListener('click', () => saveClientProfile(false));

    const attachBtn = $('#docAttachBtn');
    if (attachBtn) attachBtn.addEventListener('click', async () => {
      if (!currentDocProtocol) { setStatus('Abra o gerador pelo botão “Gerar documento” de um pedido.'); return; }
      if (!validateDoc()) return;
      render();
      const model = currentTemplate();
      const typeMap = { classic: 'curriculo', modern: 'curriculo', firstjob: 'curriculo', twenty: 'curriculo', cover: 'outro', declaration: 'declaracao', receipt: 'recibo', contract: 'contrato', procuracao: 'outro', vinculo: 'declaracao', demissao: 'outro', locacao: 'contrato', requerimento: 'outro', nda: 'contrato', loi: 'outro', notificacao: 'outro', oficio: 'outro', representacao: 'contrato', 'compra-venda': 'contrato' };
      const labelMap = { classic: 'Currículo Objetivo', modern: 'Currículo Moderno', firstjob: 'Currículo Primeiro Emprego', twenty: 'Currículo Twenty One Seconds', cover: 'Carta de Apresentação', declaration: 'Declaração', receipt: 'Recibo', contract: 'Contrato', procuracao: 'Procuração', vinculo: 'Declaração de Vínculo', demissao: 'Carta de Demissão', locacao: 'Contrato de Locação', requerimento: 'Requerimento', nda: 'Acordo de Confidencialidade', loi: 'Carta de Intenção', notificacao: 'Notificação Extrajudicial', oficio: 'Ofício', representacao: 'Contrato de Representação', 'compra-venda': 'Contrato de Compra e Venda' };
      const full = '<!DOCTYPE html>\n<html lang="pt-BR"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>' +
        esc((labelMap[model] || 'Documento') + ' — ' + (val('name') || currentDocProtocol)) +
        '</title><style>' + DOC_CSS + '</style></head><body>' + preview.innerHTML + '</body></html>';
      attachBtn.disabled = true;
      try {
        const res = await fetch('/api/orders', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            protocol: currentDocProtocol,
            deliverable: {
              type: typeMap[model] || 'outro',
              title: (labelMap[model] || 'Documento') + ' — ' + (val('name') || currentDocProtocol),
              format: 'html',
              content: full,
              published: true,
              note: 'Documento gerado no painel.',
            },
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Falha ao anexar.');
        setStatus('Documento anexado ao pedido ' + currentDocProtocol + ' e liberado em /conta.');
      } catch (err) {
        setStatus('Falha ao anexar: ' + err.message);
      } finally {
        attachBtn.disabled = false;
      }
    });
    $('#docSaveDraftBtn').addEventListener('click', () => saveDraft(true));
    $('#docLoadDraftBtn').addEventListener('click', () => loadDraft(false));
    $('#docClearBtn').addEventListener('click', () => {
      if (!window.confirm('Limpar todos os campos, foto, cor e rascunhos salvos deste gerador?')) return;
      clearAllDocFields();
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
      currentDocProtocol = '';
      const attachBtn = $('#docAttachBtn');
      if (attachBtn) attachBtn.hidden = true;
      render();
      saveDraft();
      setStatus('Formulário, foto, cor e rascunhos limpos.');
    });

    // linhas repetíveis (formação, cursos, prêmios, experiências, habilidades, seções)
    document.addEventListener('click', (e) => {
      const add = e.target.closest('[data-add-row]');
      if (!add) return;
      addRepeatRow(add.getAttribute('data-add-row'));
      render();
      saveDraft();
    });

    // delegação: "Gerar documento" nos cards do CRM
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('.js-generate-doc');
      if (!btn) return;
      const proto = btn.getAttribute('data-protocol');
      const order = (window.__kouraOrders || []).find((o) => o.protocol === proto);
      prefillFromOrder(order);
    });
  }

  function init() {
    try {
      const saved = localStorage.getItem('koura-doc-template');
      if (saved && TEMPLATE_FIELDS[saved] && el.template) el.template.value = saved;
    } catch { /* ignore */ }
    if (el.declDate && !el.declDate.value) el.declDate.value = todayISO();
    if (el.recDate && !el.recDate.value) el.recDate.value = todayISO();
    if (el.cvDate && !el.cvDate.value) el.cvDate.value = todayISO();
    if (el.ctDate && !el.ctDate.value) el.ctDate.value = todayISO();
    activeTemplate = el.template ? el.template.value : 'classic';
    bind();
    loadDraft(true);
    seedNewTemplateFields();
    if (currentTemplate() === 'twenty') {
      if (!readRows('edu').length) addRepeatRow('edu');
      if (!readRows('exp').length) addRepeatRow('exp');
    }
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
