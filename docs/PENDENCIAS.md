# Pendências e checklist de produção

## P0 — antes de abrir ao público
- [ ] Configurar na Vercel: `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `ADMIN_PASSWORD`, `AUTH_SECRET` + Redeploy.
- [ ] Cadastrar `pixKey` em `assets/js/config.js` (usada na cobrança).
- [ ] Testar com Redis real: pedido, parcial, pago, arquivar, despesas, rate limit/`Retry-After`.
- [ ] **Integridade de escrita**: `koura:orders:v2` é um único JSON (read-modify-write). Duas gravações simultâneas podem perder pedido.
      Plano: chave por pedido (`koura:order:<protocolo>`) + índice `SET koura:orders:index` (ou `ZADD` por data), com leitura paginada.
      Alternativa rápida: lock distribuído (`SET NX PX` + `EVAL` compare-and-del) em volta de create/patch.
      O mesmo vale para `koura:expenses:<mês>`.
- [ ] **Backup**: exportação mensal/total já existe no admin; agendar backup do Redis (Upstash) e guardar cópia.
- [ ] Limite `MAX_ORDERS = 2000` descarta os mais antigos: arquivar em storage frio antes do limite.

## P1 — regras de negócio
- [x] Histórico de pagamentos (`payments[]`) e `paidAt` atualizado no último pagamento.
- [x] CSV sem injeção de fórmula (prefixo `'` em `= + - @`).
- [x] Checagem de `Origin` nos métodos de escrita (403 cross-site).
- [x] Importação do legado R&B por CSV (admin → Contatos).
- [x] Cobrança em lote assistida (gera links, sem disparo automático).
- [x] LGPD: excluir cadastro + anonimizar pedidos (admin → Ficha).
- [ ] Revisar contabilização de parcial (receita reconhecida só quando `paid`; caixa recebe o sinal).
- [ ] Sessão sem revogação individual (HMAC stateless) — avaliar `tokenVersion` por usuário.
- [ ] Edição de itens de pedido manual após criação.

## P2 — qualidade
- [ ] Refatorar `admin.js` (≈2.200 linhas; dois módulos com `showTab`) em `finance.js`, `contacts.js`, `generator.js`.
- [ ] Suíte de testes automatizados (API com Redis em memória + E2E Playwright).
- [ ] Lighthouse nas páginas públicas após banners/ticker; auditoria de acessibilidade (tabs, swatches `aria-pressed`, diálogos).
- [ ] Teste real em Safari iOS/Chrome Android (320–480) e impressão A4 no diálogo do sistema.
- [ ] Revisão jurídica de Termos/Privacidade e inclusão de CNPJ/endereço no rodapé (config).
