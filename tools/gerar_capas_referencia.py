#!/usr/bin/env python3
"""Gera capas próprias para os livros de referência sem capa comercial.

Uso:
    python3 tools/gerar_capas_referencia.py [--limit N] [--force]
"""
from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
STOCK = ROOT / "biblioteca" / "estoque.csv"
CATS = ROOT / "biblioteca" / "categorias.json"
OUT = ROOT / "biblioteca" / "capas-referencia"
W, H = 300, 428
GREEN = (7, 44, 39)
GREEN2 = (14, 75, 69)
GOLD = (233, 167, 38)
CREAM = (247, 245, 239)
MUTED = (205, 227, 220)
FONT_TITLE = ROOT / "assets" / "fonts" / "Poppins-SemiBold.ttf"
FONT_BODY = ROOT / "assets" / "fonts" / "Urbanist-Regular.ttf"


def wrap(draw, text, font, max_width):
    lines, current = [], ""
    for word in str(text or "").split():
        attempt = f"{current} {word}".strip()
        if draw.textlength(attempt, font=font) <= max_width or not current:
            current = attempt
        else:
            lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def make(book, category_name):
    img = Image.new("RGB", (W, H), GREEN)
    draw = ImageDraw.Draw(img)
    for y in range(H):
        t = y / H
        draw.line([(0, y), (W, y)], fill=tuple(int(GREEN[i] + (GREEN2[i] - GREEN[i]) * t) for i in range(3)))
    for x in range(-H, W, 22):
        draw.line([(x, 0), (x + H, H)], fill=(255, 255, 255, 8), width=1)

    draw.rounded_rectangle([18, 18, 70, 22], radius=2, fill=GOLD)
    draw.text((18, 30), "KŌURA LIVRARIA", font=ImageFont.truetype(str(FONT_BODY), 8), fill=GOLD)
    draw.text((18, 50), category_name.upper()[:34], font=ImageFont.truetype(str(FONT_BODY), 8), fill=MUTED)

    size = 26
    while size >= 15:
        title_font = ImageFont.truetype(str(FONT_TITLE), size)
        lines = wrap(draw, book["titulo"], title_font, W - 36)
        if len(lines) <= 6:
            break
        size -= 1
    y = 86
    for line in lines[:6]:
        draw.text((18, y), line, font=title_font, fill=CREAM)
        y += int(size * 1.12)

    y += 10
    author_font = ImageFont.truetype(str(FONT_BODY), 12)
    for line in wrap(draw, book["autor"], author_font, W - 36)[:2]:
        draw.text((18, y), line, font=author_font, fill=GOLD)
        y += 16

    draw.line([(18, H - 34), (W - 18, H - 34)], fill=(255, 255, 255, 30), width=1)
    draw.text((18, H - 26), "ACERVO · EXEMPLAR FÍSICO", font=ImageFont.truetype(str(FONT_BODY), 7), fill=MUTED)
    return img


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    categories = {c["id"]: c["name"] for c in json.loads(CATS.read_text(encoding="utf-8"))}
    with STOCK.open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle, delimiter=";"))
    fields = list(rows[0].keys())
    done = 0
    for row in rows:
        if not row["id"].startswith("ref-"):
            continue
        if args.limit and done >= args.limit:
            break
        target = OUT / f"{row['id']}.jpg"
        if target.exists() and not args.force:
            row["capa"] = str(target.relative_to(ROOT))
            row["capa_fonte"] = "Capa própria do acervo"
            done += 1
            continue
        make(row, categories.get(row["categoria"], "Livraria")).save(
            target, "JPEG", quality=80, optimize=True, progressive=True
        )
        row["capa"] = str(target.relative_to(ROOT))
        row["capa_fonte"] = "Capa própria do acervo"
        done += 1
        if done % 100 == 0:
            print(f"{done} capas geradas...")

    with STOCK.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, delimiter=";", extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
    size = sum(path.stat().st_size for path in OUT.glob("*.jpg")) / 1024 / 1024
    print(f"geradas/atualizadas: {done} · pasta: {size:.1f} MB")


if __name__ == "__main__":
    main()
