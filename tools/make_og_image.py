#!/usr/bin/env python3
"""Gera a imagem de compartilhamento (Open Graph) 1200x630 da Kōura Impressões."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "img" / "og" / "og-home.jpg"

W, H = 1200, 630
EMERALD_DARK = (10, 61, 53)
EMERALD = (20, 83, 66)
GOLD = (229, 165, 66)
GOLD_SOFT = (255, 231, 186)
WHITE = (255, 255, 255)
MUTED = (209, 228, 222)

FONT_DIR = ROOT / "assets" / "fonts"


def font(name: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONT_DIR / name), size)


def gradient_background() -> Image.Image:
    img = Image.new("RGB", (W, H), EMERALD_DARK)
    px = img.load()
    for y in range(H):
        for x in range(W):
            t = (x / W) * 0.65 + (y / H) * 0.35
            r = int(EMERALD_DARK[0] + (EMERALD[0] - EMERALD_DARK[0]) * t)
            g = int(EMERALD_DARK[1] + (EMERALD[1] - EMERALD_DARK[1]) * t)
            b = int(EMERALD_DARK[2] + (EMERALD[2] - EMERALD_DARK[2]) * t)
            px[x, y] = (r, g, b)
    return img


def draw_glow(img: Image.Image) -> None:
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.ellipse((690, -160, 1370, 520), fill=(229, 165, 66, 34))
    d.ellipse((820, 20, 1330, 530), fill=(255, 231, 186, 26))
    layer = layer.filter(ImageFilter.GaussianBlur(90))
    img.alpha_composite(layer)


def draw_rings(img: Image.Image) -> None:
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for cx, cy, r in ((1030, 285, 250), (1030, 285, 300), (1030, 285, 350)):
        d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=(255, 231, 186, 22), width=2)
    img.alpha_composite(layer)


def paste_photo(img: Image.Image) -> None:
    photo = Image.open(ROOT / "assets" / "img" / "hero-woman.webp").convert("RGBA")
    target_h = 650
    scale = target_h / photo.height
    photo = photo.resize((round(photo.width * scale), target_h), Image.LANCZOS)

    # Sombra suave atrás da foto.
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    alpha = photo.getchannel("A")
    shadow.paste((0, 0, 0, 95), (770, 0), alpha)
    shadow = shadow.filter(ImageFilter.GaussianBlur(22))
    img.alpha_composite(shadow)

    img.alpha_composite(photo, (780, -12))

    # Escurece levemente a base da foto para integrar ao fundo.
    fade = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    fd = ImageDraw.Draw(fade)
    for y in range(430, H):
        a = int(150 * ((y - 430) / (H - 430)) ** 1.4)
        fd.line((700, y, W, y), fill=(*EMERALD_DARK, a))
    img.alpha_composite(fade)


def spaced(draw: ImageDraw.ImageDraw, xy, text: str, fnt, fill, tracking: int = 2):
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=fnt, fill=fill)
        x += draw.textlength(ch, font=fnt) + tracking


def fit_font(name: str, text: str, max_width: int, start: int, minimum: int) -> ImageFont.FreeTypeFont:
    size = start
    while size > minimum:
        f = font(name, size)
        if ImageDraw.Draw(Image.new("RGB", (10, 10))).textlength(text, font=f) <= max_width:
            return f
        size -= 1
    return font(name, minimum)


def draw_copy(img: Image.Image) -> None:
    d = ImageDraw.Draw(img)
    left = 72

    logo = Image.open(ROOT / "assets" / "img" / "koura-logo-compact.png").convert("RGBA")
    logo = logo.resize((82, 82), Image.LANCZOS)
    img.alpha_composite(logo, (left, 54))

    brand_font = font("Poppins-SemiBold.ttf", 34)
    d.text((left + 102, 60), "Kōura Impressões", font=brand_font, fill=WHITE)

    tag_font = font("Urbanist-Regular.ttf", 16)
    spaced(d, (left + 103, 104), "SERVIÇOS ADMINISTRATIVOS, DOCUMENTOS E IMPRESSÃO", tag_font, GOLD_SOFT, 1)

    d.rounded_rectangle((left, 166, left + 76, 171), radius=3, fill=GOLD)

    h1 = font("Poppins-SemiBold.ttf", 54)
    line1 = "Sua burocracia resolvida,"
    line2 = "do documento ao digital."
    h1 = fit_font("Poppins-SemiBold.ttf", line1, 660, 54, 42)
    h1 = fit_font("Poppins-SemiBold.ttf", line2, 660, h1.size, 42)
    d.text((left, 198), line1, font=h1, fill=WHITE)
    d.text((left, 198 + h1.size + 12), line2, font=h1, fill=GOLD)

    body_font = font("Urbanist-Regular.ttf", 25)
    body_y = 372
    d.text((left, body_y), "Gov.br · Passaporte · MEI · Currículos", font=body_font, fill=MUTED)
    d.text((left, body_y + 38), "Certidões · Impressão e acessórios", font=body_font, fill=MUTED)

    pill_font = font("Poppins-SemiBold.ttf", 20)
    pill_text = "Atendimento exclusivo via WhatsApp"
    tw = d.textlength(pill_text, font=pill_font)
    pad_x, pad_y = 26, 15
    pill_y = 486
    d.rounded_rectangle(
        (left, pill_y, left + tw + pad_x * 2, pill_y + 54),
        radius=27,
        fill=GOLD,
    )
    d.text((left + pad_x, pill_y + pad_y - 2), pill_text, font=pill_font, fill=EMERALD_DARK)

    sub_font = font("Urbanist-Regular.ttf", 18)
    d.text((left, 570), "(11) 99542-5863", font=sub_font, fill=(255, 255, 255, 190))


def main() -> None:
    img = gradient_background().convert("RGBA")
    draw_glow(img)
    draw_rings(img)
    paste_photo(img)
    draw_copy(img)
    img.convert("RGB").save(OUT, "JPEG", quality=92, optimize=True, progressive=True)
    print(f"gerado {OUT.relative_to(ROOT)} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
