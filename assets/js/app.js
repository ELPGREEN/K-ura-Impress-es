/* =========================================================
   Kōura Impressões — aplicação do site
   Depende de: config.js, icons.js, services.js
   ========================================================= */
(function () {
  "use strict";

  let CFG = window.SITE_CONFIG || {};
  const CATEGORIES = window.CATEGORIES || [];
  const SERVICES = window.SERVICES || [];

  const PAGE_CATEGORY = document.body.dataset.category || null;

  const CART_KEY = "koura-cart-v1";
  let pendingRequestId = null;
  const CAT_LABEL = {
    gov: "Governamental",
    docs: "Documentos",
    emp: "Empresarial",
    impressao: "Impressão",
    digital: "Digital",
    produtos: "Produtos",
    livros: "Livraria"
  };

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const byId = (id) => SERVICES.find((s) => s.id === id) || null;
  const isAvailable = (s) => Boolean(s && s.active !== false && s.hidden !== true && s.archived !== true);
  const catById = (id) => CATEGORIES.find((c) => c.id === id) || null;

  /* Estoque: itens "sob encomenda" aceitam quantidade livre; itens "em estoque"
     respeitam o saldo informado no catálogo. Serviços sem stockMode não têm limite. */
  function maxQtyFor(s) {
    if (!s) return 99;
    if (s.stockMode === "in_stock") {
      return Math.max(0, Math.floor(Number(s.stock) || 0));
    }
    return 999;
  }
  const isSoldOut = (s) => Boolean(s && s.stockMode === "in_stock" && maxQtyFor(s) <= 0);

  function serviceImages(s) {
    const list = [];
    if (s && s.image) list.push(String(s.image));
    if (s && Array.isArray(s.images)) {
      s.images.forEach((src) => {
        const value = String(src || "");
        if (value && !list.includes(value)) list.push(value);
      });
    }
    return list;
  }

  // Converte "servicos.html" → "/servicos" e "index.html" → "/".
  function publicHref(page) {
    const raw = String(page || "servicos.html").trim();
    if (raw === "index.html" || raw === "/" || raw === "") return "/";
    if (raw.startsWith("#")) return "/servicos";
    return "/" + raw.replace(/^\/+/, "").replace(/\.html$/i, "");
  }

  const brl = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL"
  });

  const money = (value) => brl.format(Number(value) || 0);
  const esc = (str) =>
    String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  /* Gera srcset responsivo apenas para as fotos WebP locais (480/960/1440). */
  function imgSet(image) {
    const raw = String(image || "").trim();
    if (!/^(\/?)assets\/.+\.webp$/i.test(raw)) return "";
    const base = raw.replace(/\.webp$/i, "");
    return (
      base + "-480.webp 480w, " +
      base + "-960.webp 960w, " +
      base + "-1440.webp 1440w"
    );
  }

  /* ---------------- Config / contatos ---------------- */

  function waLink(message) {
    const digits = String(CFG.whatsapp || "").replace(/\D/g, "");
    const text = message || CFG.defaultMessage || "Olá! Gostaria de atendimento.";
    return "https://wa.me/" + digits + "?text=" + encodeURIComponent(text);
  }

  function mapsLinkFor(address) {
    const q = String(address || CFG.address || "").trim();
    return q ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q) : "#";
  }

  function applyConfig() {
    $$("[data-bind]").forEach((el) => {
      const key = el.getAttribute("data-bind");
      const value = CFG[key];
      if (value == null) return;
      if (key === "emailLink") {
        if (CFG.email) el.setAttribute("href", "mailto:" + CFG.email);
      } else if (key === "mapsLink") {
        el.setAttribute("href", mapsLinkFor(CFG.address));
      } else if (key === "instagramLink") {
        const item = el.closest(".contact__item");
        if (!CFG.instagram) {
          if (item) item.hidden = true;
          return;
        }
        el.setAttribute("href", CFG.instagram);
        el.setAttribute("target", "_blank");
        el.setAttribute("rel", "noopener");
      } else {
        el.textContent = value;
      }
    });

    $$(".js-wa").forEach((el) => {
      el.setAttribute("href", waLink(el.getAttribute("data-wa-message") || ""));
      el.setAttribute("target", "_blank");
      el.setAttribute("rel", "noopener");
    });

    const yearEl = $("#year");
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());

    renderStats();
    renderFooterSocial();
  }

  function renderStats() {
    const wrap = $("#stats");
    if (!wrap) return;
    const stats = Array.isArray(CFG.stats) ? CFG.stats : [];
    wrap.innerHTML = stats
      .map(
        (s) =>
          '<div class="stat"><strong>' +
          esc(s.value) +
          "</strong><span>" +
          esc(s.label) +
          "</span></div>"
      )
      .join("");
  }

  function renderFooterSocial() {
    const wrap = $("#footerSocial");
    if (!wrap) return;
    const links = [
      { href: waLink("Olá! Vim pelo site da " + (CFG.brand || "") + "."), icon: "whatsapp", label: "WhatsApp" }
    ];
    if (CFG.email) {
      links.push({ href: "mailto:" + CFG.email, icon: "mail", label: "E-mail" });
    }
    if (CFG.instagram) {
      links.push({ href: CFG.instagram, icon: "instagram", label: "Instagram" });
    }
    wrap.innerHTML = links
      .map(
        (l) =>
          '<a href="' +
          esc(l.href) +
          '" target="_blank" rel="noopener" aria-label="' +
          esc(l.label) +
          '">' +
          window.icon(l.icon) +
          "</a>"
      )
      .join("");
  }

  /* ---------------- Ícones ---------------- */

  function hydrateIcons(root) {
    $$("[data-icon]", root || document).forEach((el) => {
      const name = el.getAttribute("data-icon");
      el.innerHTML = window.icon(name);
      el.removeAttribute("data-icon");
    });
  }

  /* ---------------- Categorias ---------------- */

  function countInCategory(id) {
    return SERVICES.filter((s) => s.category === id && isAvailable(s)).length;
  }

  function renderCategories() {
    const grid = $("#categoryGrid");
    if (grid) {
      grid.innerHTML = CATEGORIES.filter((cat) => !cat.hidden).map((cat) => {
        const count = countInCategory(cat.id);
        return (
          '<a class="cat-card" href="' +
          esc(publicHref(cat.page)) +
          '">' +
          '<div class="cat-card__media">' +
          (cat.image
            ? '<img class="cat-card__photo" src="' +
              esc(cat.image) +
              '" srcset="' +
              esc(imgSet(cat.image)) +
              '" sizes="(max-width: 680px) calc(100vw - 36px), (max-width: 1040px) 46vw, 380px" alt="' + esc(cat.name) + '" width="800" height="500" loading="lazy" decoding="async" onerror="this.onerror=null;this.style.display=\'none\'" />'
            : "") +
          '<span class="cat-card__shade" aria-hidden="true"></span>' +
          '<span class="cat-card__icon">' +
          window.icon(cat.icon) +
          "</span>" +
          '<span class="cat-card__count">' +
          count +
          (cat.id === "livros"
            ? (count === 1 ? " livro" : " livros")
            : (count === 1 ? " serviço" : " serviços")) +
          "</span>" +
          "</div>" +
          '<div class="cat-card__body">' +
          "<h3>" +
          esc(cat.name) +
          "</h3>" +
          "<p>" +
          esc(cat.short) +
          "</p>" +
          '<span class="cat-card__link">' +
          (cat.id === "livros" ? "Ver livraria " : "Ver serviços ") +
          window.icon("arrow") +
          "</span>" +
          "</div>" +
          "</a>"
        );
      }).join("");
    }

    const footer = $("#footerCategories");
    if (footer) {
      footer.innerHTML = CATEGORIES.filter((cat) => !cat.hidden).map(
        (cat) =>
          '<a href="' +
          esc(publicHref(cat.page)) +
          '"' +
          (PAGE_CATEGORY === cat.id ? ' aria-current="page"' : "") +
          ">" +
          esc(cat.name) +
          "</a>"
      ).join("");
    }
  }

  function renderPills() {
    const wrap = $("#categoryPills");
    if (!wrap) return;
    const total = SERVICES.filter((s) => isAvailable(s) && !s.book).length;
    const items = [{ id: "all", name: "Todos", count: total }].concat(
      CATEGORIES
        .filter((c) => !c.hidden && (PAGE_CATEGORY || c.id !== "livros"))
        .map((c) => ({ id: c.id, name: CAT_LABEL[c.id] || c.name, count: countInCategory(c.id) }))
    );

    // Pílula é navegação para a página da categoria (com banner próprio):
    // assim banner e grade nunca ficam misturados.
    const hrefFor = (id) => {
      if (id === "all") return publicHref("servicos.html");
      const cat = catById(id);
      return publicHref(cat && cat.page);
    };
    wrap.innerHTML = items
      .map(
        (item) =>
          '<a class="pill' +
          (state.cat === item.id ? " is-active" : "") +
          '" href="' +
          esc(hrefFor(item.id)) +
          '"' +
          (state.cat === item.id ? ' aria-current="page"' : "") +
          ">" +
          esc(item.name) +
          " <span>" +
          item.count +
          "</span></a>"
      )
      .join("");

    // Filtro por tipo de produto (só na página Produtos e Acessórios).
    const subWrap = $("#subcategoryPills");
    if (subWrap) {
      const subs = window.SUBCATEGORIES || [];
      const pool = SERVICES.filter((s) => isAvailable(s) && s.category === "produtos");
      const countSub = (id) => pool.filter((s) => (s.subcategory || "") === id).length;
      const subItems = [{ id: "all", name: "Todos", count: pool.length }].concat(
        subs
          .map((sb) => ({ id: sb.id, name: sb.name, count: countSub(sb.id) }))
          .filter((sb) => sb.count > 0)
      );
      subWrap.innerHTML = subItems
        .map(
          (item) =>
            '<button type="button" class="pill' +
            (state.sub === item.id ? " is-active" : "") +
            '" data-sub="' +
            esc(item.id) +
            '">' +
            esc(item.name) +
            " <span>" +
            item.count +
            "</span></button>"
        )
        .join("");
    }
  }

  /* ---------------- Catálogo ---------------- */

  const state = {
    q: "",
    cat: PAGE_CATEGORY || "all",
    sub: "all",
    sort: "default",
    visibleCount: 12,
    cart: loadCart()
  };

  function applyQueryState() {
    try {
      const params = new URLSearchParams(window.location.search);
      const q = params.get("q");
      if (q) state.q = q;
      const cat = params.get("cat");
      if (cat && (cat === "all" || catById(cat))) state.cat = cat;
      const search = $("#searchInput");
      if (search && state.q) search.value = state.q;
    } catch (e) { /* URL inválida: usa o padrão */ }
  }

  function normalize(text) {
    return String(text || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function subLabel(s) {
    if (!s || !s.subcategory) return "";
    const found = (window.SUBCATEGORIES || []).find((sb) => sb.id === s.subcategory);
    return found ? found.name : "";
  }

  function getFiltered() {
    const q = normalize(state.q).trim();
    let list = SERVICES.filter(isAvailable).filter((s) => !s.book);

    if (state.cat !== "all") {
      list = list.filter((s) => s.category === state.cat);
    }

    if (state.sub && state.sub !== "all") {
      list = list.filter((s) => (s.subcategory || "") === state.sub);
    }

    if (q) {
      list = list.filter((s) => {
        const haystack = normalize(
          [s.name, s.short, s.desc, s.unit, (s.details || []).join(" ")].join(" ")
        );
        if (q.length <= 3) {
          return haystack.split(/[^a-z0-9]+/).filter(Boolean).some((token) => token.startsWith(q));
        }
        return haystack.includes(q);
      });
    }

    const priceOf = (s) => (s.price == null ? Infinity : Number(s.price));

    if (state.sort === "price-asc") {
      list.sort((a, b) => priceOf(a) - priceOf(b) || a.name.localeCompare(b.name, "pt-BR"));
    } else if (state.sort === "price-desc") {
      list.sort((a, b) => {
        const pa = a.price == null ? -Infinity : Number(a.price);
        const pb = b.price == null ? -Infinity : Number(b.price);
        return pb - pa || a.name.localeCompare(b.name, "pt-BR");
      });
    } else if (state.sort === "name") {
      list.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    }

    // Página de produtos: abrir já separado por tipo (material escolar,
    // eletrônicos, informática, áudio, celular, escritório, utilidades),
    // salvo quando o cliente escolhe ordenar por preço/nome.
    if ((state.sort === "default" || !state.sort) && (PAGE_CATEGORY === "produtos" || state.cat === "produtos")) {
      const order = {};
      (window.SUBCATEGORIES || []).forEach((sb, idx) => { order[sb.id] = idx; });
      list.sort((a, b) => {
        const oa = order[a.subcategory] == null ? 99 : order[a.subcategory];
        const ob = order[b.subcategory] == null ? 99 : order[b.subcategory];
        return oa - ob || a.name.localeCompare(b.name, "pt-BR");
      });
    }

    return list;
  }

  function priceBlock(service, big) {
    if (service.price == null) {
      return (
        '<div class="price price--consult"><small>' +
        (big ? "Valor" : "Preço") +
        "</small><strong>Sob consulta</strong></div>"
      );
    }
    return (
      '<div class="price"><small>' +
      (big ? "Valor" : service.unit || "A partir de") +
      "</small><strong>" +
      money(service.price) +
      "</strong></div>"
    );
  }

  function serviceCardHtml(s) {
    const cat = catById(s.category);
    const productLike = ["impressao", "digital", "produtos"].includes(s.category);
    const customBadge = String(s.badge || "").trim();
    const badgeLabel = customBadge === "Carro-Chefe" ? "Mais vendido" : customBadge;
    const popular = badgeLabel
      ? '<span class="service-card__tag">' + esc(badgeLabel) + "</span>"
      : (s.popular ? '<span class="service-card__tag">Popular</span>' : "");
    const productTag = productLike ? '<span class="service-card__tag service-card__tag--product">Personalizável</span>' : "";
    const detailsLabel = productLike ? "Personalizar" : "Detalhes";
    const priced = s.price != null;
    const imgs = serviceImages(s);
    const mainImage = imgs[0] || (cat && cat.image ? String(cat.image) : "");
    const soldOut = isSoldOut(s);

    const action = soldOut
      ? '<button class="add-btn" type="button" disabled aria-disabled="true">Esgotado</button>'
      : priced
        ? '<button class="add-btn" type="button" data-add="' +
          esc(s.id) +
          '" aria-label="Adicionar ' +
          esc(s.name) +
          ' ao carrinho">' +
          window.icon("cart") +
          " Adicionar</button>"
        : WEB_BRIEFINGS[s.id]
          ? '<button class="add-btn add-btn--quote" type="button" data-details="' +
            esc(s.id) +
            '" aria-label="Ver detalhes e montar orçamento de ' +
            esc(s.name) +
            '">' +
            window.icon("cart") +
            " Orçamento</button>"
          : '<button class="add-btn add-btn--quote" type="button" data-add="' +
            esc(s.id) +
            '" aria-label="Adicionar ' +
            esc(s.name) +
            ' como orçamento ao carrinho">' +
            window.icon("cart") +
            " Orçamento</button>";

    return (
      '<article class="service-card cat-' +
      esc(s.category) +
      '" data-service="' +
      esc(s.id) +
      '">' +
      '<div class="service-card__art">' +
      (mainImage
        ? '<img class="service-card__photo" src="' +
          esc(mainImage) +
          '" srcset="' +
          esc(imgSet(mainImage)) +
          '" sizes="(max-width: 680px) calc(100vw - 36px), (max-width: 1040px) 46vw, 380px" alt="' + esc(s.name) + '" width="800" height="500" loading="lazy" decoding="async" referrerpolicy="no-referrer"' + (cat && cat.image && cat.image !== mainImage ? ' data-fb="' + esc(cat.image) + '"' : '') +
          ' onerror="if(this.dataset.fb){this.removeAttribute(\'srcset\');this.src=this.dataset.fb;this.removeAttribute(\'data-fb\');}else{this.style.display=\'none\';}" />'
        : "") +
      '<span class="service-card__shade" aria-hidden="true"></span>' +
      (popular + productTag
        ? '<div class="service-card__flags">' + popular + productTag + "</div>"
        : "") +
      (imgs.length > 1
        ? '<span class="service-card__photos" aria-label="' + imgs.length + ' fotos">' + imgs.length + " fotos</span>"
        : "") +
      '<span class="service-card__icon">' +
      window.icon(s.icon) +
      "</span>" +
      "</div>" +
      '<div class="service-card__body">' +
      '<span class="service-card__cat">' +
      esc(subLabel(s) || CAT_LABEL[s.category] || (cat ? cat.name : "")) +
      "</span>" +
      "<h3>" +
      esc(s.name) +
      "</h3>" +
      '<p class="service-card__short">' +
      esc(s.short) +
      "</p>" +
      '<div class="service-card__meta">' +
      priceBlock(s, false) +
      '<div class="card-actions">' +
      action +
      '<button class="details-btn" type="button" data-details="' +
      esc(s.id) +
      '" aria-label="Ver detalhes de ' +
      esc(s.name) +
      '" aria-haspopup="dialog">' + detailsLabel + '</button>' +
      "</div></div></div></article>"
    );
  }

  function renderCatalog() {
    const grid = $("#serviceGrid");
    if (!grid) return;

    const list = getFiltered();
    const empty = $("#catalogEmpty");
    const count = $("#resultCount");

    if (count) {
      const n = list.length;
      const catName = state.cat === "all" ? null : (catById(state.cat) || {}).name;
      count.innerHTML =
        (n === 1 ? "<strong>1</strong> serviço encontrado" : "<strong>" + n + "</strong> serviços encontrados") +
        (catName ? " em " + esc(catName) : "") +
        (state.q ? ' para “' + esc(state.q) + '”' : "") +
        ".";
    }

    if (empty) empty.hidden = list.length > 0;

    const visible = list.slice(0, state.visibleCount);
    grid.innerHTML = visible.map(serviceCardHtml).join("");

    const more = $("#loadMoreProducts");
    if (more) {
      const remaining = Math.max(0, list.length - visible.length);
      more.hidden = remaining === 0 || list.length === 0;
      more.setAttribute("aria-expanded", String(remaining === 0));
      more.innerHTML = remaining
        ? 'Ver mais produtos <span class="load-more-products__count">+' + Math.min(12, remaining) + '</span>'
        : "Todos os produtos estão visíveis";
    }
  }

  /* ---------------- Serviços em destaque ---------------- */

  function renderFeaturedServices() {
    const grid = $("#featuredServicesGrid");
    if (!grid) return;

    const livrariaVisible = CATEGORIES.some((cat) => cat.id === "livros" && !cat.hidden);
    const configured = SERVICES
      .filter((s) => s.featured === true && isAvailable(s) && (!s.book || livrariaVisible))
      .slice()
      .sort((a, b) => {
        const oa = a.featuredOrder == null ? 999 : Number(a.featuredOrder);
        const ob = b.featuredOrder == null ? 999 : Number(b.featuredOrder);
        if (oa !== ob) return oa - ob;
        return String(a.name || "").localeCompare(String(b.name || ""), "pt-BR");
      });
    let featured = configured.slice(0, 6);
    // Compatibilidade: sem destaques configurados, mantém os populares/primeiros.
    if (!featured.length) featured = SERVICES.filter((s) => s.popular && isAvailable(s) && !s.book).slice(0, 6);
    if (!featured.length) featured = SERVICES.filter((s) => isAvailable(s) && !s.book).slice(0, 3);
    featured = featured.slice(0, 6);

    grid.innerHTML = featured.map(serviceCardHtml).join("");
  }

  /* ---------------- Carrinho ---------------- */

  function loadCart() {
    try {
      const raw = localStorage.getItem(CART_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      const normalized = parsed
        .map((item) => {
          const id = String(item.id || "");
          const service = byId(id);
          const max = service ? maxQtyFor(service) : 99;
          return { id, qty: Math.max(1, Math.min(Math.max(0, max), Number(item.qty) || 1)) };
        })
        .filter((item) => item.id && item.qty > 0);
      const available = normalized.filter((item) => {
        const service = byId(item.id);
        return isAvailable(service) && !isSoldOut(service);
      });
      if (available.length !== normalized.length) {
        // Item apagado/pausado/arquivado: limpa o carrinho salvo e avisa o cliente.
        try { localStorage.setItem(CART_KEY, JSON.stringify(available)); } catch (e) {}
        setTimeout(() => {
          renderCart();
          toast("Um item do carrinho saiu do catálogo e foi removido. Revise seu pedido.");
        }, 700);
      }
      return available;
    } catch (e) {
      return [];
    }
  }

  function saveCart() {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(state.cart));
    } catch (e) {
      /* armazenamento indisponível */
    }
  }

  function cartCount() {
    return state.cart.reduce((sum, item) => sum + item.qty, 0);
  }

  function cartTotal() {
    return state.cart.reduce((sum, item) => {
      const s = byId(item.id);
      return sum + (s && s.price != null ? Number(s.price) * item.qty : 0);
    }, 0);
  }

  function cartHasQuote() {
    return state.cart.some((item) => {
      const s = byId(item.id);
      return Boolean(s && s.price == null);
    });
  }

  function addToCart(id, qty) {
    const service = byId(id);
    if (!service) return;
    if (!isAvailable(service)) {
      toast("Este item está indisponível no momento.");
      return;
    }
    const max = maxQtyFor(service);
    if (max <= 0) {
      toast("Este item está esgotado no momento.");
      return;
    }
    const q = Math.max(1, Math.min(max, Math.round(Number(qty) || 1)));
    const found = state.cart.find((item) => item.id === id);
    const current = found ? found.qty : 0;
    const next = Math.min(max, current + q);
    if (next === current) {
      toast("Limite de estoque atingido para " + service.name + ".");
      return;
    }
    if (found) {
      found.qty = next;
    } else {
      state.cart.push({ id: id, qty: q });
    }
    saveCart();
    renderCart();
    bumpBadge();
    toast(service.name + " adicionado ao carrinho.");
  }

  function changeQty(id, delta) {
    const item = state.cart.find((i) => i.id === id);
    if (!item) return;
    const service = byId(id);
    const max = service ? maxQtyFor(service) : 99;
    item.qty = Math.max(0, Math.min(max, item.qty + delta));
    if (item.qty === 0) {
      state.cart = state.cart.filter((i) => i.id !== id);
    }
    saveCart();
    renderCart();
  }

  function setCartQty(id, value) {
    const item = state.cart.find((i) => i.id === id);
    if (!item) return;
    const service = byId(id);
    const max = service ? maxQtyFor(service) : 99;
    const qty = Math.round(Number(value));
    if (!Number.isFinite(qty) || qty <= 0) {
      state.cart = state.cart.filter((i) => i.id !== id);
    } else {
      item.qty = Math.min(max, Math.max(1, qty));
      if (qty > max) toast("Quantidade ajustada ao estoque disponível (" + max + ").");
    }
    saveCart();
    renderCart();
  }

  function removeFromCart(id) {
    state.cart = state.cart.filter((item) => item.id !== id);
    saveCart();
    renderCart();
  }

  function bumpBadge() {
    const badge = $("#cartBadge");
    if (!badge) return;
    badge.classList.remove("is-bump");
    void badge.offsetWidth;
    badge.classList.add("is-bump");
  }

  function setupCartDrawerLayout() {
    const body = $("#cartBody");
    if (!body) return;
    const suggestions = $("#cartSuggestions");
    const identify = $("#cartIdentify");
    if (suggestions && suggestions.parentElement !== body) body.appendChild(suggestions);
    if (identify && identify.parentElement !== body) body.appendChild(identify);
  }

  function renderCart() {
    const badge = $("#cartBadge");
    const itemsWrap = $("#cartItems");
    const emptyWrap = $("#cartEmpty");
    const totalEl = $("#cartTotal");
    const checkout = $("#checkoutBtn");
    const checkoutPay = $("#checkoutPayBtn");
    const clear = $("#clearCart");
    const count = cartCount();

    if (badge) {
      badge.textContent = String(count);
      badge.hidden = count === 0;
    }

    const cartButton = $("#cartButton");
    if (cartButton) {
      cartButton.setAttribute(
        "aria-label",
        count === 0
          ? "Abrir carrinho"
          : "Abrir carrinho, " + count + (count === 1 ? " item" : " itens")
      );
    }

    if (totalEl) totalEl.textContent = money(cartTotal()) + (cartHasQuote() ? " + sob consulta" : "");
    if (checkout) checkout.disabled = state.cart.length === 0;
    if (checkoutPay) checkoutPay.disabled = state.cart.length === 0;
    updatePaymentModeUI();
    updateCartNextStep();
    if (clear) clear.hidden = state.cart.length === 0;
    const identify = $("#cartIdentify");
    if (identify) identify.hidden = state.cart.length === 0;

    const suggestions = $("#cartSuggestions");
    if (suggestions) {
      if (!state.cart.length) {
        suggestions.hidden = true;
        suggestions.innerHTML = "";
      } else {
        const inCart = new Set(state.cart.map((i) => i.id));
        const picks = SERVICES.filter((s) => isAvailable(s) && s.price != null && !inCart.has(s.id))
          .sort((a, b) => (Number(Boolean(b.popular)) - Number(Boolean(a.popular))) || (Number(a.price) - Number(b.price)))
          .slice(0, 2);
        suggestions.hidden = picks.length === 0;
        suggestions.innerHTML = picks.length
          ? '<p class="cart-suggest__title">Complete seu pedido</p>' +
            picks.map((s) =>
              '<div class="cart-suggest__item"><span>' + esc(s.name) +
              '<small>' + money(s.price) + '</small></span>' +
              '<button class="btn btn--ghost btn--sm" type="button" data-add="' + esc(s.id) + '">Adicionar</button></div>'
            ).join('')
          : "";
      }
    }

    if (!itemsWrap) return;

    if (!state.cart.length) {
      itemsWrap.innerHTML = "";
      if (emptyWrap) emptyWrap.hidden = false;
      return;
    }

    if (emptyWrap) emptyWrap.hidden = true;

    itemsWrap.innerHTML = state.cart
      .map((item) => {
        const s = byId(item.id);
        const cat = catById(s.category);
        const lineTotal = s.price != null ? Number(s.price) * item.qty : null;
        return (
          '<div class="cart-item cat-' +
          esc(s.category) +
          '">' +
          '<div class="cart-item__art">' +
          window.icon(s.icon) +
          "</div>" +
          "<div>" +
          "<h3>" +
          esc(s.name) +
          "</h3>" +
          '<span class="cart-item__unit">' +
          esc(CAT_LABEL[s.category] || (cat ? cat.name : "")) +
          "</span>" +
          (loadBriefingStore()[s.id] ? '<span class="cart-item__briefing">Briefing anexado</span>' : "") +
          "</div>" +
          '<div class="cart-item__side">' +
          '<span class="cart-item__total">' +
          (lineTotal == null ? "Sob consulta" : money(lineTotal)) +
          "</span>" +
          '<div class="qty">' +
          '<button type="button" data-cart-dec="' +
          esc(s.id) +
          '" aria-label="Diminuir quantidade de ' +
          esc(s.name) +
          '">' +
          window.icon("minus") +
          "</button>" +
          '<input type="number" inputmode="numeric" min="1" max="' +
          maxQtyFor(s) +
          '" step="1" value="' +
          item.qty +
          '" data-cart-qty="' +
          esc(s.id) +
          '" aria-label="Quantidade de ' +
          esc(s.name) +
          '" />' +
          '<button type="button" data-cart-inc="' +
          esc(s.id) +
          '" aria-label="Aumentar quantidade de ' +
          esc(s.name) +
          '">' +
          window.icon("plus") +
          "</button>" +
          "</div>" +
          '<button class="remove-btn" type="button" data-cart-remove="' +
          esc(s.id) +
          '" aria-label="Remover ' +
          esc(s.name) +
          ' do carrinho">' +
          window.icon("trash") +
          "</button>" +
          "</div></div>"
        );
      })
      .join("");
  }

  const FOCUSABLE =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function trapFocus(container, e) {
    if (e.key !== "Tab") return;
    const items = $$(FOCUSABLE, container).filter(
      (el) => !el.hidden && el.getClientRects().length > 0
    );
    if (!items.length) {
      e.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function onCartKeydown(e) {
    const drawer = $("#cartDrawer");
    if (!drawer || !drawer.classList.contains("is-open")) return;
    trapFocus(drawer, e);
  }

  const supportsCartPopover = (el) =>
    !!el && typeof el.showPopover === "function" && window.CSS && CSS.supports && CSS.supports("selector(:popover-open)");

  function openCart() {
    const drawer = $("#cartDrawer");
    const overlay = $("#overlay");
    if (!drawer) return;
    drawer.classList.add("is-open");
    if (supportsCartPopover(drawer) && !drawer.matches(":popover-open")) {
      try { drawer.showPopover(); } catch { /* fallback: classe .is-open */ }
    }
    drawer.removeAttribute("inert");
    drawer.setAttribute("aria-hidden", "false");
    if (overlay) overlay.classList.add("is-open");
    document.body.classList.add("no-scroll");
    document.addEventListener("keydown", onCartKeydown);
    const closeBtn = $("#closeCart");
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }

  function closeCart() {
    const drawer = $("#cartDrawer");
    const overlay = $("#overlay");
    if (!drawer) return;
    drawer.classList.remove("is-open");
    if (supportsCartPopover(drawer) && drawer.matches(":popover-open")) {
      setTimeout(() => {
        if (!drawer.classList.contains("is-open")) {
          try { drawer.hidePopover(); } catch { /* já fechado */ }
        }
      }, 280);
    }
    drawer.setAttribute("aria-hidden", "true");
    drawer.setAttribute("inert", "");
    if (overlay) overlay.classList.remove("is-open");
    document.body.classList.remove("no-scroll");
    document.removeEventListener("keydown", onCartKeydown);
    const btn = $("#cartButton");
    if (btn) btn.focus({ preventScroll: true });
  }

  function getCheckoutIdentity() {
    return {
      name: String(($("#checkoutName") && $("#checkoutName").value) || "").trim(),
      whatsapp: String(($("#checkoutWhatsApp") && $("#checkoutWhatsApp").value) || "").trim(),
      email: String(($("#checkoutEmail") && $("#checkoutEmail").value) || "").trim(),
      paymentPreference: String(($("#checkoutPayment") && $("#checkoutPayment").value) || "a_combinar"),
      paymentMode: String(($("#checkoutPaymentMode") && $("#checkoutPaymentMode").value) || "online"),
      deliveryMethod: String(($("#checkoutDelivery") && $("#checkoutDelivery").value) || "whatsapp"),
      notes: String(($("#checkoutNotes") && $("#checkoutNotes").value) || "").trim(),
    };
  }

  function setCheckoutIdentity(data, force) {
    if (!data) return;
    const name = $("#checkoutName");
    const wa = $("#checkoutWhatsApp");
    const email = $("#checkoutEmail");
    const pay = $("#checkoutPayment");
    const mode = $("#checkoutPaymentMode");
    const delivery = $("#checkoutDelivery");
    const notes = $("#checkoutNotes");
    if (name && data.name && (force || !name.value)) name.value = data.name;
    if (wa && data.whatsapp && (force || !wa.value)) wa.value = data.whatsapp;
    if (email && data.email && (force || !email.value)) email.value = data.email;
    if (pay && data.paymentPreference) pay.value = data.paymentPreference;
    if (mode && data.paymentMode) mode.value = data.paymentMode;
    if (delivery && data.deliveryMethod) delivery.value = data.deliveryMethod;
    if (notes && data.notes && (force || !notes.value)) notes.value = data.notes;
  }

  const CHECKOUT_ID_KEY = "koura-checkout-id";

  function saveCheckoutIdentity(identity) {
    try {
      localStorage.setItem(CHECKOUT_ID_KEY, JSON.stringify({
        name: identity.name || "",
        whatsapp: identity.whatsapp || "",
        email: identity.email || "",
        paymentPreference: identity.paymentPreference || "a_combinar",
        paymentMode: identity.paymentMode || "online",
        deliveryMethod: identity.deliveryMethod || "whatsapp",
        notes: identity.notes || "",
      }));
    } catch (e) { /* ignore */ }
  }

  function prefillCheckoutIdentity(force) {
    try {
      const saved = JSON.parse(localStorage.getItem(CHECKOUT_ID_KEY) || "null");
      if (saved) setCheckoutIdentity(saved, force);
    } catch (e) { /* ignore */ }
  }

  async function loadCustomerSession() {
    try {
      const res = await fetch("/api/customer-auth", { credentials: "same-origin" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.authenticated && data.customer) {
        setCheckoutIdentity(data.customer, true);
        const hint = $("#cartAccountHint");
        if (hint) hint.innerHTML = 'Logado como <strong>' + esc(data.customer.name || data.customer.email) + '</strong>. <a href="/conta">Ver minha conta</a>';
        return data.customer;
      }
    } catch (e) { /* sem sessão / offline */ }
    return null;
  }

  async function createOrder(payload) {
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || "Não foi possível registrar o pedido.");
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function payOrderOnline(protocol, identity) {
    const res = await fetch("/api/mercadopago/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        protocol,
        email: identity.email,
        whatsapp: identity.whatsapp,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Não foi possível iniciar o pagamento online.");
    return data;
  }

  let mercadoPagoAvailable = false;

  async function loadMercadoPagoAvailability() {
    try {
      const res = await fetch("/api/mercadopago/checkout", { cache: "no-store", credentials: "same-origin" });
      const data = await res.json().catch(() => ({}));
      mercadoPagoAvailable = Boolean(res.ok && data.available);
    } catch {
      mercadoPagoAvailable = false;
    }
    updatePaymentModeUI();
    updateCartNextStep();
  }

  function updatePaymentModeUI() {
    const select = $("#checkoutPaymentMode");
    const mode = select ? select.value : "online";
    const pay = $("#checkoutPayBtn");
    if (pay) pay.hidden = !mercadoPagoAvailable || mode !== "online" || state.cart.length === 0;
    const note = $("#checkoutPaymentModeNote");
    if (note) {
      note.textContent = mode === "store"
        ? "Pagamento direto na loja: o pedido será registrado como Não pago. Você ainda poderá pagar online depois em Minha conta."
        : "Pagamento online: cartão ou Pix. O link também fica disponível em Minha conta.";
    }
  }

  // Injeta o resumo de formas de pagamento em todas as páginas com carrinho,
  // sem depender de repetir o bloco em cada HTML.
  function ensurePaymentInfo() {
    const note = $("#checkoutPaymentModeNote");
    if (note && !$(".pay-methods")) {
      const box = document.createElement("div");
      box.className = "pay-methods";
      box.setAttribute("aria-label", "Formas de pagamento aceitas");
      box.innerHTML =
        "<p>" + window.icon("receipt") + " <span><strong>Pagar online:</strong> cartão de crédito/débito e Pix pelo checkout seguro.</span></p>" +
        "<p>" + window.icon("pin") + " <span><strong>Pagar direto na loja:</strong> retirada/balcão. O pedido fica registrado como <em>Não pago</em> e você pode pagar online depois em <a href=\"/conta\">Minha conta</a>.</span></p>";
      note.insertAdjacentElement("afterend", box);
    }
  }

  function updateCartNextStep() {
    const cartNote = $("#cartNote");
    if (!cartNote) return;
    cartNote.textContent = mercadoPagoAvailable
      ? "Pague online com cartão de crédito/débito ou Pix, ou finalize e pague direto na loja. O pedido fica registrado em Minha conta."
      : "Finalize pelo WhatsApp com o resumo do pedido. O pagamento (Pix, dinheiro ou cartão) é combinado no atendimento.";
  }

  function showCheckoutPix(payment) {
    const box = $("#checkoutPixResult");
    if (!box || !payment || !payment.pixCopiaECola) return false;
    const qr = $("#checkoutPixQr");
    if (qr) {
      if (payment.pixQrCodeBase64) {
        qr.innerHTML = '<img src="data:image/png;base64,' + payment.pixQrCodeBase64 + '" alt="QR Code Pix" width="220" height="220" loading="lazy" />';
      } else if (window.KouraPix && window.KouraPix.qrSvg) {
        qr.innerHTML = window.KouraPix.qrSvg(payment.pixCopiaECola);
      } else {
        qr.innerHTML = "";
      }
    }
    const code = $("#checkoutPixCode");
    if (code) code.value = payment.pixCopiaECola;
    const card = $("#checkoutPixCard");
    if (card) {
      const url = payment.checkoutUrl || payment.initPoint || "";
      card.href = url || "#";
      card.hidden = !url;
    }
    box.hidden = false;
    if (box.scrollIntoView) box.scrollIntoView({ behavior: "smooth", block: "nearest" });
    return true;
  }

  function prepareCheckout() {
    if (!state.cart.length) return null;
    const unavailable = state.cart.filter((item) => !isAvailable(byId(item.id)));
    if (unavailable.length) {
      state.cart = state.cart.filter((item) => isAvailable(byId(item.id)));
      saveCart();
      renderCart();
      toast("Um item saiu do catálogo e foi removido do carrinho. Revise o pedido.");
      return null;
    }
    const identity = getCheckoutIdentity();
    if (!identity.name || identity.name.length < 2) {
      toast("Informe seu nome para finalizar o pedido.");
      const el = $("#checkoutName"); if (el) el.focus();
      return null;
    }
    const digits = identity.whatsapp.replace(/\D/g, "");
    if (digits.length < 10) {
      toast("Informe um WhatsApp válido (com DDD).");
      const el = $("#checkoutWhatsApp"); if (el) el.focus();
      return null;
    }
    if (identity.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identity.email)) {
      toast("E-mail inválido. Corrija ou deixe em branco.");
      const el = $("#checkoutEmail"); if (el) el.focus();
      return null;
    }
    const items = state.cart.map((item) => {
      const s = byId(item.id);
      return {
        id: s.id,
        name: s.name,
        qty: item.qty,
        unitPrice: s.price != null ? Number(s.price) : null,
        unit: s.unit || "",
      };
    });
    return { identity, items };
  }

  async function checkout(online) {
    const prepared = prepareCheckout();
    if (!prepared) return;
    const { identity, items } = prepared;
    if (online && !identity.email) {
      toast("Informe um e-mail para pagar online (Pix/cartão).");
      const el = $("#checkoutEmail"); if (el) el.focus();
      return;
    }

    saveCheckoutIdentity(identity);

    const btn = online ? $("#checkoutPayBtn") : $("#checkoutBtn");
    if (btn) { btn.disabled = true; btn.setAttribute("aria-busy", "true"); }

    if (!pendingRequestId) {
      pendingRequestId = (window.crypto && crypto.randomUUID)
        ? crypto.randomUUID()
        : "req-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10);
    }

    let protocol = "";
    let createdOrder = null;
    try {
      const result = await createOrder({
        name: identity.name,
        whatsapp: identity.whatsapp,
        email: identity.email,
        items,
        source: "site",
        requestId: pendingRequestId,
        paymentPreference: identity.paymentPreference,
        paymentMode: online ? "online" : identity.paymentMode,
        deliveryMethod: identity.deliveryMethod,
        deliveryNotes: [identity.notes, briefingSummaryForCart(items)].filter(Boolean).join("\n"),
        briefing: briefingForCart(items),
      });
      protocol = (result.order && result.order.protocol) || "";
      createdOrder = result.order || null;
      pendingRequestId = null;
    } catch (err) {
      // Erros de preço/estoque precisam ser corrigidos pelo cliente — não
      // seguimos para o WhatsApp com um pedido inválido.
      if (err.status === 400 || err.status === 409 || err.status === 429) {
        toast(err.message || "Revise os itens do pedido.");
        finishCheckout(btn);
        return;
      }
      // fallback: segue para WhatsApp mesmo sem registro (não perde o pedido)
      console.warn("Falha ao registrar pedido:", err);
      toast("Não foi possível registrar o pedido no sistema, mas vou abrir o WhatsApp.");
    }

    if (online && protocol) {
      try {
        const payment = await payOrderOnline(protocol, identity);
        const checkoutUrl = payment.checkoutUrl || payment.initPoint || "";
        if (payment.pixCopiaECola && showCheckoutPix(payment)) {
          toast("Pedido " + protocol + " registrado. Pix gerado: escaneie o QR ou copie o código.");
          state.cart = [];
          saveCart();
          finishCheckout(btn);
          return;
        }
        if (!checkoutUrl) throw new Error("O Mercado Pago não retornou o link de pagamento.");
        toast("Pedido " + protocol + " registrado. Abrindo o Mercado Pago…");
        window.location.assign(checkoutUrl);
        return;
      } catch (err) {
        toast((err.message || "Pagamento online indisponível.") + " Vou abrir o WhatsApp como alternativa.");
      }
    }

    const lines = createdOrder && Array.isArray(createdOrder.items) && createdOrder.items.length
      ? createdOrder.items.map((it) => {
          const total = it.unitPrice != null ? " — " + money(Number(it.unitPrice) * it.qty) : "";
          return "• " + it.qty + "x " + it.name + total;
        })
      : state.cart.map((item) => {
          const s = byId(item.id);
          const total = s && s.price != null ? " — " + money(Number(s.price) * item.qty) : "";
          return "• " + item.qty + "x " + (s ? s.name : item.id) + total;
        });

    const msgLines = [
      "Olá! Gostaria de solicitar os serviços abaixo:",
      "",
      ...(protocol ? ["*Protocolo:* " + protocol, ""] : []),
      "*Nome:* " + identity.name,
      "*WhatsApp:* " + identity.whatsapp,
      ...(identity.email ? ["*E-mail:* " + identity.email] : []),
      "",
      "*Itens:*",
      ...lines,
      "",
      "Total estimado: " +
        (createdOrder ? money(createdOrder.total) : money(cartTotal())) +
        ((createdOrder && createdOrder.quote) || cartHasQuote() ? " + itens sob consulta" : ""),
      "Forma de pagamento: " +
        ((createdOrder && createdOrder.paymentMode) === "store" || (!createdOrder && identity.paymentMode === "store")
          ? "direto na loja (retirada/balcão)"
          : "online (cartão/Pix)"),
      "",
      "Aguardo a confirmação de prazo e pagamento. Obrigado!",
    ];

    window.open(waLink(msgLines.join("\n")), "_blank", "noopener");
    toast(protocol ? "Pedido " + protocol + " registrado. WhatsApp aberto." : "Pedido aberto no WhatsApp. Confirme com nossa equipe.");
    finishCheckout(btn);
  }

  function finishCheckout(btn) {
    if (btn) { btn.disabled = false; btn.removeAttribute("aria-busy"); }
    renderCart();
  }

  /* ---------------- Modal de serviço ---------------- */

  let lastDialogTrigger = null;

  function openDialog(id, trigger) {
    const service = byId(id);
    const dialog = $("#serviceDialog");
    const content = $("#dialogContent");
    if (!service || !dialog || !content) return;

    lastDialogTrigger = trigger || document.activeElement;
    const cat = catById(service.category);
    const priced = service.price != null;
    const productLike = ["impressao", "digital", "produtos"].includes(service.category);
    const imgs = serviceImages(service);
    const mainImage = imgs[0] || (cat && cat.image ? String(cat.image) : "");
    const max = maxQtyFor(service);
    const soldOut = isSoldOut(service);
    const related = SERVICES
      .filter((s) => s.id !== service.id && s.price != null && !isSoldOut(s))
      .sort((a, b) => {
        const score = (s) => (s.category === service.category ? 2 : 0) + (s.popular ? 1 : 0) + (s.featured ? 1 : 0);
        return score(b) - score(a);
      })
      .slice(0, 2);
    const gallery = imgs.length > 1
      ? '<div class="dialog__thumbs" role="group" aria-label="Fotos de ' + esc(service.name) + '">' +
        imgs.map((src, index) =>
          '<button type="button" class="dialog__thumb' + (index === 0 ? " is-active" : "") +
          '" data-gallery-src="' + esc(src) + '" aria-label="Ver foto ' + (index + 1) + ' de ' + imgs.length + '">' +
          '<img src="' + esc(src) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />' +
          "</button>"
        ).join("") +
        "</div>"
      : "";

    content.innerHTML =
      '<div class="dialog__art cat-' +
      esc(service.category) +
      '">' +
      (mainImage
        ? '<img id="dialogMainImg" class="dialog__photo" src="' +
          esc(mainImage) +
          '" srcset="' +
          esc(imgSet(mainImage)) +
          '" sizes="(max-width: 620px) 100vw, 620px" alt="' + esc(service.name) + '" width="800" height="500" decoding="async" referrerpolicy="no-referrer" />'
        : "") +
      '<span class="dialog__shade" aria-hidden="true"></span>' +
      '<button class="dialog__close" type="button" data-close-dialog aria-label="Fechar detalhes">' +
      window.icon("close") +
      "</button>" +
      '<span class="dialog__badge">' +
      window.icon(service.icon) +
      "</span>" +
      "</div>" +
      '<div class="dialog__body">' +
      gallery +
      '<span class="dialog__cat">' +
      esc(cat ? cat.name : "") +
      "</span>" +
      '<h2 id="dialogTitle">' +
      esc(service.name) +
      "</h2>" +
      '<p id="dialogDesc">' +
      esc(service.desc) +
      "</p>" +
      '<ul class="dialog__details">' +
      (service.details || [])
        .map((d) => "<li>" + window.icon("check") + "<span>" + esc(d) + "</span></li>")
        .join("") +
      "</ul>" +
      (productLike ? '<section class="dialog__product-journey" aria-labelledby="dialogJourneyTitle"><h3 id="dialogJourneyTitle">Como você quer começar?</h3><div class="dialog__choice-list"><button type="button" class="dialog__choice" data-start-choice="arquivo">Já tenho a arte</button><button type="button" class="dialog__choice" data-start-choice="ajuda">Preciso de ajuda com a arte</button></div><p id="dialogChoiceNote">Escolha uma opção para orientar o atendimento.</p></section>' : "") +
      briefingHtml(service.id) +
      '<div class="dialog__foot">' +
      '<div class="dialog__price"><strong>' +
      (priced ? money(service.price) : "Sob consulta") +
      "</strong><small>" +
      esc(priced ? (service.unit || "") : "Valor confirmado no atendimento") +
      "</small></div>" +
      (priced && !soldOut
        ? '<p class="dialog__total">Total estimado: <strong id="dialogTotal" data-unit-price="' + esc(service.price) + '">' + money(service.price) + "</strong></p>"
        : "") +
      (soldOut
        ? '<p class="dialog__soldout">Esgotado no momento. Fale com a gente pelo WhatsApp para saber quando chega.</p>'
        : '<div class="dialog__buy">' +
          '<div class="qty qty--lg">' +
          '<button type="button" data-dialog-qty-dec aria-label="Diminuir quantidade">' + window.icon("minus") + "</button>" +
          '<input id="dialogQty" type="number" inputmode="numeric" min="1" max="' + max + '" step="1" value="1" aria-label="Quantidade" />' +
          '<button type="button" data-dialog-qty-inc aria-label="Aumentar quantidade">' + window.icon("plus") + "</button>" +
          "</div>" +
          '<button class="btn btn--primary btn--sm" type="button" data-dialog-add="' +
          esc(service.id) +
          '" aria-label="Adicionar ' +
          esc(service.name) +
          ' ao carrinho">' +
          window.icon("cart") +
          (priced ? " Adicionar ao carrinho" : " Adicionar orçamento") +
          "</button>" +
          "</div>") +
      (mercadoPagoAvailable
        ? '<p class="dialog__pay">Pague online com <strong>cartão de crédito/débito ou Pix</strong>, ou pague direto na loja.</p>'
        : '<p class="dialog__pay">Pagamento combinado no atendimento: <strong>Pix, dinheiro ou cartão</strong>.</p>') +
      '<p class="dialog__pay"><a href="/como-funciona">Prazos, pagamento e como funciona</a></p>' +
      '<div class="dialog__actions">' +
      '<a class="btn btn--ghost btn--sm" href="' +
      esc(waLink("Olá! Tenho uma dúvida sobre: " + service.name + ".")) +
      '" target="_blank" rel="noopener">' +
      window.icon("whatsapp") +
      " Tirar dúvida</a>" +
      "</div>" +
      (related.length
        ? '<div class="dialog__related"><h4>Combine com</h4><ul>' +
          related.map((r) =>
            '<li><span>' + esc(r.name) + " · " + money(r.price) + '</span><button type="button" class="btn btn--ghost btn--sm" data-related-add="' + esc(r.id) + '">Adicionar</button></li>'
          ).join("") +
          "</ul></div>"
        : "") +
      "</div></div>";

    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }

    bindDialogEvents();
    const closeBtn = $("[data-close-dialog]", content);
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }

  function bindDialogEvents() {
    const qty = $("#dialogQty");
    const totalEl = $("#dialogTotal");
    const unitPrice = totalEl ? Number(totalEl.getAttribute("data-unit-price")) || 0 : 0;
    const updateTotal = () => {
      if (!totalEl || !qty) return;
      totalEl.textContent = money(unitPrice * Math.max(1, Number(qty.value) || 1));
    };
    $$('[data-start-choice]').forEach((btn) => btn.addEventListener("click", () => {
      $$('[data-start-choice]').forEach((other) => {
        other.classList.toggle("is-selected", other === btn);
        other.setAttribute("aria-pressed", String(other === btn));
      });
      const note = $("#dialogChoiceNote");
      if (note) note.textContent = btn.getAttribute("data-start-choice") === "arquivo"
        ? "Perfeito. Envie seu arquivo no atendimento para conferirmos formato, sangria e acabamento."
        : "Sem problema. A equipe ajuda a organizar texto, imagens e formato antes de confirmar o orçamento.";
    }));
    const clamp = () => {
      if (!qty) return;
      const min = 1;
      const max = Math.max(1, Number(qty.max) || 999);
      const value = Math.round(Number(qty.value) || min);
      qty.value = String(Math.min(max, Math.max(min, value)));
      updateTotal();
    };
    $$("[data-dialog-qty-dec]").forEach((btn) => btn.addEventListener("click", () => {
      if (!qty) return;
      qty.value = String(Math.max(1, (Number(qty.value) || 1) - 1));
      updateTotal();
    }));
    $$("[data-dialog-qty-inc]").forEach((btn) => btn.addEventListener("click", () => {
      if (!qty) return;
      const max = Math.max(1, Number(qty.max) || 999);
      qty.value = String(Math.min(max, (Number(qty.value) || 1) + 1));
      updateTotal();
    }));
    if (qty) qty.addEventListener("change", clamp);
    if (qty) qty.addEventListener("input", updateTotal);
    const showBriefingError = (msg) => {
      const el = $("#dialogBriefingError");
      if (!el) return;
      el.textContent = msg;
      el.hidden = !msg;
    };
    const briefingComplete = (sid, answers) => {
      const brief = WEB_BRIEFINGS[sid];
      if (!brief || !answers) return true;
      return brief.groups.filter((g) => g.type === "radio").every((g) => String(answers[g.name] || "").trim());
    };
    $$("[data-dialog-add]").forEach((btn) => btn.addEventListener("click", (e) => {
      const sid = btn.getAttribute("data-dialog-add");
      if (!WEB_BRIEFINGS[sid]) return;
      const answers = collectBriefing(sid);
      if (!briefingComplete(sid, answers)) {
        e.preventDefault();
        e.stopPropagation();
        showBriefingError("Marque as opções obrigatórias do briefing para adicionar ao orçamento — assim conseguimos avaliar o valor certinho.");
        const firstMissing = WEB_BRIEFINGS[sid].groups.find((g) => g.type === "radio" && !String(answers[g.name] || "").trim());
        const target = firstMissing ? document.querySelector('input[name="brief-' + firstMissing.name + '"]') : null;
        if (target) {
          target.closest(".dialog__briefing").scrollIntoView({ block: "center", behavior: "smooth" });
          target.focus({ preventScroll: true });
        }
        return;
      }
      showBriefingError("");
      saveBriefing(sid, answers);
    }));
    const briefingRoot = $(".dialog__briefing");
    if (briefingRoot) briefingRoot.addEventListener("input", () => {
      const addBtn = $("[data-dialog-add]");
      const sid = addBtn && addBtn.getAttribute("data-dialog-add");
      if (sid && briefingComplete(sid, collectBriefing(sid))) showBriefingError("");
    });
    $$("[data-briefing-whats]").forEach((btn) => btn.addEventListener("click", () => {
      const sid = btn.getAttribute("data-briefing-whats");
      const answers = collectBriefing(sid);
      saveBriefing(sid, answers);
      const svc = byId(sid);
      const msg = "Olá! Montei o briefing do serviço " + (svc ? svc.name : sid) + ":\n\n" + briefingSummary(sid, answers) + "\n\nPodem me passar o orçamento?";
      window.open(waLink(msg), "_blank", "noopener");
    }));
    $$("[data-related-add]").forEach((btn) => btn.addEventListener("click", () => {
      addToCart(btn.getAttribute("data-related-add"), 1);
      const original = btn.textContent;
      btn.disabled = true;
      btn.textContent = "Adicionado ✓";
      setTimeout(() => { btn.disabled = false; btn.textContent = original; }, 1600);
    }));
    $$("[data-gallery-src]").forEach((btn) => btn.addEventListener("click", () => {
      const src = btn.getAttribute("data-gallery-src") || "";
      const main = $("#dialogMainImg");
      if (main && src) {
        main.removeAttribute("srcset");
        main.src = src;
      }
      $$("[data-gallery-src]").forEach((other) => other.classList.toggle("is-active", other === btn));
    }));
  }

  function closeDialog() {
    const dialog = $("#serviceDialog");
    if (!dialog) return;
    if (typeof dialog.close === "function" && dialog.open) {
      dialog.close();
    } else {
      dialog.removeAttribute("open");
    }
    if (lastDialogTrigger && document.contains(lastDialogTrigger)) {
      lastDialogTrigger.focus({ preventScroll: true });
    }
    lastDialogTrigger = null;
  }

  /* ---------------- Detalhes web (modelos Kōura) ---------------- */
  const WEB_DETAILS = {
    institucional: {
      tag: "01 · Apresentar",
      title: "Site institucional",
      intro: "Um site profissional e responsivo para explicar quem é sua empresa, o que oferece e como o cliente pode entrar em contato.",
      included: [
        "Página inicial com proposta e informações principais",
        "Apresentação da empresa e dos serviços",
        "Páginas essenciais alinhadas ao seu negócio",
        "Layout responsivo para computador e celular",
        "Botão de contato pelo WhatsApp",
      ],
      steps: [
        "Conte o objetivo: o que apresentar e quem precisa encontrar",
        "Escolha o formato e compare alternativas se necessário",
        "Defina o escopo: páginas, recursos, canal de contato e integrações",
        "Receba a proposta com investimento e prazo para aprovar",
        "Alinhe os materiais: logo, textos, fotos e informações",
      ],
      note: "Exemplos de páginas, quantidade de conteúdo, materiais e recursos são definidos com você antes do orçamento. Investimento: sob consulta.",
      cta: "Quero um site institucional",
      wa: "Olá! Quero um site institucional para a minha empresa. Podem me passar o orçamento?",
    },
    loja: {
      tag: "02 · Vender",
      title: "Loja virtual e catálogo online",
      intro: "Apresente produtos em uma loja virtual ou catálogo online. O cliente navega, escolhe itens, adiciona ao carrinho e encaminha o pedido pelo WhatsApp.",
      included: [
        "Categorias e organização dos produtos",
        "Fotos, descrições e informações recebidas dos itens",
        "Carrinho e encaminhamento do pedido pelo WhatsApp",
        "Jornada simples: descobrir, escolher, adicionar e pedir",
      ],
      steps: [
        "Conte o objetivo e a quantidade de produtos",
        "Escolha o formato: catálogo ou loja, conforme a operação",
        "Defina o escopo: pagamento, frete, estoque e integrações",
        "Receba a proposta com investimento e prazo para aprovar",
        "Alinhe os materiais: fotos, descrições e preços dos itens",
      ],
      note: "Quantidade de produtos, pagamento, frete, estoque e integrações são alinhados no escopo. Investimento: sob consulta.",
      cta: "Quero uma loja ou catálogo online",
      wa: "Olá! Quero uma loja virtual ou catálogo online. Podem me passar o orçamento?",
    },
    landing: {
      tag: "03 · Divulgar",
      title: "Landing page de alta conversão",
      intro: "Uma página única e rápida para promover um produto, serviço ou campanha, com a mensagem organizada para a ação.",
      included: [
        "Apresente: oferta clara e para quem ela foi pensada",
        "Explique: benefícios, detalhes e diferenciais",
        "Direcione: chamada para ação em destaque (WhatsApp ou formulário)",
      ],
      steps: [
        "Conte a oferta, o público e o principal diferencial",
        "Escolha a landing page como formato da divulgação",
        "Defina conteúdo, recursos e destino da chamada para ação",
        "Receba a proposta com investimento e prazo para aprovar",
        "Alinhe os materiais: textos, fotos e informações da oferta",
      ],
      note: "A página organiza a comunicação; os resultados também dependem da oferta, do público e da divulgação. Investimento: sob consulta.",
      cta: "Quero uma landing page",
      wa: "Olá! Quero uma landing page para divulgar minha oferta. Podem me passar o orçamento?",
    },
    hospedagem: {
      tag: "Depois da entrega",
      title: "Hospedagem anual + manutenção",
      intro: "Para sites criados pela Kōura: o site fica hospedado e cuidado pela gente, sem você se preocupar com a parte técnica.",
      included: [
        "Hospedagem anual do site criado pela Kōura",
        "Atualizações de segurança e de versão",
        "Backups regulares do site",
        "Pequenos ajustes de conteúdo conforme a necessidade",
        "Monitoramento para manter o site no ar",
      ],
      steps: [
        "Contratação combinada no atendimento, junto ou após a criação",
        "Configuração da hospedagem no lançamento do site",
        "Renovação anual simples, sem surpresa",
      ],
      note: "Domínio, hospedagem e recursos adicionais são descritos e confirmados na proposta. Você se preocupa em vender; a parte técnica fica com a Kōura.",
      cta: "Quero hospedagem + manutenção",
      wa: "Olá! Quero hospedagem anual + manutenção para o meu site criado pela Kōura.",
    },
  };

  /* Briefing estruturado dos serviços web (respostas rápidas por caixas) */
  const BRIEFING_KEY = "koura-web-briefing-v1";
  const WEB_BRIEFINGS = {
    "site-institucional": {
      title: "Monte seu site em 1 minuto",
      intro: "Marque as opções — a gente avalia o valor com o seu escopo. Sem precisar escrever nada.",
      groups: [
        { type: "radio", name: "paginas", label: "Quais páginas seu site precisa?", options: ["Essencial (Início, Sobre e Contato)", "Institucional completo (Início, Sobre, Serviços e Contato)", "Com Portfólio", "Com Blog"] },
        { type: "radio", name: "conteudo", label: "Você já tem textos e fotos?", options: ["Sim, tenho tudo pronto", "Tenho parte do material", "Não — preciso de ajuda para criar/organizar"] },
        { type: "checkbox", name: "recursos", label: "O que mais seu site precisa?", options: ["Botão de WhatsApp", "Formulário de contato", "Mapa/endereço", "Galeria de fotos", "Área do cliente (login)", "Integração com redes sociais"] },
        { type: "radio", name: "dominio", label: "Domínio e hospedagem", options: ["Já tenho domínio e hospedagem", "Preciso registrar um domínio", "Quero hospedagem anual + manutenção com a Kōura", "Ainda não sei"] },
      ],
    },
    "loja-virtual": {
      title: "Monte sua loja em 1 minuto",
      intro: "Marque as opções — o orçamento sai do seu escopo, sem você precisar escrever nada.",
      groups: [
        { type: "radio", name: "formato", label: "O que você precisa?", options: ["Catálogo para apresentar produtos", "Loja com carrinho e pedidos", "Ainda não sei — preciso de orientação"] },
        { type: "radio", name: "produtos", label: "Quantos produtos (aproximadamente)?", options: ["Até 20", "21 a 100", "Mais de 100", "Preciso de ajuda para organizar"] },
        { type: "checkbox", name: "recursos", label: "Recursos da loja", options: ["Pagamento online (Pix/cartão)", "Cálculo de frete/entrega", "Controle de estoque", "Cupom de desconto", "Área do cliente (acompanhar pedidos)"] },
        { type: "radio", name: "atualizacao", label: "Quem vai atualizar os produtos?", options: ["Eu mesmo(a)", "A Kōura, na manutenção", "Ainda não sei"] },
        { type: "radio", name: "hospedagem", label: "Domínio e hospedagem", options: ["Já tenho domínio e hospedagem", "Preciso registrar um domínio", "Quero hospedagem anual + manutenção com a Kōura", "Ainda não sei"] },
      ],
    },
    "hospedagem-manutencao-web": {
      title: "Hospede e cuide do seu site com a Kōura",
      intro: "Marque o que você precisa — confirmamos valor e condições no atendimento.",
      groups: [
        { type: "radio", name: "site", label: "Sobre o seu site", options: ["Foi criado pela Kōura", "Quero migrar para hospedagem da Kōura", "Ainda não tenho site"] },
        { type: "checkbox", name: "servicos", label: "O que você quer incluir?", options: ["Hospedagem anual", "Manutenção e atualizações", "Backups regulares", "Pequenos ajustes de conteúdo", "Monitoramento e segurança"] },
        { type: "radio", name: "renovacao", label: "Como prefere contratar?", options: ["Plano anual", "Plano mensal", "Ainda não sei"] },
      ],
    },
    "landing-page": {
      title: "Monte sua landing page em 1 minuto",
      intro: "Marque as opções — o orçamento sai do seu escopo, sem você precisar escrever nada.",
      groups: [
        { type: "radio", name: "objetivo", label: "Qual é o objetivo da página?", options: ["Divulgar um produto", "Divulgar um serviço", "Campanha ou lançamento", "Captar clientes (leads)"] },
        { type: "radio", name: "acao", label: "Qual deve ser o próximo passo do visitante?", options: ["Falar no WhatsApp", "Preencher um formulário", "Comprar/pagar online", "Outro caminho (detalhar abaixo)"] },
        { type: "checkbox", name: "elementos", label: "O que a página precisa ter?", options: ["Benefícios bem explicados", "Fotos do produto/serviço", "Depoimentos/prova social", "Vídeo incorporado", "Prazo/oferta por tempo limitado"] },
        { type: "radio", name: "material", label: "Você já tem oferta, textos e fotos?", options: ["Sim, tenho tudo", "Tenho parte", "Não — preciso de ajuda"] },
      ],
    },
  };

  function loadBriefingStore() {
    try { return JSON.parse(localStorage.getItem(BRIEFING_KEY) || "{}") || {}; } catch (e) { return {}; }
  }

  function briefingHtml(serviceId, opts) {
    const brief = WEB_BRIEFINGS[serviceId];
    if (!brief) return "";
    const withWhats = !opts || opts.withWhats !== false;
    const saved = loadBriefingStore()[serviceId] || {};
    const groups = brief.groups.map((g) => {
      const checked = (opt) => {
        const v = saved[g.name];
        return Array.isArray(v) ? v.includes(opt) : v === opt;
      };
      return '<fieldset class="brief-group"><legend>' + esc(g.label) + "</legend>" +
        g.options.map((opt) =>
          '<label class="brief-opt"><input type="' + g.type + '" name="brief-' + esc(g.name) + '" value="' + esc(opt) + '"' + (checked(opt) ? " checked" : "") + " />" + esc(opt) + "</label>"
        ).join("") +
        "</fieldset>";
    }).join("");
    return '<div class="dialog__briefing"><h4>' + esc(brief.title) + '</h4>' + (opts && opts.withIntro === false ? "" : '<p class="dialog__briefing-intro">' + esc(brief.intro) + "</p>") + '<p class="dialog__briefing-error" id="dialogBriefingError" role="alert" hidden></p>' + groups +
      '<label class="field"><span>Algo diferente do padrão? Conte pra gente (opcional)</span><textarea name="brief-extra" rows="3" placeholder="Ex.: preciso de tabela de preço por cliente, área restrita, integração com...">' + esc(saved.extra || "") + "</textarea></label>" +
      (withWhats ? '<button type="button" class="btn btn--ghost btn--sm" data-briefing-whats="' + esc(serviceId) + '">' + window.icon("whatsapp") + " Enviar respostas pelo WhatsApp</button>" : "") + "</div>";
  }

  function collectBriefing(serviceId, rootEl) {
    const brief = WEB_BRIEFINGS[serviceId];
    const root = rootEl || $("#dialogContent");
    if (!brief || !root) return null;
    const answers = {};
    brief.groups.forEach((g) => {
      const nodes = Array.from(root.querySelectorAll('input[name="brief-' + g.name + '"]:checked'));
      answers[g.name] = g.type === "checkbox" ? nodes.map((n) => n.value) : (nodes.length ? nodes[0].value : "");
    });
    const extraEl = root.querySelector('[name="brief-extra"]');
    answers.extra = extraEl ? extraEl.value.trim() : "";
    return answers;
  }

  function saveBriefing(serviceId, answers) {
    if (!serviceId || !answers) return;
    const hasAny = Object.values(answers).some((v) => (Array.isArray(v) ? v.length : String(v || "").trim()));
    const store = loadBriefingStore();
    if (hasAny) store[serviceId] = answers;
    else delete store[serviceId];
    try { localStorage.setItem(BRIEFING_KEY, JSON.stringify(store)); } catch (e) { /* ignore */ }
  }

  function briefingSummary(serviceId, answers) {
    const brief = WEB_BRIEFINGS[serviceId];
    if (!brief || !answers) return "";
    const svc = byId(serviceId);
    const lines = ["Briefing — " + (svc ? svc.name : serviceId) + ":"];
    brief.groups.forEach((g) => {
      const v = answers[g.name];
      const val = Array.isArray(v) ? v.join(", ") : String(v || "");
      lines.push("• " + g.label.replace(/ \(opcional\)$/, "") + ": " + (val || "não informado"));
    });
    if (String(answers.extra || "").trim()) lines.push("• Algo diferente do padrão: " + String(answers.extra).trim());
    return lines.join("\n");
  }

  function briefingPayloadFor(serviceId, answers) {
    const brief = WEB_BRIEFINGS[serviceId];
    if (!brief || !answers) return null;
    return {
      groups: brief.groups.map((g) => ({
        label: g.label,
        type: g.type,
        options: g.options.slice(),
        value: Array.isArray(answers[g.name]) ? answers[g.name].slice() : (answers[g.name] || ""),
      })),
      extra: String(answers.extra || "").trim(),
    };
  }

  function briefingForCart(items) {
    const store = loadBriefingStore();
    const out = {};
    (items || []).forEach((it) => {
      const a = store[it.id];
      if (a) {
        const p = briefingPayloadFor(it.id, a);
        if (p) out[it.id] = p;
      }
    });
    return Object.keys(out).length ? out : undefined;
  }

  function briefingSummaryForCart(items) {
    const store = loadBriefingStore();
    const parts = [];
    (items || []).forEach((it) => {
      const a = store[it.id];
      if (a) {
        const s = briefingSummary(it.id, a);
        if (s) parts.push(s);
      }
    });
    return parts.join("\n\n");
  }

  /* Formulário de orçamento web: salva como pedido no painel (Pedidos & CRM) */
  const WEB_BRIEFING_SERVICES = {
    institucional: "site-institucional",
    loja: "loja-virtual",
    landing: "landing-page",
    hospedagem: "hospedagem-manutencao-web",
  };

  function openWebBriefing(key, trigger) {
    const dlg = $("#webBriefingDialog");
    const serviceId = WEB_BRIEFING_SERVICES[key] || key;
    const brief = WEB_BRIEFINGS[serviceId];
    const svc = byId(serviceId);
    if (!dlg || !brief || !svc) return;
    dlg.dataset.serviceId = serviceId;
    const meta = WEB_DETAILS[key] || {};
    const setText = (sel, v) => { const el = $(sel); if (el) el.textContent = v; };
    setText("#webBriefingTag", meta.tag || "Orçamento Kōura");
    setText("#webBriefingTitle", svc.name);
    setText("#webBriefingIntro", brief.intro);
    const fields = $("#webBriefingFields");
    if (fields) fields.innerHTML = briefingHtml(serviceId, { withWhats: false, withIntro: false });
    const formView = $("#webBriefingFormView");
    const successView = $("#webBriefingSuccess");
    if (formView) formView.hidden = false;
    if (successView) successView.hidden = true;
    const statusEl = $("#webBriefingStatus");
    if (statusEl) { statusEl.hidden = true; statusEl.textContent = ""; }
    const waBtn = $("#webBriefingWa");
    if (waBtn) waBtn.hidden = true;
    const form = $("#webBriefingForm");
    if (form) {
      const nameEl = form.elements.namedItem("name");
      const waEl = form.elements.namedItem("whatsapp");
      let ident = {};
      try { ident = JSON.parse(localStorage.getItem(CHECKOUT_ID_KEY) || "{}") || {}; } catch (e) { /* ignore */ }
      if (nameEl && !nameEl.value && ident.name) nameEl.value = ident.name;
      if (waEl && !waEl.value && ident.whatsapp) waEl.value = ident.whatsapp;
      fetch("/api/customer-auth", { credentials: "same-origin" })
        .then((r) => r.json())
        .then((d) => {
          if (d && d.authenticated && d.customer) {
            if (nameEl && !nameEl.value) nameEl.value = d.customer.name || "";
            if (waEl && !waEl.value) waEl.value = d.customer.whatsapp || "";
          }
        })
        .catch(() => { /* sem sessão: segue manual */ });
    }
    if (!dlg.dataset.bound) {
      dlg.dataset.bound = "1";
      dlg.addEventListener("click", (e) => { if (e.target === dlg) closeWebBriefing(); });
    }
    if (typeof dlg.showModal === "function") {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute("open", "");
    }
    const firstInput = dlg.querySelector("input[name='name']");
    if (firstInput) firstInput.focus({ preventScroll: true });
    void trigger;
  }

  function closeWebBriefing() {
    const dlg = $("#webBriefingDialog");
    if (!dlg) return;
    if (typeof dlg.close === "function" && dlg.open) dlg.close();
    else dlg.removeAttribute("open");
  }

  function bindWebBriefingForm() {
    const form = $("#webBriefingForm");
    if (!form || form.dataset.bound) return;
    form.dataset.bound = "1";
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const dlg = $("#webBriefingDialog");
      const serviceId = dlg && dlg.dataset.serviceId;
      if (!serviceId) return;
      const nameEl = form.elements.namedItem("name");
      const waEl = form.elements.namedItem("whatsapp");
      const name = nameEl ? nameEl.value.trim() : "";
      const whatsapp = waEl ? waEl.value.trim() : "";
      const statusEl = $("#webBriefingStatus");
      const setStatus = (msg, type) => {
        if (!statusEl) return;
        statusEl.textContent = msg;
        statusEl.className = "account-alert is-" + (type || "info");
        statusEl.hidden = !msg;
      };
      if (name.length < 2) return setStatus("Informe seu nome completo para o orçamento.", "error");
      if (whatsapp.replace(/\D/g, "").length < 10) return setStatus("Informe um WhatsApp válido com DDD.", "error");
      const answers = collectBriefing(serviceId, dlg);
      saveBriefing(serviceId, answers);
      const summary = briefingSummary(serviceId, answers);
      const svc = byId(serviceId);
      const btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      setStatus("Enviando seu pedido de orçamento...", "info");
      const requestId = (window.crypto && crypto.randomUUID)
        ? crypto.randomUUID()
        : "req-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10);
      try {
        const data = await createOrder({
          name: name,
          whatsapp: whatsapp,
          email: "",
          items: [{ id: serviceId, qty: 1 }],
          source: "site",
          requestId: requestId,
          paymentPreference: "a_combinar",
          paymentMode: "store",
          deliveryMethod: "whatsapp",
          deliveryNotes: summary,
          briefing: { [serviceId]: briefingPayloadFor(serviceId, answers) },
        });
        const protocol = (data.order && data.order.protocol) || "";
        const protoEl = $("#webBriefingProtocol");
        if (protoEl) protoEl.textContent = protocol || "—";
        const waBtn = $("#webBriefingSuccessWa");
        if (waBtn) waBtn.href = waLink("Olá! Enviei o pedido de orçamento " + protocol + " pelo site (" + (svc ? svc.name : serviceId) + "). Segue o briefing:\n\n" + summary);
        const formView = $("#webBriefingFormView");
        const successView = $("#webBriefingSuccess");
        if (formView) formView.hidden = true;
        if (successView) successView.hidden = false;
      } catch (err) {
        setStatus("Não consegui registrar agora (" + (err.message || "erro de conexão") + "). Envie as respostas pelo WhatsApp — elas já ficam salvas aqui.", "error");
        const waBtn = $("#webBriefingWa");
        if (waBtn) {
          waBtn.hidden = false;
          waBtn.href = waLink("Olá! Montei o briefing do serviço " + (svc ? svc.name : serviceId) + ":\n\n" + summary + "\n\nPodem me passar o orçamento?");
        }
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  }

  function openWebDetails(key, trigger) {
    const dlg = $("#webDetailsDialog");
    const d = WEB_DETAILS[key];
    if (!dlg || !d) return;
    $("#webDetailsTag").textContent = d.tag;
    $("#webDetailsTitle").textContent = d.title;
    $("#webDetailsIntro").textContent = d.intro;
    $("#webDetailsList").innerHTML = d.included.map((i) => "<li>" + esc(i) + "</li>").join("");
    $("#webDetailsSteps").innerHTML = d.steps.map((s) => "<li>" + esc(s) + "</li>").join("");
    $("#webDetailsNote").textContent = d.note;
    const cta = $("#webDetailsCta");
    if (cta) {
      cta.href = waLink(d.wa);
      cta.textContent = d.cta;
    }
    if (!dlg.dataset.bound) {
      dlg.dataset.bound = "1";
      dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
    }
    if (typeof dlg.showModal === "function") {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute("open", "");
    }
    const closeBtn = $("[data-close-web-details]", dlg);
    if (closeBtn) closeBtn.focus({ preventScroll: true });
    void trigger;
  }

  function closeWebDetails() {
    const dlg = $("#webDetailsDialog");
    if (!dlg) return;
    if (typeof dlg.close === "function" && dlg.open) dlg.close();
    else dlg.removeAttribute("open");
  }

  document.addEventListener("click", (e) => {
    const briefingOpener = e.target.closest ? e.target.closest("[data-web-briefing]") : null;
    if (briefingOpener) {
      openWebBriefing(briefingOpener.getAttribute("data-web-briefing"), briefingOpener);
      return;
    }
    if (e.target.closest && e.target.closest("[data-close-web-briefing]")) {
      closeWebBriefing();
      return;
    }
    const opener = e.target.closest ? e.target.closest("[data-web-details]") : null;
    if (opener) {
      openWebDetails(opener.getAttribute("data-web-details"), opener);
      return;
    }
    if (e.target.closest && e.target.closest("[data-close-web-details]")) closeWebDetails();
  });

  /* ---------------- Toast ---------------- */

  function toast(message) {
    const wrap = $("#toastWrap");
    if (!wrap) return;
    const el = document.createElement("div");
    el.className = "toast";
    el.setAttribute("role", "status");
    el.innerHTML = window.icon("check") + "<span>" + esc(message) + "</span>";
    wrap.appendChild(el);
    setTimeout(() => {
      el.classList.add("is-out");
      setTimeout(() => el.remove(), 260);
    }, 3200);
  }

  /* ---------------- Contato ---------------- */

  function fillContactServices() {
    const select = $("#contactService");
    if (!select) return;
    select.innerHTML =
      '<option value="">Selecione (opcional)</option>' +
      CATEGORIES.map(
        (cat) =>
          '<optgroup label="' +
          esc(cat.name) +
          '">' +
          SERVICES.filter((s) => s.category === cat.id && isAvailable(s) && !s.book)
            .map((s) => '<option value="' + esc(s.id) + '">' + esc(s.name) + "</option>")
            .join("") +
          "</optgroup>"
      ).join("");
  }

  function setFieldError(input, errorEl, message) {
    if (!input) return;
    if (message) {
      input.setAttribute("aria-invalid", "true");
      if (errorEl) {
        errorEl.textContent = message;
        errorEl.hidden = false;
      }
    } else {
      input.removeAttribute("aria-invalid");
      if (errorEl) errorEl.hidden = true;
    }
  }

  function handleContact(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const nameInput = $("#contactName");
    const phoneInput = $("#contactPhone");
    const messageInput = $("#contactMessage");
    const name = String((form.name && form.name.value) || "").trim();
    const phone = String((form.phone && form.phone.value) || "").trim();
    const serviceId = String((form.service && form.service.value) || "").trim();
    const message = String((form.message && form.message.value) || "").trim();
    const service = serviceId ? byId(serviceId) : null;
    const phoneDigits = phone.replace(/\D/g, "");
    const confirmBox = $("#contactConfirm");

    let firstInvalid = null;
    setFieldError(nameInput, $("#contactNameError"), name ? "" : "Informe seu nome para continuar.");
    if (!name) firstInvalid = nameInput;

    const phoneInvalid = Boolean(phone) && (phoneDigits.length < 10 || phoneDigits.length > 11);
    setFieldError(phoneInput, $("#contactPhoneError"), phoneInvalid ? "Informe um telefone com DDD (10 ou 11 dígitos) ou deixe em branco." : "");
    if (phoneInvalid && !firstInvalid) firstInvalid = phoneInput;

    const messageInvalid = message.length > 1000;
    setFieldError(messageInput, $("#contactMessageError"), messageInvalid ? "Descreva brevemente o que você precisa (até 1.000 caracteres)." : "");
    if (messageInvalid && !firstInvalid) firstInvalid = messageInput;

    if (confirmBox) {
      confirmBox.hidden = true;
      confirmBox.innerHTML = "";
    }

    if (firstInvalid) {
      toast("Confira os campos destacados antes de enviar.");
      firstInvalid.focus();
      return;
    }

    const lines = ["Olá! Vim pelo site da " + (CFG.brand || "") + "."];
    lines.push("", "*Nome:* " + name);
    if (phone) lines.push("*Telefone:* " + phone);
    if (service) lines.push("*Serviço:* " + service.name);
    if (message) lines.push("", "*Mensagem:*", message);

    const url = waLink(lines.join("\n"));
    const opened = window.open(url, "_blank", "noopener");

    if (confirmBox) {
      confirmBox.innerHTML =
        "<strong>Mensagem pronta!</strong> " +
        (opened
          ? "Abrimos o WhatsApp em outra aba com seus dados preenchidos."
          : "Não conseguimos abrir a nova aba automaticamente.") +
        ' Se o WhatsApp não aparecer, <a href="' +
        esc(url) +
        '" target="_blank" rel="noopener">toque aqui para abrir</a>.';
      confirmBox.hidden = false;
      confirmBox.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    toast("Mensagem pronta no WhatsApp.");
  }

  /* ---------------- Busca / filtros ---------------- */

  function setCategory(cat) {
    state.cat = cat || "all";
    state.visibleCount = 12;
    renderPills();
    renderCatalog();
  }

  function clearFilters() {
    state.q = "";
    state.cat = PAGE_CATEGORY || "all";
    state.sort = "default";
    state.visibleCount = 12;
    const search = $("#searchInput");
    if (search) search.value = "";
    const sort = $("#sortSelect");
    if (sort) sort.value = "default";
    renderPills();
    renderCatalog();
  }

  function scrollToCatalog() {
    const target = $("#servicos");
    if (!target) {
      window.location.href = "/servicos";
      return;
    }
    const header = document.querySelector(".site-header");
    const offset = (header ? header.offsetHeight : 0) + 18;
    const top = target.getBoundingClientRect().top + window.pageYOffset - offset;
    window.scrollTo({ top: top, behavior: "smooth" });
  }

  /* ---------------- Menu mobile / header ---------------- */

  function setupMenu() {
    const toggle = $("#menuToggle");
    const nav = $("#nav");
    if (!toggle || !nav) return;

    const mobileMQ = window.matchMedia("(max-width: 1200px)");
    const setLock = (open) => {
      const shouldLock = open && mobileMQ.matches;
      document.body.classList.toggle("no-scroll", shouldLock);
    };

    const isOpen = () => nav.classList.contains("is-open");

    const setOpen = (open, restoreFocus) => {
      nav.classList.toggle("is-open", !!open);
      toggle.setAttribute("aria-expanded", String(!!open));
      toggle.setAttribute("aria-label", open ? "Fechar menu" : "Abrir menu");
      setLock(!!open);
      if (!open && restoreFocus) toggle.focus();
    };

    const sync = () => {
      // Garante estado limpo (sem popover legado)
      if (nav.hasAttribute("popover")) {
        try { nav.hidePopover(); } catch (e) {}
        nav.removeAttribute("popover");
      }
      // Em desktop o menu é sempre visível pelo CSS; em mobile respeita o estado.
      if (!mobileMQ.matches) {
        nav.classList.remove("is-open");
        toggle.setAttribute("aria-expanded", "false");
        toggle.setAttribute("aria-label", "Abrir menu");
        document.body.classList.remove("no-scroll");
      } else {
        setOpen(isOpen(), false);
      }
    };
    sync();

    toggle.addEventListener("click", () => {
      setOpen(!isOpen(), false);
    });

    nav.addEventListener("click", (e) => {
      if (e.target.closest("a")) setOpen(false, false);
    });

    document.addEventListener("click", (e) => {
      if (!mobileMQ.matches || !isOpen()) return;
      if (nav.contains(e.target) || toggle.contains(e.target)) return;
      setOpen(false, false);
    });

    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !mobileMQ.matches || !isOpen()) return;
      setOpen(false, true);
    });

    mobileMQ.addEventListener("change", sync);

    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const header = $(".site-header");
        if (header) header.classList.toggle("is-scrolled", window.scrollY > 8);
        ticking = false;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  /* ---------------- Reveal ---------------- */

  function setupReveal() {
    const items = $$("[data-reveal]");
    if (!items.length) return;

    if (!("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );

    items.forEach((el) => observer.observe(el));
  }

  /* ---------------- Eventos globais ---------------- */

  function bindEvents() {
    document.addEventListener("click", (e) => {
      const add = e.target.closest("[data-add]");
      if (add) {
        addToCart(add.getAttribute("data-add"), 1);
        return;
      }

      const quote = e.target.closest("[data-quote]");
      if (quote) {
        const s = byId(quote.getAttribute("data-quote"));
        if (s) {
          window.open(
            waLink("Olá! Gostaria de um orçamento para: " + s.name + "."),
            "_blank",
            "noopener"
          );
          toast("Orçamento aberto no WhatsApp.");
        }
        return;
      }

      const details = e.target.closest("[data-details]");
      if (details) {
        openDialog(details.getAttribute("data-details"), details);
        return;
      }

      const pill = e.target.closest("[data-pill]");
      if (pill) {
        setCategory(pill.getAttribute("data-pill"));
        return;
      }

      const inc = e.target.closest("[data-cart-inc]");
      if (inc) {
        changeQty(inc.getAttribute("data-cart-inc"), 1);
        return;
      }

      const dec = e.target.closest("[data-cart-dec]");
      if (dec) {
        changeQty(dec.getAttribute("data-cart-dec"), -1);
        return;
      }

      const remove = e.target.closest("[data-cart-remove]");
      if (remove) {
        removeFromCart(remove.getAttribute("data-cart-remove"));
        return;
      }

      const dialogAdd = e.target.closest("[data-dialog-add]");
      if (dialogAdd) {
        const qtyEl = $("#dialogQty");
        const qty = qtyEl ? Math.max(1, Math.round(Number(qtyEl.value) || 1)) : 1;
        addToCart(dialogAdd.getAttribute("data-dialog-add"), qty);
        closeDialog();
        openCart();
        return;
      }

      if (e.target.closest("[data-close-dialog]")) {
        closeDialog();
        return;
      }

      if (e.target.closest("#clearFilters")) {
        clearFilters();
        return;
      }

      const loadMore = e.target.closest("#loadMoreProducts");
      const subBtn = e.target.closest("[data-sub]");
      if (subBtn) {
        state.sub = subBtn.getAttribute("data-sub") || "all";
        state.visibleCount = 12;
        renderPills();
        renderCatalog();
        const grid = $("#serviceGrid");
        if (grid) grid.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      if (loadMore) {
        const previous = state.visibleCount;
        state.visibleCount += 12;
        renderCatalog();
        const cards = $$(".service-card", $("#serviceGrid"));
        const firstNew = cards[previous];
        if (firstNew) firstNew.setAttribute("tabindex", "-1"), firstNew.focus({ preventScroll: true });
        return;
      }
    });

    document.addEventListener("change", (e) => {
      const qtyInput = e.target.closest("[data-cart-qty]");
      if (!qtyInput) return;
      setCartQty(qtyInput.getAttribute("data-cart-qty"), qtyInput.value);
    });

    window.addEventListener("koura-open-item", (e) => {
      const detail = e.detail || {};
      if (detail.id) openDialog(detail.id, detail.trigger || null);
    });

    const search = $("#searchInput");
    if (search) {
      search.addEventListener("input", () => {
        state.q = search.value;
        state.visibleCount = 12;
        renderCatalog();
      });
    }

    const sort = $("#sortSelect");
    if (sort) {
      sort.addEventListener("change", () => {
        state.sort = sort.value;
        state.visibleCount = 12;
        renderCatalog();
      });
    }

    const cartButton = $("#cartButton");
    if (cartButton) cartButton.addEventListener("click", openCart);

    const closeBtn = $("#closeCart");
    if (closeBtn) closeBtn.addEventListener("click", closeCart);

    const overlay = $("#overlay");
    if (overlay) overlay.addEventListener("click", closeCart);

    const goCatalog = $("#cartGoCatalog");
    if (goCatalog) {
      goCatalog.addEventListener("click", () => {
        closeCart();
        scrollToCatalog();
      });
    }

    const checkoutBtn = $("#checkoutBtn");
    if (checkoutBtn) checkoutBtn.addEventListener("click", () => checkout(false));
    const checkoutPayBtn = $("#checkoutPayBtn");
    if (checkoutPayBtn) checkoutPayBtn.addEventListener("click", () => checkout(true));
    const checkoutPaymentMode = $("#checkoutPaymentMode");
    if (checkoutPaymentMode) checkoutPaymentMode.addEventListener("change", () => {
      saveCheckoutIdentity(getCheckoutIdentity());
      updatePaymentModeUI();
    });
    const checkoutPixCopy = $("#checkoutPixCopy");
    if (checkoutPixCopy) checkoutPixCopy.addEventListener("click", async () => {
      const codeEl = $("#checkoutPixCode");
      const code = codeEl ? codeEl.value : "";
      if (!code) return;
      try {
        await navigator.clipboard.writeText(code);
        checkoutPixCopy.textContent = "Copiado!";
        setTimeout(() => { checkoutPixCopy.textContent = "Copiar código Pix"; }, 1600);
      } catch {
        if (codeEl) { codeEl.focus(); codeEl.select(); }
      }
    });

    const clearCartBtn = $("#clearCart");
    if (clearCartBtn) {
      clearCartBtn.addEventListener("click", () => {
        if (!state.cart.length) return;
        state.cart = [];
        saveCart();
        renderCart();
        toast("Carrinho esvaziado.");
      });
    }

    const dialog = $("#serviceDialog");
    if (dialog) {
      dialog.addEventListener("click", (e) => {
        if (e.target === dialog) closeDialog();
      });
      dialog.addEventListener("close", () => {
        const content = $("#dialogContent");
        if (content) content.innerHTML = "";
      });
    }

    const form = $("#contactForm");
    if (form) form.addEventListener("submit", handleContact);
    [["contactName", "contactNameError"], ["contactPhone", "contactPhoneError"], ["contactMessage", "contactMessageError"]].forEach(
      (pair) => {
        const input = $("#" + pair[0]);
        if (!input) return;
        input.addEventListener("input", () => setFieldError(input, $("#" + pair[1]), ""));
      }
    );

    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      const drawer = $("#cartDrawer");
      if (drawer && drawer.classList.contains("is-open")) closeCart();
    });

    window.addEventListener("storage", (e) => {
      if (e.key !== CART_KEY) return;
      state.cart = loadCart();
      renderCart();
    });
  }

  /* ---------------- Efeitos visuais ---------------- */

  function setupParallax() {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia || !window.matchMedia("(pointer: fine)").matches) return;

    const hero = $(".hero__media");
    const panel = $(".hero__panel");
    if (hero && panel) {
      hero.addEventListener("pointermove", (e) => {
        const r = hero.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        panel.style.setProperty("--ry", (x * 4).toFixed(2) + "deg");
        panel.style.setProperty("--rx", (-y * 3).toFixed(2) + "deg");
      });
      hero.addEventListener("pointerleave", () => {
        panel.style.setProperty("--ry", "0deg");
        panel.style.setProperty("--rx", "0deg");
      });
    }

    const grid = $("#serviceGrid");
    if (grid) {
      let current = null;
      grid.addEventListener("pointermove", (e) => {
        const card = e.target.closest(".service-card");
        if (!card) return;
        const art = $(".service-card__art", card);
        if (!art) return;
        const r = art.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        art.style.setProperty("--px", (x * -8).toFixed(1) + "px");
        art.style.setProperty("--py", (y * -8).toFixed(1) + "px");
        current = art;
      });
      grid.addEventListener("pointerleave", () => {
        if (current) {
          current.style.setProperty("--px", "0px");
          current.style.setProperty("--py", "0px");
        }
        current = null;
      });
    }
  }

  /* ---------------- Expandir e direcionar (grades) ---------------- */

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function expandCard(card, onDone) {
    if (prefersReducedMotion()) {
      onDone();
      return;
    }

    const rect = card.getBoundingClientRect();
    const clone = card.cloneNode(true);
    clone.classList.add("card-expand-clone");
    clone.removeAttribute("href");
    clone.removeAttribute("data-service");
    $$("[id]", clone).forEach((el) => el.removeAttribute("id"));
    $$("a, button", clone).forEach((el) => {
      el.setAttribute("tabindex", "-1");
      el.setAttribute("aria-hidden", "true");
    });
    clone.style.left = rect.left + "px";
    clone.style.top = rect.top + "px";
    clone.style.width = rect.width + "px";
    clone.style.height = rect.height + "px";
    clone.style.borderRadius = getComputedStyle(card).borderRadius;

    const backdrop = document.createElement("div");
    backdrop.className = "card-expand-backdrop";
    backdrop.setAttribute("aria-hidden", "true");

    document.body.appendChild(backdrop);
    document.body.appendChild(clone);
    document.body.classList.add("is-expanding");

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clone.remove();
      backdrop.remove();
      document.body.classList.remove("is-expanding");
      onDone();
    };

    // Força o navegador a registrar a posição inicial antes da transição.
    void clone.offsetWidth;

    requestAnimationFrame(() => {
      backdrop.classList.add("is-visible");
      clone.classList.add("is-expanded");
      clone.style.left = "0px";
      clone.style.top = "0px";
      clone.style.width = "100vw";
      clone.style.height = "100vh";
      clone.style.borderRadius = "0";
    });

    clone.addEventListener("transitionend", (e) => {
      if (e.target !== clone || e.propertyName !== "width") return;
      clone.classList.add("is-fading");
      setTimeout(finish, 180);
    });

    // Rede de segurança caso o navegador não dispare transitionend.
    setTimeout(finish, 900);
  }

  function setupCardExpand() {
    document.addEventListener("click", (e) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (document.body.classList.contains("is-expanding")) return;

      // Botões, campos e links comuns continuam com o comportamento normal.
      if (e.target.closest("button, input, select, textarea, label")) return;
      const link = e.target.closest("a[href]");
      if (link && !link.classList.contains("cat-card")) return;

      const serviceCard = e.target.closest(".service-card");
      if (serviceCard) {
        const id = serviceCard.getAttribute("data-service");
        if (!id) return;
        e.preventDefault();
        expandCard(serviceCard, () =>
          openDialog(id, serviceCard.querySelector(".details-btn"))
        );
        return;
      }

      const catCard = e.target.closest("a.cat-card");
      if (catCard) {
        const href = catCard.getAttribute("href");
        if (!href || href === "#") return;
        e.preventDefault();
        expandCard(catCard, () => {
          window.location.href = href;
        });
      }
    });
  }

  function handleRefazerParam() {
    try {
      const params = new URLSearchParams(window.location.search);
      const refazer = params.get("refazer") === "1";
      const abrirCarrinho = params.get("cart") === "1";
      if (refazer || abrirCarrinho) {
        prefillCheckoutIdentity(false);
        openCart();
        toast(refazer ? "Itens do pedido anterior foram adicionados ao carrinho." : "Carrinho aberto para finalizar seu pedido.");
        params.delete("refazer");
        params.delete("cart");
        const url = window.location.pathname + (params.toString() ? "?" + params.toString() : "") + window.location.hash;
        window.history.replaceState({}, "", url);
      }
    } catch (e) { /* ignore */ }
  }

  function applySiteSettings(settings) {
    if (!settings || typeof settings !== "object") return;
    // merge safe fields into CFG so waLink/footer/messages use them
    const keys = ["brand","siteUrl","whatsapp","whatsappDisplay","email","address","hours","instagram","pixKey","footerNote","defaultMessage",
      "newsPubEyebrow","newsPubTitle","newsPubDescription","newsFeedEyebrow","newsFeedTitle","newsFeedDescription","newsCatalogLabel",
      "newsGroupPromoTitle","newsGroupPromoDesc","newsGroupNewsTitle","newsGroupNewsDesc","newsGroupAdTitle","newsGroupAdDesc"];
    keys.forEach((k) => { if (typeof settings[k] === "string") CFG[k] = settings[k]; });
    if (typeof settings.newsShowFallback === "boolean") CFG.newsShowFallback = settings.newsShowFallback;
    window.SITE_CONFIG = CFG;

    // livraria visibility
    const enabled = Boolean(settings.livrariaEnabled === true);
    const category = CATEGORIES.find((cat) => cat.id === "livros");
    if (category) category.hidden = !enabled;
    $$("[data-livraria-link]").forEach((el) => { el.hidden = !enabled; });
    const home = document.getElementById("livraria-home");
    if (home) home.hidden = !enabled;

    // rebind texts/contacts
    $$('[data-bind="phone"]').forEach((el) => {
      el.textContent = CFG.whatsappDisplay || "";
      if (el.tagName === "A") {
        el.href = waLink(CFG.defaultMessage);
        el.target = "_blank";
        el.rel = "noopener";
      }
    });
    const mail = (CFG.email || "").trim();
    $$('[data-bind="email"]').forEach((el) => {
      if (!mail) { el.hidden = true; return; }
      el.hidden = false;
      el.textContent = mail;
      if (el.tagName === "A") el.href = "mailto:" + mail;
    });
    $$('[data-bind="address"]').forEach((el) => { if (CFG.address) el.textContent = CFG.address; });
    $$('[data-bind="hours"]').forEach((el) => { if (CFG.hours) el.textContent = CFG.hours; });
    const ig = $("#footerInstagram");
    if (ig && CFG.instagram) { ig.href = CFG.instagram; ig.hidden = false; }
    // footer note (text node or element)
    $$("[data-bind=\"footerNote\"]").forEach((el) => { if (CFG.footerNote) el.textContent = CFG.footerNote; });
    // any generic data-bind
    $$("[data-bind]").forEach((el) => {
      const k = el.getAttribute("data-bind");
      if (["phone","email","address","hours","footerNote","mapsLink"].includes(k)) return;
      if (typeof CFG[k] === "string" && CFG[k]) el.textContent = CFG[k];
    });
    // links de mapa acompanham o endereço salvo no painel
    $$('[data-bind="mapsLink"]').forEach((el) => {
      if (el.tagName === "A") el.setAttribute("href", mapsLinkFor(CFG.address));
    });
    // refresh wa links that use default (no custom data-wa-message) - keep custom ones
    $$(".js-wa").forEach((a) => {
      const msg = a.getAttribute("data-wa-message");
      a.href = waLink(msg || CFG.defaultMessage);
      a.target = "_blank";
      a.rel = "noopener";
      a.setAttribute("aria-label", (a.getAttribute("aria-label") || "Falar no WhatsApp") );
    });
    // Avisa módulos que renderizam conteúdo dinâmico (novidades.js) para reusar os novos textos.
    window.dispatchEvent(new CustomEvent("koura:settings", { detail: CFG }));
    // meta/structured brand is static at build; dynamic text is enough
  }

  async function loadStoreSettings() {
    // aplica defaults locais primeiro (garante bind mesmo offline)
    try { applySiteSettings({ ...CFG }); } catch (e) { /* ignore */ }
    try {
      const res = await fetch("/api/settings", { cache: "no-store", credentials: "same-origin" });
      if (!res.ok) return;
      const data = await res.json();
      applySiteSettings({ ...(data.settings || {}), });
    } catch (e) {
      /* mantém defaults locais */
    }
  }

  async function loadCatalogOverrides() {
    try {
      const res = await fetch("/api/catalog", {
        headers: { Accept: "application/json" },
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) return;
      const data = await res.json();
      const overrides = Array.isArray(data.items) ? data.items : [];
      const disabled = Array.isArray(data.disabled) ? data.disabled : [];
      if (!overrides.length && !disabled.length) return;
      const map = new Map(SERVICES.map((s) => [s.id, s]));
      overrides.forEach((o) => {
        const cat = CATEGORIES.find((c) => c.id === o.category);
        const entry = {
          ...o,
          active: o.active !== false,
          image: o.image || (cat ? cat.image : ""),
        };
        if (map.has(o.id)) map.set(o.id, { ...map.get(o.id), ...entry, base: true });
        else map.set(o.id, { ...entry, base: false });
      });
      // Itens da base estática que o admin pausou/ocultou/arquivou continuam
      // existindo em window.SERVICES; aqui eles recebem o status real do Redis.
      disabled.forEach((id) => {
        if (map.has(id)) map.set(id, { ...map.get(id), active: false });
      });
      const merged = Array.from(map.values());
      SERVICES.length = 0;
      SERVICES.push(...merged);
      state.cart = loadCart();
      window.dispatchEvent(new CustomEvent("koura-catalog-ready"));
    } catch (e) {
      /* mantém o catálogo estático */
    }
  }

  function initAboutGallery() {
    const dialog = $("#aboutGalleryDialog");
    const items = $$(".about__gallery-item");
    if (!dialog || !items.length) return;
    const images = items.map((btn) => {
      const img = btn.querySelector("img");
      return { src: img?.currentSrc || img?.getAttribute("src") || "", alt: img?.getAttribute("alt") || "Imagem" };
    }).filter((im) => im.src);
    if (!images.length) return;
    let index = 0;
    const img = $("#aboutGalleryImg");
    const count = $("#aboutGalleryCount");
    const caption = $("#aboutGalleryCaption");
    const thumbs = $("#aboutGalleryThumbs");
    const prev = $("#aboutGalleryPrev");
    const next = $("#aboutGalleryNext");
    const title = $("#aboutGalleryTitle");
    function render() {
      const item = images[index];
      if (!item) return;
      if (img) { img.src = item.src; img.alt = item.alt || ""; }
      if (count) count.textContent = (index + 1) + " de " + images.length;
      if (caption) caption.textContent = item.alt || "";
      if (title) title.textContent = item.alt || "Imagem";
      if (thumbs) {
        thumbs.innerHTML = images.map((im, i) =>
          '<button type="button" class="news-gallery__thumb' + (i === index ? " is-active" : "") + '" data-about-thumb="' + i + '" aria-label="Imagem ' + (i + 1) + '"><img src="' + esc(im.src) + '" alt="" loading="lazy" /></button>'
        ).join("");
      }
      const multi = images.length > 1;
      [prev, next].forEach((b) => { if (b) b.hidden = !multi; });
    }
    function openAt(i) {
      index = (i + images.length) % images.length;
      render();
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    }
    function step(delta) { index = (index + delta + images.length) % images.length; render(); }
    items.forEach((btn, i) => btn.addEventListener("click", (e) => { e.preventDefault(); openAt(i); }));
    $("#aboutGalleryClose")?.addEventListener("click", () => dialog.close());
    prev?.addEventListener("click", () => step(-1));
    next?.addEventListener("click", () => step(1));
    thumbs?.addEventListener("click", (e) => {
      const b = e.target.closest("[data-about-thumb]");
      if (!b) return;
      index = Number(b.dataset.aboutThumb) || 0;
      render();
    });
    dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener("keydown", (e) => {
      if (!dialog.open) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
      if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
    });
  }

  async function init() {
    // Ícones e menu são estáticos: hidratam antes das chamadas de API para que
    // hambúrguer, botão flutuante e gaveta funcionem mesmo em rede lenta.
    hydrateIcons();
    setupMenu();
    await loadStoreSettings();
    await loadCatalogOverrides();
    applyQueryState();
    applyConfig();
    renderCategories();
    renderPills();
    renderCatalog();
    renderFeaturedServices();
    setupCartDrawerLayout();
    ensurePaymentInfo();
    renderCart();
    fillContactServices();
    bindEvents();
    bindWebBriefingForm();
    setupReveal();
    setupParallax();
    setupCardExpand();
    initAboutGallery();
    prefillCheckoutIdentity(false);
    loadCustomerSession();
    loadMercadoPagoAvailability();
    handleRefazerParam();
  }


  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

})();
