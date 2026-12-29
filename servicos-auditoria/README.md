# Rascunhos dos 7 Serviços da Auditoria de Catálogo

Esta pasta contém os **rascunhos** (models) dos 7 serviços alvo da auditoria de catálogo.
Os arquivos seguem o modelo de rascunho definido no protocolo de governança.

## Arquivos

- `index.json` — índice com todos os rascunhos
- `<id>.json` — um arquivo por serviço, no formato:

```json
{
  "id": "cardapio-digital-para-celular",
  "nome": "Cardápio digital para celular",
  "status": "pendente",
  "categoria": "pendente",
  "descricao": "Cardápio digital para celular",
  "preco": "pendente",
  "precoPromocional": "pendente",
  "codigoSku": "pendente",
  "estoqueDisponibilidade": "pendente",
  "unidadeVenda": "pendente",
  "marca": "Kōura Digital",
  "variacoesOpcoes": "pendente",
  "imagem": "pendente",
  "altText": "pendente",
  "briefingVisualImagem": "pendente",
  "statusMidia": "pendente",
  "prazoEntrega": "pendente",
  "revisoesIncluidas": "pendente",
  "incluido": "pendente",
  "naoIncluido": "pendente",
  "observacoesPendencias": "..."
}
```

## Serviços

1. `cardapio-digital-para-celular.json`
2. `panfleto-promocional.json`
3. `artes-redes-sociais.json`
4. `catalogo-digital-de-produtos.json`
5. `pacote-mensal-artes-e-atualizacoes-recorrentes.json`
6. `atualizacao-de-cardapio.json`
7. `identidade-visual-basica.json`

## Observações

- Todos os campos exceto `marca` estão marcados como `"pendente"` até que sejam confirmados por fonte oficial.
- `admin.js` contém validação para estes IDs (`SERVICOS_AUDITORIA` e `validateServicoAuditoria`).
