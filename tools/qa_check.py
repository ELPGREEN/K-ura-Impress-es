#!/usr/bin/env python3
"""Checagem estática do projeto (sem servidor).

Uso: python3 tools/qa_check.py
"""
from __future__ import annotations

import glob
import json
import os
import re
import sys
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)

VOID = {"area","base","br","col","embed","hr","img","input","link","meta","param","source","track","wbr"}
JS_FILES = [
    "assets/js/app.js","assets/js/affiliates.js","assets/js/calculadora.js","assets/js/pix.js","assets/js/config.js","assets/js/icons.js","assets/js/services.js","assets/js/novidades.js",
    "conta.js","admin.js","assets/js/livraria.js",
    "api/_lib/redis.js","api/_lib/auth.js","api/_lib/orders-store.js","api/_lib/order-pricing.js",
    "api/_lib/mercadolivre.js","api/_lib/ml-store.js","api/_lib/supplier-costs.js",
    "api/[...path].js",
    "api/_handlers/affiliates.js",
    "api/_handlers/audit.js",
    "api/_handlers/auth.js",
    "api/_handlers/catalog.js",
    "api/_handlers/customer-auth.js",
    "api/_handlers/customers.js",
    "api/_handlers/expenses.js",
    "api/_handlers/health.js",
    "api/_handlers/images.js",
    "api/_handlers/mercadolivre.js",
    "api/_handlers/mercadopago.js",
    "api/_handlers/news.js",
    "api/_handlers/orders.js",
    "api/_handlers/print-orders.js","api/_handlers/settings.js","api/_handlers/livraria-page.js",
    "api/_handlers/users.js",
    "api/_lib/audit.js","api/_lib/rbac.js","api/_lib/users.js","api/_lib/print-prices.js",
    "templates/prontos/curriculo-objetivo/app.js",
]
REQUIRED = [
    "index.html","conta.html","admin.html","novidades.html","livraria-page.html","privacidade.html","termos.html","sitemap.xml","robots.txt","vercel.json",
    "api/[...path].js",
    "api/_handlers/affiliates.js",
    "api/_handlers/audit.js",
    "api/_handlers/auth.js",
    "api/_handlers/catalog.js",
    "api/_handlers/customer-auth.js",
    "api/_handlers/customers.js",
    "api/_handlers/expenses.js",
    "api/_handlers/health.js",
    "api/_handlers/images.js",
    "api/_handlers/mercadolivre.js",
    "api/_handlers/mercadopago.js",
    "api/_handlers/news.js",
    "api/_handlers/orders.js",
    "api/_handlers/print-orders.js","api/_handlers/settings.js","api/_handlers/livraria-page.js",
    "api/_handlers/users.js",
    "api/_lib/audit.js","api/_lib/users.js","api/_lib/rbac.js","api/_lib/print-prices.js",
    "api/_lib/catalog-base.json","api/_lib/books-base.json","biblioteca/estoque.csv","biblioteca/categorias.json","assets/js/livraria.js","tools/build_biblioteca.py","tools/build_catalog_base.py","tools/build_planilhas.py","tools/build_logo_source.py","assets/img/koura-logo-oficial.png","assets/img/koura-logo-compact.webp","assets/js/vendor/qrcode.js","docs/manual-admin-koura.pdf","planilhas/Koura-Estoque.xlsx","planilhas/README.md","tools/build_og_images.py","tools/backup_snapshot.py","tools/restore_snapshot.py",
    "banners/koura-banners.css","templates/INDEX.md","docs/PENDENCIAS.md",
]

class HTMLCheck(HTMLParser):
    def __init__(self):
        super().__init__()
        self.stack = []
        self.errors = []
    def handle_starttag(self, tag, attrs):
        if tag not in VOID:
            self.stack.append(tag)
    def handle_endtag(self, tag):
        if tag in VOID:
            return
        if self.stack and self.stack[-1] == tag:
            self.stack.pop()
        else:
            self.errors.append(tag)
    @property
    def ok(self):
        return not self.errors and not [t for t in self.stack if t not in ("html","body")]

def check_js():
    try:
        import quickjs
    except ImportError:
        print("• JS: quickjs não instalado — pulando (pip install quickjs)")
        return True
    ctx = quickjs.Context()
    ok = True
    for f in JS_FILES:
        if not os.path.exists(f):
            print(f"  ✗ ausente: {f}"); ok = False; continue
        src = open(f, encoding="utf-8").read()
        try:
            ctx.eval("(function(){ var s = " + json.dumps(src) + "; return new Function(s); })()")
        except Exception as e:
            print(f"  ✗ sintaxe {f}: {str(e)[:140]}"); ok = False
    print("• JS:", "OK" if ok else "FALHAS")
    return ok

def check_html():
    ok = True
    files = sorted(glob.glob("*.html") + glob.glob("templates/prontos/*/*.html"))
    for f in files:
        c = HTMLCheck()
        c.feed(open(f, encoding="utf-8").read())
        if not c.ok:
            print(f"  ✗ HTML {f}: err={c.errors} abertos={c.stack}"); ok = False
    print(f"• HTML ({len(files)} arquivos):", "OK" if ok else "FALHAS")
    return ok

def check_links():
    ok = True
    ids = {}
    files = glob.glob("*.html") + glob.glob("templates/prontos/*/*.html")
    for f in files:
        ids[f] = set(re.findall(r'id="([^"]+)"', open(f, encoding="utf-8").read()))
    for f in files:
        src = open(f, encoding="utf-8").read()
        for m in re.finditer(r'(?:href|src)="([^"]+)"', src):
            u = m.group(1)
            if u.startswith(("http", "#", "mailto:", "tel:", "data:", "//", "javascript:")):
                if u.startswith("#") and len(u) > 1 and u[1:] not in ids[f]:
                    print(f"  ✗ âncora {f} -> {u}"); ok = False
                continue
            parts = urlsplit(unquote(u))
            path = parts.path.lstrip("/")
            frag = parts.fragment
            full = os.path.normpath(os.path.join(os.path.dirname(f), path)) if not os.path.isabs(path) else path
            target = full if os.path.exists(full) else path
            # Rota pública /livraria é servida pela função de ativação.
            if target in ("livraria", "livraria/"):
                target = "livraria-page.html"
            # Rotas limpas (cleanUrls/rewrites): /conta -> conta.html, / -> index.html
            if not os.path.exists(target) and not target.endswith((".html", ".css", ".js", ".webp", ".jpg", ".png", ".svg", ".xml", ".txt", ".json")):
                candidate = os.path.join(target, "index.html") if os.path.isdir(target) else target + ".html"
                if os.path.exists(candidate):
                    target = candidate
                elif target in ("", "."):
                    target = "index.html"
            if not os.path.exists(target):
                print(f"  ✗ link {f} -> {u}"); ok = False
            elif frag and full in ids and frag not in ids[full]:
                print(f"  ✗ âncora {f} -> {u}"); ok = False
    print("• Links/âncoras:", "OK" if ok else "FALHAS")
    return ok

def check_required():
    ok = True
    for f in REQUIRED:
        if not os.path.exists(f):
            print(f"  ✗ ausente: {f}"); ok = False
    print("• Arquivos críticos:", "OK" if ok else "FALHAS")
    return ok

def check_social_meta():
    """Valida SEO/Open Graph das páginas públicas e o noindex das privadas."""
    site = "https://kouradigital.com"
    private = {"admin.html", "conta.html"}
    required = [
        "description", "og:title", "og:description", "og:image",
        "og:image:width", "og:image:height", "og:image:type", "og:image:alt",
        "og:url", "og:site_name", "og:locale", "twitter:card",
        "twitter:image", "twitter:image:alt", "canonical",
    ]
    ok = True
    used = {}
    titles = {}
    descriptions = {}
    for f in sorted(glob.glob("*.html")):
        src = open(f, encoding="utf-8").read()
        if f in private:
            if not re.search(r'<meta name="robots" content="[^"]*noindex', src):
                print(f"  ✗ {f}: página privada sem noindex"); ok = False
            continue
        missing = []
        for key in required:
            if key == "canonical":
                if not re.search(r'<link rel="canonical" href="https?://[^"]+"', src):
                    missing.append(key)
                continue
            pattern = (rf'<meta property="{re.escape(key)}" content="([^"]*)"'
                       if key.startswith("og:")
                       else rf'<meta name="{re.escape(key)}" content="([^"]*)"')
            if not re.search(pattern, src):
                missing.append(key)
        if missing:
            print(f"  ✗ {f}: meta ausente -> {', '.join(missing)}"); ok = False
            continue
        title = re.search(r"<title>(.*?)</title>", src, re.S)
        title = title.group(1).strip() if title else ""
        desc = re.search(r'<meta name="description" content="([^"]*)"', src)
        desc = desc.group(1).strip() if desc else ""
        if not (15 <= len(title) <= 65):
            print(f"  ✗ {f}: título com {len(title)} caracteres (ideal 15–65)"); ok = False
        if not (50 <= len(desc) <= 165):
            print(f"  ✗ {f}: description com {len(desc)} caracteres (ideal 50–165)"); ok = False
        if title in titles:
            print(f"  ✗ {f}: título repetido com {titles[title]}"); ok = False
        titles[title] = f
        if desc in descriptions:
            print(f"  ✗ {f}: description repetida com {descriptions[desc]}"); ok = False
        descriptions[desc] = f
        if len(re.findall(r"<h1\b", src)) != 1:
            print(f"  ✗ {f}: deve ter exatamente um <h1>"); ok = False
        card = re.search(r'<meta name="twitter:card" content="([^"]*)"', src)
        if not card or card.group(1) != "summary_large_image":
            print(f"  ✗ {f}: twitter:card deve ser summary_large_image"); ok = False
        img_type = re.search(r'<meta property="og:image:type" content="([^"]*)"', src)
        if not img_type or not img_type.group(1).startswith("image/"):
            print(f"  ✗ {f}: og:image:type inválido"); ok = False
        img = re.search(r'<meta property="og:image" content="([^"]+)"', src)
        img = img.group(1) if img else ""
        twitter_img = re.search(r'<meta name="twitter:image" content="([^"]+)"', src)
        if twitter_img and twitter_img.group(1) != img:
            print(f"  ✗ {f}: twitter:image diferente de og:image"); ok = False
        for block in re.findall(r'<script type="application/ld\+json">(.*?)</script>', src, re.S):
            try:
                json.loads(block)
            except Exception as exc:
                print(f"  ✗ {f}: JSON-LD inválido ({exc})"); ok = False
        if not img.startswith(site + "/assets/img/"):
            print(f"  ✗ {f}: og:image não é URL absoluta do site ({img})"); ok = False
            continue
        canonical = re.search(r'<link rel="canonical" href="([^"]+)"', src)
        canonical = canonical.group(1) if canonical else ""
        if not canonical.startswith(site):
            print(f"  ✗ {f}: canonical fora do domínio ({canonical})"); ok = False
        breadcrumb = re.search(r'"@id": "([^"]+#breadcrumb)"', src)
        if breadcrumb and canonical and breadcrumb.group(1) != f"{canonical}#breadcrumb":
            print(f"  ✗ {f}: breadcrumb @id não corresponde ao canonical"); ok = False
        local = img.split("?")[0].replace(site + "/", "")
        if not os.path.exists(local):
            print(f"  ✗ {f}: og:image local ausente ({local})"); ok = False
            continue
        size = os.path.getsize(local)
        if size > 600 * 1024:
            print(f"  ✗ {f}: og:image acima de 600 KB ({size // 1024} KB)"); ok = False
        if local in used:
            print(f"  ✗ {f}: og:image repetida com {used[local]}"); ok = False
        used[local] = f
        try:
            from PIL import Image
            with Image.open(local) as im:
                if im.size != (1200, 630):
                    print(f"  ✗ {f}: og:image {im.size} (esperado 1200x630)"); ok = False
        except ImportError:
            pass
        except Exception as exc:
            print(f"  ✗ {f}: og:image inválida ({exc})"); ok = False

    # Domínio antigo e base canônica do JavaScript.
    legacy = []
    for pattern in ("*.html", "assets/js/*.js", "sitemap.xml", "robots.txt"):
        for path in glob.glob(pattern):
            try:
                if "vercel.app" in open(path, encoding="utf-8").read():
                    legacy.append(path)
            except OSError:
                pass
    if legacy:
        print(f"  ✗ domínio antigo vercel.app em: {', '.join(legacy)}"); ok = False
    try:
        config = open("assets/js/config.js", encoding="utf-8").read()
        if 'siteUrl: "https://kouradigital.com"' not in config:
            print("  ✗ assets/js/config.js sem siteUrl canônico"); ok = False
    except OSError:
        ok = False

    print("• SEO/Open Graph:", "OK" if ok else "FALHAS")
    return ok

def check_catalog_sync():
    """Garante que o JSON usado pelas APIs tem os mesmos serviços da loja."""
    base_file = "api/_lib/catalog-base.json"
    if not os.path.exists(base_file):
        print("• Catálogo base: FALHAS (JSON ausente)")
        return False
    try:
        base = json.load(open(base_file, encoding="utf-8"))
    except Exception as exc:
        print(f"• Catálogo base: FALHAS (JSON inválido: {exc})")
        return False
    src = open("assets/js/services.js", encoding="utf-8").read()
    block = src.split("window.SERVICES = [", 1)[1]
    live = re.findall(r'\n\s{4}id:\s*"([^"]+)",\n\s{4}name:\s*"([^"]+)"', block)
    books_file = "api/_lib/books-base.json"
    books = json.load(open(books_file, encoding="utf-8")) if os.path.exists(books_file) else []
    live = live + [(item.get("id"), item.get("name")) for item in books]
    base_pairs = [(item.get("id"), item.get("name")) for item in base]
    if live != base_pairs:
        live_ids = [pair[0] for pair in live]
        base_ids = [pair[0] for pair in base_pairs]
        missing = [i for i in live_ids if i not in base_ids]
        extra = [i for i in base_ids if i not in live_ids]
        print(f"• Catálogo base: FALHAS (faltam={missing} extras={extra})")
        print("  Rode: python3 tools/build_catalog_base.py")
        return False
    print(f"• Catálogo base: OK ({len(base)} serviços)")
    return True

def main():
    print("== QA Kōura Impressões ==")
    results = [check_js(), check_html(), check_links(), check_required(), check_social_meta(), check_catalog_sync()]
    ok = all(results)
    print("RESULTADO:", "TUDO OK" if ok else "FALHAS ENCONTRADAS")
    sys.exit(0 if ok else 1)

if __name__ == "__main__":
    main()
