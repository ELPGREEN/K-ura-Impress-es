/* conta.js - área do cliente (login, perfil, pedidos, refazer pedido) */
(function () {
  const CART_KEY = 'koura-cart-v1';

  const $ = (s, ctx = document) => ctx.querySelector(s);
  const $$ = (s, ctx = document) => Array.from(ctx.querySelectorAll(s));

  const alertBox = $('#accountAlert');
  const authPanel = $('#authPanel');
  const dashPanel = $('#dashboardPanel');
  const ordersList = $('#ordersList');
  const cancelOrderDialog = $('#cancelOrderDialog');
  const cancelOrderForm = $('#cancelOrderForm');
  const portalSession = $('#portalSession');
  const portalCustomerName = $('#portalCustomerName');
  const portalCustomerEmail = $('#portalCustomerEmail');
  const logoutBtn = $('#logoutBtn');
  const accountTabs = $('#accountTabs');
  const accountCartList = $('#accountCartList');
  const accountCartTotal = $('#accountCartTotal');
  const accountCartBadge = $('#accountCartBadge');
  const accountOrdersBadge = $('#accountOrdersBadge');
  const pixDialog = $('#pixDialog');
  const pixQr = $('#pixQr');
  const pixCode = $('#pixCode');
  const pixAmount = $('#pixAmount');
  const pixProtocol = $('#pixProtocol');
  const pixHint = $('#pixHint');
  const pixCopy = $('#pixCopy');
  const pixCheckoutLink = $('#pixCheckoutLink');
  const pixDismiss = $('#pixDismiss');

  const IMAGE_BY_ID = new Map();
  let catalogImagesLoaded = false;
  let mercadoPagoAvailable = false;
  let statusTimer = null;
  const lastPaymentState = new Map();
  let lastOrders = [];
  let ordersFilter = 'all';
  let currentCustomer = null;
  const TRACK_STEPS = [
    { key: 'recebido', label: 'Recebido' },
    { key: 'aguardando_documentos', label: 'Documentos' },
    { key: 'em_andamento', label: 'Em produção' },
    { key: 'pronto', label: 'Pronto' },
    { key: 'concluido', label: 'Concluído' },
  ];
  const HISTORY_LABEL = {
    created: 'Pedido recebido',
    status: 'Status atualizado',
    payment: 'Pagamento atualizado',
    cancel: 'Pedido cancelado',
    due: 'Previsão atualizada',
    tracking: 'Rastreio atualizado',
    deliverable: 'Documento entregue',
  };
  const PAY_LABEL = { unpaid: 'Não pago', partial: 'Parcial/Sinal', paid: 'Pago', sinal_50: 'Sinal 50%' };
  const PAYMENT_MODE_LABELS = { online: 'Pagar online', store: 'Pagar na loja' };

  const ACCOUNT_TABS = [
    { key: 'home', hash: 'inicio', btn: 'tabBtnAccountHome', panel: 'tabAccountHome' },
    { key: 'orders', hash: 'pedidos', btn: 'tabBtnAccountOrders', panel: 'tabAccountOrders' },
    { key: 'cart', hash: 'carrinho', btn: 'tabBtnAccountCart', panel: 'tabAccountCart' },
    { key: 'profile', hash: 'dados', btn: 'tabBtnAccountProfile', panel: 'tabAccountProfile' },
  ];

  function showAlert(msg, type = 'info') {
    if (!alertBox) return;
    alertBox.textContent = msg;
    alertBox.className = `account-alert is-${type}`;
    alertBox.hidden = !msg;
    if (msg) alertBox.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function clearAlert() { showAlert(''); }

  /* Login/cadastro usa um cabeçalho mínimo, sem Catálogo/WhatsApp. */
  function setAuthChrome(isAuth) {
    document.body.classList.toggle('is-auth-screen', isAuth);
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

  function statusLabel(s) {
    const map = {
      recebido: 'Novo',
      aguardando_documentos: 'Aguardando Dados',
      em_andamento: 'Em Andamento',
      pronto: 'Pronto',
      aguardando_pagamento: 'Pronto',
      concluido: 'Concluído',
      cancelado: 'Cancelado',
    };
    return map[s] || s || '—';
  }

  const KOURA_WA = '5511995425863';

  const METHOD_LABELS = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão', isento: 'Isento' };
  const PREF_LABELS = { a_combinar: 'A combinar', pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão' };
  const DELIVERY_LABELS = { whatsapp: 'WhatsApp', email: 'E-mail', retirada: 'Retirada no local' };
  const DELIVERABLES = {};

  function openDeliverable(order) {
    const d = order && order.deliverable;
    if (!d) return;
    if (d.format === 'link') {
      window.open(d.url, '_blank', 'noopener');
      return;
    }
    const CSP = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; media-src data:;" />';
    const withCsp = (html) => /<head[^>]*>/i.test(html)
      ? html.replace(/<head([^>]*)>/i, '<head$1>' + CSP)
      : CSP + html;
    const html = d.format === 'html'
      ? withCsp(d.content)
      : withCsp('<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8" /><title>' + escapeHtml(d.title) +
        '</title><style>body{font-family:Inter,Arial,sans-serif;padding:32px;line-height:1.7;white-space:pre-wrap;color:#16181c}</style></head><body>' +
        escapeHtml(d.content) + '</body></html>');
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function payLabel(order) {
    const s = String(order && order.paymentStatus || '');
    if (s === 'partial' || s === 'sinal_50') return 'Parcial / Sinal';
    if (s === 'paid' || ['pago_pix', 'pago_dinheiro', 'pago_cartao', 'isento'].includes(s)) {
      const m = order.paymentMethod || (s === 'pago_pix' ? 'pix' : s === 'pago_dinheiro' ? 'dinheiro' : s === 'pago_cartao' ? 'cartao' : s === 'isento' ? 'isento' : '');
      return m && m !== 'isento' ? 'Pago (' + (METHOD_LABELS[m] || m) + ')' : 'Pago';
    }
    return 'Não pago';
  }

  function protocolWaLink(order) {
    const text = 'Olá! Falo sobre o pedido ' + order.protocol + ' da Kōura Impressões. Vou enviar os documentos/comprovante por aqui.';
    return 'https://wa.me/' + KOURA_WA + '?text=' + encodeURIComponent(text);
  }

  const CANCELABLE_STATUSES = ['recebido', 'aguardando_documentos'];
  const PAID_STATUSES = ['partial', 'paid', 'sinal_50', 'pago_pix', 'pago_dinheiro', 'pago_cartao', 'isento'];

  function canCustomerCancel(order) {
    if (!order) return false;
    if (!CANCELABLE_STATUSES.includes(order.status || 'recebido')) return false;
    return !PAID_STATUSES.includes(String(order.paymentStatus || 'unpaid'));
  }

  let cancelTarget = '';

  async function performCancel(protocol, reason) {
    try {
      await api('/api/orders', {
        method: 'PATCH',
        body: JSON.stringify({ protocol, action: 'cancel', reason: String(reason || '').slice(0, 300) }),
      });
      showAlert(`Pedido ${protocol} cancelado com sucesso.`, 'success');
      await loadOrders();
    } catch (err) {
      showAlert(err.message || 'Não foi possível cancelar o pedido.', 'error');
    }
  }

  function openCancelDialog(protocol) {
    cancelTarget = protocol;
    const protoEl = $('#cancelOrderProtocol');
    if (protoEl) protoEl.textContent = protocol;
    if (cancelOrderForm) cancelOrderForm.reset();
    if (cancelOrderDialog && typeof cancelOrderDialog.showModal === 'function') {
      cancelOrderDialog.showModal();
      return;
    }
    // Fallback para navegadores sem <dialog>
    if (!window.confirm(`Cancelar o pedido ${protocol}? Essa ação não pode ser desfeita.`)) {
      cancelTarget = '';
      return;
    }
    const reason = window.prompt('Motivo do cancelamento (opcional):', '') || '';
    const target = cancelTarget;
    cancelTarget = '';
    performCancel(target, reason);
  }

  function bindCancelDialog() {
    if (!cancelOrderDialog) return;
    const dismiss = $('#cancelOrderDismiss');
    if (dismiss) dismiss.addEventListener('click', () => cancelOrderDialog.close());
    cancelOrderDialog.addEventListener('close', () => { cancelTarget = ''; });
    cancelOrderDialog.addEventListener('click', (e) => {
      if (e.target === cancelOrderDialog) cancelOrderDialog.close();
    });
    if (cancelOrderForm) {
      cancelOrderForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!cancelTarget) return;
        const protocol = cancelTarget;
        const reason = String(new FormData(cancelOrderForm).get('reason') || '').trim().slice(0, 300);
        const confirmBtn = $('#cancelOrderConfirm');
        if (confirmBtn) confirmBtn.disabled = true;
        cancelOrderDialog.close();
        cancelTarget = '';
        await performCancel(protocol, reason);
        if (confirmBtn) confirmBtn.disabled = false;
      });
    }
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

  function bindPasswordToggles() {
    $$('[data-toggle-password]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = btn.parentElement.querySelector('input');
        if (!input) return;
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.textContent = show ? 'Ocultar' : 'Mostrar';
        btn.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
      });
    });
  }

  function bindMenu() {
    const toggle = $('#menuToggle');
    const nav = $('#nav');
    if (!toggle || !nav) return;
    toggle.addEventListener('click', () => {
      const open = nav.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  function showAuth() {
    authPanel.hidden = false;
    dashPanel.hidden = true;
    setAuthChrome(true);
    if (portalSession) portalSession.hidden = true;
    if (logoutBtn) logoutBtn.hidden = true;
  }

  function setPortalSession(customer) {
    if (!customer) return;
    if (portalSession) portalSession.hidden = false;
    if (logoutBtn) logoutBtn.hidden = false;
    if (portalCustomerName) portalCustomerName.textContent = customer.name || 'Cliente';
    if (portalCustomerEmail) portalCustomerEmail.textContent = customer.email || '';
  }

  function showAccountTab(key, { focus = false, updateHash = true } = {}) {
    const tab = ACCOUNT_TABS.find((t) => t.key === key) || ACCOUNT_TABS[0];
    ACCOUNT_TABS.forEach((t) => {
      const btn = document.getElementById(t.btn);
      const panel = document.getElementById(t.panel);
      const active = t.key === tab.key;
      if (btn) {
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
        btn.tabIndex = active ? 0 : -1;
      }
      if (panel) panel.hidden = !active;
    });
    if (focus) document.getElementById(tab.btn)?.focus();
    if (tab.key === 'home') renderOverview();
    if (tab.key === 'cart') renderAccountCart();
    if (updateHash && !dashPanel.hidden) {
      try { history.replaceState(null, '', '#' + tab.hash); } catch { /* ignore */ }
    }
  }

  function hashTab() {
    const hash = String(location.hash || '').replace('#', '');
    return ACCOUNT_TABS.find((t) => t.hash === hash)?.key || 'home';
  }

  function showRecoveryBox(code) {
    if (!code) return;
    const box = $('#recoveryBox');
    const codeEl = $('#recoveryCode');
    if (codeEl) codeEl.textContent = code;
    if (box) box.hidden = false;
  }

  function hideRecoveryBox() {
    const box = $('#recoveryBox');
    if (box) box.hidden = true;
  }

  function showDash(customer) {
    currentCustomer = customer || null;
    authPanel.hidden = true;
    dashPanel.hidden = false;
    setAuthChrome(false);
    setPortalSession(customer);
    const form = $('#profileForm');
    form.name.value = customer.name || '';
    form.whatsapp.value = maskPhoneValue(customer.whatsapp || '');
    form.notes.value = customer.notes || '';
    const prof = customer.profile || {};
    const setField = (n, v) => { const el = form.elements.namedItem(n); if (el) el.value = v || ''; };
    setField('cpf', maskCpfValue(prof.cpf || ''));
    setField('birthDate', prof.birthDate || '');
    setField('cep', prof.cep || '');
    setField('street', prof.street || '');
    setField('number', prof.number || '');
    setField('complement', prof.complement || '');
    setField('district', prof.district || '');
    setField('city', prof.city || '');
    setField('state', prof.state || '');
    setField('objective', prof.objective || '');
    setField('summary', prof.summary || '');
    setField('experience', prof.experience || '');
    setField('education', prof.education || '');
    setField('skills', prof.skills || '');
    form.currentPassword.value = '';
    form.newPassword.value = '';
    showAccountTab(hashTab(), { updateHash: false });
    renderAccountCart();
  }

  async function loadSession() {
    try {
      const data = await api('/api/customer-auth', { method: 'GET' });
      if (data.authenticated && data.customer) {
        showDash(data.customer);
        await loadOrders();
      } else {
        showAuth();
      }
    } catch (err) {
      showAuth();
      // Em ambiente local sem API, não assusta o usuário
      if (err.status === 404) return;
      showAlert(err.message, 'error');
    }
  }

  async function loadCatalogImages() {
    if (catalogImagesLoaded) return;
    catalogImagesLoaded = true;
    try {
      const res = await fetch('/api/catalog', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      const items = data.catalog || data.items || [];
      items.forEach((item) => {
        if (item && item.id && item.image) IMAGE_BY_ID.set(item.id, item.image);
      });
    } catch {
      // Miniaturas são um extra; falha não bloqueia a conta.
    }
  }

  async function loadMercadoPagoAvailability() {
    try {
      const res = await fetch('/api/mercadopago/checkout', { cache: 'no-store', credentials: 'same-origin' });
      const data = await res.json().catch(() => ({}));
      mercadoPagoAvailable = Boolean(res.ok && data.available);
    } catch {
      mercadoPagoAvailable = false;
    }
  }

  function isPendingPayment(o) {
    return o.status !== 'cancelado'
      && !PAID_STATUSES.includes(String(o.paymentStatus || 'unpaid'))
      && pixBalance(o) > 0.009;
  }

  function ordersFiltered() {
    const list = lastOrders || [];
    switch (ordersFilter) {
      case 'active': return list.filter((o) => !['concluido', 'cancelado'].includes(o.status));
      case 'pending': return list.filter(isPendingPayment);
      case 'done': return list.filter((o) => o.status === 'concluido');
      case 'cancelled': return list.filter((o) => o.status === 'cancelado');
      default: return list.slice();
    }
  }

  function bindOrderActions() {
    $$('.js-open-deliverable', ordersList).forEach((btn) => {
      btn.addEventListener('click', () => {
        const proto = btn.getAttribute('data-protocol');
        const ord = lastOrders.find((o) => o.protocol === proto);
        openDeliverable(ord);
      });
    });
    $$('.js-reorder', ordersList).forEach((btn) => {
      btn.addEventListener('click', () => {
        const raw = btn.getAttribute('data-items');
        try {
          const items = JSON.parse(raw);
          refazerPedido(items);
        } catch {
          showAlert('Não foi possível refazer este pedido.', 'error');
        }
      });
    });
    $$('.js-cancel-order', ordersList).forEach((btn) => {
      btn.addEventListener('click', () => {
        const proto = btn.getAttribute('data-protocol');
        if (proto) openCancelDialog(proto);
      });
    });
    $$('.js-pix', ordersList).forEach((btn) => {
      btn.addEventListener('click', () => {
        const proto = btn.getAttribute('data-protocol');
        const ord = lastOrders.find((o) => o.protocol === proto);
        if (ord) openPixDialog(ord);
      });
    });
    $$('.js-mp', ordersList).forEach((btn) => {
      btn.addEventListener('click', () => payWithMercadoPago(btn.getAttribute('data-protocol'), btn));
    });
    $$('.js-mp-pix', ordersList).forEach((btn) => {
      btn.addEventListener('click', () => {
        const proto = btn.getAttribute('data-protocol');
        const ord = lastOrders.find((o) => o.protocol === proto);
        if (ord) openOrderPix(ord);
      });
    });
    $$('.js-copy-mp-pix', ordersList).forEach((btn) => {
      btn.addEventListener('click', async () => {
        const proto = btn.getAttribute('data-protocol');
        const ord = lastOrders.find((o) => o.protocol === proto);
        const code = ord && ord.pix && ord.pix.copyPaste;
        if (!code) return;
        try {
          await navigator.clipboard.writeText(code);
          btn.textContent = 'Copiado!';
          setTimeout(() => { btn.textContent = 'Copiar código Pix'; }, 1600);
        } catch {
          window.prompt('Copie o código Pix:', code);
        }
      });
    });
  }

  function paintOrders() {
    if (!ordersList) return;
    if (!lastOrders.length) {
      ordersList.innerHTML = `<div class="account-empty"><p>Você ainda não tem pedidos.</p><div class="account-form__actions"><a class="btn btn--primary btn--sm" href="/servicos">Ver serviços</a><a class="btn btn--ghost btn--sm" href="https://wa.me/${KOURA_WA}?text=${encodeURIComponent('Olá! Quero fazer um pedido na Kōura Impressões.')}" target="_blank" rel="noopener">Pedir pelo WhatsApp</a></div></div>`;
    } else if (!ordersFiltered().length) {
      ordersList.innerHTML = '<p class="account-muted">Nenhum pedido nesta etapa.</p>';
    } else {
      ordersList.innerHTML = ordersFiltered().map(renderOrder).join('');
      bindOrderActions();
    }
    startStatusPolling(lastOrders);
  }

  function renderOverview() {
    const orders = lastOrders || [];
    const active = orders.filter((o) => !['concluido', 'cancelado'].includes(o.status));
    const pending = orders.filter(isPendingPayment);
    const done = orders.filter((o) => o.status === 'concluido');
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('ovActive', String(active.length));
    set('ovPending', String(pending.length));
    set('ovPendingAmt', fmtMoney(pending.reduce((s, o) => s + pixBalance(o), 0)) + ' em aberto');
    set('ovDone', String(done.length));
    set('ovCart', String(cartTotals(loadAccountCart()).qty));
    const first = ((currentCustomer && currentCustomer.name) || '').trim().split(/\s+/)[0];
    set('accountGreeting', first ? `Olá, ${first}!` : 'Olá!');
    set('accountEmailLine', (currentCustomer && currentCustomer.email) || 'Acompanhe seus pedidos e o atendimento em um só lugar.');
    const wrap = document.getElementById('ovAttention');
    const list = document.getElementById('ovAttentionList');
    if (wrap && list) {
      if (pending.length) {
        wrap.hidden = false;
        list.innerHTML = pending.slice(0, 3).map((o) => `<li><span><strong>${escapeHtml(o.protocol)}</strong> · ${fmtMoney(pixBalance(o))} em aberto</span><button type="button" class="btn btn--primary btn--xs" data-goto-orders>Ver pedido</button></li>`).join('');
      } else {
        wrap.hidden = true;
        list.innerHTML = '';
      }
    }
  }

  async function loadOrders() {
    ordersList.innerHTML = '<p class="account-muted">Carregando pedidos…</p>';
    try {
      const [data] = await Promise.all([
        api('/api/orders', { method: 'GET' }),
        loadCatalogImages(),
        loadMercadoPagoAvailability(),
      ]);
      const orders = data.orders || [];
      lastOrders = orders;
      if (!orders.length) {
        paintOrders();
        renderOverview();
        if (accountOrdersBadge) { accountOrdersBadge.textContent = '0'; accountOrdersBadge.hidden = true; }
        return;
      }
      if (accountOrdersBadge) { accountOrdersBadge.textContent = String(orders.length); accountOrdersBadge.hidden = orders.length === 0; }
      let justPaid = '';
      orders.forEach((o) => {
        const prev = lastPaymentState.get(o.protocol);
        const now = String(o.paymentStatus || o.paymentGroup || '').toLowerCase();
        if (prev && prev !== 'paid' && now === 'paid') justPaid = o.protocol;
        lastPaymentState.set(o.protocol, now);
      });
      if (justPaid) showAlert(`Pagamento confirmado no pedido ${justPaid}. Obrigado!`, 'success');
      orders.map((o) => { if (o.deliverable) DELIVERABLES[o.protocol] = o.deliverable; return o; });
      paintOrders();
      renderOverview();
    } catch (err) {
      ordersList.innerHTML = `<p class="account-muted">Erro ao carregar pedidos: ${escapeHtml(err.message)}</p>`;
    }
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function fmtDateOnly(value) {
    if (!value) return '—';
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value);
    return d.toLocaleDateString('pt-BR');
  }

  function stepIndex(status) {
    if (status === 'aguardando_pagamento') return 3;
    const idx = TRACK_STEPS.findIndex((s) => s.key === status);
    return idx === -1 ? 0 : idx;
  }

  function renderSteps(order) {
    if (order.status === 'cancelado') {
      return `<p class="order-track__cancel">Pedido cancelado${order.canceledAt ? ` em ${fmtDate(order.canceledAt)}` : ''}.</p>`;
    }
    const current = stepIndex(order.status);
    const steps = TRACK_STEPS.map((step, i) => {
      const cls = i < current ? 'is-done' : i === current ? 'is-current' : '';
      return `<li class="order-step ${cls}"><span class="order-step__dot" aria-hidden="true"></span><span class="order-step__label">${step.label}</span></li>`;
    }).join('');
    return `<ol class="order-steps" aria-label="Progresso do pedido">${steps}</ol>`;
  }

  function renderTracking(order) {
    const bits = [];
    if (order.expectedAt && order.status !== 'concluido' && order.status !== 'cancelado') {
      bits.push(`<span class="order-track__eta"><strong>Previsão:</strong> ${escapeHtml(fmtDateOnly(order.expectedAt))}</span>`);
    }
    if (order.status === 'concluido') {
      bits.push('<span class="order-track__eta"><strong>Concluído</strong></span>');
    }
    if (order.trackingUrl) {
      bits.push(`<a class="order-track__link" href="${escapeHtml(order.trackingUrl)}" target="_blank" rel="noopener">Acompanhar entrega</a>`);
    } else if (order.trackingCode) {
      bits.push(`<span class="order-track__code"><strong>Rastreio:</strong> ${escapeHtml(order.trackingCode)}</span>`);
    }
    return bits.length ? `<p class="order-track__meta">${bits.join('')}</p>` : '';
  }

  function historyLabel(entry) {
    const base = HISTORY_LABEL[entry.type] || 'Atualização';
    if (entry.type === 'status' || entry.type === 'cancel') {
      if (!entry.from && !entry.to) return base;
      const from = statusLabel(entry.from);
      const to = statusLabel(entry.to);
      return `${base}: ${from} → ${to}`;
    }
    if (entry.type === 'payment') {
      if (!entry.from && !entry.to) return base;
      const from = PAY_LABEL[entry.from] || entry.from || '—';
      const to = PAY_LABEL[entry.to] || entry.to || '—';
      return `${base}: ${from} → ${to}`;
    }
    if (entry.type === 'due') {
      if (!entry.from && !entry.to) return base;
      return `${base}: ${fmtDateOnly(entry.from)} → ${fmtDateOnly(entry.to)}`;
    }
    if (entry.type === 'deliverable' && entry.note) {
      return `${base}: ${entry.note}`;
    }
    return base;
  }

  function renderTimeline(order) {
    const history = Array.isArray(order.history) ? order.history : [];
    if (!history.length) return '';
    const items = history.slice().reverse().slice(0, 8).map((entry) => `
      <li class="order-history__item">
        <span class="order-history__dot" aria-hidden="true"></span>
        <div>
          <p class="order-history__label">${escapeHtml(historyLabel(entry))}</p>
          ${entry.note && entry.type !== 'deliverable' ? `<p class="order-history__note">${escapeHtml(entry.note)}</p>` : ''}
          <time class="order-history__when">${escapeHtml(fmtDate(entry.at))}</time>
        </div>
      </li>`).join('');
    return `
      <details class="order-history">
        <summary>Histórico do pedido (${history.length})</summary>
        <ol class="order-history__list">${items}</ol>
      </details>`;
  }

  function itemThumb(item) {
    const image = (item && item.image) || IMAGE_BY_ID.get(item.id);
    if (image) {
      return `<img class="order-item__thumb" src="${escapeHtml(image)}" alt="" width="40" height="40" loading="lazy" referrerpolicy="no-referrer" />`;
    }
    const initial = String(item.name || '?').trim().slice(0, 1).toUpperCase() || '?';
    return `<span class="order-item__thumb order-item__thumb--fallback" aria-hidden="true">${escapeHtml(initial)}</span>`;
  }

  function pixBalance(order) {
    const total = order.finalPrice != null ? Number(order.finalPrice) : Number(order.total) || 0;
    if (String(order.paymentStatus || '') === 'paid') return 0;
    if (String(order.paymentStatus || '') === 'partial') return Math.max(0, total - (Number(order.paidAmount) || 0));
    return total;
  }

  function canPayPix(order) {
    return Boolean(window.KouraPix && window.KouraPix.configured && order.status !== 'cancelado' && pixBalance(order) > 0.009);
  }

  function canPayOnline(order) {
    return Boolean(mercadoPagoAvailable && order.status !== 'cancelado' && pixBalance(order) > 0.009);
  }

  async function payWithMercadoPago(protocol, btn) {
    if (!protocol) return;
    if (btn) btn.disabled = true;
    try {
      const data = await api('/api/mercadopago/checkout', {
        method: 'POST',
        body: JSON.stringify({ protocol }),
      });
      const checkoutUrl = data.checkoutUrl || data.initPoint;
      if (data.pixCopiaECola) {
        openOrderPix({
          protocol: data.protocol || protocol,
          checkoutUrl,
          finalPrice: data.balance,
          pix: {
            copyPaste: data.pixCopiaECola,
            qrCodeBase64: data.pixQrCodeBase64 || '',
            expiresAt: data.expiresAt || '',
          },
        });
        await loadOrders();
        if (btn) btn.disabled = false;
        return;
      }
      if (!checkoutUrl) throw new Error('O Mercado Pago não retornou o link de pagamento.');
      window.location.assign(checkoutUrl);
    } catch (err) {
      showAlert(err.message || 'Não foi possível abrir o pagamento online.', 'error');
      if (btn) btn.disabled = false;
    }
  }

  function openPixDialog(order) {
    if (!pixDialog || !order) return;
    const balance = pixBalance(order);
    const code = window.KouraPix.payload({
      amount: balance,
      txid: order.protocol,
      name: 'KOURA IMPRESSOES',
      city: 'SAO PAULO',
    });
    if (pixProtocol) pixProtocol.textContent = order.protocol;
    if (pixAmount) pixAmount.textContent = fmtMoney(balance);
    if (pixQr) pixQr.innerHTML = code ? window.KouraPix.qrSvg(code) : '';
    if (pixCode) pixCode.value = code;
    if (pixHint) {
      pixHint.textContent = code
        ? 'Escaneie o QR ou copie o código no app do banco. Depois envie o comprovante pelo WhatsApp.'
        : 'Chave Pix ainda não configurada. Fale com a gente pelo WhatsApp para pagar.';
    }
    if (pixCheckoutLink) {
      pixCheckoutLink.href = '#';
      pixCheckoutLink.hidden = true;
    }
    if (typeof pixDialog.showModal === 'function') pixDialog.showModal();
    else pixDialog.setAttribute('open', '');
  }

  function openOrderPix(order) {
    if (!pixDialog || !order || !order.pix || !order.pix.copyPaste) return;
    const code = order.pix.copyPaste;
    if (pixProtocol) pixProtocol.textContent = order.protocol;
    if (pixAmount) pixAmount.textContent = fmtMoney(pixBalance(order));
    if (pixQr) {
      if (order.pix.qrCodeBase64) {
        pixQr.innerHTML = `<img class="pix-qr__img" src="data:image/png;base64,${order.pix.qrCodeBase64}" alt="QR Code Pix do pedido ${escapeHtml(order.protocol)}" width="220" height="220" />`;
      } else if (window.KouraPix && window.KouraPix.qrSvg) {
        pixQr.innerHTML = window.KouraPix.qrSvg(code);
      } else {
        pixQr.innerHTML = '';
      }
    }
    if (pixCode) pixCode.value = code;
    if (pixHint) {
      pixHint.textContent = order.pix.expiresAt
        ? `Escaneie o QR ou copie o código. Expira em ${fmtDate(order.pix.expiresAt)}.`
        : 'Escaneie o QR ou copie o código no app do banco. A confirmação é automática.';
    }
    if (pixCheckoutLink) {
      const url = order.checkoutUrl || '';
      pixCheckoutLink.href = url || '#';
      pixCheckoutLink.hidden = !url;
    }
    if (typeof pixDialog.showModal === 'function') pixDialog.showModal();
    else pixDialog.setAttribute('open', '');
  }

  function stopStatusPolling() {
    if (statusTimer) {
      clearInterval(statusTimer);
      statusTimer = null;
    }
  }

  function startStatusPolling(orders) {
    const pending = (orders || []).some((o) => (
      String(o.status || '') !== 'cancelado' &&
      pixBalance(o) > 0.009 &&
      (o.checkoutUrl || (o.pix && o.pix.copyPaste))
    ));
    if (!pending) {
      stopStatusPolling();
      return;
    }
    if (statusTimer) return;
    statusTimer = setInterval(async () => {
      if (document.hidden) return;
      try { await loadOrders(); } catch { /* próxima rodada tenta de novo */ }
    }, 20000);
  }

  function renderOrder(order) {
    const items = (order.items || []).map((it) => {
      const total = it.unitPrice != null ? fmtMoney(it.unitPrice * it.qty) : 'Consultar';
      return `<li class="order-item"><span class="order-item__thumb-wrap">${itemThumb(it)}</span><span class="order-item__name">${it.qty}x ${escapeHtml(it.name)}</span><span class="order-item__price">${total}</span></li>`;
    }).join('');
    const itemsAttr = escapeHtml(JSON.stringify((order.items || []).map((it) => ({ id: it.id, qty: it.qty }))));
    const hasFinal = order.finalPrice != null;
    const quotePending = Boolean(order.quote) && !hasFinal;
    const modeLabel = PAYMENT_MODE_LABELS[order.paymentMode] || 'A combinar';
    const valueLine = quotePending
      ? (Number(order.total) > 0
        ? `<span class="order-card__total">Total estimado: <strong>${fmtMoney(order.total)}</strong> + itens sob consulta</span>`
        : `<span class="order-card__total">Valor sob consulta: <strong>a confirmar</strong></span>`)
      : hasFinal
        ? `<span class="order-card__total is-final">Valor fechado: <strong>${fmtMoney(order.finalPrice)}</strong></span>`
        : `<span class="order-card__total">Total estimado: <strong>${fmtMoney(order.total)}</strong></span>`;
    return `
      <article class="order-card">
        <div class="order-card__head">
          <div>
            <strong class="order-card__protocol">${escapeHtml(order.protocol)}</strong>
            <span class="order-card__date">${fmtDate(order.createdAt)}</span>
          </div>
          <div class="order-card__tags">
            <span class="order-status order-status--${escapeHtml(order.status || 'recebido')}">${escapeHtml(statusLabel(order.status))}</span>
            <span class="payment-tag payment-tag--${escapeHtml(order.paymentStatus === 'sinal_50' ? 'partial' : order.paymentStatus || 'unpaid')}">${escapeHtml(payLabel(order))}</span>
            ${quotePending ? '<span class="payment-tag">Orçamento</span>' : ''}
          </div>
        </div>
        <div class="order-track">
          ${renderSteps(order)}
          ${renderTracking(order)}
        </div>
        <ul class="order-card__items">${items || '<li><span>—</span></li>'}</ul>
        ${order.status !== 'cancelado' && order.pix && order.pix.copyPaste && pixBalance(order) > 0.009 ? `<details class="order-pix-inline">
          <summary>Pagar com Pix agora</summary>
          <div class="order-pix-inline__body">
            ${order.pix.qrCodeBase64 ? `<img src="data:image/png;base64,${order.pix.qrCodeBase64}" alt="QR Code Pix do pedido ${escapeHtml(order.protocol)}" width="190" height="190" loading="lazy" />` : ''}
            <div>
              <p class="account-muted">Escaneie o QR ou copie o código no app do banco.${order.pix.expiresAt ? ' Expira em ' + fmtDate(order.pix.expiresAt) + '.' : ''} A confirmação é automática.</p>
              <textarea readonly rows="3" aria-label="Código Pix copia e cola">${escapeHtml(order.pix.copyPaste)}</textarea>
              <div class="order-card__actions">
                <button type="button" class="btn btn--primary btn--sm js-copy-mp-pix" data-protocol="${escapeHtml(order.protocol)}">Copiar código Pix</button>
                <button type="button" class="btn btn--ghost btn--sm js-mp-pix" data-protocol="${escapeHtml(order.protocol)}">Abrir QR</button>
              </div>
            </div>
          </div>
        </details>` : ''}
        <p class="order-card__meta">
          Pagamento: ${escapeHtml(PREF_LABELS[order.paymentPreference] || 'A combinar')}
          · ${escapeHtml(modeLabel)}
          · Entrega: ${escapeHtml(DELIVERY_LABELS[order.deliveryMethod] || 'WhatsApp')}
          ${order.deliveryNotes ? ' · ' + escapeHtml(order.deliveryNotes) : ''}
        </p>
        ${order.paymentMode === 'store' && pixBalance(order) > 0.009 ? `<p class="order-card__meta order-card__meta--store"><strong>Pagamento na loja:</strong> combine a retirada/balcão com a equipe. Você também pode pagar online por aqui enquanto houver saldo.</p>` : ''}
        ${order.status === 'cancelado' && (order.canceledAt || order.cancelReason) ? `<p class="order-card__meta order-card__meta--cancel"><strong>Cancelado:</strong> ${fmtDate(order.canceledAt)}${order.cancelReason ? ' · Motivo: ' + escapeHtml(order.cancelReason) : ''}</p>` : ''}
        ${order.deliverable ? `<div class="order-card__deliverable">
          <div>
            <strong>Documento entregue:</strong> ${escapeHtml(order.deliverable.title)}
            ${order.deliverable.note ? `<span class="muted"> — ${escapeHtml(order.deliverable.note)}</span>` : ''}
          </div>
          <button type="button" class="btn btn--primary btn--sm js-open-deliverable" data-protocol="${escapeHtml(order.protocol)}">
            ${order.deliverable.format === 'link' ? 'Abrir link' : 'Abrir documento'}
          </button>
        </div>` : ''}
        ${renderTimeline(order)}
        <div class="order-card__foot order-card__foot--wrap">
          ${valueLine}
          <div class="order-card__actions">
            ${order.status !== 'cancelado' ? `<a class="btn btn--whatsapp btn--sm" href="${protocolWaLink(order)}" target="_blank" rel="noopener">Enviar documentos / Pix</a>` : ''}
            ${canPayPix(order) ? `<button type="button" class="btn btn--ghost btn--sm js-pix" data-protocol="${escapeHtml(order.protocol)}">Pagar com Pix</button>` : ''}
            ${canPayOnline(order) ? `<button type="button" class="btn btn--primary btn--sm js-mp" data-protocol="${escapeHtml(order.protocol)}">Pagar online</button>` : ''}
            <button type="button" class="btn btn--ghost btn--sm js-reorder" data-items="${itemsAttr}">Refazer pedido</button>
            ${canCustomerCancel(order) ? `<button type="button" class="btn btn--danger-ghost btn--sm js-cancel-order" data-protocol="${escapeHtml(order.protocol)}">Cancelar pedido</button>` : ''}
          </div>
        </div>
      </article>`;
  }

  function refazerPedido(items) {
    const valid = (Array.isArray(items) ? items : [])
      .map((it) => ({ id: String(it.id || ''), qty: Math.max(1, Math.min(99, Number(it.qty) || 1)) }))
      .filter((it) => it.id);
    if (!valid.length) {
      showAlert('Este pedido não tem itens para refazer.', 'error');
      return;
    }
    // Mescla com carrinho atual (soma quantidades)
    let cart = [];
    try { cart = JSON.parse(localStorage.getItem(CART_KEY) || '[]'); } catch { cart = []; }
    if (!Array.isArray(cart)) cart = [];
    valid.forEach((it) => {
      const found = cart.find((c) => c.id === it.id);
      if (found) found.qty = Math.min(99, found.qty + it.qty);
      else cart.push({ id: it.id, qty: it.qty });
    });
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
    // Redireciona para o catálogo; a vitrine abre o carrinho ao detectar ?refazer=1
    window.location.href = '/servicos?refazer=1';
  }

  function bindForms() {
    if (pixDismiss && pixDialog) pixDismiss.addEventListener('click', () => {
      if (typeof pixDialog.close === 'function' && pixDialog.open) pixDialog.close();
      else pixDialog.removeAttribute('open');
    });
    if (pixCopy) pixCopy.addEventListener('click', async () => {
      if (!pixCode) return;
      try {
        await navigator.clipboard.writeText(pixCode.value);
        pixCopy.textContent = 'Copiado!';
        setTimeout(() => { pixCopy.textContent = 'Copiar código'; }, 1600);
      } catch {
        pixCode.select();
        document.execCommand('copy');
      }
    });
    $('#loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();
      const form = e.currentTarget;
      const email = form.email.value.trim();
      const password = form.password.value;
      if (!email || !password) return showAlert('Informe e-mail e senha.', 'error');
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const data = await api('/api/customer-auth', {
          method: 'POST',
          body: JSON.stringify({ action: 'login', email, password }),
        });
        showDash(data.customer);
        showAlert('Login realizado com sucesso.', 'success');
        await loadOrders();
      } catch (err) {
        showAlert(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });

    $('#registerForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();
      const form = e.currentTarget;
      const name = form.name.value.trim();
      const email = form.email.value.trim();
      const whatsapp = form.whatsapp.value.trim();
      const password = form.password.value;
      if (!name || !email || !password) return showAlert('Preencha nome, e-mail e senha.', 'error');
      if (password.length < 8) return showAlert('A senha deve ter pelo menos 8 caracteres.', 'error');
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const data = await api('/api/customer-auth', {
          method: 'POST',
          body: JSON.stringify({
            action: 'register', name, email, whatsapp, password,
            profile: {
              cpf: (form.elements.namedItem('cpf') || {}).value || '',
              birthDate: (form.elements.namedItem('birthDate') || {}).value || '',
            },
          }),
        });
        showDash(data.customer);
        if (data.recoveryCode) showRecoveryBox(data.recoveryCode);
        showAlert('Conta criada com sucesso. Guarde seu código de recuperação.', 'success');
        await loadOrders();
      } catch (err) {
        showAlert(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });

    $('#profileForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();
      const form = e.currentTarget;
      const payload = {
        action: 'update',
        name: form.name.value.trim(),
        whatsapp: form.whatsapp.value.trim(),
        notes: form.notes.value.trim(),
      };
      const gv = (n) => { const el = form.elements.namedItem(n); return el ? el.value.trim() : ''; };
      payload.profile = {
        cpf: gv('cpf'), birthDate: gv('birthDate'), cep: gv('cep'), street: gv('street'),
        number: gv('number'), complement: gv('complement'), district: gv('district'),
        city: gv('city'), state: gv('state').toUpperCase(),
        objective: gv('objective'), summary: gv('summary'), experience: gv('experience'),
        education: gv('education'), skills: gv('skills'),
      };
      const currentPassword = form.currentPassword.value;
      const newPassword = form.newPassword.value;
      if (newPassword || currentPassword) {
        payload.currentPassword = currentPassword;
        payload.newPassword = newPassword;
      }
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const data = await api('/api/customer-auth', { method: 'POST', body: JSON.stringify(payload) });
        showDash(data.customer);
        showAlert('Dados salvos.', 'success');
      } catch (err) {
        showAlert(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });

    if (logoutBtn) logoutBtn.addEventListener('click', async () => {
      try {
        await api('/api/customer-auth', { method: 'POST', body: JSON.stringify({ action: 'logout' }) });
      } catch { /* ignore */ }
      stopStatusPolling();
      lastPaymentState.clear();
      hideRecoveryBox();
      showAuth();
      showAlert('Você saiu da conta.', 'info');
    });

    $('#refreshOrdersBtn').addEventListener('click', loadOrders);

    // alternância Entrar / Criar conta (card único)
    const authTabLogin = $('#authTabLogin');
    const authTabRegister = $('#authTabRegister');
    const authLoginView = $('#authLoginView');
    const authRegisterView = $('#authRegisterView');
    const authSwitch = document.querySelector('.auth-switch');
    function setAuthView(which) {
      const login = which === 'login';
      clearAlert();
      if (authSwitch) authSwitch.dataset.view = login ? 'login' : 'register';
      if (authTabLogin) { authTabLogin.classList.toggle('is-active', login); authTabLogin.setAttribute('aria-selected', String(login)); authTabLogin.tabIndex = login ? 0 : -1; }
      if (authTabRegister) { authTabRegister.classList.toggle('is-active', !login); authTabRegister.setAttribute('aria-selected', String(!login)); authTabRegister.tabIndex = login ? -1 : 0; }
      if (authLoginView) authLoginView.hidden = !login;
      if (authRegisterView) authRegisterView.hidden = login;
    }
    if (authTabLogin) authTabLogin.addEventListener('click', () => setAuthView('login'));
    if (authTabRegister) authTabRegister.addEventListener('click', () => setAuthView('register'));
    if (authSwitch) authSwitch.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const toLogin = !!(authLoginView && authLoginView.hidden);
      setAuthView(toLogin ? 'login' : 'register');
      const target = toLogin ? authTabLogin : authTabRegister;
      if (target) target.focus();
    });

    // recuperação de senha por código
    const showRecover = $('#showRecoverBtn');
    const recoverForm = $('#recoverForm');
    if (showRecover && recoverForm) {
      showRecover.addEventListener('click', () => {
        recoverForm.hidden = !recoverForm.hidden;
        showRecover.textContent = recoverForm.hidden ? 'Esqueci minha senha / usar código' : 'Voltar para o login';
      });
      $('#cancelRecoverBtn').addEventListener('click', () => {
        recoverForm.reset();
        recoverForm.hidden = true;
        showRecover.textContent = 'Esqueci minha senha / usar código';
      });
      recoverForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearAlert();
        const email = recoverForm.email.value.trim();
        const code = recoverForm.code.value.trim();
        const newPassword = recoverForm.newPassword.value;
        if (!email || !code) return showAlert('Informe e-mail e código de recuperação.', 'error');
        if (newPassword.length < 8) return showAlert('A nova senha deve ter pelo menos 8 caracteres.', 'error');
        const btn = recoverForm.querySelector('button[type="submit"]');
        btn.disabled = true;
        try {
          const data = await api('/api/customer-auth', {
            method: 'POST',
            body: JSON.stringify({ action: 'recover', email, code, newPassword }),
          });
          recoverForm.reset();
          recoverForm.hidden = true;
          showRecover.textContent = 'Esqueci minha senha / usar código';
          showDash(data.customer);
          if (data.recoveryCode) showRecoveryBox(data.recoveryCode);
          showAlert('Senha redefinida. Guarde o novo código de recuperação.', 'success');
          await loadOrders();
        } catch (err) {
          showAlert(err.message, 'error');
        } finally {
          btn.disabled = false;
        }
      });
    }

    const copyBtn = $('#copyRecoveryBtn');
    if (copyBtn) copyBtn.addEventListener('click', async () => {
      const code = $('#recoveryCode')?.textContent || '';
      try {
        await navigator.clipboard.writeText(code);
        showAlert('Código copiado.', 'success');
      } catch {
        showAlert('Selecione e copie o código manualmente.', 'info');
      }
    });
    const closeRecovery = $('#closeRecoveryBox');
    if (closeRecovery) closeRecovery.addEventListener('click', hideRecoveryBox);

    const logoutAllBtn = $('#logoutAllBtn');
    if (logoutAllBtn) logoutAllBtn.addEventListener('click', async () => {
      if (!window.confirm('Encerrar a sessão em todos os dispositivos? Você precisará entrar novamente.')) return;
      try {
        await api('/api/customer-auth', { method: 'POST', body: JSON.stringify({ action: 'logout_all' }) });
      } catch (err) {
        showAlert(err.message, 'error');
        return;
      }
      hideRecoveryBox();
      showAuth();
      showAlert('Sessões encerradas em todos os dispositivos.', 'info');
    });

    const regenBtn = $('#regenCodeBtn');
    if (regenBtn) regenBtn.addEventListener('click', async () => {
      try {
        const data = await api('/api/customer-auth', { method: 'POST', body: JSON.stringify({ action: 'regen_code' }) });
        if (data.recoveryCode) showRecoveryBox(data.recoveryCode);
        showAlert('Novo código gerado. O anterior deixou de valer.', 'success');
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });
  }

  /* ---------------- Carrinho local ---------------- */

  function serviceById(id) {
    return (window.SERVICES || []).find((s) => s.id === id) || null;
  }

  function loadAccountCart() {
    let cart = [];
    try { cart = JSON.parse(localStorage.getItem(CART_KEY) || '[]'); } catch { cart = []; }
    if (!Array.isArray(cart)) return [];
    const seen = new Map();
    cart.forEach((item) => {
      const id = String(item && item.id || '').trim();
      if (!id) return;
      const qty = Math.max(1, Math.min(99, Number(item.qty) || 1));
      seen.set(id, { id, qty });
    });
    return Array.from(seen.values());
  }

  function saveAccountCart(cart) {
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch { /* ignore */ }
    renderAccountCart();
  }

  function cartTotals(cart) {
    return cart.reduce((acc, item) => {
      const service = serviceById(item.id);
      const price = service && service.price != null ? Number(service.price) : null;
      acc.qty += item.qty;
      if (price != null) acc.total += price * item.qty;
      else acc.hasQuote = true;
      return acc;
    }, { qty: 0, total: 0, hasQuote: false });
  }

  function renderAccountCart() {
    if (!accountCartList) return;
    const cart = loadAccountCart();
    const totals = cartTotals(cart);
    if (accountCartBadge) {
      accountCartBadge.textContent = String(totals.qty);
      accountCartBadge.hidden = totals.qty === 0;
    }
    if (accountCartTotal) {
      accountCartTotal.textContent = fmtMoney(totals.total) + (totals.hasQuote ? ' + sob consulta' : '');
    }
    if (!cart.length) {
      accountCartList.innerHTML = '<p class="account-muted">Seu carrinho está vazio. <a href="/servicos">Escolha um serviço no catálogo</a> para começar.</p>';
      return;
    }
    accountCartList.innerHTML = cart.map((item) => {
      const service = serviceById(item.id);
      const name = service ? service.name : 'Serviço selecionado';
      const unit = service && service.price != null ? fmtMoney(service.price) : 'Sob consulta';
      const total = service && service.price != null ? fmtMoney(service.price * item.qty) : 'Sob consulta';
      return `
        <article class="account-cart__item" data-id="${escapeHtml(item.id)}">
          <div class="account-cart__info">
            <strong>${escapeHtml(name)}</strong>
            <span>${escapeHtml(unit)} · ${service && service.unit ? escapeHtml(service.unit) : 'unidade'}</span>
          </div>
          <div class="account-cart__qty" aria-label="Quantidade de ${escapeHtml(name)}">
            <button type="button" data-cart-action="dec" aria-label="Diminuir quantidade">−</button>
            <span>${item.qty}</span>
            <button type="button" data-cart-action="inc" aria-label="Aumentar quantidade">+</button>
          </div>
          <strong class="account-cart__line-total">${total}</strong>
          <button type="button" class="account-cart__remove" data-cart-action="remove" aria-label="Remover ${escapeHtml(name)}">×</button>
        </article>`;
    }).join('');
  }

  function bindAccountCart() {
    if (accountCartList) {
      accountCartList.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-cart-action]');
        if (!btn) return;
        const row = btn.closest('[data-id]');
        const id = row && row.getAttribute('data-id');
        if (!id) return;
        const cart = loadAccountCart();
        const item = cart.find((x) => x.id === id);
        if (!item) return;
        const action = btn.getAttribute('data-cart-action');
        if (action === 'inc') item.qty = Math.min(99, item.qty + 1);
        if (action === 'dec') item.qty = Math.max(1, item.qty - 1);
        if (action === 'remove') cart.splice(cart.indexOf(item), 1);
        saveAccountCart(cart);
      });
    }
    const clear = $('#accountCartClear');
    if (clear) clear.addEventListener('click', () => {
      if (!loadAccountCart().length) return;
      if (!window.confirm('Limpar todos os itens do carrinho?')) return;
      saveAccountCart([]);
      showAlert('Carrinho limpo.', 'info');
    });
  }

  function bindAccountTabs() {
    if (!accountTabs) return;
    const buttons = ACCOUNT_TABS.map((t) => document.getElementById(t.btn)).filter(Boolean);
    const activate = (key, focus) => showAccountTab(key, { focus });
    accountTabs.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      if (accountTabs.scrollWidth <= accountTabs.clientWidth + 2) return;
      const before = accountTabs.scrollLeft;
      accountTabs.scrollLeft += e.deltaY;
      if (accountTabs.scrollLeft !== before) e.preventDefault();
    }, { passive: false });
    ACCOUNT_TABS.forEach((t) => {
      const btn = document.getElementById(t.btn);
      if (btn) btn.addEventListener('click', () => activate(t.key, false));
    });
    accountTabs.addEventListener('keydown', (e) => {
      const current = buttons.indexOf(document.activeElement);
      if (current < 0) return;
      let next = current;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (current + 1) % buttons.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (current - 1 + buttons.length) % buttons.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = buttons.length - 1;
      else return;
      e.preventDefault();
      const tab = ACCOUNT_TABS[next];
      activate(tab.key, true);
      buttons[next].scrollIntoView({ block: 'nearest', inline: 'center' });
    });
    $$('.orders-filter').forEach((btn) => {
      btn.addEventListener('click', () => {
        ordersFilter = btn.getAttribute('data-order-filter') || 'all';
        $$('.orders-filter').forEach((b) => b.classList.toggle('is-active', b === btn));
        paintOrders();
      });
    });
    const attList = document.getElementById('ovAttentionList');
    if (attList) attList.addEventListener('click', (e) => {
      if (e.target.closest('[data-goto-orders]')) showAccountTab('orders');
    });
  }

  function renderIcons(root) {
    $$('[data-icon]', root || document).forEach((el) => {
      const name = el.getAttribute('data-icon');
      if (window.icon) {
        el.outerHTML = window.icon(name);
      }
    });
  }

  function handlePaymentReturn() {
    let params;
    try { params = new URLSearchParams(window.location.search); } catch { return; }
    const state = params.get('mp');
    if (!state) return;
    if (state === 'success') {
      showAlert('Pagamento concluído no Mercado Pago. A confirmação pode levar alguns instantes: atualize a página para ver o status do pedido.', 'success');
    } else if (state === 'pending') {
      showAlert('Pagamento pendente no Mercado Pago. O pedido será atualizado assim que a confirmação chegar.', 'info');
    } else if (state === 'failure') {
      showAlert('O pagamento não foi concluído. Você pode tentar novamente pelo botão "Pagar online".', 'error');
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('mp');
      url.searchParams.delete('pedido');
      history.replaceState({}, '', url.pathname + (url.searchParams.toString() ? '?' + url.searchParams.toString() : ''));
    } catch { /* ignore */ }
  }

  function maskCpfValue(v) {
    const d = String(v || '').replace(/\D/g, '').slice(0, 11);
    return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  }

  function maskCepValue(v) {
    const d = String(v || '').replace(/\D/g, '').slice(0, 8);
    return d.length > 5 ? d.slice(0, 5) + '-' + d.slice(5) : d;
  }

  function maskPhoneValue(v) {
    const d = String(v || '').replace(/\D/g, '').slice(0, 11);
    if (d.length <= 2) return d ? `(${d}` : d;
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  }

  function bindFieldMasks() {
    document.addEventListener('input', (e) => {
      const el = e.target && e.target.closest ? e.target.closest('[data-mask]') : null;
      if (!el) return;
      const kind = el.getAttribute('data-mask');
      const fn = kind === 'cpf' ? maskCpfValue : kind === 'cep' ? maskCepValue : maskPhoneValue;
      const pos = el.selectionStart;
      el.value = fn(el.value);
      try { if (pos != null) el.setSelectionRange(pos, pos); } catch { /* ignore */ }
    });
  }

  function init() {
    renderIcons();
    bindPasswordToggles();
    bindMenu();
    bindForms();
    bindCancelDialog();
    bindAccountTabs();
    bindAccountCart();
    bindFieldMasks();
    renderAccountCart();
    window.addEventListener('storage', (e) => {
      if (e.key === CART_KEY) renderAccountCart();
    });
    handlePaymentReturn();
    loadSession();

    const y = $('#year');
    if (y) y.textContent = String(new Date().getFullYear());
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
