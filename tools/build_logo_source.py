#!/usr/bin/env python3
"""Processa a logo oficial (JPG) em PNG/WebP transparentes e favicons."""
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "img"
SRC = OUT / "koura-logo-original.jpg"
CREAM = (247, 245, 239)

# Faixas verticais da arte original (1254x1254)
FULL_BOX = (107, 329, 1168, 912)
COMPACT_BOX = (107, 329, 1168, 844)
MARK_BOX = (107, 322, 566, 690)


def transparent(img: Image.Image) -> Image.Image:
    img = img.convert("RGBA")
    pix = img.load()
    W, H = img.size
    for y in range(H):
        for x in range(W):
            r, g, b, a = pix[x, y]
            diff = max(abs(r - 248), abs(g - 247), abs(b - 245))
            if diff < 8:
                a = 0
            elif diff < 30:
                a = int((diff - 8) / 22 * 255)
            else:
                a = 255
            pix[x, y] = (r, g, b, a)
    return img


def trimmed(img: Image.Image, box, pad=24) -> Image.Image:
    part = img.crop(box)
    bbox = part.getbbox()
    if bbox:
        part = part.crop(bbox)
    return ImageOps.expand(part, border=pad, fill=(0, 0, 0, 0))


def square(img: Image.Image, size=512, pad=24) -> Image.Image:
    bbox = img.getbbox()
    if bbox:
        img = img.crop(bbox)
    ratio = min((size - pad * 2) / img.width, (size - pad * 2) / img.height)
    img = img.resize((max(1, int(img.width * ratio)), max(1, int(img.height * ratio))), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(img, ((size - img.width) // 2, (size - img.height) // 2))
    return canvas


def main():
    base = transparent(Image.open(SRC))
    full = trimmed(base, FULL_BOX, 30)
    compact = trimmed(base, COMPACT_BOX, 24)
    mark = square(trimmed(base, MARK_BOX, 10))

    full.save(OUT / "koura-logo-oficial.png", "PNG", optimize=True)
    full.save(OUT / "koura-logo-oficial.webp", "WEBP", quality=92, method=6)
    compact.save(OUT / "koura-logo-compact.png", "PNG", optimize=True)
    compact.save(OUT / "koura-logo-compact.webp", "WEBP", quality=92, method=6)
    mark.save(OUT / "koura-logo-mark.png", "PNG", optimize=True)
    mark.save(OUT / "koura-logo-mark.webp", "WEBP", quality=92, method=6)

    favicon = Image.new("RGBA", (512, 512), CREAM + (255,))
    favicon.alpha_composite(mark)
    favicon.resize((64, 64), Image.LANCZOS).save(ROOT / "favicon.png", "PNG", optimize=True)
    favicon.resize((180, 180), Image.LANCZOS).convert("RGB").save(ROOT / "apple-touch-icon.png", "PNG", optimize=True)

    for name in ["koura-logo-oficial.png", "koura-logo-oficial.webp", "koura-logo-compact.png", "koura-logo-compact.webp", "koura-logo-mark.png"]:
        p = OUT / name
        print(f"{p.relative_to(ROOT)} · {p.stat().st_size // 1024} KB · {Image.open(p).size}")


if __name__ == "__main__":
    main()
