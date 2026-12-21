# Auditoria profissional — Kōura Impressões

Data: 21 de dezembro de 2026

## Escopo

A revisão cobriu a home, catálogo, páginas de categoria, páginas institucionais, carrinho, modais, JavaScript compartilhado, efeitos visuais, tipografia, cores, responsividade, acessibilidade básica e peso de mídia.

## Diagnóstico visual

A identidade da Kōura é consistente e diferenciada: verde-petróleo para confiança, mint para superfícies de apoio e dourado para destaque. O principal problema não era a paleta, mas a quantidade de camadas decorativas concorrendo entre si: grade digital, WebGL, marquee, brilho em hover, vídeos e múltiplas ondas de sobrescrita no CSS. Isso fazia o site parecer mais experimental do que uma operação comercial madura.

A nova direção deve manter: fundo claro, títulos Urbanist, texto Inter, CTA verde/WhatsApp, dourado apenas como acento e cards com mídia real. Deve reduzir: brilho aditivo, movimento contínuo, bordas excessivas e efeitos que não explicam o produto.

## Diagnóstico de JavaScript

`assets/js/app.js` concentra a maior parte da aplicação em aproximadamente 2.600 linhas. Ele cobre catálogo, busca, filtros, carrinho persistente, modais, briefing, checkout e WhatsApp. A arquitetura funciona, mas é monolítica: uma futura evolução deve separar catálogo, carrinho, checkout e acessibilidade em módulos independentes.

Pontos positivos identificados:

- Uso de `localStorage` para preservar o carrinho e briefings.
- Delegação de eventos em áreas de catálogo e carrinho.
- Escape de conteúdo dinâmico por `esc()` nos cards e mensagens.
- Uso de `IntersectionObserver` para contadores e carregamento progressivo.
- Fluxos de teclado, Escape e foco presentes nos principais modais.

Pontos de atenção para a próxima etapa:

- Reduzir o uso de `innerHTML` em áreas de checkout e mensagens de erro, priorizando criação de nós para dados vindos de API.
- Separar o arquivo principal em módulos sem alterar os contratos atuais do catálogo.
- Adicionar testes automatizados para carrinho, quantidade máxima, orçamento e checkout.
- Padronizar estados de carregamento, erro, vazio e sucesso com uma pequena camada de componentes.

## Efeitos e performance

Foram removidos:

- Os quatro vídeos MP4 locais, que somavam aproximadamente 24 MB.
- A dependência externa do Three.js em todas as páginas.
- O script `gl-fx.js`, que criava uma rede WebGL com `requestAnimationFrame`, listeners de ponteiro, `ResizeObserver` e `IntersectionObserver`.
- Regras CSS específicas para vídeo e canvas.

Foram preservados apenas efeitos funcionais: hover discreto, foco visível, feedback de botão, abertura de modal, carrinho e transições curtas. Os banners agora usam composição estática, imagem e textura CSS leve. A faixa superior, o letreiro de serviços, o halo do WhatsApp e os indicadores da home também foram estabilizados, sem movimento contínuo na experiência pública. O shimmer do painel administrativo permanece restrito ao ambiente interno.

## Cores e tokens

A paleta foi mantida, mas a regra de uso recomendada é:

- Verde-petróleo: navegação, links principais, CTA e estados selecionados.
- Mint: fundos de apoio, ícones e estados suaves.
- Dourado: selo, preço em destaque e detalhes de marca; não usar em excesso.
- Grafite esverdeado: títulos e leitura longa.
- Cinzas neutros: bordas e estados desabilitados.

O CSS ainda possui legado e aliases históricos. A consolidação deve ocorrer por componente em etapas, começando por `header`, `button`, `card`, `form` e `dialog`, para evitar regressões nas 26 páginas estáticas.

## Checklist de qualidade aplicado

- [x] Vídeos removidos da home.
- [x] Dependência WebGL removida das páginas.
- [x] Fallback estático aplicado aos banners.
- [x] Cache-busting do CSS atualizado.
- [x] `prefers-reduced-motion` preservado para microinterações.
- [x] Movimento contínuo removido da experiência pública; exceção documentada para o painel administrativo.
- [x] Imagens continuam com `alt`, dimensões e carregamento lazy quando aplicável.
- [x] QA HTML, links, arquivos críticos, SEO e catálogo executado.

## Próxima fase recomendada

1. Criar componentes de produto configurável para cinco itens físicos e dois serviços digitais.
2. Separar `app.js` em módulos de catálogo, carrinho e checkout.
3. Consolidar o CSS por componentes e remover aliases históricos após uma rodada de screenshots desktop/mobile.
4. Adicionar testes E2E para busca, filtro, modal, carrinho e checkout via WhatsApp.
