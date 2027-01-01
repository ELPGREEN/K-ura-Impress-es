/* novidades.js — banner e cards públicos de /novidades */
(function () {
  "use strict";

  const $ = (s, ctx = document) => ctx.querySelector(s);
  const CFG = window.SITE_CONFIG || {};
  const WA = String(CFG.whatsapp || "5511995425863").replace(/\D/g, "");
  const WA_DISPLAY = CFG.whatsappDisplay || "+55 11 99542-5863";
  const HOURS = "Seg a sex, 8:30 às 18h · Sáb, 9h às 13h";

  const TYPE = {
    promo: { label: "Promoção", title: "Promoções", desc: "Condições especiais por tempo limitado.", fallback: "assets/img/services/laser-a3.webp" },
    news: { label: "Novidade", title: "Novidades", desc: "Novos serviços, melhorias e avisos da Kōura.", fallback: "assets/img/services/site-institucional.webp" },
    ad: { label: "Propaganda", title: "Destaques", desc: "Dicas e serviços em destaque.", fallback: "assets/img/services/loja-virtual.webp" },
  };

  const FALLBACK = {
    banner: {
      badge: "Novidade",
      title: "Novidades, promoções e avisos da Kōura",
      subtitle: "Condições especiais, novos serviços e recados importantes — tudo em um só lugar, com atendimento humano pelo WhatsApp: seg a sex, 8:30 às 18h; sáb, 9h às 13h.",
      image: "assets/img/hero-2027/novidades-1920.webp",
      ctaType: "whatsapp",
      ctaLabel: "Falar no WhatsApp",
      ctaUrl: "Olá! Vim pelas novidades da Kōura e quero saber mais.",
    },
    items: [
      {
        id: "fallback-impressao",
        type: "promo",
        title: "Impressão a laser tamanho A3",
        description: "Impressão A3 em preto e branco ou colorida, com envio de arquivo pelo WhatsApp.",
        image: "assets/img/services/laser-a3.webp",
        badge: "Carro-Chefe",
        meta: "Carros-chefe",
        ctaType: "whatsapp",
        ctaLabel: "Falar no WhatsApp",
        ctaUrl: "Olá! Quero um orçamento de impressão com a Kōura Impressões.",
      },
      {
        id: "fallback-site",
        type: "news",
        title: "Criação de site institucional",
        description: "Site profissional responsivo para empresas, com páginas essenciais e botão de WhatsApp.",
        image: "assets/img/services/site-institucional.webp",
        badge: "Carro-Chefe",
        meta: "Carros-chefe",
        ctaType: "link",
        ctaLabel: "Ver serviço",
        ctaUrl: "/servicos-digitais",
      },
      {
        id: "fallback-loja",
        type: "ad",
        title: "Criação de loja virtual e catálogo online",
        description: "Loja virtual ou catálogo online com carrinho e pedidos pelo WhatsApp.",
        image: "assets/img/services/loja-virtual.webp",
        badge: "Carro-Chefe",
        meta: "Carros-chefe",
        ctaType: "link",
        ctaLabel: "Ver catálogo",
        ctaUrl: "/servicos-digitais",
      },
    ],
  };

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function icon(name) {
    return typeof window.icon === "function" ? window.icon(name) : "";
  }

  // Lê a configuração no momento do render (app.js pode atualizá-la depois do load).
  function cfg(key, fallback) {
    const c = window.SITE_CONFIG || {};
    const v = c[key];
    return (typeof v === "string" && v.trim()) ? v.trim() : fallback;
  }

  const GROUP_KEYS = { promo: "Promo", news: "News", ad: "Ad" };
  function groupMeta(type) {
    const base = TYPE[type] || TYPE.news;
    const k = GROUP_KEYS[type] || "News";
    return {
      label: base.label,
      fallback: base.fallback,
      title: cfg("newsGroup" + k + "Title", base.title),
      desc: cfg("newsGroup" + k + "Desc", base.desc),
    };
  }

  function showFallbackItems() {
    const c = window.SITE_CONFIG || {};
    return c.newsShowFallback !== false;
  }

  function wa(message) {
    const text = String(message || "Olá! Vim pelas novidades da Kōura e quero saber mais.").trim();
    return "https://wa.me/" + WA + "?text=" + encodeURIComponent(text);
  }

  function ctaFor(opts) {
    const type = opts.ctaType || "none";
    const label = String(opts.ctaLabel || "").trim();
    const url = String(opts.ctaUrl || "").trim();
    if (type === "whatsapp") {
      return {
        href: wa(url || "Olá! Vim pelas novidades da Kōura e quero saber mais."),
        label: label || "Falar no WhatsApp",
        cls: "btn--whatsapp",
        icon: "whatsapp",
        external: true,
      };
    }
    if (type === "link" && url) {
      return {
        href: url,
        label: label || "Saiba mais",
        cls: "btn--ghost",
        icon: "",
        external: /^https?:\/\//i.test(url),
      };
    }
    return null;
  }

  const REPEATED_NEWS_IMAGE = "assets/img/services/loja-virtual-koura.webp";
  const NEWS_IMAGE_BY_TITLE = [
    ["cardapio digital", "assets/img/novidades/Koura-loja-virtual-catalogo.webp"],
    ["artes para redes sociais", "assets/img/campaign/koura-social-square.webp"],
    ["pacote mensal", "assets/img/novidades/Koura-digital-projeto-planejamento.webp"],
    ["atualizacao de cardapio", "assets/img/services/folders-cardapios.webp"],
    ["identidade visual", "assets/img/banners/Koura-branding-card-900.webp"],
  ];

  function imageFor(item) {
    const fallback = (TYPE[item.type] || TYPE.news).fallback;
    const source = String(item.image || "").trim();
    const title = String(item.title || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    if (!source || source.replace(/^\.\//, "").endsWith(REPEATED_NEWS_IMAGE)) {
      const matched = NEWS_IMAGE_BY_TITLE.find(([needle]) => title.includes(needle));
      if (matched) return matched[1];
    }
    return source || fallback;
  }

  function imageTag(src, alt, cls, fallback) {
    const fb = esc(fallback || "assets/img/hero-2027/novidades-1920.webp");
    return '<img class="' + cls + '" src="' + esc(src) + '" alt="' + esc(alt) + '" width="800" height="500" loading="lazy" decoding="async" data-fb="' + fb + '" onerror="if(this.dataset.fb){this.onerror=null;this.src=this.dataset.fb;}" />';
  }

  function renderBanner(banner) {
    const section = $("#newsBanner");
    if (!section) return;
    const b = banner && (banner.title || banner.image) ? banner : FALLBACK.banner;
    const img = $("#newsBannerImage");
    if (img) {
      const src = String(b.image || "").trim() || "assets/img/hero-2027/novidades-1920.webp";
      img.src = src;
      img.onerror = () => { img.onerror = null; img.src = "assets/img/hero-2027/novidades-1920.webp"; };
    }
    const badge = $("#newsBannerBadge");
    if (badge) badge.innerHTML = icon("spark") + " " + esc(b.badge || "Novidades Kōura");
    const title = $("#newsBannerTitle");
    if (title) title.textContent = b.title || FALLBACK.banner.title;
    const subtitle = $("#newsBannerSubtitle");
    if (subtitle) subtitle.textContent = b.subtitle || FALLBACK.banner.subtitle;

    const actions = $("#newsBannerActions");
    if (actions) {
      const cta = ctaFor(b);
      const parts = [];
      if (cta) {
        parts.push('<a class="btn btn--primary" href="' + esc(cta.href) + '"' + (cta.external ? ' target="_blank" rel="noopener"' : "") + ">" + icon(cta.icon || "send") + " " + esc(cta.label) + "</a>");
      }
      parts.push('<a class="btn btn--ghost btn--ghost-light" href="/servicos">Ver serviços</a>');
      actions.innerHTML = parts.join("");
    }
    const hours = $(".news-hero__hours");
    if (hours) hours.innerHTML = icon("clock") + " Atendimento " + esc(cfg("hours", HOURS)) + " · WhatsApp " + esc(WA_DISPLAY);
  }

  function cardHtml(item) {
    const t = TYPE[item.type] || TYPE.news;
    const cta = ctaFor(item);
    const badge = String(item.badge || "").trim();
    const validUntil = String(item.validUntil || "").trim();
    const valid = /^\d{4}-\d{2}-\d{2}$/.test(validUntil)
      ? "Válido até " + validUntil.split("-").reverse().join("/")
      : "";
    const src = imageFor(item);
    const price = Number(item.price);
    const oldPrice = Number(item.oldPrice);
    const hasPrice = Number.isFinite(price) && price > 0;
    const hasOld = Number.isFinite(oldPrice) && oldPrice > price;
    const fmtBRL = (v) => "R$ " + v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const discount = hasPrice && hasOld ? Math.round((1 - price / oldPrice) * 100) : 0;
    const kit = Array.isArray(item.kitItems) ? item.kitItems.map((v) => String(v || "").trim()).filter(Boolean).slice(0, 8) : [];
    const priceHtml = hasPrice
      ? '<div class="news-price">' +
          (hasOld ? '<span class="news-price__old">' + esc(fmtBRL(oldPrice)) + "</span>" : "") +
          '<span class="news-price__now">' + esc(fmtBRL(price)) + "</span>" +
          (discount > 0 ? '<span class="news-price__off">-' + discount + "%</span>" : "") +
        "</div>"
      : "";
    const kitHtml = kit.length
      ? '<ul class="news-kit">' + kit.map((k) => "<li>" + icon("check") + "<span>" + esc(k) + "</span></li>").join("") + "</ul>"
      : "";
    return (
      '<article class="news-card news-card--' + esc(item.type || "news") + '">' +
        '<div class="news-card__media">' +
          imageTag(src, item.title || "", "news-card__img", t.fallback) +
          '<span class="news-badge news-badge--' + esc(item.type || "news") + '">' + esc(badge || t.label) + "</span>" +
        "</div>" +
        '<div class="news-card__body">' +
          '<div class="news-card__meta">' +
            '<span class="news-type">' + esc(item.meta || t.label) + "</span>" +
            (valid ? '<span class="news-valid">' + esc(valid) + "</span>" : "") +
          "</div>" +
          "<h3>" + esc(item.title) + "</h3>" +
          (item.description ? "<p>" + esc(item.description) + "</p>" : "") +
          kitHtml +
          priceHtml +
          (cta
            ? '<a class="btn ' + cta.cls + ' btn--sm" href="' + esc(cta.href) + '"' + (cta.external ? ' target="_blank" rel="noopener"' : "") + ">" + (cta.icon ? icon(cta.icon) : "") + esc(cta.label) + "</a>"
            : "") +
        "</div>" +
      "</article>"
    );
  }

  function renderItems(items, fromApi) {
    const wrap = $("#newsSections");
    if (!wrap) return;
    const all = Array.isArray(items) ? items : [];
    // Itens de publicidade (showcase) aparecem só na seção em destaque, não no feed.
    const showcaseTitles = new Set(
      all.filter((i) => i.showcase).map((i) => String(i.title || "").trim().toLowerCase())
    );
    let list = all.filter((i) => !i.showcase);
    // Cards padrão só aparecem se o painel permitir (Configurações → Textos das novidades).
    if (!list.length && !fromApi && showFallbackItems()) {
      list = FALLBACK.items.filter(
        (f) => !showcaseTitles.has(String(f.title || "").trim().toLowerCase())
      );
    }
    const byType = { promo: [], news: [], ad: [] };
    list.forEach((i) => {
      const type = byType[i.type] ? i.type : "news";
      byType[type].push(i);
    });
    const order = ["promo", "news", "ad"];
    const groups = order.filter((t) => byType[t].length).map((t) => {
      const meta = groupMeta(t);
      return (
        '<section class="news-group" data-type="' + t + '">' +
          '<div class="news-group__head"><h3 data-bind="newsGroup' + GROUP_KEYS[t] + 'Title">' + esc(meta.title) + "</h3><span class=\"news-group__line\" aria-hidden=\"true\"></span></div>" +
          '<p class="news-group__desc" data-bind="newsGroup' + GROUP_KEYS[t] + 'Desc">' + esc(meta.desc) + "</p>" +
          '<div class="news-grid">' + byType[t].map(cardHtml).join("") + "</div>" +
        "</section>"
      );
    });
    if (!groups.length) {
      wrap.innerHTML =
        '<div class="empty-state">' +
          "<h3>Nenhuma novidade por aqui</h3>" +
          "<p>Assim que a equipe publicar algo, aparece nesta página. Enquanto isso, fale com a Kōura pelo WhatsApp " + esc(WA_DISPLAY) + ".</p>" +
          '<a class="btn btn--whatsapp btn--sm js-wa" data-wa-message="' + esc(cfg("defaultMessage", "Olá! Vim pelas novidades da Kōura e quero saber mais.")) + '" href="' + esc(wa("Olá! Vim pelas novidades da Kōura e quero saber mais.")) + '" target="_blank" rel="noopener">' + icon("whatsapp") + " Falar no WhatsApp</a>" +
        "</div>";
      return;
    }
    wrap.innerHTML = groups.join("");
  }

  function catalogHighlights() {
    const services = Array.isArray(window.SERVICES) ? window.SERVICES : [];
    const categories = Array.isArray(window.CATEGORIES) ? window.CATEGORIES : [];
    return services
      .filter((item) => {
        if (!item || item.featured !== true || item.active === false || item.hidden === true || item.archived === true) return false;
        const category = categories.find((entry) => entry.id === item.category);
        return !category || category.hidden !== true;
      })
      .slice()
      .sort((a, b) => {
        const orderA = a.featuredOrder == null ? 999 : Number(a.featuredOrder);
        const orderB = b.featuredOrder == null ? 999 : Number(b.featuredOrder);
        if (orderA !== orderB) return orderA - orderB;
        return String(a.name || "").localeCompare(String(b.name || ""), "pt-BR");
      })
      .map((item) => {
        const category = categories.find((entry) => entry.id === item.category);
        const title = String(item.name || "").trim();
        const images = Array.isArray(item.images) ? item.images : [];
        return {
          id: "catalog-" + String(item.id || title),
          type: "promo",
          title,
          description: String(item.short || item.desc || "").trim(),
          image: String(item.image || images[0] || "").trim(),
          badge: String(item.badge || "Destaque").trim(),
          meta: category && category.name ? category.name : "Destaque no catálogo",
          ctaType: "whatsapp",
          ctaLabel: "Consultar pelo WhatsApp",
          ctaUrl: "Olá! Tenho interesse em " + title + ". Pode me passar mais informações?",
        };
      })
      .filter((item) => item.title);
  }

  function renderCatalogHighlights(items) {
    const section = $("#newsCatalogHighlights");
    const grid = $("#newsCatalogGrid");
    if (!section || !grid) return;
    const list = Array.isArray(items) ? items : [];
    section.hidden = !list.length;
    grid.innerHTML = list.map(cardHtml).join("");
  }

  function renderHomeNews(items, highlights, fromApi) {
    const grid = $("#homeNewsGrid");
    if (!grid) return;
    const list = Array.isArray(items) ? items : [];
    const featured = Array.isArray(highlights) ? highlights : [];
    const section = $("#novidades-destaque");
    if (featured.length) {
      if (section) section.hidden = false;
      grid.innerHTML = featured.map(cardHtml).join("");
      return;
    }
    const showcase = list.filter((i) => i.showcase);
    if (showcase.length >= 2) {
      if (section) section.hidden = false;
      grid.innerHTML = showcase.slice(0, 3).map(cardHtml).join("");
      return;
    }
    const picked = [];
    ["promo", "news", "ad"].forEach((type) => {
      const item = list.find((i) => i.type === type);
      if (item) picked.push(item);
    });
    if (!picked.length && !fromApi && showFallbackItems()) {
      // Home: a faixa de destaques usa os itens padrão apenas se o painel permitir.
      FALLBACK.items.forEach((item) => {
        if (!picked.some((p) => p.type === item.type)) picked.push(item);
      });
    }
    if (!picked.length) {
      // Sem nada publicado e com cards padrão desligados: não inventar conteúdo.
      if (section) section.hidden = true;
      grid.innerHTML = "";
      return;
    }
    if (section) section.hidden = false;
    grid.innerHTML = picked.map(cardHtml).join("");
  }

  /* ---------- Galeria das apresentações (dialog nativo) ---------- */
  const GALLERIES = {
    site: {
      title: "Criação de site institucional",
      images: [
        { src: "assets/img/novidades/Koura-site-institucional-desktop.webp", alt: "Site institucional em notebook e tablet durante o planejamento visual" },
        { src: "assets/img/novidades/Koura-site-responsivo.webp", alt: "Site responsivo adaptado para celular, tablet e computador" },
        { src: "assets/img/novidades/Koura-site-servicos-portfolio.webp", alt: "Página de serviços e portfólio em tela de monitor" },
        { src: "assets/img/novidades/Koura-digital-projeto-planejamento.webp", alt: "Rascunhos de layout e wireframes do projeto digital" },
        { src: "assets/img/services/site-institucional-960.webp", alt: "Exemplo de site institucional criado pela Kōura" },
      ],
    },
    loja: {
      title: "Criação de loja virtual e catálogo online",
      images: [
        { src: "assets/img/novidades/Koura-loja-virtual-catalogo.webp", alt: "Loja virtual com catálogo de produtos no notebook e no celular" },
        { src: "assets/img/novidades/Koura-loja-produtos-catalogo.webp", alt: "Catálogo de produtos da loja virtual em tablet" },
        { src: "assets/img/novidades/Koura-loja-carrinho-checkout.webp", alt: "Loja virtual com carrinho e finalização de compra" },
        { src: "assets/img/services/loja-virtual-960.webp", alt: "Exemplo de loja virtual criada pela Kōura" },
      ],
    },
    landing: {
      title: "Criação de landing page de alta conversão",
      images: [
        { src: "assets/img/novidades/Koura-landing-page-campanha.webp", alt: "Landing page de campanha em monitor e celular" },
        { src: "assets/img/novidades/Koura-landing-cta-layout.webp", alt: "Layout de landing page com chamada para ação em tablet" },
        { src: "assets/img/novidades/Koura-landing-mobile-conversao.webp", alt: "Landing page responsiva no celular, focada em conversão" },
        { src: "assets/img/services/landing-page-960.webp", alt: "Exemplo de landing page criada pela Kōura" },
      ],
    },
  };

  let galState = { title: "", images: [], index: 0 };

  function openGallery(title, images) {
    const dialog = $("#newsGalleryDialog");
    if (!dialog || !images || !images.length || typeof dialog.showModal !== "function") return;
    galState = { title: title || "Imagens", images, index: 0 };
    const titleEl = $("#newsGalleryTitle");
    if (titleEl) titleEl.textContent = galState.title;
    renderGallery();
    if (!dialog.open) dialog.showModal();
  }

  function renderGallery() {
    const img = $("#newsGalleryImg");
    const count = $("#newsGalleryCount");
    const caption = $("#newsGalleryCaption");
    const thumbs = $("#newsGalleryThumbs");
    const item = galState.images[galState.index];
    if (!item) return;
    if (img) { img.src = item.src; img.alt = item.alt || ""; }
    if (count) count.textContent = (galState.index + 1) + " de " + galState.images.length;
    if (caption) caption.textContent = item.alt || "";
    if (thumbs) {
      thumbs.innerHTML = galState.images.map((im, i) =>
        '<button type="button" class="news-gallery__thumb' + (i === galState.index ? " is-active" : "") + '" data-gal-thumb="' + i + '" aria-label="Imagem ' + (i + 1) + '"><img src="' + esc(im.src) + '" alt="" loading="lazy" /></button>'
      ).join("");
    }
    const multi = galState.images.length > 1;
    ["newsGalleryPrev", "newsGalleryNext"].forEach((id) => {
      const b = document.getElementById(id);
      if (b) b.hidden = !multi;
    });
  }

  function stepGallery(delta) {
    if (!galState.images.length) return;
    galState.index = (galState.index + delta + galState.images.length) % galState.images.length;
    renderGallery();
  }

  function initGallery() {
    const dialog = $("#newsGalleryDialog");
    if (!dialog) return;
    const closeBtn = $("#newsGalleryClose");
    const prevBtn = $("#newsGalleryPrev");
    const nextBtn = $("#newsGalleryNext");
    const thumbs = $("#newsGalleryThumbs");
    if (closeBtn) closeBtn.addEventListener("click", () => dialog.close());
    if (prevBtn) prevBtn.addEventListener("click", () => stepGallery(-1));
    if (nextBtn) nextBtn.addEventListener("click", () => stepGallery(1));
    if (thumbs) thumbs.addEventListener("click", (e) => {
      const t = e.target.closest("[data-gal-thumb]");
      if (!t) return;
      galState.index = Number(t.dataset.galThumb) || 0;
      renderGallery();
    });
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) dialog.close();
    });
    dialog.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") stepGallery(1);
      if (e.key === "ArrowLeft") stepGallery(-1);
    });
    document.addEventListener("click", (e) => {
      const pubZoom = e.target.closest("[data-pub-zoom]");
      if (pubZoom) {
        const card = pubZoom.closest(".flag-card");
        const im = card ? card.querySelector("img") : null;
        const title = card && card.querySelector("h3") ? card.querySelector("h3").textContent.trim() : "";
        if (im) openGallery(title, [{ src: im.currentSrc || im.src, alt: im.alt || title }]);
        return;
      }
      const trigger = e.target.closest("[data-gallery]");
      if (trigger) {
        const g = GALLERIES[trigger.dataset.gallery];
        if (g) openGallery(g.title, g.images);
        return;
      }
      const media = e.target.closest(".news-card__media");
      if (media) {
        if (e.target.closest("a,button,input,select,textarea,label")) return;
        const card = media.closest(".news-card");
        const im = card ? card.querySelector("img") : null;
        const title = card && card.querySelector("h3") ? card.querySelector("h3").textContent.trim() : "";
        if (im) openGallery(title, [{ src: im.currentSrc || im.src, alt: im.alt || title }]);
      }
    });
  }

  function pubCardHtml(item) {
    const cta = ctaFor(item);
    const badge = String(item.badge || "").trim() || (TYPE[item.type] ? TYPE[item.type].label : "Novidade");
    const src = imageFor(item);
    return (
      '<article class="flag-card">' +
        '<span class="flag-card__media">' +
          imageTag(src, item.title || "", "", (TYPE[item.type] || TYPE.news).fallback) +
          '<span class="flag-card__tag">' + icon("spark") + " " + esc(badge) + "</span>" +
          '<button type="button" class="flag-card__zoom" data-pub-zoom aria-label="Ver imagem de ' + esc(item.title || "") + '">' + icon("search") + "<span>Ver imagem</span></button>" +
        "</span>" +
        '<div class="flag-card__body">' +
          "<h3>" + esc(item.title) + "</h3>" +
          (item.description ? "<p>" + esc(item.description) + "</p>" : "") +
          '<div class="flag-card__actions">' +
            (cta ? '<a class="btn ' + cta.cls + ' btn--sm" href="' + esc(cta.href) + '"' + (cta.external ? ' target="_blank" rel="noopener"' : "") + ">" + (cta.icon ? icon(cta.icon) : "") + esc(cta.label) + "</a>" : "") +
            '<a class="btn btn--ghost btn--sm" href="/servicos-digitais">Ver serviços digitais</a>' +
          "</div>" +
        "</div>" +
      "</article>"
    );
  }

  function renderPublicity(items, fromApi) {
    const grid = $("#newsPubGrid");
    if (!grid) return;
    const section = $("#novidade-criacao-digital");
    const list = (Array.isArray(items) ? items : []).filter((i) => i.showcase);
    if (!list.length) {
      // Com API ok e nada publicado, não deixa os cards estáticos parecerem cadastrados.
      if (fromApi && section) section.hidden = true;
      return;
    }
    if (section) section.hidden = false;
    grid.innerHTML = list.map(pubCardHtml).join("");
  }

  let currentData = null;

  function renderAll(data, fromApi) {
    const items = Array.isArray(data && data.items) ? data.items : [];
    const highlights = catalogHighlights();
    renderBanner((data && data.banner) || FALLBACK.banner);
    // A página passa a refletir exatamente o que o admin publicou (inclusive zero itens).
    renderItems(items, fromApi);
    renderCatalogHighlights(highlights);
    renderHomeNews(items, highlights, fromApi);
    renderPublicity(items, fromApi);
  }

  async function init() {
    initGallery();
    const seedItems = showFallbackItems() ? FALLBACK.items : [];
    renderBanner(FALLBACK.banner);
    renderItems(seedItems, false);
    renderCatalogHighlights(catalogHighlights());
    renderHomeNews(seedItems, catalogHighlights(), false);
    window.addEventListener("koura-catalog-ready", () => {
      renderAll(
        currentData || { banner: FALLBACK.banner, items: showFallbackItems() ? FALLBACK.items : [] },
        Boolean(currentData)
      );
    });
    // Quando as configurações chegam do painel, reaplica textos sem refetch de /api/news.
    window.addEventListener("koura:settings", () => {
      renderAll(
        currentData || { banner: FALLBACK.banner, items: showFallbackItems() ? FALLBACK.items : [] },
        Boolean(currentData)
      );
    });
    try {
      const res = await fetch("/api/news", { headers: { Accept: "application/json" }, credentials: "same-origin" });
      if (!res.ok) return;
      currentData = await res.json();
      renderAll(currentData, true);
    } catch (err) {
      // mantém o conteúdo padrão local
      console.warn("novidades: usando conteúdo padrão", err);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
