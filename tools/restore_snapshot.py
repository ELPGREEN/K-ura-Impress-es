#!/usr/bin/env python3
"""Restaura um snapshot gerado por tools/backup_snapshot.py em um Redis.

Segurança: por padrão roda em modo *dry-run* (apenas mostra o que faria).
Use --yes para escrever e --only para limitar domínios. Prefira um Redis de
teste/staging para o ensaio de restauração.

Uso:
    python3 tools/restore_snapshot.py backups/koura-snapshot-....json
    python3 tools/restore_snapshot.py backups/...json --yes --only orders,customers
"""
from __future__ import annotations

import argparse
import gzip
import json
import os
import sys
import urllib.request
from datetime import datetime

ORDER_INDEX = "koura:orders:index"
SINGLE_KEYS = {
    "catalog": "koura:catalog:items",
    "expenses": "koura:expenses:v1",
    "news": "koura:news:v1",
}
DOMAINS = ("orders", "customers", "catalog", "expenses", "news", "deliverables", "audit")


def rest(url: str, token: str, command: list):
    req = urllib.request.Request(
        url, data=json.dumps(command).encode(), method="POST",
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=45) as res:
        data = json.loads(res.read().decode() or "{}")
    if "error" in data:
        raise RuntimeError(data["error"])
    return data.get("result")


def epoch_ms(value: str) -> int:
    try:
        return int(datetime.fromisoformat(str(value).replace("Z", "+00:00")).timestamp() * 1000)
    except Exception:
        return 0


def load(path: str) -> dict:
    opener = gzip.open if path.endswith(".gz") else open
    with opener(path, "rt", encoding="utf-8") as f:
        return json.load(f)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("snapshot")
    ap.add_argument("--url", default=os.environ.get("UPSTASH_REDIS_REST_URL") or os.environ.get("KV_REST_API_URL"))
    ap.add_argument("--token", default=os.environ.get("UPSTASH_REDIS_REST_TOKEN") or os.environ.get("KV_REST_API_TOKEN"))
    ap.add_argument("--only", default="", help="Domínios separados por vírgula.")
    ap.add_argument("--yes", action="store_true", help="Confirma a escrita (sem isso é dry-run).")
    args = ap.parse_args()

    payload = load(args.snapshot)
    data = payload.get("data") or {}
    counts = payload.get("counts") or {}
    only = [d.strip() for d in args.only.split(",") if d.strip()] or list(DOMAINS)
    unknown = [d for d in only if d not in DOMAINS]
    if unknown:
        print(f"Domínio(s) inválido(s): {', '.join(unknown)}", file=sys.stderr)
        sys.exit(2)

    if not args.yes:
        print("DRY-RUN — nada será gravado. Snapshot:", args.snapshot)
        for domain in only:
            value = data.get(domain)
            size = len(value) if hasattr(value, "__len__") else 1
            print(f"  {domain}: {size} registro(s) (snapshot declara {counts.get(domain, '?')})")
        print("Use --yes para escrever.")
        return

    if not args.url or not args.token:
        print("Defina UPSTASH_REDIS_REST_URL e UPSTASH_REDIS_REST_TOKEN.", file=sys.stderr)
        sys.exit(2)

    written = {}
    if "orders" in only:
        orders = data.get("orders") or []
        for order in orders:
            protocol = (order or {}).get("protocol")
            if not protocol:
                continue
            rest(args.url, args.token, ["SET", f"koura:order:{protocol}", json.dumps(order, ensure_ascii=False)])
            rest(args.url, args.token, ["ZADD", ORDER_INDEX, "NX", str(epoch_ms(order.get("createdAt"))), protocol])
        written["orders"] = len(orders)

    if "customers" in only:
        customers = data.get("customers") or {}
        for key, value in customers.items():
            rest(args.url, args.token, ["SET", key, json.dumps(value, ensure_ascii=False)])
        written["customers"] = len(customers)

    for domain, key in SINGLE_KEYS.items():
        if domain in only and data.get(domain) is not None:
            rest(args.url, args.token, ["SET", key, json.dumps(data[domain], ensure_ascii=False)])
            written[domain] = len(data[domain]) if hasattr(data[domain], "__len__") else 1

    if "deliverables" in only:
        deliverables = data.get("deliverables") or {}
        for key, value in deliverables.items():
            rest(args.url, args.token, ["SET", key, json.dumps(value, ensure_ascii=False)])
        written["deliverables"] = len(deliverables)

    if "audit" in only and data.get("audit"):
        entries = data["audit"]
        rest(args.url, args.token, ["UNLINK", "koura:audit:v1"])
        for i in range(0, len(entries), 100):
            chunk = [json.dumps(e, ensure_ascii=False) for e in entries[i:i + 100]]
            rest(args.url, args.token, ["RPUSH", "koura:audit:v1", *chunk])
        written["audit"] = len(entries)

    print("Restaurado:", ", ".join(f"{k}={v}" for k, v in written.items()))


if __name__ == "__main__":
    main()
