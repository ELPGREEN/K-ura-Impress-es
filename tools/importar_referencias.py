#!/usr/bin/env python3
"""Importa o acervo de referência das pastas de letras e Raridades.

Uso:
    python3 tools/importar_referencias.py --dry-run
    python3 tools/importar_referencias.py --apply

Os arquivos PDF/EPUB NÃO são copiados nem versionados. Apenas metadados
(título, autor aproximado, pasta/categoria) entram no estoque como
"referência interna" e ficam com ativo=nao.
"""
from __future__ import annotations

import argparse
import csv
import os
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOWNLOADS = Path.home() / "Downloads"
CSV_FILE = ROOT / "biblioteca" / "estoque.csv"
REF_MAP = ROOT / "biblioteca" / "referencias.csv"
REF_JSON = ROOT / "biblioteca" / "referencias-catalogo.json"
FORMATS = {".pdf", ".epub", ".mobi", ".azw3", ".djvu"}


def slug(value: str) -> str:
    value = unicodedata.normalize("NFD", value).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")[:48]


def norm(value: str) -> str:
    value = unicodedata.normalize("NFD", value or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "", value)


def clean_title(stem: str) -> str:
    text = stem
    text = re.sub(r"^(docgo\.net[-_ ]*|slidept\.com[-_ ]*|pdfcoffee\.com[-_ ]*|www\.[^_ ]+[-_ ]*)", "", text, flags=re.I)
    text = re.sub(r"(?:[-_ ]*(?:z-lib|1lib|libgen|pdfcoffee|docgo|slidept|baixar|download).*)$", "", text, flags=re.I)
    text = text.replace("_", " ").replace("–", "-")
    text = re.sub(r"\s*-\s*copia\s*$", "", text, flags=re.I)
    text = re.sub(r"\s*\(\d+\)\s*$", "", text)
    text = re.sub(r"\s*\[\d+\]\s*$", "", text)
    text = re.sub(r"\s+", " ", text).strip(" .-_[]()")
    if text and text == text.lower():
        small = {"de", "da", "do", "das", "dos", "e", "em", "a", "o", "as", "os", "para", "por", "com", "sem", "um", "uma"}
        words = []
        for index, word in enumerate(text.split()):
            words.append(word if (index > 0 and word in small) else word[:1].upper() + word[1:])
        text = " ".join(words)
    return text or stem


def split_author(title: str, original: str):
    candidate = ""
    rest = title
    match = re.match(r"^(.{4,}?)\s+-\s+([A-ZÁÉÍÓÚÂÊÔÃÕÇ][^0-9]{3,60})$", title)
    if match and len(match.group(2).split()) <= 6:
        rest, candidate = match.group(1).strip(), match.group(2).strip()
    else:
        match = re.match(r"^(.{4,}?)\s+by\s+(.{3,60})$", title, flags=re.I)
        if match:
            rest, candidate = match.group(1).strip(), match.group(2).strip()
    if not candidate:
        # "Autor - Título" em alguns arquivos
        match = re.match(r"^([A-ZÁÉÍÓÚÂÊÔÃÕÇ][^\-]{2,40})\s*-\s*(.{4,})$", title)
        if match and len(match.group(1).split()) <= 5:
            candidate, rest = match.group(1).strip(), match.group(2).strip()
    candidate = re.sub(r"\s+", " ", candidate).strip(" .-_[]()")
    if candidate.lower() in {"autor desconhecido", "desconhecido", "anonimo", "anônimo"}:
        candidate = ""
    return rest or original, candidate or "Autor não identificado"


def category_for(path: Path) -> str:
    text = str(path).lower()
    if "psicologia" in text:
        return "psicologia"
    if any(key in text for key in ["yoga", "medita", "corpo e cura", "medicinas", "cromoterapia", "chás", "chas", "incensos", "velas"]):
        return "saude"
    if any(key in text for key in ["mitologia", "lendas", "lovecraft", "civiliza", "literatura", "contos"]):
        return "literatura"
    if any(key in text for key in ["financ", "dinheiro", "prosperidade"]):
        return "financas"
    if any(key in text for key in ["filosof", "filosofia"]):
        return "filosofia"
    return "espiritualidade"


def folder_label(path: Path) -> str:
    parts = path.parts
    for index, part in enumerate(parts):
        if part.startswith("【") or part.startswith("📌【Raridades"):
            return " / ".join(parts[index:-1]) or part
    return str(path.parent)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    roots = [p for p in DOWNLOADS.iterdir() if p.is_dir() and (p.name.startswith("【") or p.name.startswith("📌【Raridades"))]
    records = []
    seen = set()
    for root in roots:
        for path in root.rglob("*"):
            if not path.is_file() or path.suffix.lower() not in FORMATS:
                continue
            title = clean_title(path.stem)
            title, author = split_author(title, path.stem)
            key = norm(title)
            if not key or key in seen:
                continue
            seen.add(key)
            records.append({
                "id": "ref-" + slug(title),
                "titulo": title,
                "autor": author,
                "categoria": category_for(path),
                "pasta": folder_label(path),
                "arquivo": str(path.relative_to(DOWNLOADS)),
                "formato": path.suffix.lower().lstrip("."),
                "tamanho": path.stat().st_size,
            })

    print(f"arquivos únicos: {len(records)}")
    from collections import Counter
    for category, count in Counter(item["categoria"] for item in records).most_common():
        print(f"  {category}: {count}")

    if not args.apply:
        print("dry-run: nada foi gravado.")
        return

    with CSV_FILE.open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle, delimiter=";"))
    fields = list(rows[0].keys())
    existing = {norm(row["titulo"]) for row in rows}
    max_sku = 0
    for row in rows:
        match = re.search(r"(\d+)$", row.get("sku", ""))
        if row.get("sku", "").startswith("REF-") and match:
            max_sku = max(max_sku, int(match.group(1)))

    added = []
    for item in records:
        if norm(item["titulo"]) in existing:
            continue
        max_sku += 1
        ref_id = item["id"]
        suffix = 2
        while any(row["id"] == ref_id for row in rows):
            ref_id = f"{item['id']}-{suffix}"
            suffix += 1
        rows.append({
            "id": ref_id,
            "titulo": item["titulo"],
            "autor": item["autor"],
            "categoria": item["categoria"],
            "editora": "",
            "ano": "",
            "isbn": "",
            "idioma": "Inglês" if "inglês" in item["pasta"].lower() or "ingles" in item["pasta"].lower() else "Português",
            "paginas": "0",
            "condicao": "a-confirmar",
            "preco": "",
            "custo": "",
            "estoque": "0",
            "sku": f"REF-{max_sku:04d}",
            "localizacao": item["pasta"],
            "capa": "",
            "capa_fonte": "",
            "capa_url": "",
            "descricao": "Referência interna do acervo. Não está à venda.",
            "ativo": "nao",
            "destaque": "nao",
        })
        added.append((ref_id, item["arquivo"]))

    with CSV_FILE.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, delimiter=";", extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)

    with REF_MAP.open("a", encoding="utf-8-sig", newline="") as handle:
        writer = csv.writer(handle, delimiter=";")
        for ref_id, arquivo in added:
            writer.writerow([ref_id, arquivo])

    REF_JSON.write_text(
        __import__("json").dumps(records, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"adicionados: {len(added)} · total no estoque: {len(rows)}")
    print(f"catálogo de referência: {REF_JSON.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
