/* Livraria Kōura — catálogo de livros físicos */
(function () {
  "use strict";

  const RAW = window.LIVRARIA_BOOKS || [];
  const CATEGORIES = window.LIVRARIA_CATEGORIES || [];
  let BOOKS = [];
  const grid = document.getElementById("bookGrid");
  const chips = document.getElementById("bookCategories");
  const countEl = document.getElementById("bookCount");
  const emptyEl = document.getElementById("bookEmpty");
  const search = document.getElementById("bookSearch");
  const sort = document.getElementById("bookSort");
  const more = document.getElementById("bookMore");
  if (!grid) return;

  const state = { category: "all", query: "", sort: "featured", limit: 36 };
  let hiddenCategories = new Set();
  let featuredCategories = [];

  function refreshBooks() {
    const live = new Map((window.SERVICES || []).map((item) => [item.id, item]));
    BOOKS = RAW.map((book) => {
      const current = live.get(book.id);
      if (!current) return book;
      return {
        ...book,
        price: current.price,
        active: current.active,
        hidden: current.hidden,
        stock: current.stock == null ? book.stock : current.stock,
        stockMode: current.stockMode || book.stockMode,
        leadTime: current.leadTime || book.leadTime,
        pickup: current.pickup == null ? book.pickup : current.pickup,
        image: current.image || book.image,
        images: Array.isArray(current.images) && current.images.length ? current.images : (book.images || []),
        imageFallback: book.imageFallback || book.capa || book.image,
        featured: current.featured == null ? book.featured : current.featured
      };
    }).filter((book) => book && book.active !== false && book.hidden !== true)
      .filter((book) => !hiddenCategories.has(book.bookCategory));
  }
  refreshBooks();

  const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[char]));
  }

  function normalize(value) {
    return String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  function waLink(book) {
    const text = encodeURIComponent(`Olá! Tenho interesse no livro físico “${book.name}” (${book.author}). Ele está disponível?`);
    return `https://wa.me/5511995425863?text=${text}`;
  }

  function priceLabel(book) {
    if (book.price == null) return "Sob consulta";
    return money.format(Number(book.price));
  }

  function stockLabel(book) {
    if (book.stockMode === "on_demand") return "Sob encomenda";
    if (Number(book.stock) > 0) return `${book.stock} em estoque`;
    if (book.price == null) return "Disponibilidade a confirmar";
    return "Esgotado";
  }

  function categoryName(id) {
    const found = CATEGORIES.find((category) => category.id === id);
    return found ? found.name : "Livros";
  }

  function filtered() {
    const query = normalize(state.query).trim();
    let list = BOOKS.slice();
    if (state.category !== "all") list = list.filter((book) => book.bookCategory === state.category);
    if (query) {
      list = list.filter((book) => normalize([
        book.name, book.author, categoryName(book.bookCategory), book.desc, book.publisher, book.year
      ].join(" ")).includes(query));
    }
    const priceOf = (book) => (book.price == null ? Infinity : Number(book.price));
    if (state.sort === "name") list.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    else if (state.sort === "author") list.sort((a, b) => a.author.localeCompare(b.author, "pt-BR") || a.name.localeCompare(b.name, "pt-BR"));
    else if (state.sort === "price-asc") list.sort((a, b) => priceOf(a) - priceOf(b) || a.name.localeCompare(b.name, "pt-BR"));
    else if (state.sort === "price-desc") list.sort((a, b) => {
      const pa = a.price == null ? -Infinity : Number(a.price);
      const pb = b.price == null ? -Infinity : Number(b.price);
      return pb - pa || a.name.localeCompare(b.name, "pt-BR");
    });
    else list.sort((a, b) => Number(b.featured === true) - Number(a.featured === true) || a.name.localeCompare(b.name, "pt-BR"));
    return list;
  }

  function card(book) {
    const canBuy = book.active !== false && (book.price == null || book.stockMode === "on_demand" || Number(book.stock) > 0);
    const action = canBuy
      ? `<button class="btn btn--primary btn--sm book-card__add" type="button" data-add="${esc(book.id)}">${book.price == null ? "Orçamento" : "Adicionar"}</button>`
      : `<a class="btn btn--ghost btn--sm" href="${waLink(book)}" target="_blank" rel="noopener">Consultar</a>`;
    const condition = book.condition === "novo" ? "Novo" : book.condition === "usado" ? "Usado" : "Condição a confirmar";
    const photos = (Array.isArray(book.images) ? book.images : []).filter(Boolean);
    const detailsBtn = `<button class="btn btn--ghost btn--sm" type="button" data-book-details="${esc(book.id)}">Detalhes</button>`;
    return `
      <article class="book-card">
        <div class="book-card__cover">
          <img src="${esc(book.image)}" data-fallback="${esc(book.imageFallback || book.image)}" alt="Capa de ${esc(book.name)}" width="700" height="1000" loading="eager" decoding="async" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src=this.dataset.fallback;" />
          <span class="book-card__cat">${esc(categoryName(book.bookCategory))}</span>
          <span class="book-card__condition">${esc(condition)}</span>
          ${photos.length > 1 ? `<span class="book-card__photos">${photos.length} fotos</span>` : ""}
        </div>
        <div class="book-card__body">
          <h3>${esc(book.name)}</h3>
          <p class="book-card__author">${esc(book.author)}</p>
          <p class="book-card__meta">${book.pages ? `${book.pages} páginas` : "Páginas não informadas"}${book.publisher ? ` · ${esc(book.publisher)}` : ""}</p>
          <p class="book-card__meta book-card__logistics">${book.stockMode === "on_demand" ? `Sob encomenda · ${esc(book.leadTime || "3 a 7 dias úteis após confirmação do pagamento")}` : "Retirada na loja ou entrega a combinar."}</p>
          <div class="book-card__foot">
            <div>
              <strong>${priceLabel(book)}</strong>
              <small>${stockLabel(book)}</small>
            </div>
            <div class="book-card__actions">
              ${detailsBtn}
              ${action}
            </div>
          </div>
        </div>
      </article>`;
  }

  function renderChips() {
    if (!chips) return;
    const total = BOOKS.length;
    const rank = (id) => {
      const index = featuredCategories.indexOf(id);
      return index === -1 ? featuredCategories.length : index;
    };
    const buttons = [{ id: "all", name: "Todos", count: total, featured: false }].concat(
      CATEGORIES
        .filter((category) => !hiddenCategories.has(category.id))
        .map((category) => ({
          id: category.id,
          name: category.name,
          count: BOOKS.filter((book) => book.bookCategory === category.id).length,
          featured: featuredCategories.includes(category.id)
        }))
        .filter((category) => category.count > 0)
        .sort((a, b) => rank(a.id) - rank(b.id) || a.name.localeCompare(b.name, "pt-BR"))
    );
    chips.innerHTML = buttons.map((category) => `
      <button type="button" class="book-chip${state.category === category.id ? " is-active" : ""}${category.featured ? " is-featured" : ""}" data-book-category="${esc(category.id)}" aria-pressed="${state.category === category.id}">
        ${category.featured ? '<span class="book-chip__star" aria-hidden="true">★</span> ' : ""}${esc(category.name)} <span>${category.count}</span>
      </button>`).join("");
  }

  function render() {
    refreshBooks();
    const list = filtered();
    const visible = list.slice(0, state.limit);
    grid.innerHTML = visible.map(card).join("");
    if (countEl) countEl.textContent = `${list.length} ${list.length === 1 ? "livro" : "livros"}`;
    if (emptyEl) emptyEl.hidden = list.length > 0;
    if (more) more.hidden = list.length <= state.limit;
    renderChips();
  }

  if (chips) chips.addEventListener("click", (event) => {
    const button = event.target.closest("[data-book-category]");
    if (!button) return;
    state.category = button.getAttribute("data-book-category") || "all";
    state.limit = 36;
    render();
  });

  grid.addEventListener("click", (event) => {
    const button = event.target.closest("[data-book-details]");
    if (!button) return;
    const id = button.getAttribute("data-book-details");
    if (!id) return;
    window.dispatchEvent(new CustomEvent("koura-open-item", { detail: { id, trigger: button } }));
  });

  if (search) search.addEventListener("input", () => {
    state.query = search.value;
    state.limit = 36;
    render();
  });

  if (sort) sort.addEventListener("change", () => {
    state.sort = sort.value;
    state.limit = 36;
    render();
  });

  if (more) more.addEventListener("click", () => {
    state.limit += 36;
    render();
  });

  let active = false;

  async function boot() {
    let enabled = false;
    try {
      const res = await fetch("/api/settings", { cache: "no-store", credentials: "same-origin" });
      if (res.ok) {
        const data = await res.json();
        const settings = data.settings || {};
        enabled = Boolean(settings.livrariaEnabled === true);
        hiddenCategories = new Set(
          Array.isArray(settings.livrariaHiddenCategories) ? settings.livrariaHiddenCategories : []
        );
        featuredCategories = Array.isArray(settings.livrariaFeaturedCategories)
          ? settings.livrariaFeaturedCategories
          : [];
        if (hiddenCategories.has(state.category)) state.category = "all";
      }
    } catch (e) {
      enabled = false;
    }
    if (!enabled) {
      const hero = document.getElementById("libraryHero");
      if (hero) hero.hidden = true;
      const how = document.getElementById("libraryHow");
      if (how) how.hidden = true;
      const closed = document.getElementById("libraryClosed");
      if (closed) closed.hidden = false;
      return;
    }
    active = true;
    const closed = document.getElementById("libraryClosed");
    if (closed) closed.hidden = true;
    const hero = document.getElementById("libraryHero");
    if (hero) hero.hidden = false;
    const how = document.getElementById("libraryHow");
    if (how) how.hidden = false;
    const section = document.getElementById("livraria");
    if (section) section.hidden = false;
    render();
    setTimeout(render, 1200);
  }

  window.addEventListener("koura-catalog-ready", () => {
    if (active) render();
  });
  boot();
})();
