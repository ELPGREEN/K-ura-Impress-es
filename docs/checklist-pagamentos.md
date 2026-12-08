# Checklist operacional — Pagamentos online (Mercado Pago)

Atendimento oficial: WhatsApp **+55 11 99542-5863**, das **09:00 às 13:00**.

## 1. Abertura do dia (Administrador)
- [ ] Abrir **Admin → Pagamentos** e conferir o status **Conectado (produção)**.
- [ ] Conferir o `user_id` da conta recebedora e a data de expiração do token.
- [ ] Se aparecer **Reconectar**, concluir o OAuth antes de gerar novas cobranças.
- [ ] Conferir se o webhook está **configurado** e se a Auditoria não tem falhas repetidas.

## 2. Gerar uma cobrança
- [ ] Abrir o pedido `KOU-...` em **Pedidos & CRM**.
- [ ] Conferir itens, valor final e saldo.
- [ ] Clicar em **Cobrar no Mercado Pago** ou usar **Pagamentos → protocolo → Gerar link**.
- [ ] Enviar o link no WhatsApp do cliente; nunca enviar dados de cartão.
- [ ] O valor é recalculado no servidor; não altere o valor no navegador.

## 3. Cliente pagou
- [ ] O webhook atualiza o pedido automaticamente para **Pago**.
- [ ] Conferir `paidAmount`, `payments[]`, forma de pagamento e data.
- [ ] Confirmar o reflexo em **Gastos & Lucro**.
- [ ] Conferir o evento na **Auditoria**.
- [ ] Se o webhook atrasar, atualizar o painel antes de marcar manualmente.

## 4. Pagamento pendente ou recusado
- [ ] Não marcar como pago sem confirmação do Mercado Pago.
- [ ] Orientar o cliente a concluir o pagamento pelo link ou pelo **/conta**.
- [ ] Se necessário, gerar um novo link depois de conferir o saldo.
- [ ] Registrar a ocorrência na nota interna do pedido.

## 5. Estorno, cancelamento ou contestação
- [ ] Tratar o estorno/contestação no painel do Mercado Pago.
- [ ] Não alterar o pedido para pago se o valor foi devolvido.
- [ ] Atualizar o pedido e registrar o motivo na nota interna.
- [ ] Conferir o evento na Auditoria e em **Gastos & Lucro**.

## 6. Troca de conta recebedora
- [ ] Somente o **Administrador** pode desconectar/conectar.
- [ ] Abrir **Pagamentos → Desconectar**.
- [ ] Clicar em **Conectar minha conta Mercado Pago** e autorizar a nova conta.
- [ ] Conferir o novo `user_id` e fazer uma cobrança de teste interna antes de divulgar.

## 7. Segurança — nunca faça
- [ ] Nunca copiar/colar `Access Token`, `Client Secret` ou `Public Key` no WhatsApp, e-mail ou documento.
- [ ] Nunca pedir senha, código de cartão ou código de verificação ao cliente.
- [ ] Nunca marcar como pago sem confirmação no Mercado Pago ou comprovante conferido.
- [ ] Nunca compartilhar o acesso do Administrador; cada pessoa deve ter seu próprio usuário.

## 8. Se algo der errado
- [ ] Atualizar o painel e conferir **Auditoria**.
- [ ] Conferir o status da conexão em **Pagamentos**.
- [ ] Se o erro persistir, falar no WhatsApp oficial com o protocolo `KOU-...` e o horário do ocorrido.
