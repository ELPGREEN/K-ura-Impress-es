#!/usr/bin/env python3
"""Gera as 6 páginas de categoria a partir do index.html.

Uso:
    python3 tools/build_categories.py

O index.html é a fonte do cabeçalho, rodapé, carrinho, modal e scripts.
Cada página gerada troca apenas o <main>, o <title> e a meta description.
"""

from __future__ import annotations

import html
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / "index.html"
SERVICES_JS = ROOT / "assets" / "js" / "services.js"
BANNERS_HTML = ROOT / "banners" / "koura-banners.html"
SITE_URL = "https://kouradigital.com"
OG_VERSION = "20261258"

BANNERS_CSS_HREF = "banners/koura-banners.css"
CATEGORY_HERO_IMAGES = {
    "gov": "assets/img/services/gov-prata-1440.webp",
    "docs": "assets/img/services/certidoes-1440.webp",
    "emp": "assets/img/services/curriculo-1440.webp",
    "impressao": "assets/img/services/laser-a3-1440.webp",
    "digital": "assets/img/services/site-institucional-koura-1440.webp",
    "produtos": "assets/img/services/acessorios-1440.webp",
}

# Banner exibido entre o hero e o catálogo de cada página de categoria
# (chave = arquivo da página; valor = classe da seção em banners/koura-banners.html).
BANNER_BY_PAGE = {
    "servicos-empresariais.html": "kb-resume",       # Banner 2 · Currículo Objetivo
    "servicos-governamentais.html": "kb-services",   # Banner 3 · Serviços públicos
    "documentacao-e-certidoes.html": "kb-services",
    "servicos-digitais.html": "kb-services",
}

CATEGORY_RE = re.compile(
    r'\{\s*id:\s*"([^"]+)",\s*name:\s*"([^"]+)",\s*short:\s*"([^"]+)",\s*'
    r'icon:\s*"([^"]+)",\s*image:\s*"([^"]+)",\s*page:\s*"([^"]+)",\s*desc:\s*"([^"]+)"\s*\}',
    re.S,
)


def load_categories() -> list[dict]:
    src = SERVICES_JS.read_text(encoding="utf-8")
    block = src.split("window.CATEGORIES = [", 1)[1].split("];", 1)[0]
    cats = []
    for cid, name, short, icon, image, page, desc in CATEGORY_RE.findall(block):
        cats.append(
            {
                "id": cid,
                "name": name,
                "short": short,
                "icon": icon,
                "image": image,
                "page": page,
                "desc": desc,
            }
        )
    if not cats:
        raise SystemExit("Nenhuma categoria encontrada em services.js")
    return cats


def load_counts() -> Counter:
    src = SERVICES_JS.read_text(encoding="utf-8")
    block = src.split("window.SERVICES = [", 1)[1]
    valid_categories = {"gov", "docs", "emp", "impressao", "digital", "produtos"}
    counts: Counter = Counter()
    for match in re.finditer(r"\{([^{}]*)\}", block, re.S):
        record = match.group(1)
        category = re.search(r'category:\s*"([^"]+)"', record)
        if not category or category.group(1) not in valid_categories:
            continue
        if re.search(r'\bactive:\s*false\b|\barchived:\s*true\b|\bhidden:\s*true\b', record):
            continue
        counts[category.group(1)] += 1
    return counts


def esc(value: str) -> str:
    return html.escape(value, quote=True)


def public_path(page: str) -> str:
    value = str(page or "servicos.html").strip()
    if value.endswith(".html"):
        value = value[:-5]
    return "/" + value.strip("/")


def srcset(path: str) -> str:
    base = path[:-5] if path.endswith(".webp") else path
    return (
        f"{base}-480.webp 480w, {base}-960.webp 960w, {base}-1440.webp 1440w"
    )


def plural(count: int, singular: str, plural_form: str) -> str:
    return f"{count} {singular if count == 1 else plural_form}"


def category_terms(cat: dict) -> tuple[str, str]:
    return ("produto", "produtos") if cat["id"] == "produtos" else ("serviço", "serviços")


def chips() -> str:
    return (
        '<div class="cat-hero__chips">'
        '<span><span data-icon="whatsapp"></span> Atendimento pelo WhatsApp</span>'
        '<span><span data-icon="check"></span> Preço combinado antes</span>'
        '<span><span data-icon="shieldcheck"></span> Envio seguro de documentos</span>'
        "</div>"
    )


def catalog_section(cat: dict, count: int) -> str:
    singular, plural_form = category_terms(cat)
    return f'''
    <section class="section" id="servicos">
      <div class="container">
        <div class="section-head" data-reveal>
          <div class="section-head__text">
            <span class="eyebrow"><span data-icon="cart"></span> Catálogo da categoria</span>
            <h2>Serviços disponíveis</h2>
            <p>Confira {plural(count, singular, plural_form)} de {esc(cat["name"])}. Consulte os detalhes, adicione ao carrinho os itens com preço fechado e peça orçamento pelo WhatsApp quando o valor for sob consulta.</p>
          </div>
          <a class="btn btn--ghost" href="/servicos">Ver catálogo completo <span data-icon="arrow"></span></a>
        </div>

        <div class="catalog-toolbar" data-reveal>
          <label class="search">
            <span class="sr-only">Buscar serviço nesta categoria</span>
            <span data-icon="search"></span>
            <input type="search" id="searchInput" placeholder="Buscar em {esc(cat["name"])}…" autocomplete="off" />
          </label>
          <div class="sort">
            <label for="sortSelect">Ordenar</label>
            <select id="sortSelect">
              <option value="default">Relevância</option>
              <option value="price-asc">Menor preço</option>
              <option value="price-desc">Maior preço</option>
              <option value="name">Nome (A–Z)</option>
            </select>
          </div>
        </div>

        <div class="pills" id="categoryPills" data-reveal></div>
        <p class="result-count" id="resultCount" aria-live="polite"></p>

        <div class="service-grid" id="serviceGrid"></div>

        <div class="empty-state" id="catalogEmpty" hidden>
          <span data-icon="search"></span>
          <h3>Nenhum serviço encontrado</h3>
          <p>Tente outra palavra-chave ou limpe a busca para ver todos os serviços desta categoria.</p>
          <button class="btn btn--ghost btn--sm" type="button" id="clearFilters">Limpar busca</button>
        </div>
      </div>
    </section>'''


def hero_section(cat: dict, count: int, total: int) -> str:
    singular, plural_form = category_terms(cat)
    count_label = plural(count, f"{singular} disponível", f"{plural_form} disponíveis")
    catalog_cta = f"o {singular}" if count == 1 else f"os {count} {plural_form}"
    return f'''
    <section class="cat-hero cat-hero--{esc(cat["id"])}">
      <div class="container">
        <nav class="breadcrumb" aria-label="Você está aqui">
          <a href="/">Início</a>
          <span aria-hidden="true">/</span>
          <a href="/categorias">Categorias</a>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{esc(cat["name"])}</span>
        </nav>

        <div class="cat-hero__grid">
          <div>
            <span class="eyebrow"><span data-icon="layers"></span> Categoria · {plural(count, singular, plural_form)}</span>
            <h1>{esc(cat["name"])}</h1>
            <p class="cat-hero__desc">{esc(cat["desc"])}</p>
            <div class="cat-hero__actions">
              <a class="btn btn--primary" href="#servicos">Ver {catalog_cta} <span data-icon="arrow"></span></a>
              <a class="btn btn--ghost-light js-wa" href="#" target="_blank" rel="noopener" data-wa-message="Olá! Vim pelo site da Kōura Impressões e gostaria de atendimento em {esc(cat["name"])}."><span data-icon="whatsapp"></span> Falar no WhatsApp</a>
            </div>
            {chips()}
          </div>

          <aside class="cat-hero__panel" aria-label="Resumo da categoria">
            <img class="cat-hero__panel-img" src="{esc(cat["image"])}" srcset="{esc(srcset(cat["image"]))}" sizes="(max-width: 960px) 90vw, 420px" alt="{esc(cat["name"])}" width="800" height="500" loading="lazy" decoding="async" />
            <span class="cat-hero__big-icon" aria-hidden="true"><span data-icon="{esc(cat["icon"])}"></span></span>
            <strong>{count}</strong>
            <span>{count_label}</span>
            <small>de {total} no catálogo</small>
          </aside>
        </div>
      </div>
    </section>'''


def other_categories(cats: list[dict], current: dict, counts: Counter) -> str:
    cards = []
    for cat in cats:
        if cat["id"] == current["id"]:
            continue
        n = counts[cat["id"]]
        singular, plural_form = category_terms(cat)
        cards.append(
            f'<a class="cat-mini" href="{esc(public_path(cat["page"]))}">'
            f'<span class="cat-mini__thumb">'
            f'<img src="{esc(cat["image"])}" srcset="{esc(srcset(cat["image"]))}" sizes="64px" alt="{esc(cat["name"])}" width="64" height="64" loading="lazy" decoding="async" />'
            f'<span class="cat-mini__icon" aria-hidden="true">{("<!--icon:" + cat["icon"] + "-->")}</span>'
            f"</span>"
            f'<span><strong>{esc(cat["name"])}</strong>'
            f'<small>{plural(n, singular, plural_form)}</small></span>'
            f'<span class="cat-mini__arrow" aria-hidden="true"><!--icon:arrow--></span>'
            f"</a>"
        )
    # Os comentários acima são substituídos por ícones SVG no fim da montagem.
    body = "\n          ".join(cards)
    return f'''
    <section class="section section--soft">
      <div class="container">
        <div class="section-head" data-reveal>
          <div class="section-head__text">
            <span class="eyebrow"><span data-icon="layers"></span> Continue explorando</span>
            <h2>Outras categorias</h2>
            <p>Precisa de algo de outra área? Veja todas as categorias e encontre o serviço certo.</p>
          </div>
          <a class="btn btn--ghost" href="/categorias">Ver todas <span data-icon="arrow"></span></a>
        </div>
        <div class="other-cats" data-reveal>
          {body}
        </div>
      </div>
    </section>'''


def cta_section(cat: dict) -> str:
    return f'''
    <section class="section">
      <div class="container">
        <div class="cat-cta" data-reveal>
          <div>
            <h2>Precisa resolver algo em {esc(cat["name"])}?</h2>
            <p>Fale com a gente pelo WhatsApp, envie seus documentos e receba orientação sobre prazo e valor. Atendimento de segunda a sexta, das 8:30 às 18h, e aos sábados, das 9h às 13h.</p>
          </div>
          <a class="btn btn--whatsapp js-wa" href="#" target="_blank" rel="noopener" data-wa-message="Olá! Vim pelo site da Kōura Impressões e gostaria de atendimento em {esc(cat["name"])}."><span data-icon="whatsapp"></span> Chamar no WhatsApp</a>
        </div>
      </div>
    </section>'''


def icon_comments_to_markup(text: str) -> str:
    """Troca <!--icon:nome--> por <span data-icon="nome"></span>."""
    return re.sub(r"<!--icon:([a-zA-Z]+)-->", r'<span data-icon="\1"></span>', text)


def extract_banner(src: str, marker_class: str) -> str:
    """Extrai a <section> do banner marcada por marker_class em koura-banners.html."""
    marker = f'<section class="kb kb-banner {marker_class}"'
    start = src.index(marker)
    end = src.index("  </section>", start) + len("  </section>")
    return src[start:end]


def load_banners() -> dict[str, str]:
    """Carrega os banners por página de categoria a partir de banners/koura-banners.html."""
    src = BANNERS_HTML.read_text(encoding="utf-8")
    banners = {}
    for page, cls in BANNER_BY_PAGE.items():
        banner = extract_banner(src, cls)
        # Nessas páginas não existe a âncora #banner-servicos: aponta para o catálogo.
        banner = banner.replace('href="#banner-servicos"', 'href="#servicos"')
        banners[page] = banner
    return banners


def build_page(html_src: str, cat: dict, cats: list[dict], counts: Counter, banners: dict[str, str]) -> str:
    total = sum(counts[item["id"]] for item in cats)
    count = counts[cat["id"]]

    head, rest = html_src.split("</head>", 1)
    hero_image = CATEGORY_HERO_IMAGES.get(cat["id"])
    if hero_image:
        head = re.sub(
            r'href="assets/img/hero-woman\.webp"',
            f'href="{hero_image}"',
            head,
            count=1,
        )
    head = re.sub(
        r'href="assets/css/styles\.css(?:\?v=[^"]*)?"',
        'href="assets/css/styles.css?v=20261222i"',
        head,
        count=1,
    )
    before_main, main_and_after = re.split(r'<main id="inicio"[^>]*>', rest, maxsplit=1)
    _old_main, after_main = main_and_after.split("</main>", 1)

    # Banner da página (entre o hero e o catálogo) + CSS/sprite dos banners
    banner = banners.get(cat["page"], "")
    if banner:
        if BANNERS_CSS_HREF not in head:
            head = head.replace(
                '<link rel="stylesheet" href="assets/css/styles.css" />',
                '<link rel="stylesheet" href="assets/css/styles.css" />\n'
                f'  <link rel="stylesheet" href="{BANNERS_CSS_HREF}" />',
                1,
            )
        if 'id="kb-i-wa"' not in before_main:
            raise SystemExit("Sprite kb-i-* ausente no index.html; os banners precisam dele.")

    # Cabeçalho / rodapé: marca "Categorias" como a seção atual.
    before_main = before_main.replace(' aria-current="page"', "")
    before_main = before_main.replace('<a href="/categorias"', '<a href="/categorias" aria-current="page"', 1)

    before_main = before_main.replace("<body>", f'<body class="page-category" data-category="{esc(cat["id"])}">', 1)

    main = (
        f'<main id="inicio" tabindex="-1">'
        + hero_section(cat, count, total)
        + ("\n" + banner if banner else "")
        + catalog_section(cat, count)
        + other_categories(cats, cat, counts)
        + cta_section(cat)
        + "\n  </main>"
    )
    main = icon_comments_to_markup(main)

    title = f'{cat["name"]} | Kōura Impressões'
    desc = cat["desc"]
    clean_page = cat["page"][:-5] if cat["page"].endswith(".html") else cat["page"]
    page_url = f'{SITE_URL}/{clean_page}'
    head = re.sub(r"<title>.*?</title>", f"<title>{esc(title)}</title>", head, count=1, flags=re.S)
    head = re.sub(
        r'<meta name="description" content="[^"]*" />',
        f'<meta name="description" content="{esc(desc)}" />',
        head,
        count=1,
    )
    head = re.sub(
        r'<link rel="canonical" href="[^"]*" />',
        f'<link rel="canonical" href="{esc(page_url)}" />',
        head,
        count=1,
    )
    head = re.sub(
        r'<meta property="og:title" content="[^"]*" />',
        f'<meta property="og:title" content="{esc(title)}" />',
        head,
        count=1,
    )
    head = re.sub(
        r'<meta property="og:description" content="[^"]*" />',
        f'<meta property="og:description" content="{esc(desc)}" />',
        head,
        count=1,
    )
    head = re.sub(
        r'<meta property="og:url" content="[^"]*" />',
        f'<meta property="og:url" content="{esc(page_url)}" />',
        head,
        count=1,
    )
    head = re.sub(
        r'<meta name="twitter:title" content="[^"]*" />',
        f'<meta name="twitter:title" content="{esc(title)}" />',
        head,
        count=1,
    )
    head = re.sub(
        r'<meta name="twitter:description" content="[^"]*" />',
        f'<meta name="twitter:description" content="{esc(desc)}" />',
        head,
        count=1,
    )
    og_url = f'{SITE_URL}/assets/img/og/og-{clean_page}.jpg?v={OG_VERSION}'
    head = re.sub(
        r'(<meta property="og:image" content=")[^"]*(")',
        rf'\1{esc(og_url)}\2',
        head,
        count=1,
    )
    head = re.sub(
        r'(<meta name="twitter:image" content=")[^"]*(")',
        rf'\1{esc(og_url)}\2',
        head,
        count=1,
    )
    head = re.sub(
        r'(<meta property="og:image:alt" content=")[^"]*(")',
        rf'\1{esc(title)}\2',
        head,
        count=1,
    )
    head = re.sub(
        r'(<meta name="twitter:image:alt" content=")[^"]*(")',
        rf'\1{esc(title)}\2',
        head,
        count=1,
    )

    # JSON-LD: a página de categoria tem seu próprio breadcrumb e não exibe o FAQ da home.
    breadcrumb = (
        '"itemListElement": [\n'
        f'          {{ "@type": "ListItem", "position": 1, "name": "Início", "item": "{SITE_URL}/" }},\n'
        f'          {{ "@type": "ListItem", "position": 2, "name": "Categorias", "item": "{SITE_URL}/categorias" }},\n'
        f'          {{ "@type": "ListItem", "position": 3, "name": "{esc(cat["name"])}", "item": "{esc(page_url)}" }}\n'
        '        ]'
    )
    after_main = re.sub(
        r'"itemListElement":\s*\[[^\]]*\]', breadcrumb, after_main, count=1
    )
    after_main = re.sub(
        r'"@id": "[^"]*#breadcrumb"',
        f'"@id": "{esc(page_url)}#breadcrumb"',
        after_main,
        count=1,
    )
    after_main = re.sub(
        r',\s*\{\s*"@type": "FAQPage".*?\n      \}\n    \]',
        "\n    ]",
        after_main,
        count=1,
        flags=re.S,
    )

    return head + "</head>" + before_main + main + after_main


def main() -> None:
    src = INDEX.read_text(encoding="utf-8")
    if src.count("</main>") != 1:
        raise SystemExit("index.html precisa ter exatamente um </main>")
    cats = load_categories()
    counts = load_counts()
    banners = load_banners()

    missing = [c["id"] for c in cats if counts[c["id"]] == 0]
    if missing:
        raise SystemExit(f"Categorias sem serviços: {', '.join(missing)}")

    for cat in cats:
        out = ROOT / cat["page"]
        out.write_text(build_page(src, cat, cats, counts, banners), encoding="utf-8")
        print(f"gerado {out.name} ({counts[cat['id']]} serviços)")


if __name__ == "__main__":
    main()
