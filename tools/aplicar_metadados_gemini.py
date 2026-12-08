#!/usr/bin/env python3
"""Aplica editora, ano, ISBN e páginas do CSV do Gemini ao estoque."""
from __future__ import annotations

import csv
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from coletar_capas import extract_isbns  # noqa: E402

GEMINI = ROOT / "biblioteca" / "capas-gemini.csv"
STOCK = ROOT / "biblioteca" / "estoque.csv"

PUBLISHERS = [
    "Access Consciousness Publishing",
    "Amazon Digital Services",
    "Fundação para a Paz Interior",
    "Editora Vozes",
    "Editora Pensamento",
    "Editora Penkal",
    "Editora Siciliano",
    "Editora Novo Seculo",
    "Editora Gente",
    "Editora Record",
    "Editora Aldeia",
    "Barany Editora",
    "Luz da Serra",
    "Melhoramentos",
    "Pergaminho",
    "Salamandra",
    "Sextante",
    "Planeta",
    "Penguin",
    "Albatroz",
    "Nova Era",
    "Ediouro",
]


def find_publisher(*texts: str) -> str:
    haystack = " ".join(texts)
    for name in PUBLISHERS:
        if name.lower() in haystack.lower():
            return name
    return ""


def find_year(*texts: str) -> str:
    years = []
    for text in texts:
        for match in re.findall(r"\b(19\d{2}|20\d{2})\b", text or ""):
            years.append(int(match))
    return str(max(years)) if years else ""


def find_pages(*texts: str) -> str:
    for text in texts:
        match = re.search(r"(\d{1,4})\s*p\.?", text or "", flags=re.I)
        if match:
            pages = int(match.group(1))
            if 10 <= pages <= 5000:
                return str(pages)
    return ""


def main() -> None:
    with GEMINI.open(encoding="utf-8-sig", newline="") as handle:
        gemini = list(csv.DictReader(handle, delimiter=";"))
    with STOCK.open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle, delimiter=";"))
    fields = list(rows[0].keys())
    by_id = {row["id"]: row for row in rows}

    updated = 0
    for item in gemini:
        row = by_id.get(item["id"])
        if not row:
            continue
        text = " ".join([item.get("edicao", ""), item.get("observacao", ""), item.get("fonte", "")])
        publisher = find_publisher(item.get("edicao", ""), item.get("fonte", ""))
        year = find_year(item.get("edicao", ""), item.get("observacao", ""))
        isbns = extract_isbns(text)
        isbn = next((value for value in isbns if len(value) == 13), isbns[0] if isbns else "")
        pages = find_pages(item.get("edicao", ""), item.get("observacao", ""))

        changed = False
        if publisher and not row.get("editora"):
            row["editora"] = publisher
            changed = True
        if year and not row.get("ano"):
            row["ano"] = year
            changed = True
        if isbn and not row.get("isbn"):
            row["isbn"] = isbn
            changed = True
        if pages and (not row.get("paginas") or row.get("paginas") == "0"):
            row["paginas"] = pages
            changed = True
        if changed:
            updated += 1

    with STOCK.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, delimiter=";", extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
    print(f"fichas atualizadas: {updated} de {len(gemini)}")


if __name__ == "__main__":
    main()
