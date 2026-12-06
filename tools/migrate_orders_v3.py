#!/usr/bin/env python3
"""Migra koura:orders:v2 (array) para o modelo v3 (uma chave por pedido + índice).

Uso:
    UPSTASH_REDIS_REST_URL=... UPSTASH_REDIS_REST_TOKEN=... python3 tools/migrate_orders_v3.py
    python3 tools/migrate_orders_v3.py --dry-run

Não apaga o v2 (fica como backup). Idempotente: pode rodar mais de uma vez.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.request

LEGACY_KEY = "koura:orders:v2"
INDEX_KEY = "koura:orders:index"
MIGRATED_KEY = "koura:orders:migrated:v3"
PREFIX = "koura:order:"


def rest(url: str, token: str, command: list):
    req = urllib.request.Request(
        url,
        data=json.dumps(command).encode("utf-8"),
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as res:
        data = json.loads(res.read().decode("utf-8") or "{}")
    if "error" in data:
        raise RuntimeError(data["error"])
    return data.get("result")


def pipeline(url: str, token: str, commands: list[list]):
    req = urllib.request.Request(
        url + "/pipeline",
        data=json.dumps(commands).encode("utf-8"),
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as res:
        return json.loads(res.read().decode("utf-8") or "[]")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default=os.environ.get("UPSTASH_REDIS_REST_URL") or os.environ.get("KV_REST_API_URL"))
    ap.add_argument("--token", default=os.environ.get("UPSTASH_REDIS_REST_TOKEN") or os.environ.get("KV_REST_API_TOKEN"))
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    if not args.url or not args.token:
        print("Defina UPSTASH_REDIS_REST_URL e UPSTASH_REDIS_REST_TOKEN (ou --url/--token).", file=sys.stderr)
        sys.exit(2)

    raw = rest(args.url, args.token, ["GET", LEGACY_KEY])
    if not raw:
        print("Nada em koura:orders:v2 — nada a migrar.")
        return
    try:
        orders = json.loads(raw) if isinstance(raw, str) else raw
    except Exception:
        print("Valor de koura:orders:v2 não é JSON válido.", file=sys.stderr)
        sys.exit(1)
    if not isinstance(orders, list):
        print("koura:orders:v2 não é uma lista.", file=sys.stderr)
        sys.exit(1)

    valid = [o for o in orders if isinstance(o, dict) and o.get("protocol")]
    print(f"Encontrados {len(orders)} pedidos ({len(valid)} com protocolo).")

    if args.dry_run:
        for o in valid[:5]:
            print("  -", o["protocol"], o.get("createdAt", ""))
        print("dry-run: nada foi gravado.")
        return

    from datetime import datetime

    def score(o):
        try:
            return int(datetime.fromisoformat(str(o.get("createdAt", "")).replace("Z", "+00:00")).timestamp() * 1000)
        except Exception:
            return 0

    batch: list[list] = []
    done = 0
    for o in valid:
        key = PREFIX + o["protocol"]
        batch.append(["SET", key, json.dumps(o, ensure_ascii=False), "NX"])
        batch.append(["ZADD", INDEX_KEY, str(score(o)), o["protocol"]])
        if len(batch) >= 200:
            pipeline(args.url, args.token, batch)
            done += len(batch) // 2
            batch = []
            print(f"  migrados: {done}")
    if batch:
        pipeline(args.url, args.token, batch)
        done += len(batch) // 2

    rest(args.url, args.token, ["SET", MIGRATED_KEY, datetime.utcnow().isoformat() + "Z"])
    total = rest(args.url, args.token, ["ZCARD", INDEX_KEY])
    print(f"Concluído: {done} pedidos migrados. Índice com {total} pedidos. v2 preservado como backup.")


if __name__ == "__main__":
    main()
