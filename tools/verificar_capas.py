#!/usr/bin/env python3
"""Confere as capas do estoque (URL externa e fallback local).

Uso:
    python3 tools/verificar_capas.py

Gera biblioteca/capas-relatorio.csv e imprime um resumo.
"""
from __future__ import annotations

import csv
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
CSV_FILE = ROOT / "biblioteca" / "estoque.csv"
OUT = ROOT / "biblioteca" / "capas-relatorio.csv"


def check_url(url: str) -> tuple[str, str]:
    if not url:
        return "sem URL", ""
    try:
        res = requests.get(url, timeout=25, stream=True)
        content_type = res.headers.get("content-type", "")
        size = int(res.headers.get("content-length") or 0)
        if res.status_code != 200:
            return f"HTTP {res.status_code}", content_type
        if not content_type.startswith("image/"):
            return "não é imagem", content_type
        if size and size < 2000:
            return "arquivo pequeno", f"{content_type} · {size} bytes"
        return "OK", f"{content_type} · {size or '?'} bytes"
    except Exception as exc:
        return "erro", str(exc)[:120]


def main() -> None:
    with CSV_FILE.open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle, delimiter=";"))

    report = []
    counts = {"OK": 0, "FALHA": 0, "LOCAL": 0}
    for row in rows:
        url = (row.get("capa_url") or "").strip()
        local = (row.get("capa") or "").strip()
        if url:
            status, detail = check_url(url)
            if status == "OK":
                counts["OK"] += 1
            else:
                counts["FALHA"] += 1
            report.append({
                "id": row["id"], "titulo": row["titulo"], "tipo": "externa",
                "url": url, "status": status, "detalhe": detail,
            })
        if local:
            path = ROOT / local
            if path.exists() and path.stat().st_size > 2000:
                counts["LOCAL"] += 1
                local_status, local_detail = "OK", f"{path.stat().st_size} bytes"
            else:
                local_status, local_detail = "FALHA", "arquivo local ausente ou vazio"
            report.append({
                "id": row["id"], "titulo": row["titulo"], "tipo": "fallback",
                "url": local, "status": local_status, "detalhe": local_detail,
            })

    with OUT.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=["id", "titulo", "tipo", "url", "status", "detalhe"], delimiter=";")
        writer.writeheader()
        writer.writerows(report)

    print(f"capas externas OK: {counts['OK']}")
    print(f"capas externas com falha: {counts['FALHA']}")
    print(f"fallbacks locais OK: {counts['LOCAL']}")
    print(f"relatório: {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
