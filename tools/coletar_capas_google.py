#!/usr/bin/env python3
"""Busca capas no feed antigo do Google Books (GData) e aplica as confiáveis.

Uso:
    python3 tools/coletar_capas_google.py --dry-run
    python3 tools/coletar_capas_google.py --apply
"""
from __future__ import annotations

import argparse
import csv
import io
import re
import time
import unicodedata
import xml.etree.ElementTree as ET
from difflib import SequenceMatcher
from pathlib import Path

import requests
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CSV_FILE = ROOT / "biblioteca" / "estoque.csv"
REPORT = ROOT / "biblioteca" / "capas-google.csv"
NS = {
    "a": "http://www.w3.org/2005/Atom",
    "dc": "http://purl.org/dc/terms/",
    "gbs": "http://schemas.google.com/books/2008",
}
SESSION = requests.Session()
SESSION.headers.update({"User-Agent": "Mozilla/5.0"})


def norm(value: str) -> str:
    value = unicodedata.normalize("NFD", value or "").encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", value.lower()).strip()


def title_score(a: str, b: str) -> float:
    left, right = norm(a), norm(b)
    if not left or not right:
        return 0
    score = SequenceMatcher(None, left, right).ratio()
    if left == right:
        score = 1.0
    elif left in right or right in left:
        score = max(score, 0.94)
    return score


def author_ok(author: str, creators: list[str]) -> bool:
    last = norm(author).split()[-1] if author else ""
    if not last:
        return True
    hay = " ".join(norm(c) for c in creators)
    return last in hay


def cover_ok(url: str) -> tuple[bool, str]:
    if not url:
        return False, "sem URL"
    try:
        res = SESSION.get(url.replace("http://", "https://", 1), timeout=20)
        if res.status_code != 200 or not res.headers.get("content-type", "").startswith("image/"):
            return False, f"HTTP {res.status_code}"
        if len(res.content) < 3000:
            return False, f"arquivo pequeno ({len(res.content)})"
        with Image.open(io.BytesIO(res.content)) as img:
            if img.width < 180 or img.height < 250:
                return False, f"imagem pequena ({img.width}x{img.height})"
        return True, f"{len(res.content)} bytes"
    except Exception as exc:
        return False, str(exc)[:100]


def search(title: str, author: str):
    queries = [
        f'intitle:{title} inauthor:{author}',
        f'intitle:{title}',
        f'{title} {author}',
    ]
    entries = []
    seen = set()
    for query in queries:
        try:
            res = SESSION.get("https://books.google.com/books/feeds/volumes", params={"q": query, "max-results": 20}, timeout=25)
            if not res.ok:
                continue
            root = ET.fromstring(res.text)
        except Exception:
            continue
        for entry in root.findall("a:entry", NS):
            thumb = None
            for link in entry.findall("a:link", NS):
                if link.get("rel") == "http://schemas.google.com/books/2008/thumbnail":
                    thumb = link.get("href")
                    if thumb:
                        thumb = thumb.replace("zoom=5", "zoom=4")
                    break
            if not thumb:
                continue
            gid = entry.findtext("a:id", default="", namespaces=NS)
            if gid in seen:
                continue
            seen.add(gid)
            title_text = entry.findtext("a:title", default="", namespaces=NS)
            creators = [node.text or "" for node in entry.findall("dc:creator", NS)]
            language = entry.findtext("dc:language", default="", namespaces=NS)
            publisher = entry.findtext("dc:publisher", default="", namespaces=NS)
            date = entry.findtext("dc:date", default="", namespaces=NS)
            identifiers = [node.text or "" for node in entry.findall("dc:identifier", NS)]
            score = title_score(title, title_text)
            if not author_ok(author, creators):
                score -= 0.3
            if language.lower().startswith("pt"):
                score += 0.08
            elif language:
                score -= 0.18
            if score < 0.7:
                continue
            entries.append({
                "title": title_text,
                "creators": creators,
                "language": language,
                "publisher": publisher,
                "date": date,
                "identifiers": identifiers,
                "url": thumb,
                "score": round(score, 3),
            })
        time.sleep(0.15)
    entries.sort(key=lambda item: item["score"], reverse=True)
    return entries


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    with CSV_FILE.open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle, delimiter=";"))
    fields = list(rows[0].keys())
    report = []
    applied = 0

    for index, row in enumerate(rows, 1):
        if row.get("capa_url"):
            continue
        title, author = row["titulo"], row["autor"]
        candidates = search(title, author)
        chosen = None
        for candidate in candidates:
            ok, detail = cover_ok(candidate["url"])
            candidate["detail"] = detail
            if ok:
                chosen = candidate
                break
        if chosen and args.apply and chosen["score"] >= 0.9:
            row["capa_url"] = chosen["url"].replace("http://", "https://", 1)
            row["capa_fonte"] = "Google Books"
            applied += 1
        for candidate in candidates[:5]:
            report.append({
                "id": row["id"],
                "titulo": title,
                "candidato": candidate["title"],
                "autor": "; ".join(candidate["creators"]),
                "idioma": candidate["language"],
                "editora": candidate["publisher"],
                "data": candidate["date"],
                "score": candidate["score"],
                "url": candidate["url"].replace("http://", "https://", 1),
                "detalhe": candidate.get("detail", ""),
                "status": "aplicada" if chosen is candidate and args.apply and chosen["score"] >= 0.9 else "candidata",
            })
        print(f"{index:02d}/{len(rows)} {title[:50]} -> {chosen['title'][:50] if chosen else 'sem capa'} ({chosen['score'] if chosen else 0})")
        time.sleep(0.2)

    with REPORT.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=["id", "titulo", "candidato", "autor", "idioma", "editora", "data", "score", "url", "detalhe", "status"], delimiter=";")
        writer.writeheader()
        writer.writerows(report)

    if args.apply:
        with CSV_FILE.open("w", encoding="utf-8-sig", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=fields, delimiter=";", extrasaction="ignore")
            writer.writeheader()
            writer.writerows(rows)

    print(f"aplicadas: {applied} · relatório: {REPORT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
