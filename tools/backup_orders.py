#!/usr/bin/env python3
"""Gera um backup JSON de todos os pedidos (modelo v3) via Upstash REST.

Uso:
    UPSTASH_REDIS_REST_URL=... UPSTASH_REDIS_REST_TOKEN=... python3 tools/backup_orders.py
    python3 tools/backup_orders.py --out backups/
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.request
from datetime import datetime

INDEX_KEY = "koura:orders:index"
PREFIX = "koura:order:"


def rest(url: str, token: str, command: list):
    req = urllib.request.Request(
        url, data=json.dumps(command).encode(), method="POST",
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=30) as res:
        data = json.loads(res.read().decode() or "{}")
    if "error" in data:
        raise RuntimeError(data["error"])
    return data.get("result")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default=os.environ.get("UPSTASH_REDIS_REST_URL") or os.environ.get("KV_REST_API_URL"))
    ap.add_argument("--token", default=os.environ.get("UPSTASH_REDIS_REST_TOKEN") or os.environ.get("KV_REST_API_TOKEN"))
    ap.add_argument("--out", default="backups")
    args = ap.parse_args()
    if not args.url or not args.token:
        print("Defina UPSTASH_REDIS_REST_URL e UPSTASH_REDIS_REST_TOKEN.", file=sys.stderr)
        sys.exit(2)

    protocols = rest(args.url, args.token, ["ZREVRANGE", INDEX_KEY, "0", "-1"]) or []
    orders = []
    for i in range(0, len(protocols), 100):
        chunk = protocols[i:i + 100]
        values = rest(args.url, args.token, ["MGET", *[PREFIX + p for p in chunk]]) or []
        for raw in values:
            if not raw:
                continue
            try:
                orders.append(json.loads(raw) if isinstance(raw, str) else raw)
            except Exception:
                pass

    os.makedirs(args.out, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    path = os.path.join(args.out, f"koura-orders-{stamp}.json")
    payload = {"generatedAt": datetime.utcnow().isoformat() + "Z", "count": len(orders), "orders": orders}
    with open(path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    print(f"Backup com {len(orders)} pedidos em {path}")


if __name__ == "__main__":
    main()
