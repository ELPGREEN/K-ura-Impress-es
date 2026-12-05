# Banners — Kōura Impressões

Conjunto de 4 banners responsivos para as páginas da Kōura Impressões (antiga R&B Copiadora), com foco em atendimento pelo WhatsApp.

## Arquivos

| Arquivo | Uso |
| --- | --- |
| `koura-banners.html` | Prévia visual dos 4 banners (abra no navegador). |
| `koura-banners.css` | CSS dos banners, com namespace `.kb`. Independe do CSS do site. |
| `koura_banners.tsx` | Módulo React + Tailwind reutilizável. |

## Prévia

Com o projeto servido localmente:

```
/banners/koura-banners.html
```

Ou abra o arquivo diretamente no navegador. As fontes são carregadas de `../assets/fonts/`.

## Banners

1. **Hero Home/Loja** — marca + transição, Currículo Objetivo, Gov.br/Documentos, 2ª via/Impressões, CTA WhatsApp e catálogo.
2. **Currículo Objetivo** — valor do currículo bem estruturado + CTA WhatsApp.
3. **Serviços públicos e conveniência** — 6 serviços oficiais + CTA rápido no WhatsApp.
4. **Transição e confiança** — R&B Copiadora → Kōura Impressões, com horário e CTA.

## React + Tailwind

```tsx
import {
  BannerHero,
  BannerCurriculo,
  BannerServicos,
  BannerTransicao,
  KOURA_WA_LINKS,
  kouraWhatsApp,
} from "./koura_banners";

// Home / loja
<BannerHero catalogHref="#catalogo" />

// Página de currículo
<BannerCurriculo catalogHref="#catalogo" />

// Página de serviços públicos
<BannerServicos />

// Faixa de transição (home ou página "sobre")
<BannerTransicao />
```

O módulo exporta:

- `KOURA_WHATSAPP` — `5511995425863`
- `KOURA_WHATSAPP_DISPLAY` — `+55 11 99542-5863`
- `KOURA_HOURS` — `09:00 às 13:00`
- `KOURA_HOURS_NOTE` — `Atendimento exclusivo via WhatsApp`
- `kouraWhatsApp(mensagem)` — gera o link `wa.me` com texto codificado
- `KOURA_WA_LINKS` — links prontos para hero, currículo, serviços e transição

### Fontes

O app precisa ter **Urbanist** (títulos) e **Inter** (corpo) disponíveis. O site estático já as serve em `assets/fonts/`; no app React, importe-as no CSS global ou via `<link>`.

## Integração no site estático

Os banners já estão publicados nas páginas abaixo (markup copiado de `koura-banners.html`):

| Página | Banner | Posição |
| --- | --- | --- |
| `index.html` | 1 · Hero (`banner-hero`) | abaixo do hero, fora dele — o `<h1>` vira `<h2>` porque a home já tem `<h1>` |
| `index.html` | 4 · Transição (`banner-transicao`) | antes da seção de contato |
| `servicos-empresariais.html` | 2 · Currículo Objetivo (`banner-curriculo`) | entre o `cat-hero` e o catálogo |
| `servicos-governamentais.html`, `documentacao-e-certidoes.html`, `servicos-digitais.html` | 3 · Serviços públicos (`banner-servicos`) | entre o `cat-hero` e o catálogo |

As páginas de categoria são **geradas** por `tools/build_categories.py`, que injeta o banner
correto de cada página (ver `BANNER_BY_PAGE` no script) a partir deste arquivo. Depois de
editar o `index.html` ou os banners, rode:

```bash
cd /Users/orion/nexoserv
python3 tools/build_categories.py
```

Cada página de banner inclui `banners/koura-banners.css` no `<head>` e o sprite SVG
`kb-i-*` logo após o `<body>` (copiado do `index.html`).

### Letreiro digital da topbar

A barra superior de todas as páginas é um **ticker rolante** (`role="marquee"`) com os avisos
dos banners: transição de marca, Currículo Objetivo, serviços públicos, 2ª via/impressões,
horário `09:00 às 13:00` e WhatsApp `+55 11 99542-5863`. O markup fica no `index.html`
(`.topbar__ticker`) e o CSS no fim de `assets/css/styles.css`. Não há mais WhatsApp fixo na
topbar — o número vai dentro do letreiro. Pausa no hover/foco e `prefers-reduced-motion`
respeitado.

## Regras de conteúdo

- Apenas os 7 serviços oficiais do catálogo; **Currículo Objetivo** é o carro-chefe.
- Sem preços ou prazos inventados nos banners.
- WhatsApp, horário e aviso de transição sempre com os dados oficiais.
- Texto sempre sobre superfície/gradiente com contraste; mínimo 320 px sem rolagem horizontal.

## Acessibilidade

- Links com `aria-label` contendo o número do WhatsApp.
- Ícones decorativos com `aria-hidden="true"`.
- Foco visível nos botões.
- `prefers-reduced-motion` respeitado.
- Contraste mínimo verificado: 5.4:1 (texto branco sobre o verde WhatsApp).
