# Pendências e checklist de produção

## P0 — antes de abrir ao público
- [x] Configurar na Vercel: `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `ADMIN_PASSWORD`, `AUTH_SECRET` + Redeploy (Production/Preview/Development; validado em 06/12/2026).
- [ ] Cadastrar `pixKey` em `assets/js/config.js` (usada na cobrança).
- [ ] Cadastrar CNPJ, razão social e e-mail público em `assets/js/config.js` (rodapé, contato e NFS-e).
- [ ] Definir destino externo e frequência do backup (`tools/backup_snapshot.py`) e agendar cron.
- [x] Testado com Redis real: health, cadastro, sessão, pedido v3, conta e limpeza (E2E 10/10).
- [ ] Testar admin no ar (senha da Vercel é criptografada; requer login manual) — parcial/pago, arquivar, despesas, rate limit.
- [x] **Integridade de escrita (pedidos)**: modelo v3 com `koura:order:<protocolo>` + índice `koura:orders:index` (ZSET) e escrita atômica por Lua.
      Migração automática na primeira leitura (`koura:orders:migrated:v3`), sem apagar o `koura:orders:v2`.
      Script manual: `python3 tools/migrate_orders_v3.py` (idempotente; `--dry-run` disponível).
- [x] **Backup**: `tools/backup_snapshot.py` exporta pedidos, clientes, catálogo (com base), gastos, novidades, entregáveis e auditoria em um JSON verificado (`--verify`), com retenção `--keep`. `tools/restore_snapshot.py` faz dry-run e restaura por domínio (`--yes --only`). Falta agendar (cron), ensaiar restauração em staging e enviar para destino externo.
- [x] Limite `MAX_ORDERS = 2000` removido (v3 não descarta pedidos).
- [x] **Gastos & Lucro**: `api/_handlers/expenses.js` usa `koura:expenses:v1` com GET/POST/PATCH/DELETE, categorias, forma de pagamento, observações, edição, exclusão, CSV e migração das chaves mensais antigas.
- [x] Comparação Entradas × Saídas × Lucro líquido com filtro por mês, gráfico comparativo e breakdown por categoria.

## Segurança e auditoria
- [x] **Trilho de auditoria** append-only em `koura:audit:v1` (lista com teto de 20.000 eventos): login/falha de login, pedidos (criar/editar/cancelar), catálogo, clientes (criar/editar/excluir/anonimizar) e gastos.
- [x] Aba **Auditoria** no `/admin` com busca, filtros por ação/entidade, detalhe antes/depois e exportação CSV (`GET /api/audit?format=csv`).
- [x] Remoção de chaves grandes via `UNLINK` (assíncrono) em vez de `DEL`.
- [x] **RBAC**: contas individuais em `koura:admin:user:<email>` com papéis **Administrador / Financeiro / Produção-Arte / Atendimento**, abas e APIs filtradas por permissão, sessão com `sessionVersion` (trocar senha, desativar ou mudar papel revoga o acesso) e e-mail do ator na auditoria.
- [x] Desativar/excluir usuário, redefinir senha e reemitir sessão ao editar o próprio acesso (aba **Equipe**).
- [ ] Alertas de falha (Redis, backup atrasado, pico de erros) para e-mail/WhatsApp.
- [ ] 2FA para o Administrador e política de expiração de senha.

## Mercado Pago — pagamentos online
- [x] OAuth do recebedor em produção (`mpUserId 319205099`, modo live) com `access_token`/`refresh_token` criptografados no Redis.
- [x] Separação de credenciais: `Client ID`/`Client Secret` do aplicativo somente na Vercel; recebedor conecta pelo painel.
- [x] Botão **Conectar minha conta Mercado Pago** restrito ao Administrador; Financeiro apenas visualiza status e gera cobranças.
- [x] Cobrança por protocolo `KOU-...` no `/admin`, botão **Cobrar no Mercado Pago** no pedido e **Pagar online** no `/conta`.
- [x] Cobrança automática na calculadora pública (Checkout Pro + Pix transparente com QR/copia-e-cola) e opção **Gerar cobrança ao salvar** no pedido manual.
- [x] Bloco **Pagar com Pix agora** no `/conta`, com QR, código copia-e-cola, validade e polling de status a cada 20s.
- [x] Webhook com validação `x-signature`, idempotência por `payment_id + status` e atualização de `paymentStatus`, `paidAmount`, `payments[]`, `paidAt`, `paymentMethod` e avanço para **Em Andamento**.
- [x] Estorno/contestação gera alerta no card e na Auditoria; tentativas pendentes não entram em Gastos & Lucro.
- [x] Notificação opcional no Telegram com protocolo e link do `/conta` (sem invoices nativas).
- [x] Ferramenta interna de simulação (`MERCADOPAGO_SIMULATION_ENABLED=true`, Administrador) aplica o mesmo fluxo do webhook sem cobrar; disponível no card do pedido em **Testes de pagamento (não cobra)**. `MERCADOPAGO_SIMULATION_SECRET` é opcional.
- [x] Sandbox oficial do Mercado Pago preparado: `MERCADOPAGO_TEST_MODE=true` + `MERCADOPAGO_TEST_ACCESS_TOKEN` (`TEST-...`), cobrança sandbox exclusiva do Administrador, sem afetar o checkout público. Falta apenas cadastrar o token de teste na Vercel.
- [x] Teste oficial de produção do webhook: `200 OK`; requisição sem assinatura: `401`.
- [x] Manual do painel e Ajuda atualizados com o fluxo OAuth, cobrança, permissões e segurança.
- [x] Checklist operacional em [checklist-pagamentos.md](checklist-pagamentos.md) para abertura do dia, cobrança, estorno e segurança.
- [ ] Acompanhar o primeiro pagamento real de ponta a ponta (pedido, Gastos & Lucro e Auditoria).
- [ ] Validar estorno/reembolso e contestação (`refunded`/`charged_back`) com um pagamento real controlado.
- [ ] Monitorar a renovação automática do token antes de 06/06/2027.
- [ ] Definir com o lojista a comissão da plataforma (`MERCADOPAGO_PLATFORM_FEE_PERCENTAGE`); hoje está em `0`.

## Mercado Livre — importador de catálogo
- [x] Botão **Importar do Mercado Livre** em Catálogo/Livraria, com link/ID `MLB...`, margem percentual ou fixa, arredondamento `.90`, prazo e estoque sob encomenda/em estoque.
- [x] Item importado nasce `active:false` (rascunho) e só aparece na loja após revisão e publicação por Administrador/Produção-Arte.
- [x] `supplierCost`, `mlItemId`, `mlUrl` e descrição original ficam somente no admin; catálogo público é sanitizado.
- [x] Botão **Re-sincronizar custo/preço** compara a variação do anúncio antes de aplicar.
- [x] Custo previsto do fornecedor é lançado automaticamente em **Gastos & Lucro** (`Custo de Fornecedor`) quando o pedido é pago, com ajuste manual do valor real.
- [x] OAuth da conta do Mercado Livre implementado no /admin (Catálogo → Mercado Livre → Conectar), com `authorization_code`, refresh token de uso único, tokens criptografados em `koura:ml:connection:koura` e renovação automática.
- [x] `MERCADOLIVRE_ACCESS_TOKEN` (manual) e `client_credentials` continuam como fallback opcional; `MERCADOLIVRE_CLIENT_ID`/`SECRET` são as credenciais da aplicação ML.
- [x] Conexão do Mercado Livre separada do OAuth de pagamentos do Mercado Pago (`koura:mp:seller:koura`).
- [x] Credenciais `MERCADOLIVRE_CLIENT_ID`/`MERCADOLIVRE_CLIENT_SECRET` do app do Mercado Pago removidas da Vercel; o código agora recusa credenciais iguais às do MP.
- [ ] Importador aguardando a aprovação do OpenPlatform para criar uma aplicação **do Mercado Livre** dedicada, com a permissão funcional **“Publicação e sincronização” (leitura)**. Depois cadastrar o novo Client ID/Secret e clicar em **Conectar Mercado Livre**.
- [ ] Revisar termos de uso de imagens/descrição do anúncio original antes de publicar em escala.

## Indicações / Ofertas Parceiras (afiliados)
- [x] Cadastro próprio em **Admin → Indicações** (Administrador e Produção/Arte), separado do catálogo/carrinho/checkout; alterações na Auditoria.
- [x] `affiliateUrl` validado no servidor para **https** de `mercadolivre.com.br`, `mercadolivre.com` e `meli.la`, preservando a URL original intacta.
- [x] Página pública **`/indicacoes`** com foto principal, miniaturas, título, categoria/tag, preço de referência, aviso de compra no site parceiro e botão **Comprar no Mercado Livre** (`target="_blank" rel="noopener noreferrer nofollow sponsored"`).
- [x] Clique na foto/título/botão registra evento em **`koura:ml:affiliate_clicks`** (oferta, data/hora, cliente logado ou “Visitante anônimo”) com rate limit.
- [x] `/admin` mostra total de cliques por oferta e histórico recente; aviso de que a venda/comissão é acompanhada no Painel de Afiliados do Mercado Livre.
- [x] Isolamento total: sem carrinho, pedido `KOU-...` ou lançamento em **Gastos & Lucro** para essas ofertas.
- [x] Busca automática de título/fotos por `MLB...`/URL quando a conta ML estiver conectada, além de cadastro manual e upload de imagens; o `affiliateUrl` não é alterado.

## P1 — regras de negócio
- [x] Histórico de pagamentos (`payments[]`) e `paidAt` atualizado no último pagamento.
- [x] CSV sem injeção de fórmula (prefixo `'` em `= + - @`).
- [x] Checagem de `Origin` nos métodos de escrita (403 cross-site).
- [x] Importação de contatos por CSV (admin → Contatos).
- [x] Cobrança em lote assistida (gera links, sem disparo automático).
- [x] LGPD: excluir cadastro + anonimizar pedidos (admin → Ficha).
- [ ] Revisar contabilização de parcial (receita reconhecida só quando `paid`; caixa recebe o sinal).
- [x] Sessão do cliente com `sessionVersion`: trocar senha/“sair de todos” invalida cookies antigos. Admin segue HMAC stateless (rotacionar `AUTH_SECRET` revoga todas).
- [x] Edição de pedido no CRM (nome, WhatsApp, e-mail e itens) com recálculo do estimado.

## Arquitetura de navegação
- [x] Menu com os 8 itens e rotas próprias (Início, Serviços, Categorias, Novidades, Como funciona, Sobre, Contato, Minha conta).
- [x] Login/cadastro com cabeçalho mínimo (marca + voltar ao início), sem menu público.
- [x] Rodapé em 4 colunas (marca, navegação, categorias, atendimento) com links legais e aviso de preços.
- [x] Topbar/ticker e banners duplicados removidos da home.
- [x] Home enxuta: hero único, categorias, destaques, 3 passos e confiança/CTA.
- [x] Catálogo completo com busca, ordenação e filtros em `/servicos`; busca via `?q`.
- [x] Rewrites, canonical e sitemap para as novas rotas; responsivo 320–1920+.
- [x] `/conta`: header com sessão, abas Pedidos/Carrinho/Dados com deep link por hash e teclado (setas/Home/End).
- [x] `/admin`: topbar com sessão/e-mail, horário e status do Redis; sidebar no desktop e tab bar no mobile.
- [x] Carrinho: drawer com rolagem própria, formulário do pedido na área rolável e rodapé fixo.
- [x] Abas horizontais (conta/admin): roda do mouse converte em rolagem e scrollbar fina visível no desktop.

## Gerador — dados do cliente
- [x] Lista de clientes (`SCAN`) e pedidos no seletor do gerador.
- [x] Perfil profissional salvo no cadastro (`city`, `objective`, `summary`, `experience`, `education`, `skills`).
- [x] Preenchimento automático + botão explícito “Salvar dados no cadastro”.
- [x] Rotas de clientes exigem admin (401 sem sessão).

## Catálogo — produtos e serviços
- [x] Novos serviços empresariais: NDA, carta de intenção (LOI), notificação extrajudicial, ofício/carta convite e contrato de representação comercial (sob consulta).
- [x] Calculadora paramétrica de impressão em `/calculadora` e no pedido manual do `/admin`, com CTA para o WhatsApp e valores editáveis em `assets/js/calculadora.js`.
- [x] Pedido direto pela calculadora pública (`/api/print-orders`) com preço recalculado no servidor e protocolo KOU-... .
- [x] Pix local com QR/copia-e-cola no `/conta` (confirmação manual; depende de `pixKey`).
- [x] “Usar no pedido” preenche itens, descrição técnica, valor, observações e sinal pago; `paidAmount`/`payments[]` coerentes ao marcar Pago.
- [x] Gerador ignora rascunhos antigos ao selecionar cliente/pedido e propaga CPF/CNPJ comum para os documentos.
- [x] Pacotes de planilhas digitais no catálogo (fluxo de caixa, MEI Essencial, Loja/Estoque).
- [x] Tabela de preços editável no admin com persistência (`/api/print-orders?prices=1`) e fallback para `PRINT_PRICES`.
- [x] Menu sanfona e zoom da prévia A4 no `/admin`.
- [x] 11 novos templates A4 no gerador (inclui compra e venda), com categorias e busca: procuração, declaração de vínculo, carta de demissão, contrato de locação, requerimento, NDA, LOI, notificação extrajudicial, ofício e contrato de representação.
- [ ] Revisão jurídica dos modelos de NDA, LOI, notificação, locação e representação antes de uso comercial em escala.
- [x] Cliente pode cancelar o próprio pedido em `/conta` enquanto estiver `recebido`/`aguardando_documentos` e sem pagamento; pagos ou em produção são direcionados ao WhatsApp.
- [x] Cancelamento registra motivo opcional (até 300 caracteres), data e autor (`customer`/`admin`), exibidos no `/admin`.
- [x] `api/_lib/catalog-base.json` gerado de `services.js` por `tools/build_catalog_base.py` (30 serviços) e conferido no QA.
- [x] POST/PATCH/PUT em item base sem override faz upsert automático mesclando base + alteração; nunca retorna 404 para item existente.
- [x] `GET /api/catalog` admin devolve catálogo unificado (`catalog`) + overrides; loja usa `cache: "no-store"`.
- [x] Restaurar item base remove o override e volta ao padrão original.
- [x] Criar/editar/pausar/ativar/arquivar/desarquivar/apagar itens (base e customizados).
- [x] 10 novos serviços (sites, loja virtual, landing page, cartão digital e gráfica/festas) com imagens locais WebP.
- [x] Imagem validada (`assets/…` ou URL https), biblioteca selecionável no admin, datalist e preview.
- [x] Loja e `GET /api/catalog` público ocultam pausados/arquivados; admin vê tudo.
- [x] Fallback de imagem quebrada para a imagem da categoria.
- [x] Carrinho limpa itens removidos ao recarregar e avisa o cliente; checkout bloqueia e orienta.
- [x] Pedidos antigos preservam o snapshot do item (preço/nome da época).

## Painel de gestão e cadastros
- [x] `GET /api/customers` unificado (cadastros + pedidos v3/legado), por e-mail/telefone, sem hashes.
- [x] Aba **Clientes / Cadastros** com busca, filtros, KPIs, histórico, ficha e atalho para o Gerador.
- [x] Dashboard com 5 KPIs e gráficos (pagamento, meses e categorias) recalculados ao salvar.
- [x] Exportação CSV de clientes e manutenção das exportações de pedidos/financeiro.
- [x] `?qa=devops` sem sessão mantém apenas o login; APIs privadas retornam 401.

## Destaques e novidades
- [x] `featured`, `featuredOrder` e selo no catálogo (API/admin) com seção na home e fallback.
- [x] API `/api/news` (banner + itens ad/news/promo) em `koura:news:v1`, leitura pública e escrita admin.
- [x] Aba **Novidades & Banners** com banner, criar/editar/pausar/arquivar/apagar e validade.
- [x] Página `/novidades` com URL limpa, indexável, banner e cards responsivos; fallback sem conteúdo.
- [x] Testes reais de API, UI e mobile 360/430 (sem rolagem horizontal).

## Entregáveis do cliente
- [x] Pedido guarda `deliverable` (tipo, título, HTML/texto/link, nota, publicado).
- [x] Admin publica pelo diálogo ou pelo gerador (“Anexar ao pedido”).
- [x] Cliente abre/baixa em `/conta`; rascunhos não aparecem para o cliente.

## Acompanhamento do pedido
- [x] Histórico `history[]` gravado no pedido: criação, status, pagamento, previsão, rastreio, cancelamento e documento entregue (teto de 60 eventos).
- [x] `/conta`: barra de progresso, previsão de entrega, rastreio clicável, linha do tempo e miniaturas dos itens.
- [x] Admin: edição de previsão (`expectedAt`) e rastreio (código ou link) no diálogo do pedido; linha do tempo no card.
- [ ] Fatura/recibo para download no cofre do cliente e detalhe de transportadora/balcão de retirada.
- [ ] Notificação automática ao cliente quando o status muda.

## P2 — qualidade
- [ ] Refatorar `admin.js` (≈2.200 linhas; dois módulos com `showTab`) em `finance.js`, `contacts.js`, `generator.js`.
- [x] SEO/Open Graph por página: canonical, Twitter Card e imagens 1200×630 únicas para WhatsApp/Facebook/X; páginas privadas com `noindex`.
- [x] Checagem estática `python3 tools/qa_check.py` (sintaxe JS, HTML, links, arquivos críticos, SEO/OG) e Lighthouse 100/100/100 (a11y, boas práticas, SEO).
- [ ] Suíte E2E (Playwright) e testes da API com Redis real/em memória.
- [x] Lighthouse na home: acessibilidade/boas práticas/SEO = 100. Ajustes de `aria-pressed` e painéis focáveis aplicados.
- [ ] Teste real em Safari iOS/Chrome Android (320–480) e impressão A4 no diálogo do sistema.
- [ ] Revisão jurídica de Termos/Privacidade e inclusão de CNPJ/endereço no rodapé (config).
