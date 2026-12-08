/* Calculadora de impressão — Kōura Impressões
   Valores de referência; edite a tabela PRINT_PRICES conforme a realidade da loja. */
(function () {
  const PRINT_PRICES = {
    paper: {
      "a4-75": { label: "A4 sulfite 75g", bw: 0.50, color: 1.50 },
      "a4-90": { label: "A4 sulfite 90g", bw: 0.70, color: 1.90 },
      "a4-couche": { label: "A4 couché 170g", bw: 1.20, color: 2.80 },
      "a3-75": { label: "A3 sulfite 75g", bw: 1.00, color: 3.00 },
      "a3-couche": { label: "A3 couché 170g", bw: 2.00, color: 5.00 }
    },
    sides: {
      single: { label: "Somente frente", factor: 1 },
      double: { label: "Frente e verso", factor: 1.7 }
    },
    finish: {
      none: { label: "Sem acabamento", mode: "copy", price: 0 },
      grampo: { label: "Grampo", mode: "copy", price: 3.00 },
      espiral: { label: "Espiral", mode: "copy", price: 8.00 },
      capa: { label: "Capa + espiral", mode: "copy", price: 12.00 },
      plastificar: { label: "Plastificação", mode: "page", price: 4.50 }
    },
    quantity: [
      { min: 500, factor: 0.80 },
      { min: 250, factor: 0.85 },
      { min: 100, factor: 0.90 },
      { min: 50, factor: 0.95 },
      { min: 1, factor: 1 }
    ],
    minimum: 5.00
  };

  const DEFAULT_PRICES = JSON.parse(JSON.stringify(PRINT_PRICES));

  function applyPrices(remote) {
    if (!remote || typeof remote !== 'object') return;
    Object.keys(PRINT_PRICES.paper).forEach((key) => {
      const item = remote.paper && remote.paper[key];
      if (!item) return;
      if (Number.isFinite(Number(item.bw))) PRINT_PRICES.paper[key].bw = Number(item.bw);
      if (Number.isFinite(Number(item.color))) PRINT_PRICES.paper[key].color = Number(item.color);
    });
    if (Number.isFinite(Number(remote.sidesDouble))) PRINT_PRICES.sides.double.factor = Number(remote.sidesDouble);
    Object.keys(PRINT_PRICES.finish).forEach((key) => {
      if (remote.finish && Number.isFinite(Number(remote.finish[key]))) {
        PRINT_PRICES.finish[key].price = Number(remote.finish[key]);
      }
    });
    if (remote.quantity && typeof remote.quantity === 'object') {
      PRINT_PRICES.quantity.forEach((tier) => {
        const value = remote.quantity[String(tier.min)];
        if (Number.isFinite(Number(value))) tier.factor = Number(value);
      });
    }
    if (Number.isFinite(Number(remote.minimum))) PRINT_PRICES.minimum = Number(remote.minimum);
  }

  function resetPrices() {
    applyPrices(DEFAULT_PRICES);
  }

  function money(value) {
    return Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }

  function quantityFactor(pages) {
    const tier = PRINT_PRICES.quantity.find((t) => pages >= t.min);
    return tier ? tier.factor : 1;
  }

  function calculateFrom(values) {
    const v = values || {};
    const paper = PRINT_PRICES.paper[v.paper] || PRINT_PRICES.paper["a4-75"];
    const color = v.color === "color";
    const sides = PRINT_PRICES.sides[v.sides] || PRINT_PRICES.sides.single;
    const finish = PRINT_PRICES.finish[v.finish] || PRINT_PRICES.finish.none;
    const pages = Math.max(1, Math.min(999, Number(v.pages) || 1));
    const copies = Math.max(1, Math.min(999, Number(v.copies) || 1));
    const printed = pages * copies;
    const unit = color ? paper.color : paper.bw;
    const printing = printed * unit * sides.factor;
    const factor = quantityFactor(printed);
    const discount = printing * (1 - factor);
    const finishCost = finish.mode === "page" ? printed * finish.price : copies * finish.price;
    const total = Math.max(PRINT_PRICES.minimum, printing * factor + finishCost);
    return { paper, color, sides, finish, pages, copies, printed, unit, printing, factor, discount, finishCost, total };
  }

  const $ = (s, ctx = document) => ctx.querySelector(s);
  const form = $("#printCalc");

  function renderPublic() {
    if (!form) return;
    const result = $("#printResult");
    const waBtn = $("#printWhatsApp");
    const c = calculateFrom({
      paper: form.paper.value,
      color: form.color.value,
      sides: form.sides.value,
      finish: form.finish.value,
      pages: form.pages.value,
      copies: form.copies.value
    });
    const perPage = c.total / c.printed;
    const perCopy = c.total / c.copies;
    const discountLine = c.discount > 0.005
      ? `<li><span>Desconto por volume</span><strong>- ${money(c.discount)}</strong></li>`
      : "";
    result.innerHTML = `
      <p class="calc-result__label">Estimativa</p>
      <p class="calc-result__total" aria-live="polite">${money(c.total)}</p>
      <p class="calc-result__unit">${money(perPage)} por página · ${money(perCopy)} por cópia</p>
      <ul class="calc-breakdown">
        <li><span>${c.printed} página(s) · ${c.copies} cópia(s)</span><strong>${c.sides.label}</strong></li>
        <li><span>${c.paper.label} · ${c.color ? "colorido" : "preto e branco"}</span><strong>${money(c.printing)}</strong></li>
        ${discountLine}
        <li><span>${c.finish.label}</span><strong>${money(c.finishCost)}</strong></li>
      </ul>
      <p class="calc-result__note">Estimativa automática. O valor final é confirmado após conferir o arquivo (sangria, cor, quantidade e acabamento).</p>`;
    if (waBtn) {
      const text = `Olá! Usei a calculadora do site e quero confirmar um orçamento de impressão:
• Papel: ${c.paper.label}
• Cor: ${c.color ? "colorido" : "preto e branco"}
• Impressão: ${c.sides.label}
• Páginas: ${c.pages} · Cópias: ${c.copies} (${c.printed} páginas)
• Acabamento: ${c.finish.label}
• Estimativa: ${money(c.total)}

Vou enviar o arquivo por aqui.`;
      waBtn.href = `https://wa.me/${(window.SITE_CONFIG && window.SITE_CONFIG.whatsapp) || "5511995425863"}?text=${encodeURIComponent(text)}`;
    }
  }

  if (form) {
    form.addEventListener("input", renderPublic);
    form.addEventListener("change", renderPublic);
    const resetBtn = $("#printReset");
    if (resetBtn) resetBtn.addEventListener("click", () => {
      form.reset();
      form.pages.value = "1";
      form.copies.value = "1";
      renderPublic();
    });

    const orderBox = $("#printOrderBox");
    const orderForm = $("#printOrderForm");
    const orderStatus = $("#printOrderStatus");
    const orderStart = $("#printOrderStart");
    if (orderStart && orderBox) orderStart.addEventListener("click", () => {
      orderBox.hidden = false;
      orderForm?.name?.focus();
    });
    if (orderForm) orderForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = orderForm.querySelector("button[type=submit]");
      const name = orderForm.name.value.trim();
      const whatsapp = orderForm.whatsapp.value.trim();
      const email = orderForm.email.value.trim();
      if (name.length < 2) { orderStatus.textContent = "Informe seu nome."; return; }
      if (whatsapp.replace(/\D/g, "").length < 10) { orderStatus.textContent = "Informe o WhatsApp com DDD."; return; }
      btn.disabled = true;
      orderStatus.textContent = "Gerando pedido...";
      try {
        const requestId = (window.crypto && crypto.randomUUID)
          ? crypto.randomUUID()
          : `calc-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const res = await fetch("/api/print-orders", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            whatsapp,
            email,
            requestId,
            paper: form.paper.value,
            color: form.color.value,
            sides: form.sides.value,
            finish: form.finish.value,
            pages: form.pages.value,
            copies: form.copies.value,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Não foi possível gerar o pedido.");
        const wa = `https://wa.me/${(window.SITE_CONFIG && window.SITE_CONFIG.whatsapp) || "5511995425863"}?text=${encodeURIComponent(`Olá! Gerei o pedido ${data.protocol} pela calculadora. Vou enviar o arquivo por aqui.`)}`;
        const pay = data.payment || null;
        const checkout = pay && (pay.checkoutUrl || pay.initPoint);
        const pixCode = pay && pay.pixCopiaECola;
        const pixQr = pay && pay.pixQrCodeBase64;
        const payError = data.paymentError
          ? `<p class="calc-order__status">Cobrança online indisponível agora: ${String(data.paymentError).replace(/[<>&"]/g, "")}. Você pode pagar em Minha conta ou combinar pelo WhatsApp.</p>`
          : "";
        const pixBlock = pixCode
          ? `<div class="calc-pix">
              <strong>Pague com Pix agora</strong>
              ${pixQr ? `<img src="data:image/png;base64,${pixQr}" alt="QR Code Pix do pedido ${data.protocol}" width="180" height="180" loading="lazy" />` : ""}
              <label class="field"><span>Código Pix copia-e-cola</span><textarea id="calcPixCode" rows="3" readonly></textarea></label>
              <button type="button" class="btn btn--ghost btn--sm" id="calcPixCopy">Copiar código Pix</button>
              <p class="calc-order__hint">Escaneie o QR ou copie o código no app do banco. A confirmação é automática.</p>
            </div>`
          : "";
        orderBox.innerHTML = `<h3>Pedido criado</h3>
          <p class="calc-order__hint">Protocolo <strong>${data.protocol}</strong> · Total estimado <strong>${money(data.total)}</strong>.</p>
          <p class="calc-order__status">Guarde o protocolo. O valor final é confirmado após conferir o arquivo.</p>
          ${payError}
          ${pixBlock}
          <div class="account-form__actions">
            ${checkout ? `<a class="btn btn--primary btn--sm" href="${checkout}" target="_blank" rel="noopener">Pagar online</a>` : ""}
            <a class="btn btn--ghost btn--sm" href="/conta">Acompanhar em Minha conta</a>
            <a class="btn btn--whatsapp btn--sm" href="${wa}" target="_blank" rel="noopener">Enviar arquivo no WhatsApp</a>
          </div>`;
        if (pixCode) {
          const codeEl = document.getElementById("calcPixCode");
          if (codeEl) codeEl.value = pixCode;
          const copyBtn = document.getElementById("calcPixCopy");
          if (copyBtn) copyBtn.addEventListener("click", async () => {
            try {
              await navigator.clipboard.writeText(pixCode);
              copyBtn.textContent = "Copiado!";
              setTimeout(() => { copyBtn.textContent = "Copiar código Pix"; }, 1600);
            } catch {
              if (codeEl) { codeEl.focus(); codeEl.select(); }
            }
          });
        }
      } catch (err) {
        orderStatus.textContent = err.message || "Erro ao gerar o pedido.";
        btn.disabled = false;
      }
    });

    renderPublic();
  }

  window.KouraPrintQuote = {
    PRICES: PRINT_PRICES,
    DEFAULTS: DEFAULT_PRICES,
    money,
    calculate: calculateFrom,
    applyPrices,
    resetPrices,
  };

  fetch('/api/print-orders?prices=1', { cache: 'no-store' })
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (!data || !data.prices) return;
      applyPrices(data.prices);
      window.dispatchEvent(new CustomEvent('koura-prices-loaded', { detail: { custom: Boolean(data.custom) } }));
      if (form) renderPublic();
    })
    .catch(() => { /* mantém PRINT_PRICES padrão */ });
})();
