# templates/ — Modelos de documentos da Kōura Impressões

Estrutura organizada a partir dos arquivos encontrados **neste Mac**. Nada foi sobrescrito:
a pasta `templates/` é nova e os originais em `~/Downloads` continuam intactos.

## Estrutura

```
templates/
├── INDEX.md                  (este arquivo)
├── raw/                      cópia limpa dos originais (proveniência)
│   ├── twenty-one-seconds/   template.tex + classe + imagem
│   └── pandoc/               main.html (export vazio, referência)
├── css/
│   ├── base-a4.css           base visual + folha A4 (tela e impressão)
│   └── print-a4.css          @media print / @page A4
└── prontos/                  modelos prontos, PT-BR, A4
    ├── curriculo-objetivo/   index.html (ATS) + moderno.html
    ├── carta-apresentacao/   index.html
    ├── declaracao/           index.html
    ├── recibo/               index.html
    └── contrato/             index.html
```

## Modelos prontos

| Modelo | Arquivo | Tipo | Origem local |
| --- | --- | --- | --- |
| Currículo Objetivo (ATS) | `prontos/curriculo-objetivo/index.html` | Currículo 1 coluna | `~/Downloads/template.tex` (estrutura) |
| Currículo Moderno PT-BR | `prontos/curriculo-objetivo/moderno.html` | Currículo 2 colunas de rótulo | `~/Downloads/template.tex` (estrutura) |
| Carta de Apresentação | `prontos/carta-apresentacao/index.html` | Carta formal | `~/Downloads/template.tex` (seções) |
| Declaração | `prontos/declaracao/index.html` | Declaração | `~/Downloads/template.tex` (seções) |
| Recibo de Serviço | `prontos/recibo/index.html` | Recibo / orçamento | `~/Downloads/template.tex` (seções) |
| Contrato de Prestação | `prontos/contrato/index.html` | Contrato | `~/Downloads/template.tex` (seções) |

> Os dois currículos têm **cor de destaque** (8 opções + cor personalizada) e **upload de foto**
> (redimensionada para 600 px e salva no navegador), com barra `.cv-tools` que não sai na impressão.
> Todos usam `templates/css/base-a4.css` + `print-a4.css` e um `style.css` próprio.
> Abra o HTML no navegador e use **Imprimir → Salvar como PDF** (A4, margens de 14 mm).
> A versão dinâmica (preenchimento automático + dados dos pedidos) continua no `/admin` →
> **Modelos & Gerador PDF**.

## Originais preservados (`raw/`)

| Arquivo | Origem | SHA-256 |
| --- | --- | --- |
| `raw/twenty-one-seconds/template.tex` | `~/Downloads/template.tex` | `c86a87fd45bd785020d8c1a60bdc8c8daa008aaab3e8642e1c9d290a54dade2f` |
| `raw/twenty-one-seconds/twentyonesecondcv.cls` | `~/Downloads/twentyoneseconds/twentyonesecondcv.cls` | `c1df49bf4dbedb3f56265db5acd8301564b8649a93d290f2bb84e432c71e269b` |
| `raw/twenty-one-seconds/image.png` | `~/Downloads/twentyoneseconds/image.png` | `bccefc463b6d49716c93714c51aa82bfa08f64a646e88b6fbf3ff86eeb998f33` |
| `raw/pandoc/main.html` | `~/Downloads/main.html` | `f1e045a769655196ff8a839bc5574149e7466cbbf52d84e00db90ab86db99864` |

## O que foi encontrado e o que não foi

Encontrado:
- `~/Downloads/template.tex` — currículo Twenty One Seconds (LaTeX).
- `~/Downloads/twentyoneseconds/twentyonesecondcv.cls` — classe usada pelo template.
- `~/Downloads/twentyoneseconds/image.png` — foto de exemplo do template.
- `~/Downloads/main.html` — shell vazio gerado pelo pandoc (sem campos preenchíveis; guardado como referência).
- `~/Documents/Prospeccao/Automacao/Templates_HTML/` — 8 HTMLs de **e-mail marketing do SynapseX** (não são modelos de documentos; não copiados).

Não encontrado:
- Nenhuma folha `.css` de modelo de documento fora do projeto.
- Nenhum `.zip` de template de currículo/carta/recibo/declaração/contrato (os `.zip` em `~/Downloads` são do SynapseX e do VSCode).
- Nenhum arquivo de carta/recibo/declaração/contrato além do `template.tex` (por isso os modelos foram padronizados a partir dele).

## Como usar

1. Abra qualquer `index.html` em `templates/prontos/<tipo>/` no navegador.
2. Preencha os textos em caixa alta (`SEU NOME COMPLETO`, `NOME DO CLIENTE`, etc.).
3. `Cmd + P` → **Salvar como PDF** (papel A4, margens padrão ou 14 mm).
4. Para gerar automaticamente com os dados de um pedido, use `/admin` → **Modelos & Gerador PDF**.
