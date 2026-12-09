# Kōura Impressões — site

Site institucional e catálogo comercial da **Kōura Impressões**.
Feito em HTML, CSS e JavaScript puro — sem dependências. A home concentra o catálogo completo
e cada categoria tem uma **página própria** com todos os seus serviços.

## O que tem no site

- Catálogo com **6 categorias de serviços**, **38 serviços** e **56 livros físicos** na livraria.
- Cards de serviço, de categoria e do modal com **imagens reais** (WebP 800×500), ícones SVG em faixa dourada e verdes do tema premium.
- **6 páginas de categoria** com hero, busca, ordenação e cards visuais de cada serviço.
- Busca, filtro por categoria e ordenação por preço/nome.
- Modal de detalhes de cada serviço.
- Carrinho persistente (salvo no navegador) com quantidade, remoção e total estimado.
- Finalização do pedido pelo **WhatsApp**, com o resumo dos itens já preenchido.
- Itens marcados como **“Consultar”** abrem o WhatsApp para orçamento (não entram no carrinho).
- Formulário de contato que monta a mensagem e abre o WhatsApp.
- Menu mobile, botão flutuante do WhatsApp, avisos (toasts) e animações de entrada.
- SEO básico: title, description, Open Graph e dados estruturados (LocalBusiness).

## Estrutura

```
nexoserv/
├── index.html                        home enxuta (hero, categorias, destaques e 3 passos)
├── categorias.html                   /categorias
├── servicos.html                     /servicos (catálogo completo)
├── como-funciona.html                /como-funciona
├── sobre.html                        /sobre
├── contato.html                      /contato
├── novidades.html                    /novidades
├── conta.html                        /conta (noindex)
├── admin.html                        /admin (noindex)
├── servicos-governamentais.html
├── documentacao-e-certidoes.html
├── servicos-empresariais.html
├── impressao-e-papelaria.html
├── servicos-digitais.html
├── produtos-e-acessorios.html
├── favicon.png
├── apple-touch-icon.png
├── README.md
├── tools/
│   ├── build_site_pages.py           gera as 5 páginas dedicadas a partir do shell
│   ├── build_categories.py           gera as 6 páginas de categoria
│   └── build_novidades.py            gera novidades.html
└── assets/
    ├── css/styles.css
    ├── fonts/                        Urbanist, Poppins e Inter
    ├── img/                          logo, imagens e Open Graph
    └── js/
        ├── config.js                 marca, contatos, horário, estatísticas
        ├── services.js               categorias e catálogo (preços)
        ├── icons.js                  ícones SVG inline
        └── app.js                    lógica do site
```

> As páginas de categoria são **geradas** por `tools/build_categories.py`; as páginas
> `/categorias`, `/servicos`, `/como-funciona`, `/sobre` e `/contato` por
> `tools/build_site_pages.py`; e `/novidades` por `tools/build_novidades.py`.
> Edite o `index.html` (cabeçalho, rodapé, carrinho, modal) e rode os scripts novamente.
> Não edite as páginas geradas diretamente, ou as mudanças serão sobrescritas.

## Rodar localmente

O site precisa ser aberto por HTTP (não use `file://`).

```bash
cd /Users/orion/nexoserv
python3 -m http.server 4173
```

Abra <http://localhost:4173>.

> **URLs**: canonical/OG/sitemap usam caminhos limpos (`/servicos-empresariais`). Os links internos ainda usam `.html` e o `cleanUrls` da Vercel redireciona com 308 — funciona localmente no servidor estático e em produção.

## Checagem rápida do projeto

```bash
cd /Users/orion/nexoserv
python3 tools/qa_check.py
```

Valida sintaxe JS (quickjs), balanceamento HTML, links/âncoras e arquivos críticos.
Lighthouse atual: **100** em acessibilidade, boas práticas e SEO.

## Testar login, pedidos e gerador localmente

As páginas públicas rodam em qualquer servidor estático, mas `/conta`, `/admin` e `/api/*` precisam das funções serverless.

1. Copie `.env.example` para `.env.local` e preencha:
   - `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN` (console.upstash.com/redis → REST API)
   - `ADMIN_EMAIL` (e-mail do `/admin`, padrão `adm@koura.com`)
   - `ADMIN_PASSWORD` (senha do `/admin`)
   - `AUTH_SECRET` (string aleatória de 32+ caracteres)
2. Instale a CLI da Vercel (se ainda não tiver): `npm i -g vercel`
3. Na pasta do projeto: `vercel dev` (usa `.env.local` e sobe `/api` + páginas em `http://localhost:3000`).
4. Checklist rápido:
   - `/conta`: criar conta, sair, entrar de novo.
   - Loja: adicionar serviços, finalizar com nome + WhatsApp e conferir o protocolo `KOU-...` no WhatsApp.
   - `/conta`: ver o pedido, testar “Refazer pedido” e o atalho de WhatsApp do protocolo.
   - `/admin`: login, KPIs, mudar status, lançar valor fechado, nota interna e os 3 disparos de WhatsApp.
   - `/admin` → “Modelos & Gerador PDF”: gerar currículo, carta, declaração, recibo e contrato; imprimir/salvar PDF (só a folha sai) e restaurar rascunho.

> Sem `vercel dev`, `python3 -m http.server` serve apenas o site estático — as chamadas `/api/*` darão 404 (esperado).

## Upstash Redis — banco "Koura"

- O projeto está conectado ao banco **Koura** (`lucky-fowl-122170.upstash.io`).
- Variáveis oficiais: `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN` (também aceita `KV_REST_API_*` como fallback).
- O cliente em produção é `api/_lib/redis.js` (REST nativo, usado pelas funções serverless).
- `lib/redis.ts` (`Redis.fromEnv()`) fica disponível para futuros módulos TypeScript; a stack atual de `/api` é JavaScript serverless e não importa esse arquivo.
- **Admin:** `ADMIN_EMAIL` e `ADMIN_PASSWORD` (login em `/admin`) e `AUTH_SECRET` (HMAC dos cookies) configurados nos três ambientes da Vercel. O cookie usa `HttpOnly`, `SameSite=Lax` e `Secure` em produção; login tem rate limit de 10 tentativas/15 min por IP.
- Ao rotacionar `AUTH_SECRET`, todas as sessões (admin e clientes) são invalidadas e exigem novo login.

## Armazenamento de pedidos (v3)

- Cada pedido fica em `koura:order:<protocolo>`; o índice `koura:orders:index` é um ZSET (data).
- Escrita usa Lua (`SET NX` + `ZADD`) — sem perda por concorrência entre pedidos.
- O array antigo `koura:orders:v2` **não é apagado**: a migração roda sozinha na primeira leitura e fica marcada em `koura:orders:migrated:v3`.
- Migração manual/backup:
  ```bash
  UPSTASH_REDIS_REST_URL=... UPSTASH_REDIS_REST_TOKEN=... python3 tools/migrate_orders_v3.py --dry-run
  UPSTASH_REDIS_REST_URL=... UPSTASH_REDIS_REST_TOKEN=... python3 tools/migrate_orders_v3.py
  UPSTASH_REDIS_REST_URL=... UPSTASH_REDIS_REST_TOKEN=... python3 tools/backup_orders.py
  ```
- Despesas continuam em `koura:expenses:<AAAA-MM>` (JSON por mês).

## Publicar na Vercel (passo a passo)

1. Envie o código para o GitHub (branch `main`). A Vercel faz o deploy automático.
2. No projeto da Vercel: **Settings → Environment Variables** e cadastre `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `ADMIN_PASSWORD` e `AUTH_SECRET` (Production e Preview).
3. Faça **Redeploy** para aplicar as variáveis.
4. Rotas: `/` (loja), `/conta`, `/admin` (noindex), `/api/health` (status do Redis).
5. APIs: todas as rotas `/api/*` entram por uma única function (`api/[...path].js`), que despacha para `api/_handlers/*.js`. Isso mantém o projeto longe do limite de 12 functions do plano Hobby e não muda nenhuma URL pública.
5. Se preferir CLI: `vercel --prod` na pasta do projeto.

## Onde editar

### Marca, WhatsApp e contatos — `assets/js/config.js`

| Campo | O que é |
| --- | --- |
| `brand` | Nome exibido no site |
| `tagline` | Frase abaixo do nome |
| `whatsapp` | Número no formato internacional, só dígitos (`5511995425863`) |
| `whatsappDisplay` | Número formatado exibido |
| `email` | E-mail (deixe `""` para ocultar os links de e-mail) |
| `address` | Texto de atendimento/local |
| `hours` | Horário exibido |
| `footerNote` | Assinatura curta exibida no rodapé |
| `instagram` | URL do Instagram (opcional) |
| `stats` | Números da seção “Sobre” |

### Catálogo e preços — `assets/js/services.js`

- `CATEGORIES`: as 6 categorias públicas (`id`, `name`, `short`, `icon`, `page` e `desc`) + a categoria oculta `livros`, usada apenas no admin e na livraria.
  - `page`: arquivo da página da categoria.
  - `desc`: texto completo usado no hero e na meta description.
- `SERVICES`: os 38 serviços + os 56 livros físicos carregados de `assets/js/livraria-data.js`.
  - `price: 17` → exibe **R$ 17,00** e permite adicionar ao carrinho.
  - `price: null` → exibe **Consultar** e o botão vira **Orçamento** no WhatsApp.
  - `details`: lista de documentos/itens necessários, mostrada no modal.

### Cores e fontes — `assets/css/styles.css`

As variáveis ficam no topo, em `:root`. O tema é **premium metálico** com:

- **Branco-gelo** (`--ice-*` e `--platinum-*`) para fundos e superfícies.
- **Verde-esmeralda** (`--emerald-*`) para a identidade da marca e detalhes.
- **Dourado metálico** (`--gold-*`, `--gold` e `--gold-soft`) para botões, bordas, detalhes e acabamentos.

Variáveis principais:

- `--ice-*`: escala de branco-gelo (topo -> fundo claro).
- `--emerald-*`: escala de verde-esmeralda (identidade).
- `--gold-*`: escala de dourado metálico (botões, bordas, detalhes).
- `--line`, `--soft`, `--bg`, `--ink`, `--muted`: superfícies e textos.

As fontes Urbanist, Poppins e Inter estão em `assets/fonts/` e são carregadas via `@font-face`.

## Painéis (cliente e administrador)

Requer **Upstash Redis** + variáveis na Vercel: `KV_REST_API_URL`/`KV_REST_API_TOKEN` (ou `UPSTASH_*`), `ADMIN_EMAIL` (padrão `adm@koura.com`), `ADMIN_PASSWORD`, `AUTH_SECRET` (veja `.env.example`). O login do admin é **e-mail + senha**.

### `/conta` — painel do cliente
- Checkout **sem cadastro** continua disponível na loja; a conta é opcional.
- **Recuperação de senha por código**: no cadastro é gerado um código (exibido uma vez); “Esqueci minha senha / usar código” redefine a senha; é possível gerar novo código logado (o anterior deixa de valer).
- Status do funil inclui **Pronto** (e o status de pagamento Não pago/Parcial/Pago).
- Vínculo automático por telefone/e-mail: pedidos de visitante com o mesmo WhatsApp aparecem na conta.
- Cadastro/login por e-mail e senha (mostrar/ocultar), sessão `HttpOnly` e logout.
- Pedidos vinculados ao e-mail **ou** WhatsApp do perfil, com protocolo `KOU-...`, data, itens e etiqueta do funil (Novo, Aguardando Dados, Em Andamento, Aguardando Pagamento, Concluído, Cancelado).
- **Valor fechado** exibido quando o admin lança; senão, total estimado.
- **Acompanhamento visual**: barra de progresso (Recebido → Documentos → Em produção → Pronto → Concluído), previsão de entrega, código/link de rastreio e **linha do tempo** com o histórico de status, pagamento, prazo, rastreio e entrega.
- **Miniaturas dos itens** no resumo do pedido (imagem do catálogo; inicial do serviço como fallback).
- **Refazer pedido** em 1 clique: repõe os itens no carrinho, preenche nome/WhatsApp e gera novo protocolo no checkout.
- Atalho de WhatsApp por pedido já citando o protocolo (envio de PDF/foto/Pix).
- Perfil salvo (nome, WhatsApp, observações padrão) usado para preencher o checkout.

### Extras do CRM
- **Importar contatos** por CSV (Contatos) e **cobrança em lote** assistida (só gera links, sem envio automático).
- **Exportar tudo** (CSV de todos os pedidos + despesas do mês) e exportação mensal.
- **LGPD**: excluir cadastro e anonimizar pedidos pela Ficha do cliente.
- CSV protegido contra injeção de fórmula; escrita bloqueada para `Origin` cruzada.
- Páginas **Privacidade** e **Termos** linkadas no rodapé.
- Pendências de risco e checklist em [`docs/PENDENCIAS.md`](docs/PENDENCIAS.md).

### Compatibilidade de API (para o CRM alternativo)
- `PATCH /api/orders/:id` (rewrite para `?id=`) e `PATCH /api/orders` aceitam `id`/`protocol`.
- Campos aceitos: `paymentStatus` (`unpaid`/`partial`/`paid` ou os granulares), `stage` (`new`/`waiting_info`/`in_progress`/`ready`/`completed`/`canceled`), `amount`, `internalNote`, `lastWhatsAppAction`, `archived`, `paidAmount`.
- **Cancelamento pelo cliente**: `PATCH /api/orders` com sessão de cliente e `{ protocol, action: "cancel", reason? }` cancela apenas pedidos `recebido`/`aguardando_documentos` e sem pagamento; outros casos orientam falar no WhatsApp. O motivo (até 300 caracteres) e a data ficam visíveis no `/admin`, junto de quem cancelou. O admin mantém o cancelamento manual por `status`/`stage` e também pode registrar motivo.
- Resposta inclui aliases: `id`, `customerPhone`, `customerEmail`, `amount`, `stage`, `serviceSummary`, `internalNote`, `lastWhatsAppAction`, `paymentStatusSimple` (unpaid/partial/paid) e `paymentMethod`.
- `DELETE /api/auth` encerra a sessão do administrador (além do `POST {action:"logout"}`).

### Auditoria e backup
- **Trilho de auditoria**: `GET /api/audit` (somente admin) lê `koura:audit:v1` (lista append-only com teto de 20.000 eventos). Filtros: `q`, `action`, `entity`, `limit` (até 2000) e `format=csv` para exportação.
- Eventos registrados: login e falha de login do admin, criação/edição/cancelamento de pedido, criação/edição/remoção/restauração de catálogo, criação/edição/exclusão/anonimização de cliente e criação/edição/exclusão de gasto. Cada evento guarda ator, e-mail, IP, data, resumo e antes/depois (campos sensíveis são omitidos).
- **Aba Auditoria** no `/admin`: busca, filtros por ação/entidade, detalhe antes/depois e **Exportar CSV**.
- **Backup completo**: `python3 tools/backup_snapshot.py` grava `koura-snapshot-AAAAmmdd-HHMMSS.json` com pedidos, clientes, catálogo (overrides + base), gastos, novidades, entregáveis e auditoria, valida a integridade e aplica retenção (`--keep`, padrão 14). `--verify ARQUIVO` valida um snapshot existente; `--gzip` compacta. O envio para destino externo (Blob/S3/Drive/repositório privado) e o cron ficam a cargo do job que executa o script.
- **Restauração**: `tools/restore_snapshot.py ARQUIVO` roda em dry-run e mostra os totais; `--yes` grava (com `--only orders,customers,...` para limitar). Use um Redis de staging para o ensaio completo antes de restaurar em produção.

### Equipe, papéis e permissões (RBAC)
- **Administrador principal**: definido por `ADMIN_EMAIL`/`ADMIN_PASSWORD` na Vercel; não é armazenado no Redis e não pode ser excluído.
- **Contas individuais**: `api/_handlers/users.js` + `koura:admin:user:<email>` com nome, papel, senha (scrypt), ativo, `sessionVersion` e último acesso. Gerenciadas na aba **Equipe** (somente Administrador).
- **Papéis**:
  - **Administrador** — tudo, incluindo Equipe e Auditoria.
  - **Financeiro** — pedidos (leitura), valores/pagamentos, gastos e lucros.
  - **Produção/Arte** — pedidos, catálogo, gerador de documentos e clientes (leitura).
  - **Atendimento** — pedidos (sem valores) e clientes.
- **Aplicação**: abas escondidas no cliente e permissões verificadas na API (`orders:read/write`, `finance:read/write`, `catalog:*`, `news:*`, `customers:*`, `docs`, `audit:read`, `users`). Alterar valores/pagamentos exige `finance:write`, mesmo em papéis com `orders:write`.
- **Revogação**: trocar senha, mudar papel ou desativar incrementa/invalida a sessão; o cookie carrega `sub`, `role` e `v` e é revalidado contra o Redis em cada requisição da equipe (fail-closed).
- **Auditoria**: login/logout, falhas de login e CRUD de usuários registrados com o e-mail do ator.

### SEO e compartilhamento (Open Graph / WhatsApp)
- Cada página pública tem `title`, `meta description`, `canonical` (`https://kouradigital.com/...`), Open Graph e Twitter Card próprios.
- Imagens OG em `assets/img/og/` (1200×630, JPG, < 100 KB) geradas por `python3 tools/build_og_images.py`; a home usa `og-home.jpg`.
- `/admin` e `/conta` continuam `noindex, nofollow`; `robots.txt` e `sitemap.xml` apontam para o domínio canônico.
- O QA (`tools/qa_check.py`) valida metadados, unicidade da imagem, dimensões e peso, além do noindex das páginas privadas.

### Calculadora de impressão (`/calculadora`)
- Estima papel, cor, frente/verso, páginas, cópias e acabamento; mostra total, valor por página/cópia e leva o resumo para o WhatsApp.
- A mesma memória de cálculo aparece no **pedido manual do `/admin`** (“Calculadora rápida de impressão”): “Usar no pedido” preenche itens, descrição técnica, valor do serviço, resumo completo em observações e, quando o pagamento é Pago, o sinal pago — mantendo `paidAmount` e `payments[]` coerentes.
- **Pedido direto na calculadora pública**: o cliente preenche nome/WhatsApp/e-mail e recebe um protocolo `KOU-...`; o valor é recalculado no servidor por `POST /api/print-orders`, sem aceitar preço manipulado.
- **Imagens de catálogo e novidades**: o admin aceita colar um caminho/URL ou **enviar JPG, PNG ou WebP**; o navegador comprime para até 1600 px, `POST /api/images` guarda no Redis (`koura:image:*`) e a loja usa `/api/images?id=…`. A remoção exige `catalog:write`/`news:write` e fica na auditoria.
- **Pix local**: `assets/js/pix.js` gera o BR Code (QR + copia-e-cola) com a `pixKey` configurada; o botão **Pagar com Pix** aparece no `/conta` e a confirmação é manual no admin. Sem PSP/API externa.
- **Tabela de preços editável** na própria calculadora do admin (seção recolhível): papel/gramatura P&B e colorido, frente e verso, acabamentos, descontos por volume e pedido mínimo. “Salvar tabela” persiste em `koura:print-prices:v1` via `PUT /api/print-orders?prices=1`; “Restaurar padrão” remove a customização. A loja pública lê os preços salvos e faz fallback para `PRINT_PRICES`.
- Fallback padrão em `assets/js/calculadora.js` (`PRINT_PRICES`); o valor final é confirmado no atendimento.
- Página com canonical, Open Graph próprio e link no menu/rodapé.

### Livraria física (`/livraria`)

- **56 títulos** organizados em 7 categorias: psicologia, espiritualidade, desenvolvimento pessoal, finanças, filosofia, saúde e literatura.
- Fonte única do estoque: `biblioteca/estoque.csv` (preço, custo, condição, quantidade, SKU e localização).
- Capas ilustrativas próprias, geradas por `tools/build_biblioteca.py`, com suporte a **URL de capa oficial** (`capa_url`) no CSV. Quando a URL falha, a capa própria aparece como fallback.
- A página `/livraria` tem busca, filtro por categoria, ordenação e botão de consulta no WhatsApp. Quando o preço e o estoque estão preenchidos, o livro entra no carrinho normal.
- **A livraria começa oculta.** Ative em `/admin` → **Livraria** → “Ativar página /livraria e exibição na loja”. Só então a página responde, aparece na grade de categorias, no menu, no rodapé e na home. Desativada, `/livraria` redireciona para a home.
- Enquanto desativada, `/livraria` mostra apenas “Livraria em preparação”, com `noindex`, e não entra no sitemap.
- `biblioteca/referencias/` e arquivos PDF são **ignorados pelo Git** e não são publicados nem entregues ao cliente.
- Para publicar mudanças no estoque:

```bash
python3 tools/build_biblioteca.py
python3 tools/build_catalog_base.py
```

- O admin edita preço, condição, estoque, SKU, localização, descrição e disponibilidade na aba **Livraria**. Os livros não aparecem em **Produtos & Serviços**. O CSV continua sendo a fonte para importação em massa e capas.
- A ativação da livraria fica em `/admin` → **Livraria** e é salva em `koura:store:settings:v1`.

### Planilhas internas e referências do HD
- **Produção:** `planilhas/` contém cinco modelos próprios (estoque, ordens de serviço, contas a receber, fluxo de caixa e DRE), gerados por `python3 tools/build_planilhas.py`.
- **Referência local:** `referencia-hd/` guarda a seleção legível do HD externo (documentos-base, planilhas internas/MEI e lógica de cálculo) e está **ignorada pelo Git**. O inventário completo fica em `referencia-hd/INVENTARIO.md`.
- Nada de `referencia-hd/` é servido pela Vercel; itens aprovados devem ser reescritos no código/templates reais antes do deploy.

### Gerador de documentos — modelos A4
- 11 modelos: currículos, carta de apresentação, declaração, recibo/orçamento, contrato de prestação, procuração, vínculo, requerimento, demissão, locação, compra e venda, NDA, LOI, notificação, ofício e representação.
- Seletor com categorias (**Pessoal & Geral**, **Financeiro & Recibos**, **Empresarial & Contratos**) e busca rápida por nome.
- Autopreenchimento de nome, contato, CPF/CNPJ (campo comum), protocolo, valor e data a partir do cliente/pedido; rascunhos antigos de outro cliente são ignorados ao trocar de cliente. Rascunho e publicação em `/conta`.

### Documentos empresariais (novos serviços)
- **NDA / Acordo de confidencialidade** — proteção de informações em negociações e parcerias.
- **Carta de intenção (LOI)** — formalização de interesse e condições preliminares.
- **Notificação extrajudicial** — cobrança, descumprimento ou solicitação formal.
- **Ofício e carta convite** — comunicação formal com empresas, órgãos e eventos.
- **Contrato de representação comercial** — poderes, zona, comissões e prazo.
- **Planilhas digitais**: fluxo de caixa personalizado, Pacote MEI Essencial e Pacote Loja/Estoque (XLSX sem macros, com uma rodada de ajustes).
- Todos com preço **sob consulta** no catálogo; a entrega é combinada pelo WhatsApp. Modelos de referência ficam em `referencia-hd/documentos-base/` e os templates do gerador serão implementados na próxima etapa.

### `/admin` — navegação, documentos e conforto
- **Menu sanfona**: recolhível no desktop (trilho de ícones com 64 px) e no mobile (mostra/oculta a navegação); preferência salva em `localStorage`, sem overflow horizontal.
- **Zoom da prévia A4**: Ajustar, 75%, 100%, − e +; aplica `zoom` apenas na tela. `#printRoot` e `@media print` mantêm A4 real.

### `/admin` — Financeiro e clientes
- **Três dimensões por pedido**: pagamento (`unpaid/partial/paid`), funil (Novo → Aguardando Dados → Em Andamento → **Pronto** → Concluído/Cancelado) e **arquivamento** (com confirmação se houver saldo).
- **Abas de fila**: Fila · Pagos · Não pagos · Arquivados.
- **Saldo parcial**: sinal pago (`paidAmount`) e saldo restante exibidos/idempotentes no card.
- **Contatos**: aba com base unificada (telefone/e-mail), origem Kōura/importado, pedidos pagos/em aberto, total gasto, saldo e último atendimento; filtro “só com saldo”.
- **Notificações assistidas**: 3 modelos de WhatsApp (dados, cobrança, entrega) que registram tipo/data no pedido; aviso visual fora do horário 09:00–13:00.
- **Currículos**: padrão **branco + cinza claro + azul-marinho escuro (`#0b1b33`)**; a cor escolhida pinta títulos, subtítulos, bordas e fundos suaves (sempre claros).
- **Por pedido**: **Serviço (R$)** e **Repasse/taxa oficial (R$)** separados; total = soma dos dois.
- **Situação de pagamento**: **Não pago · Parcial/Sinal · Pago** (com **forma**: Pix, Dinheiro, Cartão ou Isento) e `paidAt` automático.
- **Topo do painel**: recebido hoje, a receber, serviços/repasses do mês, despesas do mês, lucro líquido e **Exportar CSV**.
- **Despesas**: `POST/GET/PATCH/DELETE /api/expenses` em `koura:expenses:v1` (data, categoria, descrição, valor, forma de pagamento, observações; migra as chaves mensais antigas).
- **Pedido manual**: botão “+ Novo pedido manual” (itens `qtd; descrição; valor`, valores e status) e **edição** de itens/contato em pedidos existentes.
- **Entrega do pedido**: diálogo “Entregar/Editar entrega” (currículo, contrato, declaração, recibo, produto digital ou link) e botão **“Anexar ao pedido”** no gerador; o cliente abre o documento em `/conta` (HTML com CSP ou link).
- **Checkout**: forma de pagamento (A combinar/Pix/Dinheiro/Cartão), entrega (WhatsApp/E-mail/Retirada) e observações são persistidas no pedido.
- **Ficha rápida do cliente**: clique no nome → atendimentos, concluídos, ticket médio, serviços mais pedidos, observações e contatos importados.
- **Escopo seguro**: o CRM consulta `/api/orders?scope=admin`; `/conta` sempre usa a sessão do cliente (não vaza pedidos de terceiros).
- **Ficha do cliente** (API): `GET /api/customers?email=` (somente admin, sem hash de senha).

### `/admin` — Produtos e Serviços (catálogo)
- **Criar**: nome, categoria, preço (vazio = sob consulta), unidade, resumo, descrição, itens necessários, ícone e **imagem** (datalist com as imagens de `assets/img/services/` ou URL `https://`).
- **Editar** itens base e customizados; **Restaurar** volta o item base ao padrão de `services.js`.
- **Pausar/Ativar** (`active`): some da vitrine e do carrinho, mas continua visível/gerenciável no admin.
- **Arquivar/Desarquivar** (`archived`): sai da fila principal e da vitrine, preservado para histórico; filtro próprio no admin.
- **Apagar** (customizados) ou **Desativar** (base) com confirmação; pedidos antigos mantêm o *snapshot* do item.
- **Em destaque**: marque `featured`, defina `featuredOrder` (menor aparece antes) e um **selo curto** (ex.: *Carro-Chefe*, *Mais Pedido*). A home exibe a seção “Destaques da Kōura” com esses itens; sem destaques configurados, mantém os populares como fallback.
- **Filtros**: Todos · Ativos · Em destaque · Pausados · Arquivados. A imagem tem **preview** no diálogo e fallback para a imagem da categoria na loja.

### Página `/novidades` e admin
- Página pública `novidades.html` (URL limpa `/novidades`) com **banner principal** e cards de **Propaganda / Novidade / Promoção**, mantendo o cabeçalho, rodapé e estilo do site.
- Aba **Novidades & Banners** no `/admin`: editar o banner (selo, título, subtítulo, imagem, CTA WhatsApp/link, ativo) e criar/editar/pausar/arquivar/apagar publicações, com validade opcional e ordem.
- API `api/_handlers/news.js`: leitura pública em `koura:news:v1`; escrita somente admin (`401` sem sessão), validação de imagem/link e ocultação automática de pausados, arquivados e expirados. Sem conteúdo cadastrado, a página usa um fallback seguro da marca.

### `/admin` — Modelos & Gerador PDF (aba interna)
- Acesso só após o login do admin (nada aparece na loja pública).
- Modelos A4 prontos: **Currículo Clássico (ATS)**, **Primeiro Emprego/Operacional**, **Declaração** (residência/comparecimento) e **Recibo/Comprovante Kōura**.
- Botão **“Gerar documento”** em cada pedido do CRM: abre o gerador já com nome, WhatsApp, protocolo, itens e valor.
- **Seletor de cliente/pedido** no gerador: lista clientes do Redis (nome + WhatsApp) e pedidos recentes; preenche nome, contato, cidade, objetivo, resumo, experiências, formação e competências. Permite **salvar/atualizar o cadastro** (inclusive ao anexar o documento).
- Pré-visualização A4 na tela e **`@media print` dedicado**: o PDF sai só com a folha do documento (menus, filtros e botões ficam ocultos).
- **Rascunhos** salvos no navegador (`localStorage`) por modelo, com restauração automática ao reabrir.

### `/admin` — Clientes / Cadastros e dashboard
- **GET `/api/customers`** (somente admin) varre `koura:customer:*`, lê os pedidos v3/legado e mescla por e-mail normalizado e telefone canônico (`55…`). Retorna cadastros sem pedido e contatos que só compraram, sempre **sem `passwordHash`/`salt`**.
- Aba **Clientes / Cadastros**: busca por nome, e-mail, WhatsApp ou protocolo, filtros **Todos / Com saldo pendente / Somente cadastrados**, total gasto, saldo, pedidos, ficha, histórico e atalho **Gerador**.
- **+ Novo cliente** (Administrador/Atendimento): cadastro manual com nome, e-mail, WhatsApp e observações; edição pela ficha. O e-mail é a chave; se ainda não houver login, o cliente pode criar a senha em **/conta** com o mesmo e-mail. Criação/edição vão para a Auditoria.
- **Dashboard**: clientes cadastrados, receita paga, a receber (não pagos/parciais), pedidos ativos e arquivados; gráficos de pedidos por pagamento, receita paga por mês e valor por categoria, recalculados ao salvar status/valores ou atualizar o painel.
- **CSV**: exportação de clientes (`koura-clientes.csv`) e exportações de pedidos/financeiro já existentes.

### `/admin` — CRM do administrador
- KPIs do funil: total, novos, em aberto, aguardando pagamento, concluídos e **faturamento fechado**.
- Busca instantânea (nome/telefone/protocolo) + filtro por etapa.
- Gestão por pedido: status do funil, **valor fechado (R$)**, nota interna (invisível ao cliente).
- Três disparos prontos de WhatsApp (pedir dados/documentos, cobrança Pix com valor, aviso de conclusão).
- **Histórico do cliente em 1 clique** (contagem por telefone; filtra os atendimentos anteriores).
- Monitor do banco (Upstash Redis) com indicador de conexão; login por senha com rate limit e logout.

## Navegação e páginas dedicadas

- Menu principal com exatamente 8 itens e rotas limpas: `/`, `/categorias`, `/servicos`,
  `/como-funciona`, `/sobre`, `/contato`, `/novidades` e `/conta`.
- A **topbar/ticker** foi removida de todas as páginas para reduzir repetição e poluição.
- A home não despeja o catálogo completo: mostra hero único, resumo de categorias,
  serviços em destaque, 3 passos e o bloco de confiança/novidades/contato.
- O catálogo completo, com busca, ordenação e filtros, fica em `/servicos`.
- Rewrites em `vercel.json`, canonical por página e sitemap atualizado. Áreas privadas
  (`/admin`, `/conta`) permanecem `noindex`.

## Banners de categoria

- A pasta `banners/` mantém os banners das páginas de categoria.
- Eles são inseridos por `tools/build_categories.py` entre o `cat-hero` e o catálogo.
- A home e as páginas dedicadas não usam mais os banners de topo nem o letreiro rolante.

## Gerar as páginas de categoria

Sempre que alterar o cabeçalho, rodapé, carrinho, modal, estilos ou o catálogo:

```bash
cd /Users/orion/nexoserv
python3 tools/build_categories.py
```

O script lê o `index.html`, mantém cabeçalho/rodapé/scripts e troca o conteúdo principal
de cada página. Ele também conta os serviços por categoria automaticamente.

## Como funciona o pedido

1. O cliente escolhe os serviços com preço fechado e adiciona ao carrinho.
2. Ao finalizar, o site monta uma mensagem com itens, quantidades e total estimado.
3. A mensagem abre no WhatsApp da empresa; o prazo e os detalhes são combinados no atendimento.
4. Quando o Mercado Pago está conectado, o cliente também pode pagar online pelo checkout (cartão, Pix e demais meios habilitados na conta do vendedor).

O carrinho fica salvo em `localStorage` com a chave `koura-cart-v1`.

## Mercado Pago (Marketplace/Split 1:1)

A integração usa OAuth: o administrador conecta a conta que recebe os pagamentos em **Admin → Pagamentos**. O checkout é criado com o access token do vendedor e a comissão da plataforma é aplicada via `marketplace_fee`.

### Variáveis de ambiente (Vercel)

```env
# Credenciais do aplicativo (desenvolvedor)
MERCADOPAGO_CLIENT_ID=
MERCADOPAGO_CLIENT_SECRET=
MERCADOPAGO_REDIRECT_URI=https://kouradigital.com/api/mercadopago/oauth/callback
MERCADOPAGO_WEBHOOK_SECRET=
MERCADOPAGO_WEBHOOK_URL=https://kouradigital.com/api/mercadopago/webhook
MERCADOPAGO_SITE_URL=https://kouradigital.com
MERCADOPAGO_SELLER_ID=koura
MERCADOPAGO_PLATFORM_FEE_PERCENTAGE=0
MERCADOPAGO_TOKEN_ENCRYPTION_KEY=
MERCADOPAGO_USE_PKCE=false
```

- Cadastre `MERCADOPAGO_REDIRECT_URI` em **URLs de redirecionamento** no aplicativo do Mercado Pago. A URL precisa ser estática e idêntica à variável.
- Cadastre `MERCADOPAGO_WEBHOOK_URL` em **Webhooks** e informe o segredo em `MERCADOPAGO_WEBHOOK_SECRET` para validar `x-signature`. Use a URL **sem barra no final**: `https://kouradigital.com/api/mercadopago/webhook`.
- `MERCADOPAGO_PLATFORM_FEE_PERCENTAGE` aceita decimais e `0` (sem comissão).
- `MERCADOPAGO_TOKEN_ENCRYPTION_KEY` (32+ caracteres) criptografa access/refresh tokens no Redis. Se ausente, usa `AUTH_SECRET`.
- Ative `MERCADOPAGO_USE_PKCE=true` somente se o aplicativo estiver configurado com PKCE.
- **Não configure Access Token de desenvolvedor nem token pessoal.** O `Client ID` e o `Client Secret` são do aplicativo (desenvolvedor); o token que gera cobranças é sempre o da conta recebedora, obtido pelo OAuth e renovado pelo `refresh_token`.
- O callback OAuth exige a sessão administrativa e o `state` de uso único salvo no Redis.
- `MERCADOPAGO_ALLOW_TEST_CHECKOUT=true` libera o checkout público com token de teste. Use somente durante a validação e volte para `false` antes de divulgar a loja.
- Os aliases legados `MP_*` continuam aceitos, mas as variáveis oficiais são `MERCADOPAGO_*`.

### Rotas

- `GET /api/mercadopago/oauth/url` (alias: `/oauth/connect`) — gera a URL de autorização OAuth com `state` e PKCE (somente Administrador).
- `GET /api/mercadopago/oauth/callback` — valida sessão administrativa + `state`, troca o `code` por tokens e salva a conexão criptografada.
- `GET /api/mercadopago/status` — status da conexão e configuração (Administrador/Financeiro; tokens nunca são retornados).
- `POST /api/mercadopago/oauth/disconnect` — remove a conexão (somente Administrador).
- `POST /api/mercadopago/oauth/import` — importação única excepcional do token da conta recebedora (somente Administrador; auditada). O fluxo normal é o botão OAuth.
- `GET /api/mercadopago/config` — disponibilidade pública do pagamento online.
- `POST /api/mercadopago/checkout` — cria a preferência para um pedido. Cliente paga o próprio pedido; Administrador/Financeiro pode gerar a cobrança de qualquer pedido.
- `POST /api/mercadopago/webhook` — confirma pagamentos, valida `x-signature` e atualiza o pedido com idempotência.

Os tokens são renovados automaticamente antes de expirar e nunca são devolvidos ao navegador. O painel **Admin → Pagamentos** permite gerar/copiar o link, enviar no WhatsApp do cliente e acompanhar o status; a confirmação manual continua disponível no pedido e é registrada na Auditoria.

### Importador de anúncios do Mercado Livre (rascunho)

- **Catálogo / Livraria → Importar do Mercado Livre**: cole um link ou `MLB...`.
- O item é criado como **rascunho inativo** (`active: false`), com `supplierCost`, margem, preço sugerido terminando em `.90`, prazo e estoque (sob encomenda ou em estoque).
- `mlItemId` e o link original ficam **somente no admin**; a API pública do catálogo remove custo, margem e identificadores do fornecedor.
- A publicação continua manual em **Catálogo/Livraria → Editar → Status na loja → Ativo** (Administrador ou Produção/Arte).
- **Re-sincronizar custo/preço** compara o custo atual do anúncio e permite aplicar o novo valor antes de vender.
- Quando um pedido com item importado é pago, o custo previsto é lançado em **Gastos & Lucro** na categoria **Custo de Fornecedor** e pode ser ajustado para o custo real pago.
- O importador usa **OAuth da conta do Mercado Livre**: em **Admin → Catálogo → Mercado Livre**, clique em **Conectar Mercado Livre**, autorize a conta uma vez e o sistema guarda o `refresh_token` criptografado em `koura:ml:connection:koura`, renovando o access token automaticamente. A aplicação ML precisa estar aprovada e ter a permissão **“Publicação e sincronização” (leitura)**. `MERCADOLIVRE_CLIENT_ID`/`MERCADOLIVRE_CLIENT_SECRET` são as credenciais dessa aplicação; `MERCADOLIVRE_ACCESS_TOKEN` continua opcional para token manual. Essa conexão é separada do OAuth de pagamentos do Mercado Pago (`koura:mp:seller:koura`).

### Indicações / Ofertas Parceiras (afiliados)

- Área **separada** do catálogo/carrinho/checkout: links oficiais de afiliado do Mercado Livre para a página pública **`/indicacoes`**.
- Cadastro em **Admin → Indicações** (Administrador e Produção/Arte), com título, `affiliateUrl`, fotos, categoria/tag, preço de referência, selo, ordem e status. Alterações vão para a **Auditoria**.
- `affiliateUrl` é validado no servidor: somente **https** de `mercadolivre.com.br`, `mercadolivre.com` ou `meli.la`, preservando a URL original intacta (sem encurtar, mascarar ou reescrever parâmetros).
- O card público mostra foto principal, miniaturas clicáveis, título, categoria/tag, preço de referência e o botão **Comprar no Mercado Livre** (`target="_blank" rel="noopener noreferrer nofollow sponsored"`). Não há carrinho, pedido `KOU-...` nem lançamento em **Gastos & Lucro**.
- O cadastro permite buscar título/fotos de um `MLB...`/URL (quando a conta ML está conectada) ou informar/enviar imagens manualmente; o `affiliateUrl` nunca é alterado pela busca.
- Cada clique na foto, título ou botão registra um evento em **`koura:ml:affiliate_clicks`** (oferta, data/hora, cliente logado ou “Visitante anônimo”) com rate limit. O `/admin` mostra o total por oferta e o histórico recente; a venda/comissão é acompanhada no **Painel de Afiliados do Mercado Livre**, que não envia retorno de compra externa.

### Automação de cobrança e liquidação

- Pedidos da **calculadora pública** geram automaticamente Checkout Pro + Pix transparente (quando há e-mail), com `checkoutUrl`, `pixCopiaECola`, QR Code e validade salvos no pedido.
- No **/admin**, o pedido manual tem a opção **“Gerar cobrança Mercado Pago ao salvar”**; no card, use **“Cobrar ao salvar”**.
- O **/conta** exibe **Pagar online** e o bloco **Pagar com Pix agora** (QR + copiar código) e atualiza o status a cada 20 segundos enquanto houver saldo.
- O webhook aprovado atualiza `paymentStatus`, `paidAmount`, `paidAt`, `payments[]`, `paymentMethod` e avança o pedido para **Em Andamento** (`MERCADOPAGO_AUTO_ADVANCE_STATUS=true`).
- Pendentes não entram em **Gastos & Lucro**; estornos/contestações geram alerta no card e na Auditoria.
- Se o pedido tiver `telegramChatId` e `TELEGRAM_BOT_TOKEN`, o Telegram recebe uma confirmação com o protocolo e o link do `/conta`. Bens digitais **não** usam invoices nativas do Telegram; o pagamento ocorre no navegador.
- `POST /api/mercadopago/simulate` é uma ferramenta interna de teste: com `MERCADOPAGO_SIMULATION_ENABLED=true` e sessão de **Administrador**, aplica o **mesmo fluxo do webhook** (status, pagamentos, custo de fornecedor e Auditoria) **sem chamar o Mercado Pago e sem cobrar nada**. No `/admin`, o card do pedido mostra **Testes de pagamento (não cobra)**. Se `MERCADOPAGO_SIMULATION_SECRET` estiver definido, também exige o cabeçalho `x-simulation-secret`.
- **Sandbox oficial:** com `MERCADOPAGO_TEST_MODE=true` + `MERCADOPAGO_TEST_ACCESS_TOKEN` (token `TEST-...` da aplicação), o Administrador vê **Gerar cobrança sandbox** no card do pedido. A cobrança usa o `sandbox_init_point`, contas/cartões de teste e **não afeta o checkout público**. O webhook tenta o token live e, se necessário, o token de teste para conciliar o pagamento.

## Publicar

Por ser um site estático, pode ir para qualquer hospedagem:

- **Netlify**: arraste a pasta `nexoserv` em <https://app.netlify.com/drop>.
- **Vercel**: `vercel` na pasta do projeto.
- **GitHub Pages**: publique o conteúdo da pasta na branch `gh-pages`.
- **Hospedagem tradicional**: envie o conteúdo via FTP para `public_html`.

Depois de publicar, atualize:

- O domínio nos textos e no `og:image`, se necessário.
- O link do WhatsApp (já está em `config.js`).
- O e-mail e o Instagram (Instagram já configurado em `config.js`).

## Antes de divulgar — checklist

- [ ] Confirmar os preços e os itens marcados como **Consultar**.
- [ ] Informar CNPJ e endereço, caso queira exibi-los no rodapé.
- [x] Instagram criado e configurado (`https://www.instagram.com/kouraimpressoes`).
- [ ] Criar e-mail profissional.
- [ ] Revisar os textos de prazo e formas de pagamento.
- [ ] Testar o botão do WhatsApp em celular e desktop.
- [ ] Cadastrar a empresa no **Google Meu Negócio** com o mesmo nome e telefone.
- [ ] Conferir a licença das imagens do template Figma antes do uso comercial definitivo.

## Observações

- O nome **Kōura Impressões** usa o “ō” (o com macron). Se preferir “Koura” sem acento, troque em `config.js`, no `index.html`, no logo e no favicon.
- O logo oficial fica em `assets/img/koura-logo-oficial.png` (completo), `koura-logo-compact.webp` (cabeçalho/rodapé e OG), `koura-logo-mark.webp` (coroa/admin) e `favicon.png`/`apple-touch-icon.png`.
- A assinatura do rodapé fica no `index.html` e pode ser editada em `config.js` (`footerNote`).
- As imagens dos serviços e das categorias são **fotos reais** (Pexels, licença gratuita para uso comercial) e foram otimizadas para WebP 800×500 em `assets/img/services/`.
- Crédits das imagens (Pexels) estão em [CREDITS.md](CREDITS.md).
