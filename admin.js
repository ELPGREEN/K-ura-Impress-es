// public/admin.js
(function () {
  'use strict';

  const STATUS_LABELS = {
    novo: 'Novo',
    aguardando_dados: 'Aguardando Dados',
    em_andamento: 'Em Andamento',
    aguardando_pagamento: 'Aguardando Pagamento',
    concluido: 'Concluído',
    cancelado: 'Cancelado'
  };

  const state = {
    orders: [],
    search: '',
    statusFilter: 'todos',
    storageMode: 'kv-persistent'
  };

  const els = {
    loginView: document.getElementById('admin-login-view'),
    appView: document.getElementById('admin-app-view'),
    loginForm: document.getElementById('login-form'),
    adminPassword: document.getElementById('admin-password'),
    loginError: document.getElementById('login-error'),
    loginSubmitBtn: document.getElementById('login-submit-btn'),
    logoutBtn: document.getElementById('logout-btn'),
    storageBadge: document.getElementById('storage-badge'),
    storageWarning: document.getElementById('storage-warning'),
    crmFeedback: document.getElementById('crm-feedback'),
    kpiTotal: document.getElementById('kpi-total'),
    kpiOpen: document.getElementById('kpi-open'),
    kpiBilling: document.getElementById('kpi-billing'),
    kpiDone: document.getElementById('kpi-done'),
    crmSearch: document.getElementById('crm-search'),
    crmStatusFilter: document.getElementById('crm-status-filter'),
    refreshBtn: document.getElementById('refresh-orders-btn'),
    ordersList: document.getElementById('crm-orders-list')
  };

  function escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showCrmFeedback(message, isError = false) {
    els.crmFeedback.className = isError ? 'alert alert--error' : 'alert';
    els.crmFeedback.textContent = message;
    els.crmFeedback.hidden = false;
  }

  function formatCurrency(value) {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value || 0));
  }

  function formatDate(iso) {
    try {
      return new Intl.DateTimeFormat('pt-BR', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'America/Sao_Paulo'
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  }

  function buildClientWhatsAppLink(order, templateType) {
    const cleanPhone = String(order.customerPhone || '').replace(/\D/g, '');
    const targetNumber = cleanPhone.startsWith('55') ? cleanPhone : `55${cleanPhone}`;
    const firstName = (order.customerName || 'cliente').split(' ')[0];
    const valorTexto = order.knownTotal > 0 ? formatCurrency(order.knownTotal) : 'a confirmar';

    let message = '';
    if (templateType === 'docs') {
      message = `Olá, ${firstName}! Aqui é da Kōura Impressões (antiga R&B Copiadora). Sobre seu protocolo ${order.protocol}, precisamos que nos envie os documentos/dados pendentes para iniciarmos o serviço.`;
    } else if (templateType === 'billing') {
      message = `Olá, ${firstName}! Seu pedido ${order.protocol} na Kōura Impressões está em andamento. Valor dos serviços: ${valorTexto}. Assim que realizar o Pix, nos envie o comprovante por aqui.`;
    } else {
      message = `Olá, ${firstName}! Boas notícias da Kōura Impressões: seu pedido ${order.protocol} foi concluído! Segue por aqui para conferência.`;
    }

    return `https://wa.me/${targetNumber}?text=${encodeURIComponent(message)}`;
  }

  function countCustomerOrders(phone) {
    return state.orders.filter((o) => o.customerPhone === phone).length;
  }

  function renderKpis() {
    const total = state.orders.length;
    const open = state.orders.filter((o) => ['novo', 'aguardando_dados', 'em_andamento'].includes(o.status)).length;
    const billing = state.orders.filter((o) => o.status === 'aguardando_pagamento').length;
    const done = state.orders.filter((o) => o.status === 'concluido').length;

    els.kpiTotal.textContent = String(total);
    els.kpiOpen.textContent = String(open);
    els.kpiBilling.textContent = String(billing);
    els.kpiDone.textContent = String(done);
  }

  function renderOrders() {
    renderKpis();

    const term = state.search.trim().toLowerCase();
    const filtered = state.orders.filter((order) => {
      const matchStatus = state.statusFilter === 'todos' || order.status === state.statusFilter;
      const matchSearch =
        !term ||
        order.customerName.toLowerCase().includes(term) ||
        order.customerPhone.includes(term) ||
        order.protocol.toLowerCase().includes(term);
      return matchStatus && matchSearch;
    });

    if (filtered.length === 0) {
      els.ordersList.innerHTML = '<div class="cart-empty">Nenhum pedido encontrado para os filtros aplicados.</div>';
      return;
    }

    els.ordersList.innerHTML = filtered
      .map((order) => {
        const historyCount = countCustomerOrders(order.customerPhone);
        const totalLabel =
          order.hasQuoteItems && order.knownTotal === 0 ? 'Sob consulta' : formatCurrency(order.knownTotal);
        const statusLabel = STATUS_LABELS[order.status] || escapeHtml(order.status);

        const statusOptions = Object.entries(STATUS_LABELS)
          .map(([val, label]) => `<option value="${val}" ${order.status === val ? 'selected' : ''}>${label}</option>`)
          .join('');

        const itemsHtml = (order.items || [])
          .map((it) => `<li>${it.qty}x ${escapeHtml(it.title)}</li>`)
          .join('');

        return `
          <article class="crm-card" data-order-id="${escapeHtml(order.id)}">
            <div class="crm-card__head">
              <div>
                <span class="crm-protocol">${escapeHtml(order.protocol)}</span>
                <h3>${escapeHtml(order.customerName)}</h3>
                <div class="crm-meta">
                  WhatsApp: +55 ${escapeHtml(order.customerPhone)} •
                  <button type="button" class="btn-link-filter" data-filter-phone="${escapeHtml(order.customerPhone)}">
                    Histórico: ${historyCount} pedido(s)
                  </button> •
                  Criado em: ${formatDate(order.createdAt)}
                </div>
              </div>
              <div>
                <span class="tag-aqua">${statusLabel}</span>
                <div class="crm-meta"><strong>Total: ${totalLabel}</strong></div>
              </div>
            </div>

            <ul class="crm-items-list">${itemsHtml}</ul>
            ${order.notes ? `<p class="crm-meta"><strong>Obs. do cliente:</strong> ${escapeHtml(order.notes)}</p>` : ''}

            <div class="crm-controls">
              <div class="field">
                <label>Status do funil</label>
                <select class="input" data-status-select="${escapeHtml(order.id)}">
                  ${statusOptions}
                </select>
              </div>
              <div class="field">
                <label>Valor fechado (R$) e nota interna</label>
                <div class="crm-inline-fields">
                  <input type="number" step="0.01" min="0" class="input crm-total-input" data-total-input="${escapeHtml(order.id)}" value="${Number(order.knownTotal || 0)}" placeholder="Valor R$">
                  <input type="text" class="input crm-note-input" data-note-input="${escapeHtml(order.id)}" value="${escapeHtml(order.internalNote || '')}" placeholder="Anotação interna...">
                </div>
              </div>
              <button type="button" class="btn btn-primary" data-save-order="${escapeHtml(order.id)}">Salvar</button>
            </div>

            <div class="crm-wa-actions">
              <a class="btn btn-outline" href="${buildClientWhatsAppLink(order, 'docs')}" target="_blank" rel="noopener noreferrer">Pedir Dados no WhatsApp</a>
              <a class="btn btn-outline" href="${buildClientWhatsAppLink(order, 'billing')}" target="_blank" rel="noopener noreferrer">Enviar Cobrança Pix</a>
              <a class="btn btn-outline" href="${buildClientWhatsAppLink(order, 'delivery')}" target="_blank" rel="noopener noreferrer">Avisar Conclusão</a>
            </div>
          </article>
        `;
      })
      .join('');
  }

  async function loadOrders() {
    const res = await fetch('/api/orders');
    if (res.status === 401) {
      showLogin();
      return;
    }
    if (!res.ok) {
      showCrmFeedback('Não foi possível carregar os pedidos do servidor.', true);
      return;
    }
    const data = await res.json();
    state.orders = Array.isArray(data.orders) ? data.orders : [];
    state.storageMode = data.storageMode || 'memory-ephemeral';

    const isPersistent = state.storageMode === 'kv-persistent';
    els.storageWarning.hidden = isPersistent;
    els.storageBadge.textContent = isPersistent ? 'KV Persistente' : 'Modo Temporário';
    renderOrders();
  }

  async function saveOrderChanges(orderId) {
    const safeId = window.CSS && CSS.escape ? CSS.escape(orderId) : orderId;
    const statusSelect = document.querySelector(`[data-status-select="${safeId}"]`);
    const noteInput = document.querySelector(`[data-note-input="${safeId}"]`);
    const totalInput = document.querySelector(`[data-total-input="${safeId}"]`);
    const saveBtn = document.querySelector(`[data-save-order="${safeId}"]`);

    if (!statusSelect || !saveBtn) return;
    saveBtn.disabled = true;
    saveBtn.textContent = 'Salvando...';

    try {
      const res = await fetch('/api/orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: orderId,
          status: statusSelect.value,
          internalNote: noteInput ? noteInput.value : '',
          knownTotal: totalInput ? Number(totalInput.value) : 0
        })
      });

      if (res.status === 401) {
        showLogin();
        return;
      }

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showCrmFeedback(err.error || 'Erro ao salvar alterações do pedido.', true);
        return;
      }

      showCrmFeedback('Pedido atualizado com sucesso.');
      await loadOrders();
    } catch {
      showCrmFeedback('Falha de rede ao atualizar pedido.', true);
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Salvar';
    }
  }

  function showLogin() {
    els.loginView.hidden = false;
    els.appView.hidden = true;
  }

  function showApp() {
    els.loginView.hidden = true;
    els.appView.hidden = false;
  }

  async function checkAuthAndBoot() {
    try {
      const res = await fetch('/api/auth');
      if (res.ok) {
        showApp();
        await loadOrders();
      } else {
        showLogin();
      }
    } catch {
      showLogin();
    }
  }

  els.loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.loginError.hidden = true;
    els.loginSubmitBtn.disabled = true;
    els.loginSubmitBtn.textContent = 'Verificando...';

    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: els.adminPassword.value })
      });
      const data = await res.json();

      if (!res.ok) {
        els.loginError.textContent = data.error || 'Falha ao autenticar.';
        els.loginError.hidden = false;
        return;
      }

      els.adminPassword.value = '';
      showApp();
      await loadOrders();
    } catch {
      els.loginError.textContent = 'Erro de conexão com o servidor.';
      els.loginError.hidden = false;
    } finally {
      els.loginSubmitBtn.disabled = false;
      els.loginSubmitBtn.textContent = 'Entrar no CRM';
    }
  });

  els.logoutBtn.addEventListener('click', async () => {
    await fetch('/api/auth', { method: 'DELETE' });
    showLogin();
  });

  els.ordersList.addEventListener('click', (e) => {
    const saveBtn = e.target.closest('[data-save-order]');
    if (saveBtn) {
      saveOrderChanges(saveBtn.getAttribute('data-save-order'));
      return;
    }
    const filterBtn = e.target.closest('[data-filter-phone]');
    if (filterBtn) {
      const phone = filterBtn.getAttribute('data-filter-phone');
      state.search = phone;
      els.crmSearch.value = phone;
      renderOrders();
    }
  });

  els.crmSearch.addEventListener('input', (e) => {
    state.search = e.target.value;
    renderOrders();
  });

  els.crmStatusFilter.addEventListener('change', (e) => {
    state.statusFilter = e.target.value;
    renderOrders();
  });

  els.refreshBtn.addEventListener('click', loadOrders);

  checkAuthAndBoot();
})();
