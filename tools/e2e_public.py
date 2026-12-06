#!/usr/bin/env python3
"""E2E real (público) contra um ambiente: health, cadastro, pedido v3 e limpeza.

Requer credenciais do Redis (KV/Upstash) para verificar e limpar os dados de teste.
Uso:
    KV_REST_API_URL=... KV_REST_API_TOKEN=... python3 tools/e2e_public.py
    python3 tools/e2e_public.py --base https://koura-impressoes.vercel.app
"""
from __future__ import annotations

import argparse
import http.cookiejar
import json
import os
import sys
import time
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_env():
    env = dict(os.environ)
    path = os.path.join(ROOT, ".env.local")
    if os.path.exists(path):
        for line in open(path, encoding="utf-8"):
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            env.setdefault(k.strip(), v.strip().strip('"').strip("'"))
    return env


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="https://koura-impressoes.vercel.app")
    ap.add_argument("--keep", action="store_true", help="não apaga os dados de teste")
    args = ap.parse_args()

    env = load_env()
    redis_url = env.get("KV_REST_API_URL") or env.get("UPSTASH_REDIS_REST_URL")
    redis_token = env.get("KV_REST_API_TOKEN") or env.get("UPSTASH_REDIS_REST_TOKEN")
    if not redis_url or not redis_token:
        print("Sem credenciais Redis (KV_REST_API_URL/TOKEN) — abortando para garantir limpeza.", file=sys.stderr)
        sys.exit(2)

    def redis(*cmd):
        req = urllib.request.Request(
            redis_url, data=json.dumps(list(cmd)).encode(), method="POST",
            headers={"Authorization": f"Bearer {redis_token}", "Content-Type": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=20) as res:
            data = json.loads(res.read().decode() or "{}")
        if "error" in data:
            raise RuntimeError(data["error"])
        return data.get("result")

    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    results = []

    def call(path, payload=None):
        body = json.dumps(payload).encode() if payload is not None else None
        req = urllib.request.Request(
            args.base + path, data=body, method="POST" if payload is not None else "GET",
            headers={"Content-Type": "application/json"} if body else {},
        )
        try:
            with opener.open(req, timeout=30) as res:
                return res.status, json.loads(res.read().decode() or "{}")
        except urllib.error.HTTPError as e:
            try:
                return e.code, json.loads(e.read().decode() or "{}")
            except Exception:
                return e.code, {}

    def check(name, ok, detail=""):
        results.append((name, ok, detail))
        print(("PASS " if ok else "FAIL ") + name + ((" — " + str(detail)) if detail else ""))

    ts = int(time.time())
    email = f"qa+e2e{ts}@koura-qa.test"
    phone = "119" + str(ts)[-8:]

    st, health = call("/api/health")
    check("health 200 e Redis conectado", st == 200 and health.get("redis", {}).get("connected") is True, st)

    st, reg = call("/api/customer-auth", {"action": "register", "name": "QA E2E", "email": email, "whatsapp": phone, "password": "QaSenha12345"})
    check("cadastro 201 + código de recuperação", st == 201 and bool(reg.get("recoveryCode")), st)

    st, me = call("/api/customer-auth")
    check("sessão do cliente autenticada", st == 200 and me.get("authenticated") is True, st)

    # O servidor ignora o preço enviado pelo cliente e usa o catálogo canônico.
    st, created = call("/api/orders", {"name": "QA E2E", "email": email, "whatsapp": phone, "items": [{"id": "curriculo", "name": "Preço adulterado", "qty": 2, "unitPrice": 0.01}]})
    order = created.get("order") or {}
    proto = order.get("protocol")
    check("pedido 201", st == 201 and bool(proto), st)
    check("preço canônico (2 x R$ 17)", order.get("amount") == 34 and order.get("total") == 34, order.get("amount"))

    st, mine = call("/api/orders")
    found = any(o.get("protocol") == proto for o in (mine.get("orders") or []))
    check("pedido aparece na conta", st == 200 and found, st)

    check("chave v3 existe", bool(redis("GET", "koura:order:" + (proto or ""))))
    check("pedido no índice", redis("ZSCORE", "koura:orders:index", proto or "") is not None)

    if not args.keep and proto:
        redis("DEL", "koura:order:" + proto)
        redis("ZREM", "koura:orders:index", proto)
        redis("DEL", "koura:customer:" + email)
        check("limpeza do pedido", not redis("GET", "koura:order:" + proto))
        check("limpeza do cliente", not redis("GET", "koura:customer:" + email))

    total = len(results)
    failed = [r for r in results if not r[1]]
    print(f"\nRESULTADO: {total - len(failed)}/{total} passaram")
    sys.exit(0 if not failed else 1)


if __name__ == "__main__":
    main()
