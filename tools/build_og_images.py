#!/usr/bin/env python3
"""Gera as imagens Open Graph (1200x630) das páginas públicas.

Uso:
    python3 tools/build_og_images.py
"""
from __future__ import annotations

import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "img" / "og"
W, H = 1200, 630

GREEN = (7, 44, 39)
GREEN_SOFT = (14, 75, 69)
GOLD = (233, 167, 38)
WHITE = (255, 255, 255)
MUTED = (205, 227, 220)
INK = (11, 27, 51)

FONT_BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
FONT_REG = "/System/Library/Fonts/Supplemental/Arial.ttf"

PAGES = {
    "home": {
        "bg": "assets/img/hero-woman.webp",
        "focus": 0.18,
        "eyebrow": "KŌURA IMPRESSÕES",
        "title": "Sua burocracia resolvida, do documento ao digital.",
        "sub": "Gov.br, passaporte, MEI, currículos, certidões, impressão e presentes.",
    },
    "categorias": {
        "bg": "assets/img/hero-woman.webp",
        "eyebrow": "CATEGORIAS",
        "title": "Encontre o serviço pela área",
        "sub": "Seis categorias para documentos, empresa, impressão e serviços digitais.",
    },
    "servicos": {
        "bg": "assets/img/services/curriculo-1440.webp",
        "eyebrow": "CATÁLOGO COMPLETO",
        "title": "Serviços e preços",
        "sub": "Currículo, Gov.br, passaporte, MEI, certidões, contratos e impressão.",
    },
    "como-funciona": {
        "bg": "assets/img/services/scanner-1440.webp",
        "eyebrow": "EM 3 PASSOS",
        "title": "Como funciona",
        "sub": "Escolha o serviço, envie os dados e receba pelo WhatsApp.",
    },
    "sobre": {
        "bg": "assets/img/about-team.jpg",
        "eyebrow": "SOBRE",
        "title": "Documentos, impressão e atendimento humano",
        "sub": "Conheça a Kōura Impressões e nosso jeito de resolver burocracia.",
    },
    "contato": {
        "bg": "assets/img/services/lanhouse-1440.webp",
        "eyebrow": "CONTATO",
        "title": "Fale com a equipe",
        "sub": "WhatsApp (11) 99542-5863 · atendimento das 09:00 às 13:00.",
    },
    "novidades": {
        "bg": "assets/img/services/panfletos-flyers-1440.webp",
        "eyebrow": "NOVIDADES",
        "title": "Novidades e promoções",
        "sub": "Avisos, lançamentos e condições especiais da Kōura Impressões.",
    },
    "servicos-governamentais": {
        "bg": "assets/img/services/passaporte-1440.webp",
        "eyebrow": "GOV.BR E DOCUMENTOS",
        "title": "Serviços governamentais",
        "sub": "Gov.br, passaporte, MEI, imposto de renda e certidões.",
    },
    "documentacao-e-certidoes": {
        "bg": "assets/img/services/certidoes-1440.webp",
        "eyebrow": "DOCUMENTAÇÃO",
        "title": "Documentação e certidões",
        "sub": "Certidões, carteirinhas e licenciamento com conferência.",
    },
    "servicos-empresariais": {
        "bg": "assets/img/services/contratos-1440.webp",
        "eyebrow": "EMPRESAS",
        "title": "Serviços empresariais",
        "sub": "Currículos, contratos e apoio administrativo para o seu negócio.",
    },
    "impressao-e-papelaria": {
        "bg": "assets/img/services/apostilas-1440.webp",
        "eyebrow": "IMPRESSÃO",
        "title": "Impressão e papelaria",
        "sub": "Impressão, plastificação, encadernação e scanner.",
    },
    "servicos-digitais": {
        "bg": "assets/img/services/boletos-1440.webp",
        "eyebrow": "DIGITAL",
        "title": "Serviços digitais",
        "sub": "Boletos, segunda via, senhas e Lan House sem complicação.",
    },
    "produtos-e-acessorios": {
        "bg": "assets/img/services/acessorios-1440.webp",
        "eyebrow": "PRODUTOS",
        "title": "Produtos e acessórios",
        "sub": "Carregadores, fones, pen drives e itens para o dia a dia.",
    },
    "livraria": {
        "bg": "assets/img/services/apostilas-1440.webp",
        "eyebrow": "LIVRARIA",
        "title": "Livros físicos selecionados",
        "sub": "Psicologia, espiritualidade, desenvolvimento, finanças e filosofia.",
    },
    "calculadora": {
        "bg": "assets/img/services/lanhouse-1440.webp",
        "eyebrow": "ORÇAMENTO",
        "title": "Calculadora de impressão",
        "sub": "Papel, cor, páginas, cópias e acabamento com estimativa na hora.",
    },
    "privacidade": {
        "bg": "assets/img/services/scanner-1440.webp",
        "eyebrow": "PRIVACIDADE",
        "title": "Política de Privacidade",
        "sub": "Como tratamos os dados de clientes e pedidos.",
    },
    "termos": {
        "bg": "assets/img/services/contratos-1440.webp",
        "eyebrow": "TERMOS",
        "title": "Termos de Uso",
        "sub": "Atendimento, prazos, pagamento e responsabilidades.",
    },
}


def font(path: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size)


def cover(img: Image.Image, focus: float = 0.5) -> Image.Image:
    ratio = max(W / img.width, H / img.height)
    size = (max(1, int(img.width * ratio + 0.5)), max(1, int(img.height * ratio + 0.5)))
    img = img.resize(size, Image.LANCZOS)
    left = (img.width - W) // 2
    top = int((img.height - H) * min(1.0, max(0.0, focus)))
    return img.crop((left, top, left + W, top + H))


def wrap(draw: ImageDraw.ImageDraw, text: str, f: ImageFont.FreeTypeFont, max_width: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ""
    for word in words:
        candidate = f"{current} {word}".strip()
        if draw.textlength(candidate, font=f) <= max_width or not current:
            current = candidate
        else:
            lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def draw_tracked(draw: ImageDraw.ImageDraw, xy, text: str, f, fill, tracking: int = 2):
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=f, fill=fill)
        x += draw.textlength(ch, font=f) + tracking


def build(name: str, cfg: dict) -> Path:
    src = Image.open(ROOT / cfg["bg"])
    if src.mode in ("RGBA", "LA"):
        # Fotos recortadas: compõe sobre o verde da marca para não criar borda branca.
        src = src.convert("RGBA")
        base = Image.new("RGBA", src.size, GREEN_SOFT + (255,))
        base.alpha_composite(src)
        src = base
    bg = cover(src.convert("RGB"), cfg.get("focus", 0.5))
    bg = bg.filter(ImageFilter.GaussianBlur(1.2))

    # Base escura + gradiente da esquerda para a direita.
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    od.rectangle([0, 0, W, H], fill=(7, 32, 28, 38))
    solid_until = 640
    fade_until = 1080
    for x in range(W):
        if x <= solid_until:
            alpha = 250
        else:
            t = min(1.0, (x - solid_until) / (fade_until - solid_until))
            alpha = int(250 * (1 - t) ** 1.35)
        od.line([(x, 0), (x, H)], fill=GREEN + (alpha,))
    img = Image.alpha_composite(bg.convert("RGBA"), overlay)
    d = ImageDraw.Draw(img)

    # Logo oficial em cartão creme para contraste no fundo escuro.
    logo = Image.open(ROOT / "assets/img/koura-logo-compact.png").convert("RGBA")
    logo.thumbnail((280, 100), Image.LANCZOS)
    card = (48, 32, 48 + logo.width + 36, 32 + logo.height + 30)
    d.rounded_rectangle(card, radius=14, fill=(247, 245, 239, 255))
    img.alpha_composite(logo, (48 + 18, 32 + 15))

    # Linha de destaque / sobrancelha.
    d.rounded_rectangle([64, 186, 136, 192], radius=3, fill=GOLD)
    eye = font(FONT_BOLD, 16)
    draw_tracked(d, (64, 210), cfg["eyebrow"], eye, GOLD, 2)

    # Título (ajusta o corpo para caber em até 3 linhas).
    title_size = 58
    while title_size >= 40:
        tf = font(FONT_BOLD, title_size)
        lines = wrap(d, cfg["title"], tf, 630)
        if len(lines) <= 3:
            break
        title_size -= 2
    line_h = int(title_size * 1.12)
    y = 246
    for line in lines[:3]:
        d.text((60, y), line, font=tf, fill=WHITE)
        y += line_h

    # Subtítulo.
    sf = font(FONT_REG, 23)
    y += 8
    for line in wrap(d, cfg["sub"], sf, 600)[:3]:
        d.text((62, y), line, font=sf, fill=MUTED)
        y += 31

    # Selo de atendimento.
    pill_text = "Atendimento via WhatsApp · (11) 99542-5863"
    pf = font(FONT_BOLD, 21)
    pw = int(d.textlength(pill_text, font=pf)) + 56
    px, py = 62, H - 102
    d.rounded_rectangle([px, py, px + pw, py + 50], radius=25, fill=GOLD)
    d.text((px + 28, py + 12), pill_text, font=pf, fill=(38, 26, 6))

    out = OUT / f"og-{name}.jpg"
    img.convert("RGB").save(out, "JPEG", quality=84, optimize=True, progressive=True)
    return out


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, cfg in PAGES.items():
        path = build(name, cfg)
        size_kb = path.stat().st_size / 1024
        print(f"{path.relative_to(ROOT)} · {size_kb:.0f} KB")
        if size_kb > 300:
            # Recompensa apenas se passar do alvo recomendado.
            im = Image.open(path)
            im.save(path, "JPEG", quality=78, optimize=True, progressive=True)
            print(f"  recompresso: {path.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
