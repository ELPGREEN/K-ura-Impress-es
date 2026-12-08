#!/usr/bin/env python3
"""Gera a livraria física a partir de biblioteca/estoque.csv.

Uso:
    python3 tools/build_biblioteca.py [--force]

Saídas:
    biblioteca/catalogo.json
    biblioteca/capas/<id>.jpg (capas ilustrativas próprias)
    assets/js/livraria-data.js
    api/_lib/books-base.json
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import unicodedata
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
BIB = ROOT / "biblioteca"
CSV_FILE = BIB / "estoque.csv"
CATS_FILE = BIB / "categorias.json"
COVERS = BIB / "capas"
JS_OUT = ROOT / "assets" / "js" / "livraria-data.js"
JSON_OUT = BIB / "catalogo.json"
BASE_OUT = ROOT / "api" / "_lib" / "books-base.json"

W, H = 700, 1000
GREEN = (7, 44, 39)
GREEN_SOFT = (14, 75, 69)
GOLD = (233, 167, 38)
CREAM = (247, 245, 239)
WHITE = (255, 255, 255)
MUTED = (205, 227, 220)
INK = (11, 27, 51)

FONT_TITLE = ROOT / "assets" / "fonts" / "Poppins-SemiBold.ttf"
FONT_BODY = ROOT / "assets" / "fonts" / "Inter.ttf"
FONT_REG = ROOT / "assets" / "fonts" / "Urbanist-Regular.ttf"


def slug(value: str) -> str:
    value = unicodedata.normalize("NFD", value).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")


def money(value: str):
    text = str(value or "").strip().replace("R$", "").replace(" ", "")
    if not text:
        return None
    if "," in text and "." in text:
        text = text.replace(".", "").replace(",", ".")
    elif "," in text:
        text = text.replace(",", ".")
    try:
        number = float(text)
    except ValueError:
        return None
    return round(number, 2) if number >= 0 else None


def integer(value: str, default: int = 0) -> int:
    try:
        return max(0, int(str(value or "").strip()))
    except ValueError:
        return default


def yes(value: str) -> bool:
    return str(value or "").strip().lower() in {"sim", "s", "1", "true", "yes", "on"}


def wrap(draw: ImageDraw.ImageDraw, text: str, font, max_width: int) -> list[str]:
    lines: list[str] = []
    current = ""
    for word in text.split():
        attempt = f"{current} {word}".strip()
        if draw.textlength(attempt, font=font) <= max_width or not current:
            current = attempt
        else:
            lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def tracked(draw: ImageDraw.ImageDraw, xy, text: str, font, fill, tracking: int = 2):
    x, y = xy
    for char in text:
        draw.text((x, y), char, font=font, fill=fill)
        x += draw.textlength(char, font=font) + tracking


def cover(book: dict, category: dict) -> Path:
    out = ROOT / book["capa"]
    out.parent.mkdir(parents=True, exist_ok=True)
    img = Image.new("RGB", (W, H), GREEN)
    draw = ImageDraw.Draw(img)

    # Fundo em degradê e padrão discreto.
    for y in range(H):
        t = y / H
        color = tuple(int(GREEN[i] + (GREEN_SOFT[i] - GREEN[i]) * t) for i in range(3))
        draw.line([(0, y), (W, y)], fill=color)
    for x in range(-H, W, 44):
        draw.line([(x, 0), (x + H, H)], fill=(255, 255, 255, 8), width=1)
    draw.ellipse([W - 250, -160, W + 120, 210], outline=(233, 167, 38, 40), width=2)
    draw.ellipse([-160, H - 320, 220, H + 60], outline=(83, 192, 168, 35), width=2)

    # Cabeçalho.
    draw.rounded_rectangle([48, 48, 190, 58], radius=5, fill=GOLD)
    tracked(draw, (48, 74), "KŌURA LIVRARIA", ImageFont.truetype(str(FONT_TITLE), 15), GOLD, 2)

    # Categoria.
    draw.text((48, 128), category["name"].upper(), font=ImageFont.truetype(str(FONT_TITLE), 17), fill=MUTED)
    draw.line([(48, 156), (W - 48, 156)], fill=(255, 255, 255, 28), width=1)

    # Título com ajuste de corpo.
    title_font = None
    lines: list[str] = []
    size = 62
    while size >= 34:
        title_font = ImageFont.truetype(str(FONT_TITLE), size)
        lines = wrap(draw, book["titulo"], title_font, W - 96)
        if len(lines) <= 5:
            break
        size -= 2
    y = 210
    for line in lines[:5]:
        draw.text((48, y), line, font=title_font, fill=WHITE)
        y += int(size * 1.12)

    # Autor.
    y += 18
    author_font = ImageFont.truetype(str(FONT_REG), 30)
    for line in wrap(draw, book["autor"], author_font, W - 96)[:2]:
        draw.text((50, y), line, font=author_font, fill=GOLD)
        y += 38

    # Rodapé.
    draw.line([(48, H - 150), (W - 48, H - 150)], fill=(255, 255, 255, 30), width=1)
    draw.text((48, H - 120), "EXEMPLAR FÍSICO", font=ImageFont.truetype(str(FONT_TITLE), 16), fill=CREAM)
    draw.text((48, H - 94), "Consulte condição e disponibilidade", font=ImageFont.truetype(str(FONT_REG), 20), fill=MUTED)
    draw.text((48, H - 56), "kouradigital.com/livraria", font=ImageFont.truetype(str(FONT_BODY), 18), fill=GOLD)

    img.save(out, "JPEG", quality=86, optimize=True, progressive=True)
    return out


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--force", action="store_true", help="Regerar todas as capas")
    args = parser.parse_args()

    categories = json.loads(CATS_FILE.read_text(encoding="utf-8"))
    by_id = {category["id"]: category for category in categories}

    with CSV_FILE.open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle, delimiter=";"))

    books = []
    services = []
    seen = set()
    for index, row in enumerate(rows, 1):
        book_id = str(row.get("id") or "").strip()
        title = str(row.get("titulo") or "").strip()
        author = str(row.get("autor") or "").strip()
        cat_id = str(row.get("categoria") or "").strip()
        if not book_id or not title or not author:
            raise SystemExit(f"Linha {index}: id, título e autor são obrigatórios.")
        if book_id in seen:
            raise SystemExit(f"ID duplicado: {book_id}")
        seen.add(book_id)
        if cat_id not in by_id:
            raise SystemExit(f"Linha {index}: categoria inválida ({cat_id}).")

        category = by_id[cat_id]
        price = money(row.get("preco"))
        cost = money(row.get("custo"))
        stock = integer(row.get("estoque"))
        condition = str(row.get("condicao") or "a-confirmar").strip()
        condition_label = {"novo": "Novo", "usado": "Usado"}.get(condition, "Condição a confirmar")
        active = yes(row.get("ativo", "sim"))
        featured = yes(row.get("destaque"))
        pages = integer(row.get("paginas"))
        cover_path = str(row.get("capa") or "").strip()
        if not cover_path and active:
            cover_path = f"biblioteca/capas/{book_id}.jpg"
        cover_url = str(row.get("capa_url") or "").strip()
        cover_source = str(row.get("capa_fonte") or "").strip()

        book = {
            "id": book_id,
            "titulo": title,
            "autor": author,
            "categoria": cat_id,
            "categoriaNome": category["name"],
            "editora": str(row.get("editora") or "").strip(),
            "ano": str(row.get("ano") or "").strip(),
            "isbn": str(row.get("isbn") or "").strip(),
            "idioma": str(row.get("idioma") or "Português").strip(),
            "paginas": pages,
            "condicao": condition,
            "condicaoLabel": condition_label,
            "preco": price,
            "custo": cost,
            "estoque": stock,
            "sku": str(row.get("sku") or "").strip(),
            "localizacao": str(row.get("localizacao") or "").strip(),
            "capa": cover_path,
            "capaUrl": cover_url,
            "capaFonte": cover_source,
            "descricao": str(row.get("descricao") or "").strip(),
            "ativo": active,
            "destaque": featured,
        }
        books.append(book)

        details = [f"Autor: {author}"]
        if book["editora"]:
            details.append(f"Editora: {book['editora']}")
        if pages:
            details.append(f"{pages} páginas")
        if book["isbn"]:
            details.append(f"ISBN: {book['isbn']}")
        details.append(f"Condição: {condition_label}")
        if book["sku"]:
            details.append(f"SKU: {book['sku']}")

        if active:
            services.append(
                {
                    "id": book_id,
                "name": title,
                "short": f"{author} · {category['name']}",
                "desc": book["descricao"],
                "category": "livros",
                "price": price,
                "unit": "por exemplar",
                "icon": "book",
                "image": cover_url or cover_path,
                "imageFallback": cover_path,
                "details": details,
                "book": True,
                "bookCategory": cat_id,
                "author": author,
                "publisher": book["editora"],
                "year": book["ano"],
                "isbn": book["isbn"],
                "pages": pages,
                "condition": condition,
                "stock": stock,
                "sku": book["sku"],
                "location": book["localizacao"],
                "featured": featured,
                "badge": condition_label,
                "active": active,
            }
        )

    for book in books:
        if not book.get("ativo"):
            continue
        if not book.get("capa"):
            continue
        path = ROOT / book["capa"]
        if args.force or not path.exists():
            cover(book, by_id[book["categoria"]])
            print(f"capa {book['capa']}")

    JSON_OUT.write_text(json.dumps(books, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    BASE_OUT.write_text(json.dumps(services, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    js = (
        "/* Gerado por tools/build_biblioteca.py — edite biblioteca/estoque.csv. */\n"
        "window.LIVRARIA_CATEGORIES = "
        + json.dumps(categories, ensure_ascii=False, separators=(",", ":"))
        + ";\n\nwindow.LIVRARIA_BOOKS = "
        + json.dumps(services, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )
    JS_OUT.write_text(js, encoding="utf-8")

    print(f"biblioteca: {len(books)} livros · {len(services)} ativos · {len(categories)} categorias")
    print(f"gerado {JSON_OUT.relative_to(ROOT)}")
    print(f"gerado {BASE_OUT.relative_to(ROOT)}")
    print(f"gerado {JS_OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
