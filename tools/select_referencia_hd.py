#!/usr/bin/env python3
"""Seleciona arquivos legíveis do HD externo para referencia-hd/.

A pasta referencia-hd/ é ignorada pelo Git. Este script só copia uma lista
explícita de arquivos, tentando variantes quando o original tem erro de I/O.
"""
from __future__ import annotations

import json
import shutil
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = Path("/Volumes/Novo volume/Documentos")
DEST = ROOT / "referencia-hd"

# (destino, origem relativa, observação)
CANDIDATES = [
    # Operação interna
    ("planilhas-internas", "XLSX/contagem-diaria-de-estoque.xls", "Controle diário de estoque"),
    ("planilhas-internas", "XLSX/planilha-contas-a-receber.xlsx", "Contas a receber"),
    ("planilhas-internas", "XLSX/controle-de-clientes-e-orcamentos.xls", "Clientes + orçamentos"),
    ("planilhas-internas", "XLSX/calculo-dre.xlsx", "DRE simplificado"),
    ("planilhas-internas", "XLSX/holerites.xls", "Holerite / recibo de salário"),
    ("planilhas-internas", "XLSX/cadastro-de-clientes-1.xlsx", "Cadastro de clientes"),
    ("planilhas-internas", "XLSX/agenda-para-dados-de-clientes.xls", "Agenda de clientes"),
    ("planilhas-internas", "XLSX/#PACOTE 5 - Excel/Planilhas Negocio (65)/planilha-contas-a-receber.xlsx", "Contas a receber (versão do pacote)"),
    ("planilhas-internas", "XLSX/#PACOTE 5 - Excel/Planilhas Negocio (65)/Demonstração de Lucros e Perdas.xlsx", "DRE / lucros e perdas"),
    ("planilhas-internas", "XLSX/#PACOTE 5 - Excel/Planilhas Negocio (65)/controle-gerencial.xlsx", "Controle gerencial"),

    # Serviço para MEI / pequenos negócios
    ("planilhas-servico-mei", "XLSX/#PACOTE 5 - Excel/Planilhas Simples (35)/contas-a-pagar-simplificada.xls", "Contas a pagar simplificada"),
    ("planilhas-servico-mei", "XLSX/#PACOTE 5 - Excel/Planilhas Simples (35)/controle-de-estoque.xlsx", "Controle de estoque"),
    ("planilhas-servico-mei", "XLSX/#PACOTE 5 - Excel/Planilhas Simples (35)/controle-diario-de-despesas-com-totalizacao-semanal-e-mensal.xls", "Despesas diárias"),
    ("planilhas-servico-mei", "XLSX/#PACOTE 5 - Excel/Planilhas Simples (35)/demonstrativo-financeiro-pessoal.xls", "Demonstrativo financeiro"),
    ("planilhas-servico-mei", "XLSX/#PACOTE 5 - Excel/Planilhas Simples (35)/calculo-do-cmv-custo-da-mercadoria-vendida.xlsx", "CMV"),
    ("planilhas-servico-mei", "XLSX/#PACOTE 5 - Excel/Planilhas Simples (35)/modelo-de-nota-fiscal.xlsx", "Modelo de nota fiscal"),
    ("planilhas-servico-mei", "XLSX/#PACOTE 5 - Excel/Planilhas Pessoal (58)/Orçamento pessoal mensal.xlsx", "Orçamento pessoal"),
    ("planilhas-servico-mei", "XLSX/#PACOTE 5 - Excel/Planilhas Pessoal (58)/Planejador de Viagens de Férias.xlsx", "Planejador de viagens"),
    ("planilhas-servico-mei", "XLSX/#PACOTE 5 - Excel/Planilhas Contabil e Rh (838)/Balancete.xlsx", "Balancete"),
    ("planilhas-servico-mei", "XLSX/#PACOTE 5 - Excel/Planilhas Contabil e Rh (838)/Controle-de-Vendas.xls", "Controle de vendas"),
    ("planilhas-servico-mei", "XLSX/#PACOTE 5 - Excel/Planilhas Contabil e Rh (838)/Declaração de fluxo de caixa.xlsx", "Fluxo de caixa"),
    ("planilhas-servico-mei", "XLSX/#PACOTE 5 - Excel/Planilhas Contabil e Rh (838)/Demonstração de Lucros e Perdas.xlsx", "Lucros e perdas"),
    ("planilhas-servico-mei", "XLSX/#PACOTE 5 - Excel/Planilhas Contabil e Rh (838)/Fluxo de caixa.xlsx", "Fluxo de caixa (alternativo)"),
    ("planilhas-servico-mei", "XLSX/#PACOTE 5 - Excel/Planilhas Contabil e Rh (838)/Depto_Pessoal.xls", "Departamento pessoal"),

    # Documentos-base
    ("documentos-base", "DOCX/Modelocurriculo-Generico_1.doc", "Currículo genérico"),
    ("documentos-base", "DOCX/Modelocurriculo-Area Financeira_1.doc", "Currículo área financeira"),
    ("documentos-base", "DOCX/Modelocurriculo-Estágio_1.doc", "Currículo estágio"),
    ("documentos-base", "DOCX/Modelocurriculo-Carta Apresentação_1.doc", "Carta de apresentação"),
    ("documentos-base", "DOCX/Procuracao1_1.doc", "Procuração"),
    ("documentos-base", "DOCX/ProcuracaoParaAdvogado.rtf", "Procuração para advogado"),
    ("documentos-base", "DOCX/218. Modelo de Requerimento.doc", "Requerimento"),
    ("documentos-base", "DOCX/389. Requerimento Para A Receita Federal.doc", "Requerimento Receita Federal"),
    ("documentos-base", "DOCX/188. Recibo.doc", "Recibo"),
    ("documentos-base", "DOCX/520. RECIBO DE ALUGUEL.doc", "Recibo de aluguel"),
    ("documentos-base", "DOCX/224. Modelo de Contrato de Compra e Venda.doc", "Contrato de compra e venda"),
    ("documentos-base", "DOCX/025. Carta de Demissão.doc", "Carta de demissão"),
    ("documentos-base", "DOCX/Modelo_orcamento_cotacao_.doc", "Orçamento / cotação"),
    ("documentos-base", "DOCX/Modelo_orcamento_cotacao_simples_word.doc", "Orçamento simples"),
    ("documentos-base", "DOCX/542. RECIBO DE PAGAMENTO DE SERVIÇOS AUTÔNOMOS.doc", "Recibo de serviços autônomos"),

    # Lógica / cálculo (VBA didático)
    ("logica-calculo", "TXT/Algoritmos_basico_1.txt", "VBA básico"),
    ("logica-calculo", "TXT/Algoritmos_estruturas_controle_1.txt", "Estruturas de controle"),
    ("logica-calculo", "TXT/algoritmos_vetor_1.txt", "Vetores e matrizes"),
    ("logica-calculo", "TXT/algoritmos_registros_1.txt", "Registros e ordenação"),
    ("logica-calculo", "TXT/OrcPess_4.0-AjudaInicial_1.txt", "Ajuda de orçamento pessoal"),
]

VARIANTS = ["_1", " (1)", "_2"]


def candidates(path: Path):
    yield path
    for suffix in VARIANTS:
        yield path.with_name(path.stem + suffix + path.suffix)
        yield path.with_name(path.name + suffix)


def readable(path: Path) -> tuple[bool, str]:
    try:
        st = path.stat()
        if st.st_size == 0:
            return False, "vazio"
        with open(path, "rb") as f:
            head = f.read(8)
        if head.startswith(b"PK"):
            with zipfile.ZipFile(path) as z:
                bad = z.testzip()
                if bad is not None:
                    return False, f"zip corrompido ({bad})"
            return True, "xlsx"
        if head.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
            return True, "ole"
        if head.startswith(b"{\\rtf"):
            return True, "rtf"
        return True, "bin"
    except OSError as exc:
        return False, f"IO: {exc.strerror or exc}"
    except Exception as exc:
        return False, f"erro: {exc}"


def main() -> None:
    DEST.mkdir(exist_ok=True)
    for folder in ("documentos-base", "planilhas-internas", "planilhas-servico-mei", "logica-calculo"):
        (DEST / folder).mkdir(exist_ok=True)

    manifest = []
    for folder, rel, note in CANDIDATES:
        src = SRC / rel
        chosen = None
        method = ""
        for cand in candidates(src):
            if cand.name.lower().endswith((".xlsm", ".xltm")):
                continue
            ok, kind = readable(cand)
            if ok:
                chosen, method = cand, kind
                break
        if not chosen:
            manifest.append({"folder": folder, "source": rel, "dest": "", "status": "descartado", "note": note, "detail": "sem cópia legível"})
            print(f"FALHOU  {rel}")
            continue
        dest = DEST / folder / chosen.name
        if dest.exists():
            dest = DEST / folder / f"{chosen.stem}-2{chosen.suffix}"
        shutil.copy2(chosen, dest)
        recovered = chosen != src
        manifest.append({
            "folder": folder, "source": str(chosen.relative_to(SRC)), "dest": str(dest.relative_to(DEST)),
            "status": "copiado", "note": note, "detail": method, "recovered": recovered,
            "size_kb": round(dest.stat().st_size / 1024, 1),
        })
        print(f"OK {folder:22} {chosen.name}")

    (DEST / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n{sum(1 for m in manifest if m['status'] == 'copiado')} arquivos copiados; manifest em {DEST / 'manifest.json'}")


if __name__ == "__main__":
    main()
