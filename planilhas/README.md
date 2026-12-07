# Planilhas internas — Kōura Impressões

Modelos próprios, sem macros, para apoio operacional. Gerados por `python3 tools/build_planilhas.py` (openpyxl).

| Arquivo | Para que serve | Abas |
|---|---|---|
| `Koura-Estoque.xlsx` | Papel, toner, acabamento e materiais de escritório | Estoque · Resumo · Instruções |
| `Koura-Ordens-de-Servico.xlsx` | Fila de produção, prazo, valor e margem por OS | Ordens · Resumo · Instruções |
| `Koura-Contas-a-Receber.xlsx` | Pedidos, vencimentos, recebimentos e saldo | Contas a receber · Resumo · Instruções |
| `Koura-Fluxo-de-Caixa.xlsx` | Entradas, saídas e saldo acumulado | Fluxo de caixa · Resumo · Instruções |
| `Koura-DRE.xlsx` | Receitas, custos e lucro líquido mensal | DRE · Instruções |

## Como usar

1. Abra no Excel, LibreOffice ou Google Sheets.
2. Preencha somente as células brancas; as cinzas contêm fórmulas.
3. Ajuste categorias, limites e valores às regras reais da Kōura.
4. Faça uma cópia por mês/ano antes de limpar os lançamentos.

## Regenerar

```bash
pip3 install --user openpyxl
python3 tools/build_planilhas.py
```

## Separação de referências

As planilhas de terceiros usadas como inspiração ficam em `referencia-hd/` (ignorada pelo Git). Apenas os modelos Kōura acima entram no repositório/deploy.

## Aviso

Estes modelos não substituem orientação contábil. Revise alíquotas, categorias e regras fiscais antes de usar em produção.
