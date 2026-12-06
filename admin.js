/* admin.js - login do administrador + CRM de pedidos */
(function () {
  const $ = (s, ctx = document) => ctx.querySelector(s);
  const $$ = (s, ctx = document) => Array.from(ctx.querySelectorAll(s));

  const alertBox = $('#adminAlert');
  const loginPanel = $('#adminLoginPanel');
  const crmPanel = $('#adminCrmPanel');
  const ordersList = $('#adminOrdersList');
  const logoutBtn = $('#adminLogoutBtn');

  let allOrders = [];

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
  function statusLabel(s) {
    const map = {
      recebido: 'Recebido',
      em_andamento: 'Em andamento',
      aguardando_documentos: 'Aguardando documentos',
      concluido: 'Concluído',
      cancelado: 'Cancelado',
    };
    return map[s] || s || '—';
  }

  async function api(url, options = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      credentials: 'same-origin',
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Erro na solicitação.');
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

  function renderStats(orders) {
    $('#statTotal').textContent = String(orders.length);
    $('#statRecebido').textContent = String(orders.filter((o) => o.status === 'recebido').length);
    $('#statAndamento').textContent = String(orders.filter((o) => o.status === 'em_andamento' || o.status === 'aguardando_documentos').length);
    $('#statConcluido').textContent = String(orders.filter((o) => o.status === 'concluido').length);
  }

  function applyFilters() {
    const q = ($('#adminSearch').value || '').trim().toLowerCase();
    const st = $('#adminStatusFilter').value;
    let list = allOrders.slice();
    if (st) list = list.filter((o) => o.status === st);
    if (q) {
      list = list.filter((o) => {
        const hay = `${o.protocol} ${o.customerName} ${o.email} ${o.whatsapp} ${o.notes} ${(o.items||[]).map(i=>i.name).join(' ')}`.toLowerCase();
        return hay.includes(q);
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
      if (err.message && err.message.toLowerCase().includes('não autenticado')) {
        showLogin();
        return;
      }
      ordersList.innerHTML = `<p class="account-muted">Erro ao carregar: ${escapeHtml(err.message)}</p>`;
    }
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
        } catch (err) {
          showAlert(err.message, 'error');
        } finally {
          sel.disabled = false;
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
          showAlert('Nota salva.', 'success');
          applyFilters();
        } catch (err) {
          showAlert(err.message, 'error');
        }
      });
    });
  }

  function renderOrder(order) {
    const items = (order.items || []).map((it) => {
      const total = it.unitPrice != null ? fmtMoney(it.unitPrice * it.qty) : 'Consultar';
      return `<li><span>${it.qty}x ${escapeHtml(it.name)}</span><span>${total}</span></li>`;
    }).join('');
    const wa = (order.whatsapp || '').replace(/\D/g, '');
    const waLink = wa ? `https://wa.me/55${wa.replace(/^55/, '')}?text=${encodeURIComponent('Olá ' + (order.customerName || '') + '! Sobre o pedido ' + order.protocol + ' da Kōura Impressões.')}` : '';
    const statusOpts = ['recebido','em_andamento','aguardando_documentos','concluido','cancelado']
      .map((s) => `<option value="${s}" ${order.status === s ? 'selected' : ''}>${statusLabel(s)}</option>`).join('');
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
          <span><strong>Cliente:</strong> ${escapeHtml(order.customerName || '—')}</span>
          <span><strong>WhatsApp:</strong> ${wa ? `<a href="${waLink}" target="_blank" rel="noopener">${escapeHtml(order.whatsapp)}</a>` : '—'}</span>
          <span><strong>E-mail:</strong> ${escapeHtml(order.email || '—')}</span>
        </div>
        ${order.notes ? `<p class="admin-order-notes"><strong>Obs. do cliente:</strong> ${escapeHtml(order.notes)}</p>` : ''}
        ${order.adminNote ? `<p class="admin-order-notes"><strong>Nota interna:</strong> ${escapeHtml(order.adminNote)}</p>` : ''}
        <ul class="order-card__items">${items || '<li><span>—</span></li>'}</ul>
        <div class="order-card__foot admin-order-foot">
          <span class="order-card__total">Total estimado: <strong>${fmtMoney(order.total)}</strong></span>
          <div class="admin-order-actions">
            <label class="admin-status-label">Status
              <select class="js-status admin-status-select" data-protocol="${escapeHtml(order.protocol)}">${statusOpts}</select>
            </label>
            <button type="button" class="btn btn--ghost btn--sm js-note" data-protocol="${escapeHtml(order.protocol)}">Nota interna</button>
          </div>
        </div>
      </article>`;
  }

  function bind() {
    bindPasswordToggles();

    $('#adminLoginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();
      const password = e.currentTarget.password.value;
      if (!password) return showAlert('Digite a senha.', 'error');
      const btn = e.currentTarget.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        await api('/api/auth', { method: 'POST', body: JSON.stringify({ action: 'login', password }) });
        e.currentTarget.reset();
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
      showLogin();
      showAlert('Você saiu do painel.', 'info');
    });

    $('#refreshAdminOrdersBtn').addEventListener('click', loadOrders);
    $('#adminSearch').addEventListener('input', applyFilters);
    $('#adminStatusFilter').addEventListener('change', applyFilters);
  }

  function init() {
    renderIcons();
    bind();
    checkSession(); // mostra login por padrão visualmente? já está visível; checkSession ajusta
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
