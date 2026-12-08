#!/usr/bin/env python3
"""Busca capas públicas (Open Library) para os livros do estoque.

Uso:
    python3 tools/coletar_capas.py            # só coleta candidatas
    python3 tools/coletar_capas.py --apply    # aplica as candidatas confiáveis

Fonte: Open Library (covers.openlibrary.org). Não baixa arquivos, apenas
grava a URL da capa e a fonte. A capa própria continua como fallback.
"""
from __future__ import annotations

import argparse
import csv
import re
import time
import unicodedata
from difflib import SequenceMatcher
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
CSV_FILE = ROOT / "biblioteca" / "estoque.csv"
REF_FILE = ROOT / "biblioteca" / "referencias.csv"
OUT = ROOT / "biblioteca" / "capas-candidatas.csv"
PDF_DIR = Path.home() / "Downloads" / "LIVROS GRATUITOS "

SESSION = requests.Session()
SESSION.headers.update({"User-Agent": "KouraImpressoes/1.0 (catalog covers)"})


def norm(value: str) -> str:
    value = unicodedata.normalize("NFD", value or "").encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9 ]", " ", value.lower()).strip()


def valid_isbn13(value: str) -> bool:
    if len(value) != 13 or not value.isdigit():
        return False
    total = sum((3 if i % 2 else 1) * int(d) for i, d in enumerate(value))
    return total % 10 == 0


def valid_isbn10(value: str) -> bool:
    value = value.upper()
    if not re.fullmatch(r"\d{9}[\dX]", value):
        return False
    total = sum((10 - i) * (10 if c == "X" else int(c)) for i, c in enumerate(value))
    return total % 11 == 0


def extract_isbns(text: str) -> list[str]:
    found: list[str] = []
    for match in re.findall(r"(?<!\d)(97[89](?:[\s-]?\d){10})(?!\d)", text):
        value = re.sub(r"\D", "", match)
        if valid_isbn13(value) and value not in found:
            found.append(value)
    for match in re.findall(r"(?<!\d)(\d(?:[\s-]?\d){8}[\s-]?[\dXx])(?!\d)", text):
        value = re.sub(r"[\s-]", "", match).upper()
        if valid_isbn10(value) and value not in found:
            found.append(value)
    return found


def pdf_isbns(files: str) -> list[str]:
    try:
        from pypdf import PdfReader
    except Exception:
        return []
    values: list[str] = []
    for name in [part.strip() for part in files.split("|") if part.strip()]:
        path = PDF_DIR / name
        if not path.exists():
            continue
        try:
            reader = PdfReader(str(path))
            text = "".join((page.extract_text() or "") for page in reader.pages[:10])
        except Exception:
            continue
        for isbn in extract_isbns(text):
            if isbn not in values:
                values.append(isbn)
    return values


def title_score(title: str, candidate: str) -> float:
    a, b = norm(title), norm(candidate)
    if not a or not b:
        return 0.0
    score = SequenceMatcher(None, a, b).ratio()
    if a == b:
        score = 1.0
    elif a in b or b in a:
        score = max(score, 0.94)
    return score


def author_match(author: str, names: list[str]) -> bool:
    last = norm(author).split()[-1] if author else ""
    if not last:
        return True
    haystack = " ".join(norm(name) for name in (names or []))
    return last in haystack


def cover_ok(url: str) -> bool:
    try:
        res = SESSION.get(url, timeout=20)
        return (
            res.status_code == 200
            and res.headers.get("content-type", "").startswith("image/")
            and len(res.content) > 2500
        )
    except Exception:
        return False


def ol_isbn(isbn: str):
    try:
        res = SESSION.get(
            "https://openlibrary.org/api/books",
            params={"bibkeys": f"ISBN:{isbn}", "format": "json", "jscmd": "data"},
            timeout=20,
        )
        data = res.json().get(f"ISBN:{isbn}") if res.ok else None
    except Exception:
        data = None
    if not data:
        return None
    title = data.get("title") or ""
    authors = [a.get("name", "") for a in data.get("authors", [])]
    url = f"https://covers.openlibrary.org/b/isbn/{isbn}-L.jpg"
    return {
        "title": title,
        "authors": authors,
        "url": url,
        "source": f"Open Library ISBN {isbn}",
        "score": 1.0,
    }


def ol_search(title: str, author: str):
    candidates = []
    queries = [
        {"title": title, "author": author, "limit": 8},
        {"title": title, "limit": 8},
        {"q": f"{title} {author}", "limit": 8},
    ]
    seen = set()
    for params in queries:
        try:
            res = SESSION.get("https://openlibrary.org/search.json", params=params, timeout=25)
            docs = res.json().get("docs", []) if res.ok else []
        except Exception:
            docs = []
        for doc in docs:
            cover_id = doc.get("cover_i")
            if not cover_id or cover_id in seen:
                continue
            seen.add(cover_id)
            score = title_score(title, doc.get("title", ""))
            if not author_match(author, doc.get("author_name") or []):
                score -= 0.25
            if doc.get("language") and "por" in doc.get("language"):
                score += 0.03
            if score < 0.7:
                continue
            candidates.append(
                {
                    "title": doc.get("title", ""),
                    "authors": doc.get("author_name") or [],
                    "url": f"https://covers.openlibrary.org/b/id/{cover_id}-L.jpg",
                    "source": "Open Library search",
                    "score": round(score, 3),
                }
            )
        time.sleep(0.15)
    candidates.sort(key=lambda item: item["score"], reverse=True)
    return candidates


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="Aplica as capas confiáveis no estoque")
    args = parser.parse_args()

    with CSV_FILE.open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle, delimiter=";"))
    fieldnames = list(rows[0].keys())

    refs = {}
    if REF_FILE.exists():
        with REF_FILE.open(encoding="utf-8-sig", newline="") as handle:
            for row in csv.DictReader(handle, delimiter=";"):
                refs[row["id"]] = row.get("arquivos", "")

    results = []
    for index, row in enumerate(rows, 1):
        book_id = row["id"]
        title = row["titulo"]
        author = row["autor"]
        applied = False
        chosen = None

        if row.get("capa_url"):
            results.append({
                "id": book_id, "titulo": title, "candidato": "já cadastrada",
                "autor": author, "fonte": row.get("capa_fonte", ""), "url": row["capa_url"],
                "score": "1.0", "status": "mantida",
            })
            continue

        isbns = [row.get("isbn", "").replace("-", "").strip()] if row.get("isbn") else []
        isbns = [i for i in isbns if i]
        for isbn in pdf_isbns(refs.get(book_id, "")):
            if isbn not in isbns:
                isbns.append(isbn)

        candidates = []
        for isbn in isbns:
            found = ol_isbn(isbn)
            if found and cover_ok(found["url"]):
                candidates.append(found)
        if not candidates:
            candidates = [c for c in ol_search(title, author) if cover_ok(c["url"])]

        candidates.sort(key=lambda item: item["score"], reverse=True)
        if candidates:
            chosen = candidates[0]

        if chosen and args.apply:
            if chosen["score"] >= 0.93:
                row["capa_url"] = chosen["url"]
                row["capa_fonte"] = chosen["source"]
                applied = True

        for candidate in candidates[:5]:
            results.append({
                "id": book_id,
                "titulo": title,
                "candidato": candidate["title"],
                "autor": "; ".join(candidate["authors"]),
                "fonte": candidate["source"],
                "url": candidate["url"],
                "score": candidate["score"],
                "status": "aplicada" if applied and candidate is chosen else ("candidata" if candidate["score"] >= 0.93 else "revisar"),
            })
        if not candidates:
            results.append({
                "id": book_id, "titulo": title, "candidato": "",
                "autor": author, "fonte": "", "url": "", "score": "0",
                "status": "sem capa pública",
            })

        print(f"{index:02d}/{len(rows)} {title} -> {chosen['title'] if chosen else 'sem capa'} ({chosen['score'] if chosen else 0})")
        time.sleep(0.2)

    with OUT.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=["id", "titulo", "candidato", "autor", "fonte", "url", "score", "status"], delimiter=";")
        writer.writeheader()
        writer.writerows(results)

    if args.apply:
        with CSV_FILE.open("w", encoding="utf-8-sig", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=fieldnames, delimiter=";", extrasaction="ignore")
            writer.writeheader()
            writer.writerows(rows)

    applied_count = sum(1 for item in results if item["status"] == "aplicada")
    print(f"candidatas: {len(results)} · aplicadas: {applied_count} · arquivo: {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
