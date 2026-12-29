# Kōura Impressões — auditoria visual e sistema de design

## Direção visual

A interface combina serviço local, confiança e agilidade com uma estética editorial verde-petróleo. A experiência deve parecer clara e humana, sem perder o caráter profissional: superfícies claras, contrastes de verde, acentos dourados e cartões com imagens de contexto.

## Fundamentos

A paleta principal usa verdes e petróleo para marca, ação e navegação; turquesa/mint para estados suaves; dourado para destaque e atenção; fundos quase brancos para reduzir ruído; e grafite esverdeado para textos longos. Os tokens de refinamento atualmente usados incluem `--koura-ink: #122a29`, `--koura-ink-soft: #486361`, `--koura-mint: #eaf7f2`, `--koura-surface: #ffffff`, `--koura-border: rgba(18, 74, 64, 0.12)`, `--koura-gold: #c58a2b` e `--koura-shadow: 0 18px 45px rgba(18, 74, 64, 0.09)`.

A tipografia local é composta por Urbanist, Inter e Poppins. Urbanist dá personalidade aos títulos e chamadas; Inter sustenta leitura de interface e textos; Poppins aparece em áreas legadas e deve ser mantida apenas onde a compatibilidade exigir. A escala deve privilegiar títulos responsivos com `clamp()`, corpo entre 1rem e 1.15rem e textos auxiliares próximos de 0.8rem.

O container refinado é de 1240px. O espaçamento segue uma lógica baseada em múltiplos de 8px. Os raios principais são `--radius-sm: 10px`, `--radius: 16px`, `--radius-lg: 22px` e `--radius-xl: 30px`. Cartões usam bordas translúcidas e sombras verdes suaves; imagens têm cantos coerentes com o cartão e uma camada de contraste quando há texto sobreposto.

## Componentes e regras

**Header e navegação.** O cabeçalho deve permanecer compacto, legível e com contraste suficiente sobre o fundo. O estado atual usa fundo translúcido com desfoque, links em formato de cápsula e um estado ativo em mint. Em telas pequenas, o menu deve preservar `aria-expanded`, fechar com Escape e devolver foco ao botão.

**Hero e CTAs.** O texto do hero da home permanece estático, sem vídeo; a mídia à direita é um slider de imagens (`assets/js/hero-slider.js` + `assets/css/hero-slider.css`) com fade, barras de progresso, pausa no hover/foco, teclado, swipe e respeito a `prefers-reduced-motion`. A hierarquia recomendada é eyebrow curto, título de até aproximadamente 12 caracteres por linha, lead de no máximo 61ch e duas ações claras. O botão de WhatsApp é a ação primária; ações secundárias usam contorno.

**Cards e grades.** Cards de categoria, destaque e serviço usam mídia no topo, etiqueta contextual e corpo com título, descrição, preço e ações. A home exibe uma seleção curta; o catálogo completo usa filtros, ordenação e expansão progressiva por lotes de 12 itens para evitar uma parede de produtos.

**Banners.** Banners de impressão e documentos usam imagens estáticas de processo e composição editorial sem pessoas em destaque. O card de Criação Digital & Web usa imagem de interface/site real, não material impresso ou panfleto. A interface não depende de vídeo, WebGL ou movimento contínuo; o fallback estático é o estado principal. Faixas, halos e indicadores permanecem estáticos na área pública, enquanto o shimmer pode existir somente no painel administrativo interno.

**Filtros e estados.** Busca, categoria e ordenação devem manter o resultado no mesmo contexto. O contador é anunciado via `aria-live`; resultados vazios oferecem limpeza de filtros; o botão “Ver mais produtos” usa `aria-controls`, atualiza `aria-expanded` e desaparece quando não há itens restantes.

**Rodapé.** O rodapé agrupa marca, navegação, categorias e atendimento. Informações de contato devem ter leitura linear no mobile, links com área de toque confortável e contraste equivalente ao restante do site.

## Referência de arquitetura: Bizay

A página de convites enviada como referência foi analisada como modelo de **apresentação de catálogo e fluxo comercial**, não como modelo para copiar identidade visual ou os produtos da empresa. A página específica apresentou uma proteção por CAPTCHA no carregamento visual; por isso, as conclusões abaixo vêm do conteúdo público extraído da própria página, das páginas públicas de produto/grupo e dos elementos textuais indexados. Dimensões exatas, cores e estados de hover da referência ficaram marcados como não observáveis e não foram inventados.

O padrão mais importante da Bizay é tratar cada item como um produto configurável, e não apenas como um card de serviço. A navegação organiza primeiro grandes famílias — por exemplo materiais de marketing, flyers, cartões, adesivos, embalagens, roupas, escritório e sinalização — e depois leva a grupos de produtos. Isso reduz a sensação de lista infinita e ajuda a pessoa a começar pela intenção de compra.

Na página de produto, a oferta é organizada em uma sequência comercial clara: título e promessa curta; benefício de preço; selo de promoção ou premium; escolha de personalização; opções de template ou envio do próprio design; quantidade; preço-base e preço promocional; prazo/entrega; e uma chamada de compra. Também aparece um bloco de recomendações relacionadas e um caminho para “ver mais produtos”. O valor percebido vem da combinação entre imagem, configuração e preço, não só do texto do produto.

### O que adaptar para a Kōura

1. **Categorias por intenção.** Manter as categorias atuais, mas apresentar subgrupos mais comerciais em impressão e papelaria: cartões e convites, panfletos e folders, etiquetas e adesivos, encadernação, documentos e acabamentos. Em digital: site institucional, landing page, catálogo online e loja virtual.
2. **Cards mais orientados à decisão.** Cada card deve mostrar uma imagem real do resultado, nome simples, benefício principal, indicação de “a partir de” ou “sob consulta”, prazo estimado quando conhecido e uma ação primária. O selo deve comunicar algo útil, como “Mais pedido”, “Entrega rápida” ou “Personalizável”.
3. **Página de produto configurável.** Ao abrir um item, separar claramente: o que é, para quem serve, opções disponíveis, arquivos necessários, prazo, preço ou orçamento e próximo passo. Para impressão, as opções podem ser tamanho, papel, acabamento, quantidade e envio do arquivo. Para digital, podem ser tipo de site, número de páginas, conteúdo, domínio/publicação e manutenção.
4. **Preço por quantidade.** Em vez de mostrar somente um preço solto, usar faixas simples — 10, 25, 50, 100 unidades — quando houver dados confiáveis. Destacar o preço unitário e o total, informando sempre quando o valor depende de orçamento.
5. **Dois caminhos de criação.** Repetir a ideia comercial de “enviar seu arquivo” ou “pedir ajuda para criar”, mas com linguagem Kōura: “Já tenho a arte” e “Preciso montar a arte”. Isso é especialmente útil para convites, cartões, etiquetas e materiais de divulgação.
6. **Recomendações relacionadas.** Ao final de um produto, sugerir complementos coerentes: convite com envelope e impressão; cartão com acabamento; panfleto com arte digital; site com catálogo ou manutenção. A recomendação deve ser contextual, não uma grade aleatória.
7. **Confiança e logística.** Exibir antes da conversão o que a Kōura confirma no atendimento: prazo de produção, retirada/envio, revisão do arquivo, forma de aprovação e canal de suporte. Isso traduz para o contexto local a clareza de entrega observada no modelo de referência.

### Arquitetura recomendada para a futura loja

A home deve funcionar como vitrine: busca ou entrada por categoria, produtos em destaque, benefícios, prova de processo e atendimento. A página de categoria deve oferecer filtros, ordenação, cards de produto e expansão progressiva. A página de produto deve ter galeria, resumo de compra, configurador em etapas, preço/estimativa, arquivo ou briefing, prazo e CTA. O carrinho deve preservar as escolhas e transformar itens “sob consulta” em pedidos de orçamento organizados para o WhatsApp.

O configurador não deve ser criado de uma vez para todos os 947 serviços. A primeira fase ideal é aplicar o padrão a um conjunto curto de produtos físicos com decisão repetível — cartões, convites, panfletos, etiquetas e encadernação — e a dois produtos digitais — site institucional e landing page. Depois de validar conversão, atendimento e manutenção do catálogo, o mesmo componente pode ser expandido.

### Decisões de identidade da Kōura

A Kōura deve aproveitar a lógica de produto configurável da referência, mas manter diferenciais próprios: atendimento humano local, confirmação pelo WhatsApp, linguagem em português brasileiro, transparência quando o preço depende de análise e uma estética verde-petróleo mais calma. Não usar a paleta, logo, textos, fotos, templates ou componentes proprietários da Bizay. O objetivo é aprender a estrutura de oferta, não reproduzir a marca.

## Auditoria visual executada

A revisão cobre home, catálogo, páginas de categoria, novidades, header, hero, cards, banners, filtros, footer e responsividade. Foram priorizados os problemas de maior impacto: excesso de densidade no catálogo, hierarquia pouco clara em ações, mídia digital incoerente com o serviço e necessidade de estados de foco/expansão mais explícitos. O refinamento final concentra tokens e componentes no fim de `styles.css` para reduzir risco sobre o CSS legado.

### Pontos de manutenção

`styles.css` ainda é grande e contém camadas históricas, aliases legados e sobrescritas repetidas. A recomendação é consolidar gradualmente por componente, sem uma reescrita ampla que possa afetar as muitas páginas estáticas. Novas regras devem ser adicionadas em blocos nomeados e evitar seletores genéricos.

Os banners internos devem permanecer estáticos, leves e com imagens otimizadas, dimensões declaradas e `loading="lazy"`. O hero principal não recebe vídeo nem canvas. Imagens de interface digital devem continuar representando sites, telas, layouts responsivos ou produtos digitais.

## Checklist de QA visual

- Desktop: header, hero, grade, banners, footer e alinhamento do container.
- Mobile: menu, colunas, botões em largura adequada, textos sem overflow e banners legíveis.
- Interação: hover, focus visível, teclado, Escape, filtros, busca, ordenação e expansão progressiva.
- Estados: carregamento, resultado vazio, erro de imagem, `prefers-reduced-motion`, ausência de movimento contínuo na área pública e botão oculto ao final.
- Performance: imagens com `loading="lazy"`, dimensões declaradas, vídeos locais e poster/fallback.

## Camada editorial dos corpos públicos

Os corpos das páginas públicas usam a folha `assets/css/editorial.css`, carregada por último (fora de `@layer`, depois de `styles.css`, `interactions.css`, `hero-2027.css`, `hero-slider.css`, `card-carousel.css` e `banners.css`). Ela leva a linguagem dos banners — papel creme `#faf7ef`, verde-pinho `#073d35`, ouro `#c58a2b`/`#f3c879` e molduras de 1px — para os itens de produto, novidades, publicidade digital, indicações, categorias e blocos de conteúdo.

O padrão de card é o "product card" do freefrontend.com: painel branco com 10px de respiro, mídia interna com raio de 18px em proporção 16/10, rótulo de categoria em caixa-alta com ponto dourado, título em Urbanist, descrição curta, linha divisória e rodapé com preço + ação única arredondada. Selos ("Popular", "Personalizável", "NOVO") viram chips creme, não pílulas coloridas. O JS de `app.js` moveu `.service-card__cat` para o corpo do card e agrupou os selos em `.service-card__flags`.

Faixas `.section--soft`, `.news-list` e `.legal-page` passam a usar o creme com filete em vez da grade menta. Regras antigas da página continuam em `styles.css`; novos ajustes de corpo devem entrar em `editorial.css` para permanecerem acima das camadas históricas.

## Páginas legais e Área do cliente

`privacidade.html` e `termos.html` deixaram de ser só texto: usam o mesmo cabeçalho/rodapé do site, banner animado do `hero-2027` com imagens próprias (`assets/img/legal/*`), resumo em quatro cards (`lg-card`), índice fixo com destaque da seção ativa, cards numerados com botão de copiar link, barra de progresso de leitura e faixa final de contato. Os estilos ficam em `assets/css/legal.css` e as interações (progresso, scroll-spy do índice, copiar âncora, voltar ao topo, acordeão nativo em `<details>`) em `assets/js/legal.js`, carregados apenas nessas duas páginas.

A `conta.html` ganhou um painel visual ao lado do card de acesso: `assets/css/conta.css` transforma `.auth-wrap` em grade de duas colunas com `.auth-visual` (foto em `assets/img/conta/conta-visual.webp`, selo de segurança, frase e três vantagens). No mobile o painel empilha acima do formulário e a foto vira faixa 16/10.

Os cards de catálogo de `app.js` passaram a usar a imagem da categoria como fallback quando um item cadastrado no admin não tem foto (card e diálogo de detalhes), para que nenhum produto recém-criado fique sem mídia.

## Fontes consultadas

- Página de referência enviada: https://www.bizay.it/en/invitations?id=685692064
- Página pública de produto: https://www.bizay.it/en/promotional-flyers
- Página pública de grupo: https://www.bizay.it/en/group/custom-calendars
- Fluxo “How it works”: https://www.bizay.com/Home/HowItWorks

Consulta realizada em 21 de dezembro de 2026. A página de referência específica retornou proteção por CAPTCHA no navegador automatizado; as limitações foram consideradas nas conclusões.
