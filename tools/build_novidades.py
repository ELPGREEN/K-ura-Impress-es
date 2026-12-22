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
VERSION = "20261225"
OG_VERSION = "20261258"

MAIN = r'''<main id="inicio" tabindex="-1">
    <section class="news-hero" id="newsBanner" aria-labelledby="newsBannerTitle">
      <div class="news-hero__media" aria-hidden="true">
        <img id="newsBannerImage" src="assets/img/hero-woman.webp" alt="Atendimento da Kōura Impressões" width="1200" height="800" fetchpriority="high" />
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

    <section class="section news-list" id="novidades">
      <div class="container">
        <div class="section-head" data-reveal>
          <div class="section-head__text">
            <span class="eyebrow"><span data-icon="spark"></span> Fique por dentro</span>
            <h2>Propagandas, novidades e promoções</h2>
            <p>Publicado pela equipe da Kōura. Atualize a página para ver as novidades mais recentes.</p>
          </div>
          <a class="btn btn--ghost" href="/servicos">Ver catálogo <span data-icon="arrow"></span></a>
        </div>
        <div id="newsSections" class="news-sections" aria-live="polite">
          <section class="news-group" data-type="promo">
            <div class="news-group__head">
              <h3>Promoções</h3>
              <span class="news-group__line" aria-hidden="true"></span>
            </div>
            <div class="news-grid">
              <article class="news-card">
                <div class="news-card__media"><img src="assets/img/services/curriculo.webp" alt="Currículo profissional" width="800" height="500" loading="lazy" decoding="async" /></div>
                <div class="news-card__body">
                  <div class="news-card__meta"><span class="news-badge news-badge--promo">Promoção</span></div>
                  <h4>Currículo Objetivo com condição especial</h4>
                  <p>Currículo pronto para ATS, revisado pela equipe e entregue em PDF pelo WhatsApp.</p>
                  <a class="btn btn--whatsapp btn--sm" href="https://wa.me/5511995425863?text=Ol%C3%A1%21%20Quero%20aproveitar%20a%20promo%C3%A7%C3%A3o%20do%20curr%C3%ADculo." target="_blank" rel="noopener"><span data-icon="whatsapp"></span> Falar no WhatsApp</a>
                </div>
              </article>
            </div>
          </section>
          <section class="news-group" data-type="news">
            <div class="news-group__head">
              <h3>Novidades</h3>
              <span class="news-group__line" aria-hidden="true"></span>
            </div>
            <div class="news-grid">
              <article class="news-card">
                <div class="news-card__media"><img src="assets/img/services/senha-gov.webp" alt="Acesso ao Gov.br" width="800" height="500" loading="lazy" decoding="async" /></div>
                <div class="news-card__body">
                  <div class="news-card__meta"><span class="news-badge news-badge--news">Novidade</span></div>
                  <h4>Suporte Gov.br sem sair de casa</h4>
                  <p>Ajuda com senha, nível da conta e acesso a serviços públicos pelo WhatsApp.</p>
                  <a class="btn btn--ghost btn--sm" href="/servicos">Ver serviço</a>
                </div>
              </article>
            </div>
          </section>
          <section class="news-group" data-type="ad">
            <div class="news-group__head">
              <h3>Propagandas</h3>
              <span class="news-group__line" aria-hidden="true"></span>
            </div>
            <div class="news-grid">
              <article class="news-card">
                <div class="news-card__media"><img src="assets/img/services/acessorios.webp" alt="Impressão e papelaria" width="800" height="500" loading="lazy" decoding="async" /></div>
                <div class="news-card__body">
                  <div class="news-card__meta"><span class="news-badge news-badge--ad">Propaganda</span></div>
                  <h4>Impressão e papelaria no mesmo lugar</h4>
                  <p>Impressões, cópias, encadernação e acessórios com atendimento rápido.</p>
                  <a class="btn btn--ghost btn--sm" href="/servicos">Ver catálogo</a>
                </div>
              </article>
            </div>
          </section>
        </div>
        <noscript><p class="account-muted">Ative o JavaScript para ver as novidades atualizadas ou fale com a Kōura no WhatsApp +55 11 99542-5863.</p></noscript>
      </div>
    </section>
  </main>'''


def main() -> None:
    src = INDEX.read_text(encoding="utf-8")
    start = src.index('<main id="inicio"')
    end = src.index("</main>", start) + len("</main>")
    before, after = src[:start], src[end:]
    before = re.sub(
        r'href="assets/css/styles\.css(?:\?v=[^"]*)?"',
        'href="assets/css/styles.css?v=20261222g"',
        before,
        count=1,
    )

    before = re.sub(r"<title>.*?</title>", "<title>Novidades e promoções | Kōura Impressões</title>", before, count=1, flags=re.S)
    before = re.sub(
        r'<meta name="description" content="[^"]*"',
        '<meta name="description" content="Novidades, promoções, propagandas e avisos da Kōura Impressões: currículo, Gov.br, documentos, impressão e atendimento pelo WhatsApp."',
        before, count=1,
    )
    before = re.sub(r'(<link rel="canonical" href=")[^"]*(")', rf'\1{SITE}/novidades\2', before, count=1)
    before = re.sub(r'(<meta property="og:title" content=")[^"]*(")', r'\1Novidades e promoções | Kōura Impressões\2', before, count=1)
    before = re.sub(r'(<meta property="og:description" content=")[^"]*(")', r'\1Promoções, novidades e avisos da Kōura Impressões — atendimento pelo WhatsApp 09:00 às 13:00.\2', before, count=1)
    before = re.sub(r'(<meta property="og:url" content=")[^"]*(")', rf'\1{SITE}/novidades\2', before, count=1)
    before = re.sub(r'(<meta name="twitter:title" content=")[^"]*(")', r'\1Novidades e promoções | Kōura Impressões\2', before, count=1)
    before = re.sub(r'(<meta name="twitter:description" content=")[^"]*(")', r'\1Promoções, novidades e avisos da Kōura Impressões.\2', before, count=1)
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

    after = re.sub(r'<script src="assets/js/app\.js\?v=\d+" defer></script>', lambda m: m.group(0) + f'\n  <script src="assets/js/novidades.js?v={VERSION}" defer></script>', after, count=1)
    if "novidades.js" not in after:
        after = after.replace("</body>", f'  <script src="assets/js/novidades.js?v={VERSION}" defer></script>\n</body>')

    OUT.write_text(before + MAIN + after, encoding="utf-8")
    print(f"gerado {OUT.name}")


if __name__ == "__main__":
    main()
