#!/usr/bin/env python3
"""Gera novidades.html a partir do index.html.

Mantém exatamente o cabeçalho, rodapé, carrinho e estilos do site.
Uso:
    python3 tools/build_novidades.py
"""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / "index.html"
OUT = ROOT / "novidades.html"
SITE = "https://kouradigital.com"
VERSION = "20270101f"
OG_VERSION = "20261258"

MAIN = r'''<main id="inicio" tabindex="-1">
    <section class="news-hero" id="newsBanner" aria-labelledby="newsBannerTitle">
      <div class="news-hero__media" aria-hidden="true">
        <img id="newsBannerImage" src="assets/img/hero-2027/novidades-1920.webp" srcset="assets/img/hero-2027/novidades-900.webp 900w, assets/img/hero-2027/novidades-1920.webp 1920w" sizes="100vw" alt="Novidades e promoções da Kōura Impressões" width="1200" height="800" fetchpriority="high" />
      </div>
      <div class="container news-hero__inner">
        <div class="news-hero__copy">
          <span class="eyebrow eyebrow--light" id="newsBannerBadge"><span data-icon="spark"></span> Novidades Kōura</span>
          <h1 id="newsBannerTitle">Novidades, promoções e avisos da Kōura</h1>
          <p id="newsBannerSubtitle">Condições especiais, novos serviços e recados importantes — tudo em um só lugar, com atendimento humano pelo WhatsApp de segunda a sexta, das 8:30 às 18h, e aos sábados, das 9h às 13h.</p>
          <div class="news-hero__actions" id="newsBannerActions">
            <a class="btn btn--primary" href="https://wa.me/5511995425863?text=Ol%C3%A1%21%20Vim%20pelas%20novidades%20da%20K%C5%8Dura%20e%20quero%20saber%20mais." target="_blank" rel="noopener"><span data-icon="whatsapp"></span> Falar no WhatsApp</a>
            <a class="btn btn--ghost btn--ghost-light" href="/servicos">Ver serviços</a>
          </div>
          <p class="news-hero__hours"><span data-icon="clock"></span> Atendimento seg a sex, 8:30 às 18h · sáb, 9h às 13h · WhatsApp +55 11 99542-5863</p>
        </div>
      </div>
    </section>

    <section class="section section--soft news-catalog" id="newsCatalogHighlights" hidden>
      <div class="container">
        <div class="section-head" data-reveal>
          <div class="section-head__text">
            <span class="eyebrow"><span data-icon="spark"></span> Selecionados com estrela</span>
            <h2>Produtos e serviços em destaque</h2>
            <p>Os itens marcados com estrela no catálogo aparecem aqui automaticamente, na ordem definida pela equipe.</p>
          </div>
          <a class="btn btn--ghost" href="/servicos">Ver catálogo <span data-icon="arrow"></span></a>
        </div>
        <div id="newsCatalogGrid" class="news-grid news-catalog__track" data-carousel data-carousel-label="Produtos e serviços em destaque" aria-live="polite"></div>
      </div>
    </section>

    <section class="section news-pub" id="novidade-criacao-digital" hidden>
      <div class="container">
        <div class="section-head" data-reveal>
          <div class="section-head__text">
            <span class="eyebrow"><span data-icon="spark"></span> <span data-bind="newsPubEyebrow">Destaques publicados pela equipe</span></span>
            <h2 data-bind="newsPubTitle">Conteúdo em destaque</h2>
            <p data-bind="newsPubDescription">Publicações adicionais escolhidas pela equipe da Kōura.</p>
          </div>
        </div>
        <div class="flag-grid" id="newsPubGrid" aria-live="polite"></div>
      </div>
    </section>

    <section class="section news-list" id="novidades">
      <div class="container">
        <div class="section-head" data-reveal>
          <div class="section-head__text">
            <span class="eyebrow"><span data-icon="spark"></span> <span data-bind="newsFeedEyebrow">Avisos, ofertas e atualizações</span></span>
            <h2 data-bind="newsFeedTitle">Novidades e promoções da Kōura</h2>
            <p data-bind="newsFeedDescription">Confira as publicações e ofertas mais recentes da equipe.</p>
          </div>
          <a class="btn btn--ghost" href="/servicos"><span data-bind="newsCatalogLabel">Ver catálogo</span> <span data-icon="arrow"></span></a>
        </div>
        <div id="newsSections" class="news-sections" aria-live="polite">
          <p class="account-muted" role="status">Carregando novidades e promoções…</p>
        </div>
        <noscript><p class="account-muted">Ative o JavaScript para ver as novidades atualizadas ou fale com a Kōura no WhatsApp +55 11 99542-5863.</p></noscript>
      </div>
    </section>
    <dialog class="news-gallery" id="newsGalleryDialog" aria-labelledby="newsGalleryTitle">
      <div class="news-gallery__head">
        <div>
          <h2 class="news-gallery__title" id="newsGalleryTitle">Imagens</h2>
          <span class="news-gallery__count" id="newsGalleryCount"></span>
        </div>
        <button type="button" class="news-gallery__close" id="newsGalleryClose" aria-label="Fechar galeria"><span data-icon="close"></span></button>
      </div>
      <div class="news-gallery__stage">
        <img class="news-gallery__img" id="newsGalleryImg" alt="" />
        <button type="button" class="news-gallery__nav news-gallery__nav--prev" id="newsGalleryPrev" aria-label="Imagem anterior"><span data-icon="chevron"></span></button>
        <button type="button" class="news-gallery__nav news-gallery__nav--next" id="newsGalleryNext" aria-label="Próxima imagem"><span data-icon="chevron"></span></button>
      </div>
      <p class="news-gallery__caption" id="newsGalleryCaption"></p>
      <div class="news-gallery__thumbs" id="newsGalleryThumbs"></div>
    </dialog>
  </main>'''


def main() -> None:
    src = INDEX.read_text(encoding="utf-8")
    start = src.index('<main id="inicio"')
    end = src.index("</main>", start) + len("</main>")
    before, after = src[:start], src[end:]
    before = re.sub(
        r'href="assets/css/styles\.css(?:\?v=[^"]*)?"',
        'href="assets/css/styles.css?v=20261229b"',
        before,
        count=1,
    )

    before = re.sub(r"<title>.*?</title>", "<title>Novidades e promoções | Kōura Impressões</title>", before, count=1, flags=re.S)
    before = re.sub(
        r'<meta name="description" content="[^"]*"',
        '<meta name="description" content="Novidades e promoções da Kōura Impressões: produtos e serviços destacados no catálogo e publicações recentes da equipe."',
        before, count=1,
    )
    before = re.sub(r'(<link rel="canonical" href=")[^"]*(")', rf'\1{SITE}/novidades\2', before, count=1)
    before = re.sub(r'(<meta property="og:title" content=")[^"]*(")', r'\1Novidades e promoções | Kōura Impressões\2', before, count=1)
    before = re.sub(r'(<meta property="og:description" content=")[^"]*(")', r'\1Produtos e serviços em destaque no catálogo, além de novidades e promoções da Kōura Impressões.\2', before, count=1)
    before = re.sub(r'(<meta property="og:url" content=")[^"]*(")', rf'\1{SITE}/novidades\2', before, count=1)
    before = re.sub(r'(<meta name="twitter:title" content=")[^"]*(")', r'\1Novidades e promoções | Kōura Impressões\2', before, count=1)
    before = re.sub(r'(<meta name="twitter:description" content=")[^"]*(")', r'\1Produtos e serviços em destaque no catálogo, além de novidades e promoções da Kōura Impressões.\2', before, count=1)
    before = re.sub(r'(<meta property="og:image" content=")[^"]*(")', rf'\1{SITE}/assets/img/og/og-novidades.jpg?v={OG_VERSION}\2', before, count=1)
    before = re.sub(r'(<meta name="twitter:image" content=")[^"]*(")', rf'\1{SITE}/assets/img/og/og-novidades.jpg?v={OG_VERSION}\2', before, count=1)

    # Link de novidades no menu e rodapé
    before = before.replace(' aria-current="page"', "")
    before = before.replace('<a href="/novidades"', '<a href="/novidades" aria-current="page"', 1)

    before = before.replace("<body>", '<body class="page-news">', 1)

    page_url = f"{SITE}/novidades"
    after = re.sub(
        r'"@id": "https://kouradigital\.com/#breadcrumb"',
        f'"@id": "{page_url}#breadcrumb"',
        after,
        count=1,
    )
    breadcrumb = (
        '"itemListElement": [\n'
        f'          {{ "@type": "ListItem", "position": 1, "name": "Início", "item": "{SITE}/" }},\n'
        f'          {{ "@type": "ListItem", "position": 2, "name": "Novidades", "item": "{page_url}" }}\n'
        '        ]'
    )
    after = re.sub(r'"itemListElement":\s*\[[^\]]*\]', breadcrumb, after, count=1)

    after = re.sub(r'<script src="assets/js/(?:card-carousel|novidades)\.js\?v=[^"]+" defer></script>\s*', "", after)
    injected_scripts = (
        f'\n  <script src="assets/js/card-carousel.js?v={VERSION}" defer></script>'
        f'\n  <script src="assets/js/novidades.js?v={VERSION}" defer></script>'
    )
    app_script = re.compile(r'<script src="assets/js/app\.js\?v=[^"]+" defer></script>')
    if app_script.search(after):
        after = app_script.sub(lambda m: m.group(0) + injected_scripts, after, count=1)
    else:
        after = after.replace("</body>", injected_scripts + "\n</body>")

    OUT.write_text(before + MAIN + after, encoding="utf-8")
    print(f"gerado {OUT.name}")


if __name__ == "__main__":
    main()
