#!/usr/bin/env python3
"""Gera api/_lib/catalog-base.json a partir de assets/js/services.js.

O JSON é a fonte usada pelas APIs serverless (catálogo e precificação de
pedidos). Rode este script sempre que adicionar/editar serviços base.

Uso:
    python3 tools/build_catalog_base.py
"""
from __future__ import annotations

import json
from pathlib import Path

import esprima

ROOT = Path(__file__).resolve().parent.parent
SERVICES_JS = ROOT / "assets" / "js" / "services.js"
OUT = ROOT / "api" / "_lib" / "catalog-base.json"
BOOKS = ROOT / "api" / "_lib" / "books-base.json"


def literal(node):
    if node.type == "Literal":
        return node.value
    if node.type == "UnaryExpression" and node.operator == "-":
        return -literal(node.argument)
    if node.type == "ArrayExpression":
        return [literal(item) for item in node.elements if item is not None]
    if node.type == "ObjectExpression":
        out = {}
        for prop in node.properties:
            key = prop.key.name if prop.key.type == "Identifier" else prop.key.value
            out[key] = literal(prop.value)
        return out
    if node.type == "Identifier" and node.name == "undefined":
        return None
    raise ValueError(f"Nó não suportado em services.js: {node.type}")


def main() -> None:
    src = SERVICES_JS.read_text(encoding="utf-8")
    tree = esprima.parseScript(src)
    services = None
    for statement in tree.body:
        if statement.type != "ExpressionStatement":
            continue
        expr = statement.expression
        if expr.type != "AssignmentExpression":
            continue
        left = expr.left
        if (
            left.type == "MemberExpression"
            and left.object.type == "Identifier"
            and left.object.name == "window"
            and getattr(left.property, "name", None) == "SERVICES"
        ):
            services = literal(expr.right)
            break

    if not isinstance(services, list) or not services:
        raise SystemExit("window.SERVICES não encontrado em services.js")

    if BOOKS.exists():
        books = json.loads(BOOKS.read_text(encoding="utf-8"))
        if not isinstance(books, list):
            raise SystemExit("api/_lib/books-base.json inválido")
        services = services + books

    ids = [item.get("id") for item in services]
    if len(ids) != len(set(ids)):
        raise SystemExit("Há IDs duplicados em window.SERVICES")

    OUT.write_text(
        json.dumps(services, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"gerado {OUT.relative_to(ROOT)} ({len(services)} serviços)")


if __name__ == "__main__":
    main()
