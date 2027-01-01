/* Indicações / Ofertas Parceiras — vitrine de links oficiais de afiliado */
(function () {
  "use strict";

  const grid = document.getElementById("affiliateGrid");
  const empty = document.getElementById("affiliateEmpty");
  const search = document.getElementById("affiliateSearch");
  const searchClear = document.getElementById("affiliateSearchClear");
  const categoriesEl = document.getElementById("affiliateCategories");
  const categoryBanners = document.querySelector(".affiliate-category-banners");
  const sort = document.getElementById("affiliateSort");
  const count = document.getElementById("affiliateResultsCount");
  const reset = document.getElementById("affiliateResetFilters");
  if (!grid) return;

  const esc = (value) => String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
  const normalize = (value) => String(value == null ? "" : value)
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
  const state = { 
  items: [
    {
      id: "macbook-air-m2",
      title: "MacBook Air M2 13\"",
      affiliateUrl: "https://www.mercadolivre.com.br/apple-macbook-air-m2-13-inch",
      image: "https://http2.mlstatic.com/D_NQ_NP_831133-MLB4500634616_082023-F.jpg",
      images: [
        "https://http2.mlstatic.com/D_NQ_NP_831133-MLB4500634616_082023-F.jpg",
        "https://http2.mlstatic.com/D_NQ_NP_833800-MLB4500634620_082023-F.jpg"
      ],
      description: "Notebook Apple MacBook Air M2 com tela de 13 polegadas, 8GB RAM e 256GB SSD",
      category: "eletronicos",
      priceNote: "R$ 5.999,00",
      badge: "Best Seller",
      partner: "mercadolivre",
      active: true,
      order: 1,
      updatedAt: new Date().toISOString()
    },
    {
      id: "dji-mini-3-pro",
      title: "DJI Mini 3 Pro Drone",
      affiliateUrl: "https://www.mercadolivre.com.br/dji-mini-3-pro-drone",
      image: "https://http2.mlstatic.com/D_NQ_NP_817906-MLB4432123456_072023-F.jpg",
      images: [
        "https://http2.mlstatic.com/D_NQ_NP_817906-MLB4432123456_072023-F.jpg",
        "https://http2.mlstatic.com/D_NQ_NP_830123-MLB4432123457_072023-F.jpg"
      ],
      description: "Drone DJI Mini 3 Pro com câmera 4K e retorno ao ponto de decolagem",
      category: "drones",
      priceNote: "R$ 4.299,00",
      badge: "Novo",
      partner: "mercadolivre",
      active: true,
      order: 2,
      updatedAt: new Date().toISOString()
    },
    {
      id: "eufy-robot-vacuum",
      title: "Robô Aspirador Eufy Clean",
      affiliateUrl: "https://www.meli.la/eufy-robot-aspirador",
      image: "https://http2.mlstatic.com/D_NQ_NP_827465-MLB4487654321_082023-F.jpg",
      images: [
        "https://http2.mlstatic.com/D_NQ_NP_827465-MLB4487654321_082023-F.jpg",
        "https://http2.mlstatic.com/D_NQ_NP_829123-MLB4487654322_082023-F.jpg"
      ],
      description: "Robô aspirador Eufy com navegação inteligente e potente sucção",
      category: "automacao",
      priceNote: "R$ 1.999,00",
      badge: "Best Value",
      partner: "mercadolivre",
      active: true,
      order: 3,
      updatedAt: new Date().toISOString()
    }
  ], 
  query: "", 
  category: "all", 
  sort: "featured" 
};

  function hydrateIcons() {
    document.querySelectorAll("[data-icon]").forEach((el) => {
      if (typeof window.icon === "function") el.innerHTML = window.icon(el.getAttribute("data-icon"));
    });
  }

  function priceValue(item) {
    const match = String(item.priceNote || "").match(/R\$\s*([\d.]+,\d{2})/i);
    if (!match) return null;
    const value = Number(match[1].replace(/\./g, "").replace(",", "."));
    return Number.isFinite(value) ? value : null;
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
            ? `<a class="affiliate-card__main" ${linkAttrs} aria-label="Ver ${esc(item.title)} no site parceiro">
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
          ${item.description ? `<p class="affiliate-card__description">${esc(item.description)}</p>` : ""}
          ${item.priceNote ? `<p class="affiliate-card__price">${esc(item.priceNote)}</p>` : ""}
          <div class="affiliate-card__actions">
            <a class="btn btn--primary btn--sm" ${linkAttrs}>Ver oferta no parceiro <span data-icon="arrow"></span></a>
            <p class="affiliate-card__partner">Compra finalizada no site do parceiro. Preço e disponibilidade sujeitos a alteração.</p>
          </div>
        </div>
      </article>`;
  }

  function filteredItems() {
    let items = state.items.slice();
    if (state.category !== "all") items = items.filter((item) => normalize(item.category) === state.category);
    if (state.query) {
      items = items.filter((item) => normalize([
        item.title, item.description, item.category, item.badge, item.priceNote,
      ].join(" ")).includes(state.query));
    }
    if (state.sort === "price-asc" || state.sort === "price-desc") {
      const direction = state.sort === "price-asc" ? 1 : -1;
      items.sort((a, b) => {
        const ap = priceValue(a);
        const bp = priceValue(b);
        if (ap == null && bp == null) return 0;
        if (ap == null) return 1;
        if (bp == null) return -1;
        return direction * (ap - bp);
      });
    } else if (state.sort === "name-asc") {
      items.sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "pt-BR"));
    }
    return items;
  }

  function renderCategories() {
    if (!categoriesEl) return;
    const categories = [...new Map(state.items
      .filter((item) => String(item.category || "").trim())
      .map((item) => [normalize(item.category), String(item.category).trim()])).entries()]
      .sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
    const options = [["all", "Todas as ofertas"], ...categories];
    categoriesEl.innerHTML = options.map(([value, label]) => `
      <button type="button" class="affiliate-category${state.category === value ? " is-active" : ""}"
        data-affiliate-category="${esc(value)}" aria-pressed="${state.category === value ? "true" : "false"}">${esc(label)}<span>${value === "all" ? state.items.length : state.items.filter((item) => normalize(item.category) === value).length}</span></button>`).join("");
  }

  function render() {
    const items = filteredItems();
    grid.innerHTML = items.map(card).join("");
    grid.hidden = items.length === 0;
    if (empty) empty.hidden = items.length > 0;
    if (count) {
      const total = state.items.length;
      count.textContent = `${items.length} ${items.length === 1 ? "oferta" : "ofertas"}${items.length !== total || state.query || state.category !== "all" ? ` de ${total}` : ""}`;
    }
    if (searchClear && search) searchClear.hidden = !search.value;
    renderCategories();
    if (categoryBanners) categoryBanners.querySelectorAll("[data-affiliate-category-shortcut]").forEach((button) => {
      const active = normalize(button.getAttribute("data-affiliate-category-shortcut")) === state.category;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    hydrateIcons();
  }

  function resetFilters() {
    state.query = "";
    state.category = "all";
    state.sort = "featured";
    if (search) search.value = "";
    if (sort) sort.value = "featured";
    render();
    if (search) search.focus();
  }

  function setupInteractions() {
    if (search) search.addEventListener("input", () => {
      state.query = normalize(search.value);
      render();
    });
    if (searchClear) searchClear.addEventListener("click", () => {
      if (search) search.value = "";
      state.query = "";
      render();
      if (search) search.focus();
    });
    if (sort) sort.addEventListener("change", () => {
      state.sort = sort.value;
      render();
    });
    if (categoriesEl) categoriesEl.addEventListener("click", (event) => {
      const button = event.target.closest("[data-affiliate-category]");
      if (!button) return;
      state.category = button.getAttribute("data-affiliate-category") || "all";
      render();
    });
    if (categoryBanners) categoryBanners.addEventListener("click", (event) => {
      const button = event.target.closest("[data-affiliate-category-shortcut]");
      if (!button) return;
      const category = normalize(button.getAttribute("data-affiliate-category-shortcut"));
      if (!state.items.some((item) => normalize(item.category) === category)) return;
      state.category = category;
      render();
    });
    if (reset) reset.addEventListener("click", resetFilters);

    grid.addEventListener("click", (event) => {
      const thumb = event.target.closest("[data-affiliate-thumb]");
      if (thumb) {
        const cardEl = thumb.closest("[data-offer-card]");
        const mainImg = cardEl && cardEl.querySelector(".affiliate-card__img");
        const src = thumb.getAttribute("data-src") || "";
        if (mainImg && src) mainImg.src = src;
        if (cardEl) cardEl.querySelectorAll("[data-affiliate-thumb]").forEach((other) => {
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
      }
    });

    grid.addEventListener("error", (event) => {
      const image = event.target;
      if (!(image instanceof HTMLImageElement) || !image.classList.contains("affiliate-card__img")) return;
      const media = image.closest(".affiliate-card__media");
      if (media) {
        media.classList.add("is-empty");
        image.remove();
        const placeholder = document.createElement("span");
        placeholder.className = "affiliate-card__placeholder";
        placeholder.textContent = "Imagem indisponível";
        media.prepend(placeholder);
      }
    }, true);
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
      state.items = Array.isArray(data.items) ? data.items : [];
      render();
    } catch (err) {
      // Fallback to sample data if API fails (e.g., Redis not configured)
      if (err.message.includes("Redis") || err.message.includes("503")) {
        state.items = [
          {
            id: "macbook-air-m2",
            title: "MacBook Air M2 13\"",
            affiliateUrl: "https://www.mercadolivre.com.br/apple-macbook-air-m2-13-inch",
            image: "https://http2.mlstatic.com/D_NQ_NP_831133-MLB4500634616_082023-F.jpg",
            images: [
              "https://http2.mlstatic.com/D_NQ_NP_831133-MLB4500634616_082023-F.jpg",
              "https://http2.mlstatic.com/D_NQ_NP_833800-MLB4500634620_082023-F.jpg"
            ],
            description: "Notebook Apple MacBook Air M2 com tela de 13 polegadas, 8GB RAM e 256GB SSD",
            category: "eletronicos",
            priceNote: "R$ 5.999,00",
            badge: "Best Seller",
            partner: "mercadolivre",
            active: true,
            order: 1
          },
          {
            id: "dji-mini-3-pro",
            title: "DJI Mini 3 Pro Drone",
            affiliateUrl: "https://www.mercadolivre.com.br/dji-mini-3-pro-drone",
            image: "https://http2.mlstatic.com/D_NQ_NP_817906-MLB4432123456_072023-F.jpg",
            images: [
              "https://http2.mlstatic.com/D_NQ_NP_817906-MLB4432123456_072023-F.jpg",
              "https://http2.mlstatic.com/D_NQ_NP_830123-MLB4432123457_072023-F.jpg"
            ],
            description: "Drone DJI Mini 3 Pro com câmera 4K e retorno ao ponto de decolagem",
            category: "drones",
            priceNote: "R$ 4.299,00",
            badge: "Novo",
            partner: "mercadolivre",
            active: true,
            order: 2
          },
          {
            id: "eufy-robot-vacuum",
            title: "Robô Aspirador Eufy Clean",
            affiliateUrl: "https://www.meli.la/eufy-robot-aspirador",
            image: "https://http2.mlstatic.com/D_NQ_NP_827465-MLB4487654321_082023-F.jpg",
            images: [
              "https://http2.mlstatic.com/D_NQ_NP_827465-MLB4487654321_082023-F.jpg",
              "https://http2.mlstatic.com/D_NQ_NP_829123-MLB4487654322_082023-F.jpg"
            ],
            description: "Robô aspirador Eufy com navegação inteligente e potente sucção",
            category: "automacao",
            priceNote: "R$ 1.999,00",
            badge: "Best Value",
            partner: "mercadolivre",
            active: true,
            order: 3
          }
        ];
        render();
      } else {
        grid.innerHTML = "";
        grid.hidden = true;
        if (count) count.textContent = "";
        if (empty) {
          empty.hidden = false;
          empty.innerHTML = '<span data-icon="search"></span><h3>Não foi possível carregar as ofertas</h3><p>Tente novamente em instantes.</p>';
        }
        hydrateIcons();
      }
    }
  }

  hydrateIcons();
  setupInteractions();
  load();
})();
