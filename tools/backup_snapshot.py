#!/usr/bin/env python3
"""Snapshot completo do Redis da Kōura Impressões via Upstash REST.

Exporta pedidos (v3), clientes, catálogo, gastos, novidades e auditoria para um
único JSON versionado, com verificação de integridade.

Uso:
    UPSTASH_REDIS_REST_URL=... UPSTASH_REDIS_REST_TOKEN=... python3 tools/backup_snapshot.py
    python3 tools/backup_snapshot.py --out backups/ --keep 14
    python3 tools/backup_snapshot.py --verify backups/koura-snapshot-...json

Agendamento sugerido (cron diário às 03:00, fora do Redis):
    0 3 * * * cd /caminho/nexoserv && /usr/bin/python3 tools/backup_snapshot.py --keep 14 >> backups/backup.log 2>&1

O destino final (Vercel Blob privado, S3, Google Drive ou repositório privado)
deve ser configurado no job que executa este script; o arquivo gerado é
autocontido e pode ser enviado por qualquer cliente de armazenamento.
"""
from __future__ import annotations

import argparse
import gzip
import json
import os
import sys
import urllib.request
from datetime import datetime, timezone

ORDER_INDEX = "koura:orders:index"
ORDER_PREFIX = "koura:order:"
SCAN_PREFIXES = [
    "koura:customer:",
    "koura:expense:",
    "koura:catalog:",
    "koura:news:",
    "koura:audit:",
    "koura:deliverable:",
]
SINGLE_KEYS = [
    "koura:catalog:items",
    "koura:expenses:v1",
    "koura:news:v1",
]
AUDIT_KEY = "koura:audit:v1"
REQUIRED_SECTIONS = ["orders", "customers"]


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


def parse(raw):
    if raw is None:
        return None
    if isinstance(raw, (dict, list)):
        return raw
    try:
        return json.loads(raw)
    except Exception:
        return raw


def scan_keys(url, token, prefix, limit=20000):
    keys, cursor = [], "0"
    while True:
        page = rest(url, token, ["SCAN", cursor, "MATCH", prefix + "*", "COUNT", "500"])
        cursor = str(page[0])
        for key in page[1] or []:
            if len(keys) < limit:
                keys.append(key)
        if cursor == "0" or len(keys) >= limit:
            break
    return keys


def mget(url, token, keys):
    out = []
    for i in range(0, len(keys), 100):
        chunk = keys[i:i + 100]
        values = rest(url, token, ["MGET", *chunk]) or []
        out.extend(values)
    return out


def collect_orders(url, token):
    protocols = rest(url, token, ["ZREVRANGE", ORDER_INDEX, "0", "-1"]) or []
    orders = []
    values = mget(url, token, [ORDER_PREFIX + p for p in protocols])
    for raw in values:
        item = parse(raw)
        if isinstance(item, dict):
            orders.append(item)
    return orders


def collect_scanned(url, token):
    data: dict[str, dict] = {}
    for prefix in SCAN_PREFIXES:
        keys = scan_keys(url, token, prefix)
        if not keys:
            continue
        values = mget(url, token, keys)
        bucket: dict[str, object] = {}
        for key, raw in zip(keys, values):
            item = parse(raw)
            if item is not None:
                bucket[key] = item
        data[prefix] = bucket
    return data


def slug(prefix: str) -> str:
    return prefix.replace("koura:", "").rstrip(":").replace(":", "-") or "root"


def collect_singles(url, token):
    out = {}
    for key in SINGLE_KEYS:
        if key == AUDIT_KEY:
            continue
        value = parse(rest(url, token, ["GET", key]))
        if value is not None:
            out[key] = value
    audit = rest(url, token, ["LRANGE", AUDIT_KEY, "0", "-1"]) or []
    entries = []
    for raw in audit:
        item = parse(raw)
        if item is not None:
            entries.append(item)
    if entries:
        out[AUDIT_KEY] = entries
    return out


def load_catalog_base():
    here = os.path.dirname(os.path.abspath(__file__))
    path = os.path.join(here, "..", "api", "_lib", "catalog-base.json")
    try:
        with open(path, encoding="utf-8") as f:
            items = json.load(f)
        return items if isinstance(items, list) else []
    except Exception:
        return []


def write_json(path: str, payload: dict) -> None:
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    text = json.dumps(payload, ensure_ascii=False, indent=2)
    if path.endswith(".gz"):
        with gzip.open(path, "wt", encoding="utf-8") as f:
            f.write(text)
    else:
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)


def prune(out_dir: str, keep: int) -> list[str]:
    if keep <= 0:
        return []
    files = sorted(
        (f for f in os.listdir(out_dir) if f.startswith("koura-snapshot-") and f.endswith(".json")),
        reverse=True,
    )
    removed = []
    for name in files[keep:]:
        os.remove(os.path.join(out_dir, name))
        removed.append(name)
    return removed


def verify(path: str) -> int:
    opener = gzip.open if path.endswith(".gz") else open
    with opener(path, "rt", encoding="utf-8") as f:
        payload = json.load(f)
    counts = payload.get("counts") or {}
    missing = [s for s in REQUIRED_SECTIONS if not counts.get(s)]
    if not counts.get("catalog") and not counts.get("catalogBase"):
        missing.append("catalog")
    print(f"Arquivo: {path}")
    for key, value in counts.items():
        print(f"  {key}: {value}")
    if missing:
        print(f"FALHA: seções vazias ou ausentes: {', '.join(missing)}", file=sys.stderr)
        return 1
    orders = payload.get("data", {}).get("orders", [])
    bad = [o for o in orders if not isinstance(o, dict) or not o.get("protocol")]
    if bad:
        print(f"FALHA: {len(bad)} pedido(s) sem protocolo.", file=sys.stderr)
        return 1
    print("OK: snapshot íntegro.")
    return 0


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default=os.environ.get("UPSTASH_REDIS_REST_URL") or os.environ.get("KV_REST_API_URL"))
    ap.add_argument("--token", default=os.environ.get("UPSTASH_REDIS_REST_TOKEN") or os.environ.get("KV_REST_API_TOKEN"))
    ap.add_argument("--out", default="backups")
    ap.add_argument("--keep", type=int, default=14, help="Quantos snapshots manter na pasta (0 = todos).")
    ap.add_argument("--gzip", action="store_true", help="Grava .json.gz.")
    ap.add_argument("--verify", metavar="ARQUIVO", help="Apenas valida um snapshot existente.")
    args = ap.parse_args()

    if args.verify:
        sys.exit(verify(args.verify))

    if not args.url or not args.token:
        print("Defina UPSTASH_REDIS_REST_URL e UPSTASH_REDIS_REST_TOKEN.", file=sys.stderr)
        sys.exit(2)

    orders = collect_orders(args.url, args.token)
    scanned = collect_scanned(args.url, args.token)
    singles = collect_singles(args.url, args.token)
    catalog_base = load_catalog_base()

    data = {
        "orders": orders,
        "customers": scanned.get("koura:customer:", {}),
        "catalog": singles.get("koura:catalog:items", scanned.get("koura:catalog:", {})),
        "catalogBase": catalog_base,
        "expenses": singles.get("koura:expenses:v1", scanned.get("koura:expense:", {})),
        "news": singles.get("koura:news:v1", scanned.get("koura:news:", {})),
        "audit": singles.get("koura:audit:v1", scanned.get("koura:audit:", {})),
        "deliverables": scanned.get("koura:deliverable:", {}),
        "raw": {k: v for k, v in scanned.items() if k not in ("koura:customer:", "koura:catalog:", "koura:expense:", "koura:news:", "koura:audit:", "koura:deliverable:")},
    }
    counts = {k: (len(v) if hasattr(v, "__len__") else 1) for k, v in data.items()}

    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    ext = ".json.gz" if args.gzip else ".json"
    path = os.path.join(args.out, f"koura-snapshot-{stamp}{ext}")
    payload = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "source": args.url.split("//")[-1].split(".")[0] if args.url else "unknown",
        "schema": 2,
        "counts": counts,
        "data": data,
    }
    write_json(path, payload)

    removed = prune(args.out, args.keep)
    print(f"Snapshot com {counts['orders']} pedido(s) e {counts['customers']} cliente(s) em {path}")
    if removed:
        print(f"Removidos {len(removed)} snapshot(s) antigo(s).")
    code = verify(path)
    sys.exit(code)


if __name__ == "__main__":
    main()
