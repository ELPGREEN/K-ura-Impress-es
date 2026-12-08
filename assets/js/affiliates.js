/* Indicações / Ofertas Parceiras — links de afiliado do Mercado Livre */
(function () {
  "use strict";

  const CFG = window.SITE_CONFIG || {};
  const grid = document.getElementById("affiliateGrid");
  const empty = document.getElementById("affiliateEmpty");
  if (!grid) return;

  const esc = (value) => String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

  function hydrateIcons() {
    document.querySelectorAll("[data-icon]").forEach((el) => {
      if (typeof window.icon === "function") el.innerHTML = window.icon(el.getAttribute("data-icon"));
    });
  }

  function applyConfig() {
    const phone = String(CFG.whatsapp || "5511995425863").replace(/\D/g, "");
    const display = CFG.whatsappDisplay || "(11) 99542-5863";
    document.querySelectorAll("[data-bind='phone']").forEach((el) => { el.textContent = display; });
    document.querySelectorAll("[data-bind='hours']").forEach((el) => {
      el.textContent = CFG.hours || "09:00 às 13:00 · somente WhatsApp";
    });
    document.querySelectorAll(".js-wa").forEach((el) => {
      el.setAttribute("href", "https://wa.me/" + phone + "?text=" + encodeURIComponent(CFG.defaultMessage || "Olá! Vim pelo site da Kōura Impressões."));
    });
    const year = document.getElementById("year");
    if (year) year.textContent = String(new Date().getFullYear());
  }

  function setupMenu() {
    const toggle = document.getElementById("menuToggle");
    const nav = document.getElementById("nav");
    if (!toggle || !nav) return;
    toggle.addEventListener("click", () => {
      const open = nav.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    nav.addEventListener("click", (event) => {
      if (event.target.closest("a")) {
        nav.classList.remove("is-open");
        toggle.setAttribute("aria-expanded", "false");
      }
    });
  }

  function card(item) {
    const images = Array.isArray(item.images) && item.images.length
      ? item.images.filter(Boolean).slice(0, 6)
      : (item.image ? [item.image] : []);
    const main = images[0] || "";
    const offerId = esc(item.id);
    const url = esc(item.affiliateUrl || "");
    const linkAttrs = `href="${url}" target="_blank" rel="noopener noreferrer nofollow sponsored" data-affiliate-link data-offer-id="${offerId}"`;
    return `
      <article class="affiliate-card" data-offer-card="${offerId}">
        <div class="affiliate-card__media ${main ? "" : "is-empty"}">
          ${main
            ? `<a class="affiliate-card__main" ${linkAttrs} aria-label="${esc(item.title)}">
                 <img class="affiliate-card__img" src="${esc(main)}" alt="${esc(item.title)}" width="640" height="400" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
               </a>`
            : `<span class="affiliate-card__placeholder"><span data-icon="star"></span><span>Oferta parceira</span></span>`}
          ${item.badge ? `<span class="affiliate-card__badge">${esc(item.badge)}</span>` : ""}
          ${images.length > 1 ? `<div class="affiliate-card__thumbs" role="group" aria-label="Fotos da oferta">
            ${images.map((src, index) => `
              <button type="button" class="affiliate-card__thumb${index === 0 ? " is-active" : ""}" data-affiliate-thumb data-src="${esc(src)}" aria-label="Foto ${index + 1} de ${images.length}">
                <img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" />
              </button>`).join("")}
          </div>` : ""}
        </div>
        <div class="affiliate-card__body">
          ${item.category ? `<span class="affiliate-card__cat">${esc(item.category)}</span>` : ""}
          <a class="affiliate-card__title" ${linkAttrs}>${esc(item.title)}</a>
          ${item.description ? `<p>${esc(item.description)}</p>` : ""}
          ${item.priceNote ? `<p class="affiliate-card__price">${esc(item.priceNote)}</p>` : ""}
          <div class="affiliate-card__actions">
            <a class="btn btn--primary btn--sm" ${linkAttrs}>Comprar no Mercado Livre</a>
            <p class="affiliate-card__partner">Oferta de parceiro. A compra e a entrega são finalizadas no Mercado Livre.</p>
          </div>
        </div>
      </article>`;
  }

  function setupInteractions() {
    grid.addEventListener("click", (event) => {
      const thumb = event.target.closest("[data-affiliate-thumb]");
      if (thumb) {
        const cardEl = thumb.closest("[data-offer-card]");
        const mainImg = cardEl && cardEl.querySelector(".affiliate-card__img");
        const src = thumb.getAttribute("data-src") || "";
        if (mainImg && src) mainImg.src = src;
        cardEl.querySelectorAll("[data-affiliate-thumb]").forEach((other) => {
          other.classList.toggle("is-active", other === thumb);
        });
        return;
      }

      const link = event.target.closest("[data-affiliate-link]");
      if (link) {
        const id = link.getAttribute("data-offer-id") || "";
        if (id) {
          try {
            fetch("/api/affiliates?action=click", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "same-origin",
              body: JSON.stringify({ id }),
              keepalive: true,
            }).catch(() => {});
          } catch { /* nunca bloqueia a abertura da oferta */ }
        }
        // Não chama preventDefault: o navegador abre o link imediatamente.
      }
    });
  }

  async function load() {
    try {
      const res = await fetch("/api/affiliates", {
        headers: { Accept: "application/json" },
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) throw new Error("Não foi possível carregar as indicações.");
      const data = await res.json();
      const items = Array.isArray(data.items) ? data.items : [];
      grid.innerHTML = items.map(card).join("");
      if (empty) empty.hidden = items.length > 0;
    } catch (err) {
      grid.innerHTML = "";
      if (empty) {
        empty.hidden = false;
        empty.textContent = "Não foi possível carregar as indicações agora. Tente novamente em instantes.";
      }
    }
  }

  hydrateIcons();
  applyConfig();
  setupMenu();
  setupInteractions();
  load();
})();
