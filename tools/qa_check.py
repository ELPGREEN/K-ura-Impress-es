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
    "assets/js/app.js","assets/js/config.js","assets/js/icons.js","assets/js/services.js","assets/js/novidades.js",
    "conta.js","admin.js",
    "api/_lib/redis.js","api/_lib/auth.js","api/_lib/orders-store.js","api/_lib/order-pricing.js",
    "api/auth.js","api/customer-auth.js","api/orders.js","api/expenses.js","api/customers.js","api/health.js","api/catalog.js","api/news.js","api/audit.js",
    "api/_lib/audit.js","api/_lib/rbac.js","api/_lib/users.js",
    "api/users.js",
    "templates/prontos/curriculo-objetivo/app.js",
]
REQUIRED = [
    "index.html","conta.html","admin.html","novidades.html","privacidade.html","termos.html","sitemap.xml","robots.txt","vercel.json",
    "api/auth.js","api/customer-auth.js","api/orders.js","api/expenses.js","api/customers.js","api/health.js","api/catalog.js","api/news.js","api/audit.js",
    "api/_lib/audit.js","api/users.js","api/_lib/users.js","api/_lib/rbac.js",
    "api/_lib/catalog-base.json","tools/build_catalog_base.py","tools/backup_snapshot.py","tools/restore_snapshot.py",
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
    results = [check_js(), check_html(), check_links(), check_required(), check_catalog_sync()]
    ok = all(results)
    print("RESULTADO:", "TUDO OK" if ok else "FALHAS ENCONTRADAS")
    sys.exit(0 if ok else 1)

if __name__ == "__main__":
    main()
