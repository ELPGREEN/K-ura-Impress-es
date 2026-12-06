// public/app.js
(function () {
  'use strict';

  const OFFICIAL_WHATSAPP_NUMBER = '5511995425863';
  const DRAFT_CART_KEY = 'koura_cart_draft_v2';

  // Defina um número em unitPrice para exibir preço fixo na loja;
  // null exibe "Valor confirmado no WhatsApp".
  const SERVICES = [
    {
      id: 'curriculo-objetivo',
      title: 'Elaboração de Currículo Objetivo',
      category: 'carreira',
      categoryLabel: 'Carreira',
      featured: true,
      unitPrice: null,
      description: 'Currículo profissional estruturado para destacar qualificações e facilitar a leitura por recrutadores, entregue em PDF pronto para envio ou impressão.',
      notice: 'Carro-chefe da Kōura Impressões. Envie seus dados ou currículo antigo no WhatsApp após gerar o protocolo.'
    },
    {
      id: 'recuperacao-govbr',
      title: 'Recuperação de Senha Gov.br',
      category: 'govbr',
      categoryLabel: 'Gov.br & Despachante',
      featured: false,
      unitPrice: null,
      description: 'Assessoria orientada para recuperação de acesso à conta Gov.br, desbloqueio e atualização básica de segurança.',
      notice: 'Por segurança, códigos de validação e biometria facial pertencem exclusivamente ao titular.'
    },
    {
      id: 'solicitacao-passaporte',
      title: 'Solicitação de Passaporte',
      category: 'govbr',
      categoryLabel: 'Gov.br & Despachante',
      featured: false,
      unitPrice: null,
      description: 'Preenchimento completo do formulário da Polícia Federal, conferência da lista documental e emissão da guia oficial de pagamento.',
      notice: 'Taxa oficial da PF (comum R$ 257,25; urgência R$ 334,42; extravio R$ 514,50) paga à parte via PagTesouro. Comparecimento presencial obrigatório.'
    },
    {
      id: 'licenca-pescador',
      title: 'Emissão de Licença de Pescador Amador',
      category: 'govbr',
      categoryLabel: 'Gov.br & Despachante',
      featured: false,
      unitPrice: null,
      description: 'Solicitação assistida da licença nacional (desembarcada ou embarcada) no portal oficial Gov.br, com envio da licença provisória em PDF.',
      notice: 'Taxa oficial federal à parte (R$ 20,00 desembarcada / R$ 60,00 embarcada ao ano; isenção legal para aposentados, mulheres 60+ e homens 65+).'
    },
    {
      id: 'carteira-visitante',
      title: 'Solicitação de Carteira de Visitante',
      category: 'govbr',
      categoryLabel: 'Gov.br & Despachante',
      featured: false,
      unitPrice: null,
      description: 'Orientação e preenchimento cadastral para solicitação de carteira de visitante conforme documentação exigida pelo órgão responsável.',
      notice: 'Tenha em mãos documento oficial com foto e comprovante de endereço atualizado.'
    },
    {
      id: 'boletos-segunda-via',
      title: 'Boletos e 2ª Via de Contas',
      category: 'copiadora',
      categoryLabel: 'Contas & Impressões',
      featured: false,
      unitPrice: null,
      description: 'Emissão rápida e segura de segunda via de contas de consumo, faturas e boletos atualizados, enviados em PDF no seu WhatsApp.',
      notice: 'Confira sempre o beneficiário e o código de barras antes de realizar qualquer pagamento.'
    },
    {
      id: 'impressoes-geral',
      title: 'Impressões em Geral',
      category: 'copiadora',
      categoryLabel: 'Contas & Impressões',
      featured: false,
      unitPrice: null,
      description: 'Impressão de documentos, currículos, boletos e arquivos em preto e branco ou colorido conforme quantidade e acabamento.',
      notice: 'Informe nas observações a quantidade de páginas, tipo de papel e se é P&B ou colorido.'
    }
  ];

  const state = {
    category: 'todos',
    search: '',
    cart: loadDraftCart()
  };

  const els = {
    servicesGrid: document.getElementById('services-grid'),
    searchInput: document.getElementById('service-search'),
    tabButtons: document.querySelectorAll('.tab-btn'),
    headerCartCount: document.getElementById('header-cart-count'),
    openCartBtn: document.getElementById('open-cart-btn'),
    closeCartBtn: document.getElementById('close-cart-btn'),
    drawerBackdrop: document.getElementById('drawer-backdrop'),
    cartDrawer: document.getElementById('cart-drawer'),
    cartItemsContainer: document.getElementById('cart-items-container'),
    cartSummary: document.getElementById('cart-summary'),
    cartTotalDisplay: document.getElementById('cart-total-display'),
    mobileCartBar: document.getElementById('mobile-cart-bar'),
    mobileBarCount: document.getElementById('mobile-bar-count'),
    mobileBarTotal: document.getElementById('mobile-bar-total'),
    mobileBarOpenBtn: document.getElementById('mobile-bar-open-btn'),
    checkoutForm: document.getElementById('checkout-form'),
    customerName: document.getElementById('customer-name'),
    customerPhone: document.getElementById('customer-phone'),
    customerNotes: document.getElementById('customer-notes'),
    errorName: document.getElementById('error-name'),
    errorPhone: document.getElementById('error-phone'),
    checkoutFeedback: document.getElementById('checkout-feedback'),
    submitOrderBtn: document.getElementById('submit-order-btn'),
    featuredAddBtn: document.getElementById('featured-add-btn'),
    liveHoursText: document.getElementById('live-hours-text'),
    liveHoursContainer: document.getElementById('live-hours-status')
  };

  function loadDraftCart() {
    try {
      const saved = localStorage.getItem(DRAFT_CART_KEY);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveDraftCart() {
    try {
      localStorage.setItem(DRAFT_CART_KEY, JSON.stringify(state.cart));
    } catch {
      // Ignora restrição de armazenamento privado
    }
  }

  function formatCurrency(value) {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  }

  function isWithinOperatingHours() {
    try {
      const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Sao_Paulo',
        hour12: false,
        hour: 'numeric',
        minute: 'numeric'
      });
      const parts = formatter.formatToParts(new Date());
      const hour = Number(parts.find((p) => p.type === 'hour')?.value || 0);
      const minute = Number(parts.find((p) => p.type === 'minute')?.value || 0);
      const totalMinutes = hour * 60 + minute;
      return totalMinutes >= 9 * 60 && totalMinutes < 13 * 60;
    } catch {
      return false;
    }
  }

  function updateOperatingHoursBanner() {
    const openNow = isWithinOperatingHours();
    const dot = els.liveHoursContainer?.querySelector('.status-dot');
    if (dot) {
      dot.classList.toggle('is-open', openNow);
    }
    if (els.liveHoursText) {
      els.liveHoursText.textContent = openNow
        ? 'Atendimento WhatsApp ONLINE agora (09:00 às 13:00)'
        : 'WhatsApp 09:00 às 13:00 (Pedidos enviados agora entram na fila prioritária)';
    }
  }

  function renderCatalog() {
    const term = state.search.trim().toLowerCase();
    const filtered = SERVICES.filter((svc) => {
      const matchesCat = state.category === 'todos' || svc.category === state.category;
      const matchesText =
        !term ||
        svc.title.toLowerCase().includes(term) ||
        svc.description.toLowerCase().includes(term) ||
        svc.categoryLabel.toLowerCase().includes(term);
      return matchesCat && matchesText;
    });

    if (filtered.length === 0) {
      els.servicesGrid.innerHTML =
        '<div class="cart-empty">Nenhum serviço encontrado para este filtro. Tente limpar a busca ou selecione "Todos".</div>';
      return;
    }

    els.servicesGrid.innerHTML = filtered
      .map((svc) => {
        const priceLabel = svc.unitPrice !== null ? formatCurrency(svc.unitPrice) : 'Valor confirmado no WhatsApp';
        const inCart = state.cart.find((item) => item.id === svc.id);
        const btnLabel = inCart ? `Adicionado (${inCart.qty}) — +1` : '+ Incluir no Pedido';

        return `
          <article class="service-card ${svc.featured ? 'service-card--featured' : ''}">
            <div>
              <div class="service-card__top">
                <span class="service-category-label">${svc.categoryLabel}</span>
                ${svc.featured ? '<span class="badge-gold">Carro-Chefe</span>' : ''}
              </div>
              <h3>${svc.title}</h3>
              <p class="service-card__desc">${svc.description}</p>
              ${svc.notice ? `<p class="service-card__note">${svc.notice}</p>` : ''}
            </div>
            <div class="service-card__footer">
              <span class="service-price">${priceLabel}</span>
              <button type="button" class="btn btn-outline btn-block" data-add-service="${svc.id}">
                ${btnLabel}
              </button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function addServiceToCart(serviceId, openAfter = false) {
    const svc = SERVICES.find((s) => s.id === serviceId);
    if (!svc) return;

    const existing = state.cart.find((item) => item.id === serviceId);
    if (existing) {
      existing.qty += 1;
    } else {
      state.cart.push({
        id: svc.id,
        title: svc.title,
        category: svc.categoryLabel,
        qty: 1,
        unitPrice: svc.unitPrice
      });
    }

    saveDraftCart();
    renderCatalog();
    renderCart();

    if (openAfter) {
      openDrawer();
    }
  }

  function updateItemQty(serviceId, delta) {
    const idx = state.cart.findIndex((item) => item.id === serviceId);
    if (idx === -1) return;

    state.cart[idx].qty += delta;
    if (state.cart[idx].qty <= 0) {
      state.cart.splice(idx, 1);
    }

    saveDraftCart();
    renderCatalog();
    renderCart();
  }

  function computeCartTotals() {
    const totalCount = state.cart.reduce((sum, item) => sum + item.qty, 0);
    const fixedSum = state.cart.reduce((sum, item) => {
      return item.unitPrice !== null ? sum + item.unitPrice * item.qty : sum;
    }, 0);
    const hasQuote = state.cart.some((item) => item.unitPrice === null);

    let totalDisplay = 'Sob consulta no WhatsApp';
    if (totalCount > 0 && !hasQuote) {
      totalDisplay = formatCurrency(fixedSum);
    } else if (totalCount > 0 && fixedSum > 0 && hasQuote) {
      totalDisplay = `${formatCurrency(fixedSum)} + itens sob consulta`;
    }

    return { totalCount, fixedSum, hasQuote, totalDisplay };
  }

  function renderCart() {
    const { totalCount, totalDisplay } = computeCartTotals();
    els.headerCartCount.textContent = String(totalCount);

    if (totalCount > 0) {
      els.mobileCartBar.hidden = false;
      els.mobileBarCount.textContent = totalCount === 1 ? '1 serviço selecionado' : `${totalCount} serviços selecionados`;
      els.mobileBarTotal.textContent = totalDisplay;
    } else {
      els.mobileCartBar.hidden = true;
    }

    if (state.cart.length === 0) {
      els.cartItemsContainer.innerHTML =
        '<div class="cart-empty">Seu pedido está vazio. Escolha um ou mais serviços no catálogo para continuar.</div>';
      els.cartSummary.hidden = true;
      return;
    }

    els.cartSummary.hidden = false;
    els.cartTotalDisplay.textContent = totalDisplay;

    els.cartItemsContainer.innerHTML = state.cart
      .map((item) => {
        const sub = item.unitPrice !== null ? formatCurrency(item.unitPrice * item.qty) : 'Sob consulta';
        return `
          <div class="cart-item">
            <div>
              <div class="cart-item__title">${item.title}</div>
              <div class="cart-item__meta">${item.category} • ${sub}</div>
            </div>
            <div class="qty-controls">
              <button type="button" class="qty-btn" data-qty-dec="${item.id}" aria-label="Diminuir quantidade de ${item.title}">-</button>
              <span>${item.qty}</span>
              <button type="button" class="qty-btn" data-qty-inc="${item.id}" aria-label="Aumentar quantidade de ${item.title}">+</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function openDrawer() {
    els.drawerBackdrop.hidden = false;
    els.cartDrawer.hidden = false;
    els.openCartBtn.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    els.closeCartBtn.focus();
  }

  function closeDrawer() {
    els.drawerBackdrop.hidden = true;
    els.cartDrawer.hidden = true;
    els.openCartBtn.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
  }

  function formatPhoneMask(rawValue) {
    const digits = rawValue.replace(/\D/g, '').slice(0, 11);
    if (digits.length <= 2) return digits;
    if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
    if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }

  function validateBrWhatsApp(rawPhone) {
    let digits = rawPhone.replace(/\D/g, '');
    if (digits.startsWith('55') && digits.length >= 12) {
      digits = digits.slice(2);
    }
    if (!/^\d{10,11}$/.test(digits)) return null;
    const ddd = Number(digits.slice(0, 2));
    if (ddd < 11 || ddd > 99) return null;
    if (/^(\d)\1+$/.test(digits.slice(2))) return null;
    if (digits.length === 11 && digits[2] !== '9') return null;
    return digits;
  }

  function buildLocalProtocol() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `KOU-${y}${m}${d}-${rand}`;
  }

  function buildWhatsAppUrl(order) {
    const itemLines = order.items
      .map((item, idx) => {
        const priceInfo = item.unitPrice !== null ? formatCurrency(item.unitPrice * item.qty) : 'Sob consulta';
        return `${idx + 1}. ${item.qty}x ${item.title} (${priceInfo})`;
      })
      .join('\n');

    const scheduleNotice = isWithinOperatingHours()
      ? 'Enviado dentro do horário de atendimento (09:00 às 13:00).'
      : 'Enviado fora do horário (09:00 às 13:00) — solicito atendimento na próxima janela.';

    const lines = [
      'Olá, Kōura Impressões (antiga R&B Copiadora)!',
      `Protocolo: *${order.protocol}*`,
      `Cliente: ${order.customerName}`,
      `WhatsApp: +55 ${order.customerPhone}`,
      '',
      '*Serviços solicitados:*',
      itemLines,
      '',
      order.notes ? `*Observações:* ${order.notes}` : 'Sem observações adicionais.',
      scheduleNotice
    ];

    return `https://wa.me/${OFFICIAL_WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
  }

  async function handleCheckoutSubmit(event) {
    event.preventDefault();
    els.errorName.textContent = '';
    els.errorPhone.textContent = '';
    els.checkoutFeedback.hidden = true;

    if (state.cart.length === 0) {
      els.checkoutFeedback.className = 'alert alert--error';
      els.checkoutFeedback.textContent = 'Adicione ao menos um serviço antes de enviar o pedido.';
      els.checkoutFeedback.hidden = false;
      return;
    }

    const name = els.customerName.value.trim();
    const validPhone = validateBrWhatsApp(els.customerPhone.value);
    const notes = els.customerNotes.value.trim();
    let hasErrors = false;

    if (name.split(/\s+/).filter(Boolean).length < 2) {
      els.errorName.textContent = 'Informe seu nome e sobrenome completos.';
      hasErrors = true;
    }

    if (!validPhone) {
      els.errorPhone.textContent = 'Informe um WhatsApp válido com DDD (ex.: (11) 99542-5863).';
      hasErrors = true;
    }

    if (hasErrors) return;

    els.submitOrderBtn.disabled = true;
    els.submitOrderBtn.textContent = 'Gerando protocolo...';

    const fallbackProtocol = buildLocalProtocol();
    let finalOrder = {
      protocol: fallbackProtocol,
      customerName: name,
      customerPhone: validPhone,
      notes,
      items: state.cart
    };

    try {
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(finalOrder)
      });

      if (response.ok) {
        const data = await response.json();
        if (data.order) {
          finalOrder = data.order;
        }
      }
    } catch {
      // Em caso de oscilação de rede com a API, o cliente segue para o WhatsApp sem perder o atendimento
    }

    const waUrl = buildWhatsAppUrl(finalOrder);

    els.checkoutFeedback.className = 'alert';
    els.checkoutFeedback.innerHTML = '';
    const strongProto = document.createElement('strong');
    strongProto.textContent = finalOrder.protocol;
    const linkEl = document.createElement('a');
    linkEl.href = waUrl;
    linkEl.target = '_blank';
    linkEl.rel = 'noopener noreferrer';
    linkEl.innerHTML = '<strong>Clique aqui se o WhatsApp não abrir automaticamente</strong>';

    els.checkoutFeedback.append('Protocolo ', strongProto, ' gerado com sucesso.', document.createElement('br'), linkEl);
    els.checkoutFeedback.hidden = false;

    state.cart = [];
    els.customerNotes.value = '';
    saveDraftCart();
    renderCatalog();
    renderCart();

    els.submitOrderBtn.disabled = false;
    els.submitOrderBtn.textContent = 'Gerar Protocolo e Abrir WhatsApp';

    window.open(waUrl, '_blank', 'noopener,noreferrer');
  }

  els.servicesGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-add-service]');
    if (btn) {
      addServiceToCart(btn.getAttribute('data-add-service'), false);
    }
  });

  els.cartItemsContainer.addEventListener('click', (e) => {
    const dec = e.target.closest('[data-qty-dec]');
    const inc = e.target.closest('[data-qty-inc]');
    if (dec) updateItemQty(dec.getAttribute('data-qty-dec'), -1);
    if (inc) updateItemQty(inc.getAttribute('data-qty-inc'), 1);
  });

  els.tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.category = btn.getAttribute('data-category');
      els.tabButtons.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      renderCatalog();
    });
  });

  els.searchInput.addEventListener('input', (e) => {
    state.search = e.target.value;
    renderCatalog();
  });

  els.customerPhone.addEventListener('input', (e) => {
    e.target.value = formatPhoneMask(e.target.value);
  });

  els.openCartBtn.addEventListener('click', openDrawer);
  els.mobileBarOpenBtn.addEventListener('click', openDrawer);
  els.closeCartBtn.addEventListener('click', closeDrawer);
  els.drawerBackdrop.addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !els.cartDrawer.hidden) closeDrawer();
  });

  els.featuredAddBtn.addEventListener('click', () => addServiceToCart('curriculo-objetivo', true));
  els.checkoutForm.addEventListener('submit', handleCheckoutSubmit);

  updateOperatingHoursBanner();
  setInterval(updateOperatingHoursBanner, 60000);
  renderCatalog();
  renderCart();
})();
