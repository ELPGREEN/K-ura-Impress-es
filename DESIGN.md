# Kōura Impressões — auditoria visual e sistema de design

## Direção visual

A interface combina serviço local, confiança e agilidade com uma estética editorial verde-petróleo. A experiência deve parecer clara e humana, sem perder o caráter profissional: superfícies claras, contrastes de verde, acentos dourados e cartões com imagens de contexto.

## Fundamentos

A paleta principal usa verdes e petróleo para marca, ação e navegação; turquesa/mint para estados suaves; dourado para destaque e atenção; fundos quase brancos para reduzir ruído; e grafite esverdeado para textos longos. Os tokens de refinamento atualmente usados incluem `--koura-ink: #122a29`, `--koura-ink-soft: #486361`, `--koura-mint: #eaf7f2`, `--koura-surface: #ffffff`, `--koura-border: rgba(18, 74, 64, 0.12)`, `--koura-gold: #c58a2b` e `--koura-shadow: 0 18px 45px rgba(18, 74, 64, 0.09)`.

A tipografia local é composta por Urbanist, Inter e Poppins. Urbanist dá personalidade aos títulos e chamadas; Inter sustenta leitura de interface e textos; Poppins aparece em áreas legadas e deve ser mantida apenas onde a compatibilidade exigir. A escala deve privilegiar títulos responsivos com `clamp()`, corpo entre 1rem e 1.15rem e textos auxiliares próximos de 0.8rem.

O container refinado é de 1240px. O espaçamento segue uma lógica baseada em múltiplos de 8px. Os raios principais são `--radius-sm: 10px`, `--radius: 16px`, `--radius-lg: 22px` e `--radius-xl: 30px`. Cartões usam bordas translúcidas e sombras verdes suaves; imagens têm cantos coerentes com o cartão e uma camada de contraste quando há texto sobreposto.

## Componentes e regras

**Header e navegação.** O cabeçalho deve permanecer compacto, legível e com contraste suficiente sobre o fundo. O estado atual usa fundo translúcido com desfoque, links em formato de cápsula e um estado ativo em mint. Em telas pequenas, o menu deve preservar `aria-expanded`, fechar com Escape e devolver foco ao botão.

**Hero e CTAs.** O hero da home permanece estático, sem vídeo. A hierarquia recomendada é eyebrow curto, título de até aproximadamente 12 caracteres por linha, lead de no máximo 61ch e duas ações claras. O botão de WhatsApp é a ação primária; ações secundárias usam contorno.

**Cards e grades.** Cards de categoria, destaque e serviço usam mídia no topo, etiqueta contextual e corpo com título, descrição, preço e ações. A home exibe uma seleção curta; o catálogo completo usa filtros, ordenação e expansão progressiva por lotes de 12 itens para evitar uma parede de produtos.

**Banners.** Banners de impressão e documentos podem usar vídeos de processo sem pessoas em destaque. O card de Criação Digital & Web usa imagem de interface/site real, não material impresso ou panfleto. O fallback estático permanece disponível para carregamento lento e `prefers-reduced-motion`.

**Filtros e estados.** Busca, categoria e ordenação devem manter o resultado no mesmo contexto. O contador é anunciado via `aria-live`; resultados vazios oferecem limpeza de filtros; o botão “Ver mais produtos” usa `aria-controls`, atualiza `aria-expanded` e desaparece quando não há itens restantes.

**Rodapé.** O rodapé agrupa marca, navegação, categorias e atendimento. Informações de contato devem ter leitura linear no mobile, links com área de toque confortável e contraste equivalente ao restante do site.

## Auditoria visual executada

A revisão cobre home, catálogo, páginas de categoria, novidades, header, hero, cards, banners, filtros, footer e responsividade. Foram priorizados os problemas de maior impacto: excesso de densidade no catálogo, hierarquia pouco clara em ações, mídia digital incoerente com o serviço e necessidade de estados de foco/expansão mais explícitos. O refinamento final concentra tokens e componentes no fim de `styles.css` para reduzir risco sobre o CSS legado.

### Pontos de manutenção

`styles.css` ainda é grande e contém camadas históricas, aliases legados e sobrescritas repetidas. A recomendação é consolidar gradualmente por componente, sem uma reescrita ampla que possa afetar as muitas páginas estáticas. Novas regras devem ser adicionadas em blocos nomeados e evitar seletores genéricos.

Também é importante manter os vídeos internos sem áudio, com `muted`, `playsinline`, `preload="metadata"`, poster e fallback. O hero principal não deve receber vídeo. Imagens de interface digital devem continuar representando sites, telas, layouts responsivos ou produtos digitais.

## Checklist de QA visual

- Desktop: header, hero, grade, banners, footer e alinhamento do container.
- Mobile: menu, colunas, botões em largura adequada, textos sem overflow e banners legíveis.
- Interação: hover, focus visível, teclado, Escape, filtros, busca, ordenação e expansão progressiva.
- Estados: carregamento, resultado vazio, erro de imagem, `prefers-reduced-motion` e botão oculto ao final.
- Performance: imagens com `loading="lazy"`, dimensões declaradas, vídeos locais e poster/fallback.
