# Kōura Impressões — fonte única da verdade

## Versão oficial (não mexer no passado)
- A branch `main` é a ÚNICA fonte oficial do site.
- A versão publicada em https://kouradigital.com/ a partir da `main`
  (merge `5435a3c37`, 01/01/2027) é a versão vigente.
- Todas as melhorias futuras partem dessa `main` atual, para frente.

## Proibido (não "corrigir" voltando no tempo)
- NÃO ressuscitar branches antigas (`v0/*` ou qualquer outra já apagada).
- NÃO buscar commits antigos, previews antigos da Vercel ou correções
  já superadas para refazer/reescrever código que já passou.
- NÃO restaurar arquivos de versões anteriores por cima da `main` atual.
- NÃO reabrir o trabalho das branches `v0/menu-sobre-inicio` e
  `v0/refine-home-indicacoes-banners`: o conteúdo válido delas já foi
  incorporado à `main` no merge `5435a3c37` e as branches foram apagadas.

## Como trabalhar daqui para frente
- Antes de qualquer mudança: `git fetch` + parta do topo atual de `main`.
- Melhorias novas entram como trabalho novo sobre a `main` atual
  (branch de trabalho curta, a partir da `main`, ou commit direto se o
  usuário pedir), nunca como restauração de código antigo.
- Se algo antigo parecer "errado", tratar como melhoria nova a partir
  do estado atual — não como volta ao passado.
