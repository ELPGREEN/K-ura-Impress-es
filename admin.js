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

  let allOrders = [];
  let healthTimer = null;

  const STATUS = [
    { value: 'recebido', label: 'Novo' },
    { value: 'aguardando_documentos', label: 'Aguardando Dados' },
    { value: 'em_andamento', label: 'Em Andamento' },
    { value: 'aguardando_pagamento', label: 'Aguardando Pagamento' },
    { value: 'concluido', label: 'Concluído' },
    { value: 'cancelado', label: 'Cancelado' },
  ];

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
  function waNumber(phone) {
    const d = digits(phone);
    if (!d) return '';
    return d.startsWith('55') ? d : '55' + d;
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
      throw err;
    }
    return data;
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

  function showLogin() {
    loginPanel.hidden = false;
    crmPanel.hidden = true;
    logoutBtn.hidden = true;
  }

  function showCrm() {
    loginPanel.hidden = true;
    crmPanel.hidden = false;
    logoutBtn.hidden = false;
    checkHealth();
    if (!healthTimer) healthTimer = setInterval(checkHealth, 30000);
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
        showCrm();
        await loadOrders();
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
      .filter((o) => o.status === 'concluido')
      .reduce((sum, o) => sum + (o.finalPrice != null ? Number(o.finalPrice) : 0), 0);

    $('#statTotal').textContent = String(orders.length);
    $('#statNovos').textContent = String(novos);
    $('#statAberto').textContent = String(aberto);
    $('#statPagamento').textContent = String(pagamento);
    $('#statConcluido').textContent = String(concluido);
    $('#statFaturamento').textContent = fmtMoney(faturamento);
  }

  /* ---------------- Lista / filtros ---------------- */
  function applyFilters() {
    const q = ($('#adminSearch').value || '').trim().toLowerCase();
    const st = $('#adminStatusFilter').value;
    let list = allOrders.slice();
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

  async function loadOrders() {
    ordersList.innerHTML = '<p class="account-muted">Carregando pedidos…</p>';
    try {
      const data = await api('/api/orders', { method: 'GET' });
      allOrders = data.orders || [];
      renderStats(allOrders);
      applyFilters();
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
        sel.disabled = true;
        try {
          await api('/api/orders', { method: 'PATCH', body: JSON.stringify({ protocol, status }) });
          const o = allOrders.find((x) => x.protocol === protocol);
          if (o) o.status = status;
          renderStats(allOrders);
          showAlert(`Pedido ${protocol} atualizado para "${statusLabel(status)}".`, 'success');
          applyFilters();
        } catch (err) {
          showAlert(err.message, 'error');
        } finally {
          sel.disabled = false;
        }
      });
    });

    $$('.js-save-price', ordersList).forEach((btn) => {
      btn.addEventListener('click', async () => {
        const protocol = btn.getAttribute('data-protocol');
        const input = $(`.js-price-input[data-protocol="${CSS.escape(protocol)}"]`, ordersList);
        if (!input) return;
        const raw = input.value.trim();
        const value = raw === '' ? null : Number(raw.replace(',', '.'));
        if (value != null && (!Number.isFinite(value) || value < 0)) {
          showAlert('Valor fechado inválido.', 'error');
          return;
        }
        btn.disabled = true;
        try {
          const data = await api('/api/orders', { method: 'PATCH', body: JSON.stringify({ protocol, finalPrice: value }) });
          const o = allOrders.find((x) => x.protocol === protocol);
          if (o) o.finalPrice = data.order ? data.order.finalPrice : value;
          renderStats(allOrders);
          showAlert(value == null ? 'Valor fechado removido.' : 'Valor fechado salvo: ' + fmtMoney(value), 'success');
          applyFilters();
        } catch (err) {
          showAlert(err.message, 'error');
        } finally {
          btn.disabled = false;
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

  function renderOrder(order) {
    const items = (order.items || []).map((it) => {
      const total = it.unitPrice != null ? fmtMoney(it.unitPrice * it.qty) : 'Consultar';
      return `<li><span>${it.qty}x ${escapeHtml(it.name)}</span><span>${total}</span></li>`;
    }).join('');

    const name = order.customerName || '';
    const phone = order.whatsapp || '';
    const hist = historyCount(phone);

    const msgData = `Olá${name ? ', ' + name : ''}! Sobre o pedido ${order.protocol} da Kōura Impressões: precisamos de alguns dados/documentos para dar andamento. Pode enviar por aqui? Obrigado!`;
    const price = order.finalPrice != null ? fmtMoney(order.finalPrice) : fmtMoney(order.total);
    const msgPix = `Olá${name ? ', ' + name : ''}! Sobre o pedido ${order.protocol}: o valor fechado é ${price}. Quando puder, envie o comprovante do Pix por aqui. Obrigado!`;
    const msgDone = `Olá${name ? ', ' + name : ''}! Seu pedido ${order.protocol} está concluído ✅. A entrega/envio será combinada por aqui. Obrigado!`;

    const linkData = waLink(phone, msgData);
    const linkPix = waLink(phone, msgPix);
    const linkDone = waLink(phone, msgDone);

    const statusOpts = STATUS
      .map((s) => `<option value="${s.value}" ${order.status === s.value ? 'selected' : ''}>${s.label}</option>`)
      .join('');

    return `
      <article class="order-card admin-order-card">
        <div class="order-card__head">
          <div>
            <strong class="order-card__protocol">${escapeHtml(order.protocol)}</strong>
            <span class="order-card__date">${fmtDate(order.createdAt)}</span>
          </div>
          <span class="order-status order-status--${escapeHtml(order.status || 'recebido')}">${escapeHtml(statusLabel(order.status))}</span>
        </div>

        <div class="admin-order-meta">
          <span><strong>Cliente:</strong> ${escapeHtml(name || '—')}</span>
          <span><strong>WhatsApp:</strong> ${phone ? `<a href="${linkData}" target="_blank" rel="noopener">${escapeHtml(phone)}</a>` : '—'}</span>
          <span><strong>E-mail:</strong> ${escapeHtml(order.email || '—')}</span>
          ${phone ? `<button type="button" class="btn btn--ghost btn--xs js-history" data-phone="${escapeHtml(phone)}">Histórico (${hist})</button>` : ''}
        </div>

        ${order.notes ? `<p class="admin-order-notes"><strong>Obs. do cliente:</strong> ${escapeHtml(order.notes)}</p>` : ''}
        ${order.adminNote ? `<p class="admin-order-notes"><strong>Nota interna:</strong> ${escapeHtml(order.adminNote)}</p>` : ''}

        <ul class="order-card__items">${items || '<li><span>—</span></li>'}</ul>

        <div class="admin-order-finance">
          <div class="admin-field">
            <label for="price-${escapeHtml(order.protocol)}">Valor fechado (R$)</label>
            <div class="admin-price">
              <input type="number" min="0" step="0.01" inputmode="decimal" id="price-${escapeHtml(order.protocol)}"
                     class="js-price-input" data-protocol="${escapeHtml(order.protocol)}"
                     value="${order.finalPrice != null ? order.finalPrice : ''}"
                     placeholder="${Number(order.total || 0).toFixed(2)}" />
              <button type="button" class="btn btn--primary btn--xs js-save-price" data-protocol="${escapeHtml(order.protocol)}">Salvar</button>
            </div>
            <small>Estimado: ${fmtMoney(order.total)}</small>
          </div>

          <div class="admin-field">
            <label for="status-${escapeHtml(order.protocol)}">Status do funil</label>
            <select id="status-${escapeHtml(order.protocol)}" class="js-status admin-status-select" data-protocol="${escapeHtml(order.protocol)}">${statusOpts}</select>
          </div>

          <div class="admin-field">
            <label>Nota interna</label>
            <button type="button" class="btn btn--ghost btn--sm js-note" data-protocol="${escapeHtml(order.protocol)}">${order.adminNote ? 'Editar nota' : 'Adicionar nota'}</button>
          </div>
        </div>

        <div class="admin-wa-row" aria-label="Disparos prontos de WhatsApp">
          ${linkData ? `<a class="btn btn--ghost btn--sm" href="${linkData}" target="_blank" rel="noopener">Pedir dados/documentos</a>` : ''}
          ${linkPix ? `<a class="btn btn--ghost btn--sm" href="${linkPix}" target="_blank" rel="noopener">Enviar cobrança Pix</a>` : ''}
          ${linkDone ? `<a class="btn btn--whatsapp btn--sm" href="${linkDone}" target="_blank" rel="noopener">Avisar conclusão/entrega</a>` : ''}
        </div>
      </article>`;
  }

  /* ---------------- Eventos ---------------- */
  function bind() {
    bindPasswordToggles();

    const loginForm = $('#adminLoginForm');
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();
      const password = loginForm.password.value;
      if (!password) return showAlert('Digite a senha.', 'error');
      const btn = loginForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        await api('/api/auth', { method: 'POST', body: JSON.stringify({ action: 'login', password }) });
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

    $('#refreshAdminOrdersBtn').addEventListener('click', () => { loadOrders(); checkHealth(); });
    $('#adminSearch').addEventListener('input', applyFilters);
    $('#adminStatusFilter').addEventListener('change', applyFilters);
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
