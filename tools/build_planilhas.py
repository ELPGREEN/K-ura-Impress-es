#!/usr/bin/env python3
"""Gera as planilhas internas da Kōura Impressões (XLSX).

Uso:
    python3 tools/build_planilhas.py
"""
from __future__ import annotations

from pathlib import Path

from openpyxl import Workbook
from openpyxl.chart import BarChart, Reference
from openpyxl.formatting.rule import CellIsRule, FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "planilhas"
GREEN = "0E4B45"
GREEN_DARK = "0B1B33"
GOLD = "E9A726"
LIGHT = "F3F8F6"
GRAY = "E9EFED"
WHITE = "FFFFFF"
RED = "F8D7DA"
YELLOW = "FFF3CD"
GREEN_OK = "D4EDDA"

thin = Side(style="thin", color="C9D8D4")
BORDER = Border(left=thin, right=thin, top=thin, bottom=thin)


def title(ws, text: str, subtitle: str, width: int = 12):
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=width)
    c = ws.cell(row=1, column=1, value=text)
    c.fill = PatternFill("solid", fgColor=GREEN)
    c.font = Font(bold=True, color=WHITE, size=16)
    c.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[1].height = 34
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=width)
    c = ws.cell(row=2, column=1, value=subtitle)
    c.font = Font(color="516B67", size=10)
    c.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[2].height = 22


def header(ws, row: int, columns: list[str], widths: list[int] | None = None):
    for i, name in enumerate(columns, start=1):
        c = ws.cell(row=row, column=i, value=name)
        c.fill = PatternFill("solid", fgColor=GREEN)
        c.font = Font(bold=True, color=WHITE, size=10)
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        c.border = BORDER
    ws.row_dimensions[row].height = 30
    if widths:
        for i, w in enumerate(widths, start=1):
            ws.column_dimensions[ws.cell(row=row, column=i).column_letter].width = w
    ws.freeze_panes = ws.cell(row=row + 1, column=1)
    ws.auto_filter.ref = f"A{row}:{ws.cell(row=row, column=len(columns)).column_letter}{row}"


def body(ws, first_row: int, last_row: int, cols: int, money_cols: set[int], date_cols: set[int]):
    for r in range(first_row, last_row + 1):
        for c in range(1, cols + 1):
            cell = ws.cell(row=r, column=c)
            cell.border = BORDER
            cell.alignment = Alignment(vertical="center", wrap_text=(c in (2, 4)))
            if r % 2 == 0:
                cell.fill = PatternFill("solid", fgColor="FAFCFB")
            if c in money_cols:
                cell.number_format = 'R$ #,##0.00'
            if c in date_cols:
                cell.number_format = 'DD/MM/YYYY'


def instructions(wb: Workbook, lines: list[str]):
    ws = wb.create_sheet("Instruções", 0)
    ws.sheet_view.showGridLines = False
    ws.column_dimensions["A"].width = 3
    ws.column_dimensions["B"].width = 110
    ws["B2"] = "Kōura Impressões — como usar esta planilha"
    ws["B2"].font = Font(bold=True, size=16, color=GREEN_DARK)
    row = 4
    for line in lines:
        c = ws.cell(row=row, column=2, value=line)
        c.alignment = Alignment(wrap_text=True, vertical="top")
        c.font = Font(size=11, color="1D3A35")
        ws.row_dimensions[row].height = 34 if len(line) > 90 else 22
        row += 2
    ws["B" + str(row + 1)] = "Modelo interno Kōura — revise valores e regras antes de usar. Não substitui orientação contábil ou jurídica."
    ws["B" + str(row + 1)].font = Font(italic=True, size=9, color="6A7A76")


def add_list(ws, ref: str, options: list[str]):
    dv = DataValidation(type="list", formula1='"' + ",".join(options) + '"', allow_blank=True)
    ws.add_data_validation(dv)
    dv.add(ref)


def fill_summary(ws, start_row: int, items: list[tuple[str, str, bool]], money: bool = True):
    r = start_row
    for label, formula, is_money in items:
        a = ws.cell(row=r, column=1, value=label)
        a.font = Font(bold=True, color=GREEN_DARK)
        b = ws.cell(row=r, column=2, value=formula)
        b.font = Font(bold=True, color=GREEN_DARK)
        if is_money:
            b.number_format = 'R$ #,##0.00'
        a.fill = PatternFill("solid", fgColor=LIGHT)
        b.fill = PatternFill("solid", fgColor=LIGHT)
        a.border = BORDER
        b.border = BORDER
        r += 1


def estoque():
    wb = Workbook()
    ws = wb.active
    ws.title = "Estoque"
    title(ws, "Controle de Estoque — Kōura Impressões", "Papel, toner, acabamento e materiais de escritório · saldo calculado automaticamente")
    cols = ["Código", "Item", "Categoria", "Unidade", "Estoque inicial", "Entradas", "Saídas", "Estoque mínimo", "Custo unitário", "Saldo", "Valor em estoque", "Status"]
    widths = [10, 34, 18, 10, 13, 11, 10, 13, 13, 10, 15, 12]
    header(ws, 4, cols, widths)
    last = 204
    for r in range(5, last + 1):
        ws.cell(row=r, column=10, value=f"=MAX(0,E{r}+F{r}-G{r})")
        ws.cell(row=r, column=11, value=f"=J{r}*I{r}")
        ws.cell(row=r, column=12, value=f'=IF(J{r}<=H{r},"Repor","OK")')
    body(ws, 5, last, 12, money_cols={9, 11}, date_cols=set())
    for r in range(5, last + 1):
        ws.cell(row=r, column=10).fill = PatternFill("solid", fgColor=GRAY)
        ws.cell(row=r, column=11).fill = PatternFill("solid", fgColor=GRAY)
        ws.cell(row=r, column=12).fill = PatternFill("solid", fgColor=GRAY)
    dados = [
        ("PAP-001", "Papel sulfite A4 75g", "Papel", "Resma", 12, 0, 0, 5, 27.90),
        ("PAP-002", "Papel sulfite A3 75g", "Papel", "Resma", 3, 0, 0, 2, 58.00),
        ("TON-001", "Toner preto compatível", "Toner/Tinta", "Unidade", 2, 0, 0, 2, 95.00),
        ("TON-002", "Tinta colorida (kit)", "Toner/Tinta", "Kit", 1, 0, 0, 1, 180.00),
        ("ACB-001", "Capa transparente A4", "Acabamento", "Pacote", 4, 0, 0, 2, 18.50),
        ("ACB-002", "Espiral 3/4", "Acabamento", "Caixa", 2, 0, 0, 1, 42.00),
        ("ESC-001", "Envelope A4", "Escritório", "Pacote", 5, 0, 0, 2, 16.00),
    ]
    for i, row in enumerate(dados, start=5):
        for j, value in enumerate(row, start=1):
            ws.cell(row=i, column=j, value=value)
    add_list(ws, "C5:C204", ["Papel", "Toner/Tinta", "Acabamento", "Escritório", "Outros"])
    add_list(ws, "D5:D204", ["Resma", "Unidade", "Caixa", "Pacote", "Kit", "Metro", "Outro"])
    ws.conditional_formatting.add("L5:L204", CellIsRule(operator="equal", formula=['"Repor"'], fill=PatternFill("solid", fgColor=RED)))
    ws.conditional_formatting.add("L5:L204", CellIsRule(operator="equal", formula=['"OK"'], fill=PatternFill("solid", fgColor=GREEN_OK)))

    ws2 = wb.create_sheet("Resumo")
    ws2.sheet_view.showGridLines = False
    ws2.column_dimensions["A"].width = 34
    ws2.column_dimensions["B"].width = 18
    ws2["A1"] = "Resumo do estoque"
    ws2["A1"].font = Font(bold=True, size=15, color=GREEN_DARK)
    fill_summary(ws2, 3, [
        ("Itens cadastrados", "=COUNTA(Estoque!B5:B204)", False),
        ("Itens para repor", '=COUNTIF(Estoque!L5:L204,"Repor")', False),
        ("Valor total em estoque", "=SUM(Estoque!K5:K204)", True),
    ])
    instructions(wb, [
        "1. Cadastre cada item na aba Estoque. O saldo é calculado por Estoque inicial + Entradas - Saídas.",
        "2. Atualize Entradas e Saídas a cada compra ou consumo. Não digite na coluna Saldo.",
        "3. Defina o Estoque mínimo para receber o alerta automático de reposição.",
        "4. Use o Resumo para ver o valor imobilizado e quantos itens precisam de compra.",
        "5. Categorias e unidades têm lista suspensa para manter o padrão.",
    ])
    wb.save(OUT / "Koura-Estoque.xlsx")


def ordens():
    wb = Workbook()
    ws = wb.active
    ws.title = "Ordens"
    title(ws, "Ordens de Serviço — Kōura Impressões", "Produção, prazos, valores e margem por serviço · status com lista suspensa")
    cols = ["OS", "Data", "Cliente / Protocolo", "Serviço", "Qtd", "Valor unitário", "Total", "Custo", "Margem", "Status", "Prazo", "Observações"]
    widths = [12, 12, 28, 38, 7, 14, 14, 12, 14, 18, 12, 34]
    header(ws, 4, cols, widths)
    last = 204
    for r in range(5, last + 1):
        ws.cell(row=r, column=7, value=f"=E{r}*F{r}")
        ws.cell(row=r, column=9, value=f"=G{r}-H{r}")
    body(ws, 5, last, 12, money_cols={6, 7, 8, 9}, date_cols={2, 11})
    for r in range(5, last + 1):
        for c in (7, 9):
            ws.cell(row=r, column=c).fill = PatternFill("solid", fgColor=GRAY)
    add_list(ws, "J5:J204", ["Aguardando", "Em produção", "Pronto", "Entregue", "Cancelado"])
    dados = [
        ("OS-001", "2026-12-07", "KOU-20261207-0001", "Currículo + impressão colorida", 2, 25.00, 8.00, "Em produção", "2026-12-08", "Entregar em PDF e impresso"),
        ("OS-002", "2026-12-07", "KOU-20261207-0002", "Impressão de apostila A4 P&B", 40, 0.60, 0.15, "Aguardando", "2026-12-10", "Frente e verso"),
        ("OS-003", "2026-12-07", "KOU-20261207-0003", "Plastificação A3", 1, 12.00, 3.00, "Pronto", "2026-12-07", ""),
    ]
    for i, row in enumerate(dados, start=5):
        for j, value in enumerate(row, start=1):
            ws.cell(row=i, column=j, value=value)
    ws.conditional_formatting.add("J5:J204", CellIsRule(operator="equal", formula=['"Em produção"'], fill=PatternFill("solid", fgColor=YELLOW)))
    ws.conditional_formatting.add("J5:J204", CellIsRule(operator="equal", formula=['"Pronto"'], fill=PatternFill("solid", fgColor=GREEN_OK)))
    ws.conditional_formatting.add("J5:J204", CellIsRule(operator="equal", formula=['"Cancelado"'], fill=PatternFill("solid", fgColor=RED)))

    ws2 = wb.create_sheet("Resumo")
    ws2.sheet_view.showGridLines = False
    ws2.column_dimensions["A"].width = 34
    ws2.column_dimensions["B"].width = 18
    ws2["A1"] = "Resumo da produção"
    ws2["A1"].font = Font(bold=True, size=15, color=GREEN_DARK)
    fill_summary(ws2, 3, [
        ("OS em produção", '=COUNTIF(Ordens!J5:J204,"Em produção")', False),
        ("OS aguardando", '=COUNTIF(Ordens!J5:J204,"Aguardando")', False),
        ("OS prontas", '=COUNTIF(Ordens!J5:J204,"Pronto")', False),
        ("Faturamento previsto", "=SUM(Ordens!G5:G204)", True),
        ("Margem prevista", "=SUM(Ordens!I5:I204)", True),
    ])
    instructions(wb, [
        "1. Cada linha é uma ordem de serviço (OS). Use o protocolo KOU-... quando vier do site.",
        "2. Preencha Qtd e Valor unitário: o Total e a Margem são calculados automaticamente.",
        "3. Atualize o Status (Aguardando, Em produção, Pronto, Entregue ou Cancelado).",
        "4. O Prazo e as Observações ajudam a priorizar a fila de produção.",
        "5. O Resumo mostra OS abertas, prontas, faturamento e margem previstos.",
    ])
    wb.save(OUT / "Koura-Ordens-de-Servico.xlsx")


def receber():
    wb = Workbook()
    ws = wb.active
    ws.title = "Contas a receber"
    title(ws, "Contas a Receber — Kōura Impressões", "Pedidos, vencimentos, recebimentos e saldo · status automático por data")
    cols = ["Protocolo", "Cliente", "Emissão", "Vencimento", "Valor", "Recebido", "Saldo", "Status", "Forma", "Observações"]
    widths = [16, 30, 12, 12, 14, 14, 14, 14, 14, 34]
    header(ws, 4, cols, widths)
    last = 204
    for r in range(5, last + 1):
        ws.cell(row=r, column=7, value=f"=E{r}-F{r}")
        ws.cell(row=r, column=8, value=f'=IF(G{r}<=0,"Recebido",IF(D{r}<TODAY(),"Atrasado","Em aberto"))')
    body(ws, 5, last, 10, money_cols={5, 6, 7}, date_cols={3, 4})
    for r in range(5, last + 1):
        for c in (7, 8):
            ws.cell(row=r, column=c).fill = PatternFill("solid", fgColor=GRAY)
    add_list(ws, "I5:I204", ["Pix", "Dinheiro", "Cartão", "Boleto", "Transferência", "Outro"])
    dados = [
        ("KOU-20261207-0001", "Cliente Exemplo A", "2026-12-07", "2026-12-10", 45.00, 0, "Pix", "Currículo + impressão"),
        ("KOU-20261207-0002", "Cliente Exemplo B", "2026-12-07", "2026-12-07", 24.00, 24.00, "Pix", "Pago na hora"),
        ("KOU-20261201-0003", "Cliente Exemplo C", "2026-12-01", "2026-12-05", 80.00, 30.00, "Dinheiro", "Saldo combinado"),
    ]
    for i, row in enumerate(dados, start=5):
        for j, value in enumerate(row, start=1):
            ws.cell(row=i, column=j, value=value)
    ws.conditional_formatting.add("H5:H204", CellIsRule(operator="equal", formula=['"Atrasado"'], fill=PatternFill("solid", fgColor=RED)))
    ws.conditional_formatting.add("H5:H204", CellIsRule(operator="equal", formula=['"Recebido"'], fill=PatternFill("solid", fgColor=GREEN_OK)))
    ws.conditional_formatting.add("H5:H204", CellIsRule(operator="equal", formula=['"Em aberto"'], fill=PatternFill("solid", fgColor=YELLOW)))

    ws2 = wb.create_sheet("Resumo")
    ws2.sheet_view.showGridLines = False
    ws2.column_dimensions["A"].width = 34
    ws2.column_dimensions["B"].width = 18
    ws2["A1"] = "Resumo financeiro"
    ws2["A1"].font = Font(bold=True, size=15, color=GREEN_DARK)
    fill_summary(ws2, 3, [
        ("Em aberto", '=SUMIF(Contas a receber!H5:H204,"Em aberto",Contas a receber!G5:G204)', True),
        ("Atrasado", '=SUMIF(Contas a receber!H5:H204,"Atrasado",Contas a receber!G5:G204)', True),
        ("Recebido", "=SUM(Contas a receber!F5:F204)", True),
        ("Total a receber", "=SUM(Contas a receber!G5:G204)", True),
    ])
    instructions(wb, [
        "1. Lance cada pedido com valor, vencimento e forma de pagamento.",
        "2. Registre o valor Recebido quando o Pix/dinheiro/cartão cair. O Saldo é calculado.",
        "3. O Status muda sozinho: Recebido, Em aberto ou Atrasado (comparando o vencimento com a data de hoje).",
        "4. Use o Resumo para saber quanto está em aberto, atrasado e já recebido.",
        "5. A coluna Protocolo pode ser o KOU-... do site ou o número da OS interna.",
    ])
    wb.save(OUT / "Koura-Contas-a-Receber.xlsx")


def fluxo():
    wb = Workbook()
    ws = wb.active
    ws.title = "Fluxo de caixa"
    title(ws, "Fluxo de Caixa — Kōura Impressões", "Entradas e saídas com saldo acumulado · visão diária")
    cols = ["Data", "Descrição", "Tipo", "Categoria", "Valor", "Forma", "Saldo acumulado", "Observações"]
    widths = [12, 36, 12, 24, 14, 14, 18, 34]
    header(ws, 4, cols, widths)
    last = 304
    ws.cell(row=5, column=7, value="=IF(C5=\"Entrada\",E5,-E5)")
    for r in range(6, last + 1):
        ws.cell(row=r, column=7, value=f"=G{r-1}+IF(C{r}=\"Entrada\",E{r},-E{r})")
    body(ws, 5, last, 8, money_cols={5, 7}, date_cols={1})
    for r in range(5, last + 1):
        ws.cell(row=r, column=7).fill = PatternFill("solid", fgColor=GRAY)
    add_list(ws, "C5:C304", ["Entrada", "Saída"])
    add_list(ws, "D5:D304", ["Serviços", "Produtos", "Materiais", "Taxas", "Assinaturas", "Divulgação", "Pró-labore", "Outros"])
    add_list(ws, "F5:F304", ["Pix", "Dinheiro", "Cartão", "Boleto", "Transferência", "Outro"])
    dados = [
        ("2026-12-07", "Recebimento currículo", "Entrada", "Serviços", 45.00, "Pix", ""),
        ("2026-12-07", "Compra de papel A4", "Saída", "Materiais", 27.90, "Pix", ""),
        ("2026-12-07", "Recebimento impressão", "Entrada", "Serviços", 24.00, "Dinheiro", ""),
    ]
    for i, row in enumerate(dados, start=5):
        for j, value in enumerate(row, start=1):
            if j == 7:
                continue
            ws.cell(row=i, column=j, value=value)
    ws.conditional_formatting.add("C5:C304", CellIsRule(operator="equal", formula=['"Entrada"'], fill=PatternFill("solid", fgColor=GREEN_OK)))
    ws.conditional_formatting.add("C5:C304", CellIsRule(operator="equal", formula=['"Saída"'], fill=PatternFill("solid", fgColor=RED)))

    ws2 = wb.create_sheet("Resumo")
    ws2.sheet_view.showGridLines = False
    ws2.column_dimensions["A"].width = 34
    ws2.column_dimensions["B"].width = 18
    ws2["A1"] = "Resumo do caixa"
    ws2["A1"].font = Font(bold=True, size=15, color=GREEN_DARK)
    fill_summary(ws2, 3, [
        ("Entradas", '=SUMIF(Fluxo de caixa!C5:C304,"Entrada",Fluxo de caixa!E5:E304)', True),
        ("Saídas", '=SUMIF(Fluxo de caixa!C5:C304,"Saída",Fluxo de caixa!E5:E304)', True),
        ("Saldo do período", "=SUMIF(Fluxo de caixa!C5:C304,\"Entrada\",Fluxo de caixa!E5:E304)-SUMIF(Fluxo de caixa!C5:C304,\"Saída\",Fluxo de caixa!E5:E304)", True),
    ])
    instructions(wb, [
        "1. Lance cada entrada ou saída com data, descrição, tipo, categoria e valor.",
        "2. O Saldo acumulado é calculado automaticamente na ordem das linhas.",
        "3. Use as categorias para separar serviços, materiais, taxas, divulgação e pró-labore.",
        "4. O Resumo mostra entradas, saídas e o saldo do período.",
        "5. Para fechar o mês, filtre pela data e confira o saldo final.",
    ])
    wb.save(OUT / "Koura-Fluxo-de-Caixa.xlsx")


def dre():
    wb = Workbook()
    ws = wb.active
    ws.title = "DRE"
    title(ws, "DRE Mensal — Kōura Impressões", "Receitas, custos e lucro líquido por mês · preencha apenas as células brancas", width=14)
    months = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"]
    header_cols = ["Conta"] + months + ["Total"]
    for i, name in enumerate(header_cols, start=1):
        c = ws.cell(row=4, column=i, value=name)
        c.fill = PatternFill("solid", fgColor=GREEN)
        c.font = Font(bold=True, color=WHITE, size=10)
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        c.border = BORDER
    ws.column_dimensions["A"].width = 34
    for i in range(2, 14):
        ws.column_dimensions[ws.cell(row=4, column=i).column_letter].width = 12
    ws.column_dimensions["N"].width = 15
    ws.row_dimensions[4].height = 28
    labels = [
        ("Receita de serviços", "receita"),
        ("Receita de produtos", "receita"),
        ("Outras receitas", "receita"),
        ("(-) Custos de materiais", "custo"),
        ("(-) Taxas de cartão/gateway", "custo"),
        ("(-) Despesas operacionais", "custo"),
        ("(-) Pró-labore", "custo"),
        ("(=) Lucro líquido", "resultado"),
    ]
    for r, (label, kind) in enumerate(labels, start=5):
        ws.cell(row=r, column=1, value=label).font = Font(bold=(kind == "resultado"), color=GREEN_DARK)
        ws.cell(row=r, column=1).border = BORDER
        ws.cell(row=r, column=1).fill = PatternFill("solid", fgColor=LIGHT if kind == "resultado" else WHITE)
        for c in range(2, 14):
            cell = ws.cell(row=r, column=c)
            cell.border = BORDER
            cell.number_format = 'R$ #,##0.00'
            cell.fill = PatternFill("solid", fgColor=GRAY if kind == "resultado" else WHITE)
        total = ws.cell(row=r, column=14, value=f"=SUM(B{r}:M{r})")
        total.number_format = 'R$ #,##0.00'
        total.font = Font(bold=True, color=GREEN_DARK)
        total.border = BORDER
        total.fill = PatternFill("solid", fgColor=LIGHT)
    for c in range(2, 14):
        col = ws.cell(row=4, column=c).column_letter
        ws.cell(row=12, column=c, value=f"={col}5+{col}6+{col}7-{col}8-{col}9-{col}10-{col}11")
        ws.cell(row=12, column=c).number_format = 'R$ #,##0.00'
        ws.cell(row=12, column=c).font = Font(bold=True, color=GREEN_DARK)
        ws.cell(row=12, column=c).fill = PatternFill("solid", fgColor=GRAY)
        ws.cell(row=12, column=c).border = BORDER
    ws.cell(row=14, column=1, value="Preencha as células brancas. As células cinza contêm fórmulas.").font = Font(italic=True, size=9, color="6A7A76")

    chart = BarChart()
    chart.title = "Lucro líquido por mês"
    chart.y_axis.title = "R$"
    chart.x_axis.title = "Mês"
    data = Reference(ws, min_col=2, max_col=13, min_row=12, max_row=12)
    cats = Reference(ws, min_col=2, max_col=13, min_row=4, max_row=4)
    chart.add_data(data, from_rows=True, titles_from_data=False)
    chart.set_categories(cats)
    chart.height = 7
    chart.width = 18
    ws.add_chart(chart, "B17")

    instructions(wb, [
        "1. Preencha as células brancas com os valores de cada mês; as cinza contêm fórmulas.",
        "2. Receitas entram como valores positivos; custos e despesas também positivos (a fórmula subtrai).",
        "3. O Total e o Lucro líquido são calculados automaticamente.",
        "4. Use o gráfico para comparar o lucro mês a mês.",
        "5. Confira os lançamentos com o Fluxo de Caixa antes de fechar o mês.",
    ])
    wb.save(OUT / "Koura-DRE.xlsx")


def main():
    OUT.mkdir(exist_ok=True)
    estoque()
    ordens()
    receber()
    fluxo()
    dre()
    for f in sorted(OUT.glob("*.xlsx")):
        print(f"{f.relative_to(ROOT)} · {f.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
