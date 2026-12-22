#!/usr/bin/env python3
"""Gera as páginas dedicadas de navegação a partir do index.html.

Uso:
    python3 tools/build_site_pages.py
"""

from __future__ import annotations

import html
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / "index.html"
SITE = "https://kouradigital.com"
OG_VERSION = "20261258"
ASSET_VERSION = "20261296"


def esc(value: str) -> str:
    return html.escape(value, quote=True)


CATEGORIAS = r'''<main id="inicio" tabindex="-1">
    <section class="page-hero">
      <div class="container">
        <nav class="breadcrumb" aria-label="Você está aqui">
          <a href="/">Início</a><span aria-hidden="true">/</span><span aria-current="page">Categorias</span>
        </nav>
        <span class="eyebrow"><span data-icon="layers"></span> Categorias</span>
        <h1>Encontre o serviço pela área</h1>
        <p class="page-hero__desc">Categorias para resolver documentos, empresa, impressão, serviços digitais e livros. Escolha uma área ou busque diretamente no catálogo.</p>
        <form class="page-search" action="/servicos" method="get" role="search">
          <label class="search">
            <span class="sr-only">Buscar serviço</span>
            <span data-icon="search"></span>
            <input type="search" name="q" placeholder="Buscar por serviço, documento ou palavra-chave…" autocomplete="off" />
          </label>
          <button class="btn btn--primary" type="submit">Buscar serviços</button>
        </form>
      </div>
    </section>

    <section class="section section--soft" id="categorias">
      <div class="container">
        <div class="section-head" data-reveal>
          <div class="section-head__text">
            <span class="eyebrow"><span data-icon="layers"></span> Áreas de atendimento</span>
            <h2>Escolha uma categoria</h2>
            <p>Cada categoria reúne os serviços mais solicitados, com descrição, preço e itens necessários.</p>
          </div>
          <a class="btn btn--ghost" href="/servicos">Ver catálogo completo <span data-icon="arrow"></span></a>
        </div>
        <div class="cat-grid" id="categoryGrid" data-reveal></div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="home-trust" data-reveal>
          <div class="home-trust__copy">
            <span class="eyebrow"><span data-icon="spark"></span> Não sabe por onde começar?</span>
            <h2>Fale com a equipe</h2>
            <p>Conte o que você precisa e indicamos o serviço, os documentos e o prazo. Atendimento humano das 09:00 às 13:00.</p>
            <div class="home-trust__links">
              <a href="/servicos"><strong>Serviços</strong><span>Catálogo completo</span></a>
              <a href="/como-funciona"><strong>Como funciona</strong><span>Em 3 passos</span></a>
              <a href="/contato"><strong>Contato</strong><span>Falar com a equipe</span></a>
            </div>
          </div>
          <aside class="home-trust__cta">
            <span data-icon="whatsapp"></span>
            <strong>WhatsApp</strong>
            <p>09:00 às 13:00 · +55 11 99542-5863</p>
            <a class="btn btn--whatsapp js-wa" href="#" target="_blank" rel="noopener"><span data-icon="whatsapp"></span> Falar no WhatsApp</a>
          </aside>
        </div>
      </div>
    </section>
  </main>'''

SERVICOS = r'''<main id="inicio" tabindex="-1">
    <section class="page-hero page-hero--compact service-hero">
      <div class="container">
        <nav class="breadcrumb" aria-label="Você está aqui">
          <a href="/">Início</a><span aria-hidden="true">/</span><span aria-current="page">Serviços</span>
        </nav>
        <span class="eyebrow"><span data-icon="spark"></span> Serviços próprios da Kōura</span>
        <h1>Serviços e produtos para simplificar o seu dia.</h1>
        <p class="page-hero__desc">Da documentação e impressão às soluções digitais e produtos do dia a dia — tudo com atendimento direto da equipe Kōura. Confira os preços fechados ou peça um orçamento antes de confirmar.</p>
        <div class="page-hero__actions service-hero__actions">
          <a class="btn service-hero__catalog-btn" href="#servicos">Explorar catálogo <span data-icon="arrow"></span></a>
          <a class="btn btn--ghost-light js-wa" href="#" target="_blank" rel="noopener" data-wa-message="Olá! Estou no catálogo de serviços e produtos da Kōura e gostaria de ajuda para escolher."><span data-icon="whatsapp"></span> Falar com a equipe</a>
        </div>
        <div class="service-hero__assurances" aria-label="Diferenciais do atendimento Kōura">
          <span><span data-icon="check"></span> Atendimento direto Kōura</span>
          <span><span data-icon="receipt"></span> Preços e orçamentos claros</span>
        </div>
      </div>
    </section>

    <section class="section section--soft service-category-section" aria-labelledby="serviceCategoryHeading">
      <div class="container">
        <div class="section-head service-category-heading" data-reveal>
          <div class="section-head__text">
            <span class="eyebrow"><span data-icon="layers"></span> Soluções Kōura</span>
            <h2 id="serviceCategoryHeading">Encontre o que você precisa</h2>
            <p>Explore por categoria. Os serviços são prestados e os produtos vendidos diretamente pela Kōura, com atendimento da nossa equipe.</p>
          </div>
          <a class="btn btn--ghost" href="#servicos">Ver catálogo completo <span data-icon="arrow"></span></a>
        </div>
        <div class="service-category-banners" aria-label="Categorias de serviços e produtos da Kōura">
          <a class="service-category-banner service-category-banner--gov" href="/servicos-governamentais" aria-label="Explorar serviços governamentais">
            <span class="service-category-banner__copy"><span class="service-category-banner__eyebrow">Documentos e cidadania</span><strong>Serviços governamentais</strong><span>Gov.br, MEI, passaporte e mais</span><span class="service-category-banner__count">5 serviços</span><span class="service-category-banner__link">Explorar categoria <span aria-hidden="true">→</span></span></span>
            <img src="assets/img/services/senha-gov-480.webp" srcset="assets/img/services/senha-gov-480.webp 480w, assets/img/services/senha-gov-960.webp 960w" sizes="(max-width: 680px) 126px, 150px" alt="" width="480" height="300" loading="lazy" decoding="async" />
          </a>
          <a class="service-category-banner service-category-banner--docs" href="/documentacao-e-certidoes" aria-label="Explorar documentação e certidões">
            <span class="service-category-banner__copy"><span class="service-category-banner__eyebrow">Documentos pessoais</span><strong>Documentação e certidões</strong><span>Certidões, carteirinhas e licenciamento</span><span class="service-category-banner__count">4 serviços</span><span class="service-category-banner__link">Explorar categoria <span aria-hidden="true">→</span></span></span>
            <img src="assets/img/services/carteirinha-visitante-480.webp" srcset="assets/img/services/carteirinha-visitante-480.webp 480w, assets/img/services/carteirinha-visitante-960.webp 960w" sizes="(max-width: 680px) 126px, 150px" alt="" width="480" height="300" loading="lazy" decoding="async" />
          </a>
          <a class="service-category-banner service-category-banner--business" href="/servicos-empresariais" aria-label="Explorar serviços empresariais">
            <span class="service-category-banner__copy"><span class="service-category-banner__eyebrow">Carreira e negócios</span><strong>Serviços empresariais</strong><span>Currículo profissional revisado e pronto para envio</span><span class="service-category-banner__count">1 serviço</span><span class="service-category-banner__link">Explorar categoria <span aria-hidden="true">→</span></span></span>
            <img src="assets/img/services/curriculo-480.webp" srcset="assets/img/services/curriculo-480.webp 480w, assets/img/services/curriculo-960.webp 960w" sizes="(max-width: 680px) 126px, 150px" alt="" width="480" height="300" loading="lazy" decoding="async" />
          </a>
          <a class="service-category-banner service-category-banner--print" href="/impressao-e-papelaria" aria-label="Explorar impressão e papelaria">
            <span class="service-category-banner__copy"><span class="service-category-banner__eyebrow">Produção gráfica</span><strong>Impressão e papelaria</strong><span>Apostilas, acabamentos e materiais impressos</span><span class="service-category-banner__count">11 serviços</span><span class="service-category-banner__link">Explorar categoria <span aria-hidden="true">→</span></span></span>
            <img src="assets/img/services/apostilas-480.webp" srcset="assets/img/services/apostilas-480.webp 480w, assets/img/services/apostilas-960.webp 960w" sizes="(max-width: 680px) 126px, 150px" alt="" width="480" height="300" loading="lazy" decoding="async" />
          </a>
          <a class="service-category-banner service-category-banner--digital" href="/servicos-digitais" aria-label="Explorar serviços digitais">
            <span class="service-category-banner__copy"><span class="service-category-banner__eyebrow">Presença online</span><strong>Serviços digitais</strong><span>Sites e soluções online feitos pela Kōura</span><span class="service-category-banner__count">11 serviços</span><span class="service-category-banner__link">Explorar categoria <span aria-hidden="true">→</span></span></span>
            <img src="assets/img/services/site-institucional-koura-480.webp" srcset="assets/img/services/site-institucional-koura-480.webp 480w, assets/img/services/site-institucional-koura-960.webp 960w" sizes="(max-width: 680px) 126px, 150px" alt="" width="480" height="360" loading="lazy" decoding="async" />
          </a>
          <a class="service-category-banner service-category-banner--products" href="/produtos-e-acessorios" aria-label="Explorar produtos e acessórios">
            <span class="service-category-banner__copy"><span class="service-category-banner__eyebrow">Produtos da loja</span><strong>Produtos e acessórios</strong><span>Itens úteis para celular e dia a dia</span><span class="service-category-banner__count">1 produto</span><span class="service-category-banner__link">Explorar categoria <span aria-hidden="true">→</span></span></span>
            <img src="assets/img/services/acessorios-480.webp" srcset="assets/img/services/acessorios-480.webp 480w, assets/img/services/acessorios-960.webp 960w" sizes="(max-width: 680px) 126px, 150px" alt="" width="480" height="300" loading="lazy" decoding="async" />
          </a>
        </div>
      </div>
    </section>

    <section class="section" id="servicos">
      <div class="container">
        <div class="section-head" data-reveal>
          <div class="section-head__text">
            <span class="eyebrow"><span data-icon="cart"></span> Catálogo próprio</span>
            <h2>Todos os serviços e produtos</h2>
            <p>Busque, filtre por categoria e adicione ao carrinho. Itens com preço fechado seguem para o pedido; os que dependem de volume, modelo ou detalhes recebem orçamento antes da confirmação.</p>
          </div>
        </div>
        <div class="catalog-toolbar" data-reveal>
          <label class="search">
            <span class="sr-only">Buscar serviço ou produto</span>
            <span data-icon="search"></span>
            <input type="search" id="searchInput" placeholder="Buscar por serviço, produto, documento ou palavra-chave…" autocomplete="off" />
          </label>
          <div class="sort">
            <label for="sortSelect">Ordenar</label>
            <select id="sortSelect">
              <option value="default">Relevância</option>
              <option value="price-asc">Menor preço</option>
              <option value="price-desc">Maior preço</option>
              <option value="name">Nome (A–Z)</option>
            </select>
          </div>
        </div>

        <div class="pills" id="categoryPills" data-reveal></div>
        <p class="result-count" id="resultCount" aria-live="polite"></p>

        <div class="service-grid" id="serviceGrid"></div>
        <div class="load-more-products" id="loadMoreProductsWrap">
          <button class="btn btn--ghost load-more-products__button" id="loadMoreProducts" type="button" aria-controls="serviceGrid" aria-expanded="false">
            Ver mais produtos
          </button>
          <p class="load-more-products__hint">Carregue mais itens sem sair desta página.</p>
        </div>

        <div class="empty-state" id="catalogEmpty" hidden>
          <span data-icon="search"></span>
          <h3>Nenhum serviço encontrado</h3>
          <p>Tente outra palavra-chave ou selecione “Todos”.</p>
          <button class="btn btn--ghost btn--sm" type="button" id="clearFilters">Limpar filtros</button>
        </div>
      </div>
    </section>

    <section class="section section--soft">
      <div class="container">
        <div class="home-trust" data-reveal>
          <div class="home-trust__copy">
            <span class="eyebrow"><span data-icon="shieldcheck"></span> Atendimento assistido</span>
            <h2>Precisa de ajuda para escolher?</h2>
            <p>Envie uma mensagem com o que você precisa. Confirmamos o serviço, os documentos, o valor e o prazo com você antes de começar.</p>
            <div class="home-trust__links">
              <a href="/como-funciona"><strong>Como funciona</strong><span>Passo a passo</span></a>
              <a href="/contato"><strong>Contato</strong><span>Falar com a equipe</span></a>
              <a href="/novidades"><strong>Novidades</strong><span>Promoções e avisos</span></a>
            </div>
          </div>
          <aside class="home-trust__cta">
            <span data-icon="clock"></span>
            <strong>Atendimento Kōura</strong>
            <p>Seg a sex, 8:30 às 18h · Sáb, 9h às 13h · +55 11 99542-5863</p>
            <a class="btn btn--whatsapp js-wa" href="#" target="_blank" rel="noopener" data-wa-message="Olá! Quero confirmar o horário de atendimento e tirar uma dúvida sobre os serviços."><span data-icon="whatsapp"></span> Falar no WhatsApp</a>
          </aside>
        </div>
      </div>
    </section>
  </main>'''

COMO_FUNCIONA = r'''<main id="inicio" tabindex="-1">
    <section class="page-hero">
      <div class="container">
        <nav class="breadcrumb" aria-label="Você está aqui">
          <a href="/">Início</a><span aria-hidden="true">/</span><span aria-current="page">Como funciona</span>
        </nav>
        <span class="eyebrow"><span data-icon="info"></span> Simples assim</span>
        <h1>Como funciona o atendimento</h1>
        <p class="page-hero__desc">Em três passos você resolve o que precisa, sem filas e sem complicação. O atendimento é humano e exclusivo pelo WhatsApp, das 09:00 às 13:00.</p>
      </div>
    </section>

    <section class="section section--soft">
      <div class="container">
        <div class="steps" data-reveal>
          <article class="step">
            <span class="step__num">01</span>
            <h3>Escolha o serviço</h3>
            <p>Navegue pelo catálogo, consulte o preço e adicione ao carrinho os itens que precisa.</p>
            <span class="step__arrow"><span data-icon="arrow"></span></span>
          </article>
          <article class="step">
            <span class="step__num">02</span>
            <h3>Envie os documentos</h3>
            <p>Finalize pelo WhatsApp e envie fotos ou PDFs dos documentos solicitados em cada serviço.</p>
            <span class="step__arrow"><span data-icon="arrow"></span></span>
          </article>
          <article class="step">
            <span class="step__num">03</span>
            <h3>Receba e acompanhe</h3>
            <p>Confirmamos o prazo e o valor, executamos o serviço e avisamos quando estiver pronto.</p>
          </article>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="section-head" data-reveal>
          <div class="section-head__text">
            <span class="eyebrow"><span data-icon="shieldcheck"></span> Sem surpresas</span>
            <h2>O que você precisa saber</h2>
            <p>Transparência antes de qualquer cobrança.</p>
          </div>
        </div>
        <div class="page-cards">
          <article class="page-card"><span data-icon="doc"></span><h3>Documentos</h3><p>Cada serviço lista o que é necessário. Você envia fotos ou PDFs pelo WhatsApp.</p></article>
          <article class="page-card"><span data-icon="receipt"></span><h3>Preço e pagamento</h3><p>O valor é confirmado antes do serviço. Pix, dinheiro e cartão são combinados no atendimento.</p></article>
          <article class="page-card"><span data-icon="clock"></span><h3>Prazo</h3><p>Serviços simples costumam sair no mesmo dia; órgãos públicos seguem o prazo do órgão.</p></article>
        </div>
      </div>
    </section>

    <section class="section section--soft" id="faq">
      <div class="container">
        <div class="section-head section-head--center" data-reveal>
          <span class="eyebrow"><span data-icon="info"></span> Dúvidas frequentes</span>
          <h2>Perguntas e respostas</h2>
        </div>
        <div class="faq" data-reveal>
          <details><summary>Como contrato um serviço?</summary><p>Escolha o serviço no catálogo, adicione ao carrinho e finalize pelo WhatsApp. Confirmamos valor, prazo e documentos antes de começar.</p></details>
          <details><summary>Preciso enviar documentos?</summary><p>Na maioria dos serviços, sim. Cada item do catálogo lista o que é necessário. Você pode enviar fotos ou PDFs pelo WhatsApp.</p></details>
          <details><summary>Os preços do site são finais?</summary><p>Os valores exibidos são de referência. Itens marcados como “Consultar” dependem do volume, tamanho ou modelo e são orçados antes de qualquer cobrança.</p></details>
          <details><summary>Quais são as formas de pagamento?</summary><p>Pix, dinheiro e cartão, combinados no atendimento. Taxas oficiais são informadas separadamente quando aplicável.</p></details>
          <details><summary>O carrinho faz o pagamento online?</summary><p>Não. O carrinho monta o resumo e abre o WhatsApp com os itens e o total estimado. O pagamento é confirmado diretamente com a equipe.</p></details>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="home-trust" data-reveal>
          <div class="home-trust__copy">
            <span class="eyebrow"><span data-icon="spark"></span> Pronto para começar?</span>
            <h2>Escolha o serviço e fale com a gente</h2>
            <p>Atendimento das 09:00 às 13:00 pelo WhatsApp +55 11 99542-5863.</p>
          </div>
          <aside class="home-trust__cta">
            <span data-icon="whatsapp"></span>
            <strong>Atendimento humano</strong>
            <p>Sem robôs e sem filas</p>
            <a class="btn btn--whatsapp js-wa" href="#" target="_blank" rel="noopener"><span data-icon="whatsapp"></span> Falar no WhatsApp</a>
          </aside>
        </div>
      </div>
    </section>
  </main>'''

SOBRE = r'''<main id="inicio" tabindex="-1">
    <section class="page-hero">
      <div class="container">
        <nav class="breadcrumb" aria-label="Você está aqui">
          <a href="/">Início</a><span aria-hidden="true">/</span><span aria-current="page">Sobre</span>
        </nav>
        <span class="eyebrow"><span data-icon="spark"></span> Sobre a Kōura Impressões</span>
        <h1>Gente que resolve, tecnologia que agiliza</h1>
        <p class="page-hero__desc">Uma central de serviços administrativos, documentos, impressão e soluções digitais. Atendimento humano, preço transparente e acompanhamento próximo em cada etapa.</p>
      </div>
    </section>

    <section class="section">
      <div class="container about">
        <div class="about__media" data-reveal>
          <div class="about__img">
            <picture>
              <source srcset="assets/img/about-team.webp" type="image/webp" />
              <img src="assets/img/about-team.jpg" alt="Equipe da Kōura Impressões atendendo clientes" width="1500" height="949" loading="lazy" />
            </picture>
          </div>
          <div class="about__badge">
            <span data-icon="shieldcheck"></span>
            <span><strong>100%</strong><small>atendimento humano, do início ao fim</small></span>
          </div>
        </div>
        <div data-reveal>
          <span class="eyebrow"><span data-icon="layers"></span> Nosso jeito de trabalhar</span>
          <h2>Uma central completa para o seu dia a dia</h2>
          <p style="color:var(--muted)">A Kōura Impressões reúne documentos, serviços digitais, impressão e presentes em um só lugar. Nosso trabalho começa com uma conversa: entendemos o que você precisa, explicamos o caminho e acompanhamos cada etapa pelo WhatsApp — com preço combinado antes e sem surpresas.</p>
          <ul class="about__list">
            <li><span data-icon="check"></span> Orientação completa sobre documentos e prazos</li>
            <li><span data-icon="check"></span> Preço combinado antes de qualquer serviço</li>
            <li><span data-icon="check"></span> Acompanhamento pelo WhatsApp em todas as etapas</li>
            <li><span data-icon="check"></span> Envio de arquivos e retirada de impressões combinados pelo WhatsApp</li>
          </ul>
          <div class="stats" id="stats"></div>
        </div>
      </div>
    </section>

    <section class="section section--soft">
      <div class="container">
        <div class="section-head section-head--center" data-reveal>
          <span class="eyebrow"><span data-icon="shieldcheck"></span> Nossos compromissos</span>
          <h2>Confiança em cada atendimento</h2>
        </div>
        <div class="page-cards">
          <article class="page-card"><span data-icon="shieldcheck"></span><h3>Transparência</h3><p>Preço e prazo confirmados antes de começar, sem cobranças surpresa.</p></article>
          <article class="page-card"><span data-icon="user"></span><h3>Atendimento humano</h3><p>Você fala com pessoas de verdade, das 09:00 às 13:00.</p></article>
          <article class="page-card"><span data-icon="doc"></span><h3>Cuidado com documentos</h3><p>Envio seguro pelo WhatsApp e orientação em cada etapa.</p></article>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="home-trust" data-reveal>
          <div class="home-trust__copy">
            <span class="eyebrow"><span data-icon="spark"></span> Vamos conversar?</span>
            <h2>Conheça os serviços da Kōura</h2>
            <p>Veja o catálogo completo ou fale com a equipe para receber orientação.</p>
            <div class="home-trust__links">
              <a href="/servicos"><strong>Serviços</strong><span>Catálogo completo</span></a>
              <a href="/novidades"><strong>Novidades</strong><span>Promoções e avisos</span></a>
              <a href="/contato"><strong>Contato</strong><span>Falar com a equipe</span></a>
            </div>
          </div>
          <aside class="home-trust__cta">
            <span data-icon="whatsapp"></span>
            <strong>WhatsApp</strong>
            <p>09:00 às 13:00 · +55 11 99542-5863</p>
            <a class="btn btn--whatsapp js-wa" href="#" target="_blank" rel="noopener"><span data-icon="whatsapp"></span> Falar no WhatsApp</a>
          </aside>
        </div>
      </div>
    </section>
  </main>'''

CONTATO = r'''<main id="inicio" tabindex="-1">
    <section class="page-hero">
      <div class="container">
        <nav class="breadcrumb" aria-label="Você está aqui">
          <a href="/">Início</a><span aria-hidden="true">/</span><span aria-current="page">Contato</span>
        </nav>
        <span class="eyebrow"><span data-icon="whatsapp"></span> Contato</span>
        <h1>Fale com a Kōura</h1>
        <p class="page-hero__desc">Tire dúvidas, peça um orçamento ou envie seus documentos. Atendimento humano pelo WhatsApp, das 09:00 às 13:00.</p>
        <div class="page-hero__actions">
          <a class="btn btn--whatsapp js-wa" href="#" target="_blank" rel="noopener"><span data-icon="whatsapp"></span> Falar no WhatsApp</a>
          <a class="btn btn--ghost-light" href="/servicos">Ver serviços <span data-icon="arrow"></span></a>
        </div>
      </div>
    </section>

    <section class="section" id="contato">
      <div class="container contact">
        <div data-reveal>
          <span class="eyebrow"><span data-icon="mail"></span> Atendimento</span>
          <h2>Como podemos ajudar?</h2>
          <p style="color:var(--muted)">Respondemos em horário comercial. Para agilizar, informe o serviço e envie os documentos pelo WhatsApp.</p>
          <div class="contact__info">
            <div class="contact__item">
              <span data-icon="whatsapp"></span>
              <div><strong>WhatsApp</strong><a class="js-wa" href="#" target="_blank" rel="noopener" data-bind="phone">(11) 99542-5863</a></div>
            </div>
            <div class="contact__item">
              <span data-icon="instagram"></span>
              <div><strong>Instagram</strong><a href="https://www.instagram.com/kouraimpressoes" target="_blank" rel="noopener" data-bind="instagramLink">@kouraimpressoes</a></div>
            </div>
            <div class="contact__item">
              <span data-icon="info"></span>
              <div><strong>Atendimento</strong><span data-bind="address">Atendimento exclusivo via WhatsApp</span></div>
            </div>
            <div class="contact__item">
              <span data-icon="clock"></span>
              <div><strong>Horário</strong><span data-bind="hours">09:00 às 13:00 · atendimento exclusivo via WhatsApp</span></div>
            </div>
          </div>
        </div>

        <form class="form" id="contactForm" data-reveal aria-describedby="contactNote">
          <div class="form__row">
            <div class="field">
              <label for="contactName">Seu nome</label>
              <input id="contactName" name="name" type="text" required placeholder="Como podemos chamar você?" />
            </div>
            <div class="field">
              <label for="contactPhone">Telefone</label>
              <input id="contactPhone" name="phone" type="tel" placeholder="(00) 00000-0000" />
            </div>
          </div>
          <div class="field">
            <label for="contactService">Serviço de interesse</label>
            <select id="contactService" name="service"><option value="">Selecione (opcional)</option></select>
          </div>
          <div class="field">
            <label for="contactMessage">Mensagem</label>
            <textarea id="contactMessage" name="message" placeholder="Conte o que você precisa, dúvidas ou detalhes do serviço."></textarea>
          </div>
          <button class="btn btn--primary btn--block" type="submit"><span data-icon="whatsapp"></span> Enviar pelo WhatsApp</button>
          <p class="form__note" id="contactNote">Ao enviar, abrimos o WhatsApp com sua mensagem já preenchida. Nenhum dado é armazenado neste site.</p>
        </form>
      </div>
    </section>

    <section class="section section--soft">
      <div class="container">
        <div class="section-head section-head--center" data-reveal>
          <span class="eyebrow"><span data-icon="clock"></span> Antes de enviar</span>
          <h2>O que ajuda no atendimento</h2>
        </div>
        <div class="page-cards">
          <article class="page-card"><span data-icon="doc"></span><h3>Documentos</h3><p>Fotos ou PDFs legíveis dos documentos solicitados no serviço.</p></article>
          <article class="page-card"><span data-icon="receipt"></span><h3>Detalhes do pedido</h3><p>Quantidade, prazo desejado e se precisa de entrega digital ou impressão.</p></article>
          <article class="page-card"><span data-icon="shieldcheck"></span><h3>Privacidade</h3><p>Os dados do formulário não são armazenados: a mensagem abre direto no WhatsApp.</p></article>
        </div>
      </div>
    </section>
  </main>'''

CALCULADORA = r'''<main id="inicio" tabindex="-1">
    <section class="page-hero">
      <div class="container">
        <nav class="breadcrumb" aria-label="Você está aqui">
          <a href="/">Início</a><span aria-hidden="true">/</span><span aria-current="page">Calculadora</span>
        </nav>
        <span class="eyebrow"><span data-icon="calculator"></span> Orçamento de impressão</span>
        <h1>Calculadora de impressão</h1>
        <p class="page-hero__desc">Escolha o papel, a cor, o número de páginas e o acabamento. A estimativa aparece na hora; o valor final é confirmado pelo WhatsApp após conferirmos o arquivo.</p>
        <div class="page-hero__actions">
          <a class="btn btn--ghost-light" href="/servicos">Ver catálogo <span data-icon="arrow"></span></a>
          <a class="btn btn--ghost-light js-wa" href="#" target="_blank" rel="noopener"><span data-icon="whatsapp"></span> Falar no WhatsApp</a>
        </div>
      </div>
    </section>

    <section class="section section--soft">
      <div class="container">
        <div class="calc-grid">
          <form class="account-card calc-card" id="printCalc" aria-label="Dados para calcular a impressão">
            <div class="calc-card__head">
              <span class="eyebrow"><span data-icon="printer"></span> Seu material</span>
              <h2>Monte a estimativa</h2>
              <p class="account-muted">Os valores são uma referência. Arquivos com muitas imagens, cores especiais ou sangria podem exigir ajuste.</p>
            </div>
            <div class="calc-fields">
              <label class="field">
                <span>Papel</span>
                <select name="paper">
                  <option value="a4-75">A4 sulfite 75g</option>
                  <option value="a4-90">A4 sulfite 90g</option>
                  <option value="a4-couche">A4 couché 170g</option>
                  <option value="a3-75">A3 sulfite 75g</option>
                  <option value="a3-couche">A3 couché 170g</option>
                </select>
              </label>
              <label class="field">
                <span>Cor</span>
                <select name="color">
                  <option value="bw">Preto e branco</option>
                  <option value="color">Colorido</option>
                </select>
              </label>
              <label class="field">
                <span>Impressão</span>
                <select name="sides">
                  <option value="single">Somente frente</option>
                  <option value="double">Frente e verso</option>
                </select>
              </label>
              <label class="field">
                <span>Acabamento</span>
                <select name="finish">
                  <option value="none">Sem acabamento</option>
                  <option value="grampo">Grampo</option>
                  <option value="espiral">Espiral</option>
                  <option value="capa">Capa + espiral</option>
                  <option value="plastificar">Plastificação</option>
                </select>
              </label>
              <label class="field">
                <span>Páginas do arquivo</span>
                <input type="number" name="pages" min="1" max="999" step="1" value="1" inputmode="numeric" />
              </label>
              <label class="field">
                <span>Cópias</span>
                <input type="number" name="copies" min="1" max="999" step="1" value="1" inputmode="numeric" />
              </label>
            </div>
            <div class="account-form__actions">
              <button type="button" class="btn btn--primary" id="printOrderStart">Gerar pedido</button>
              <a class="btn btn--whatsapp" id="printWhatsApp" href="#" target="_blank" rel="noopener"><span data-icon="whatsapp"></span> Confirmar no WhatsApp</a>
              <button type="button" class="btn btn--ghost btn--sm" id="printReset">Limpar</button>
            </div>
            <p class="account-muted calc-disclaimer">Atendimento exclusivo pelo WhatsApp · 09:00 às 13:00 · +55 11 99542-5863.</p>
          </form>

          <aside class="calc-result" aria-live="polite">
            <div id="printResult">
              <p class="calc-result__label">Estimativa</p>
              <p class="calc-result__total">R$ 0,00</p>
              <p class="calc-result__unit">Preencha os dados ao lado.</p>
            </div>
            <div id="printOrderBox" class="calc-order" hidden>
              <h3>Gerar pedido</h3>
              <p class="calc-order__hint">O valor é calculado novamente no servidor. Você recebe um protocolo KOU-... e pode acompanhar em Minha conta.</p>
              <form id="printOrderForm" class="calc-order__form">
                <label class="field"><span>Nome</span><input type="text" name="name" autocomplete="name" required maxlength="120" /></label>
                <label class="field"><span>WhatsApp (com DDD)</span><input type="tel" name="whatsapp" autocomplete="tel" inputmode="tel" required maxlength="20" /></label>
                <label class="field"><span>E-mail (opcional)</span><input type="email" name="email" autocomplete="email" maxlength="160" /></label>
                <button type="submit" class="btn btn--primary">Confirmar pedido</button>
                <p class="calc-order__status" id="printOrderStatus" role="status" aria-live="polite"></p>
              </form>
            </div>
          </aside>
        </div>

        <div class="calc-notes">
          <article class="page-card"><span data-icon="doc"></span><h3>Envie o arquivo</h3><p>PDF é o formato mais seguro. Também aceitamos Word, JPG e PNG legíveis.</p></article>
          <article class="page-card"><span data-icon="shieldcheck"></span><h3>Conferência antes</h3><p>Checamos páginas, orientação, margens e se a impressão é frente e verso.</p></article>
          <article class="page-card"><span data-icon="clock"></span><h3>Prazo combinado</h3><p>Materiais grandes ou com acabamento especial têm prazo confirmado no atendimento.</p></article>
        </div>
      </div>
    </section>
  </main>'''

LIVRARIA = r'''<main id="inicio" tabindex="-1">
    <section class="page-hero page-hero--compact" id="libraryHero">
      <div class="container">
        <nav class="breadcrumb" aria-label="Você está aqui">
          <a href="/">Início</a><span aria-hidden="true">/</span><span aria-current="page">Livraria</span>
        </nav>
        <span class="eyebrow"><span data-icon="book"></span> Livraria Kōura</span>
        <h1>Livros físicos selecionados</h1>
        <p class="page-hero__desc">Psicologia, espiritualidade, desenvolvimento pessoal, finanças e filosofia. Consulte a condição de cada exemplar e fale com a equipe pelo WhatsApp.</p>
        <div class="page-hero__actions">
          <a class="btn btn--ghost-light js-wa" href="#" target="_blank" rel="noopener"><span data-icon="whatsapp"></span> Falar no WhatsApp</a>
          <a class="btn btn--ghost-light" href="/servicos">Ver serviços <span data-icon="arrow"></span></a>
        </div>
      </div>
    </section>

    <section class="section" id="libraryClosed">
      <div class="container">
        <div class="account-card library-closed">
          <span data-icon="book"></span>
          <h2>Livraria em preparação</h2>
          <p>Estamos finalizando as capas e o estoque dos livros físicos. Em breve a livraria estará disponível.</p>
          <a class="btn btn--whatsapp js-wa" href="#" target="_blank" rel="noopener"><span data-icon="whatsapp"></span> Falar no WhatsApp</a>
        </div>
      </div>
    </section>

    <section class="section" id="livraria" hidden>
      <div class="container">
        <div class="book-toolbar" data-reveal>
          <label class="search">
            <span class="sr-only">Buscar livro</span>
            <span data-icon="search"></span>
            <input type="search" id="bookSearch" placeholder="Buscar por título, autor ou categoria…" autocomplete="off" />
          </label>
          <div class="sort">
            <label for="bookSort">Ordenar</label>
            <select id="bookSort">
              <option value="featured">Destaques</option>
              <option value="name">Título (A–Z)</option>
              <option value="author">Autor (A–Z)</option>
              <option value="price-asc">Menor preço</option>
              <option value="price-desc">Maior preço</option>
            </select>
          </div>
        </div>

        <div class="book-chips" id="bookCategories" role="group" aria-label="Categorias da livraria"></div>
        <div class="book-count-row">
          <p class="book-count" id="bookCount" aria-live="polite"></p>
          <span class="book-note"><span data-icon="info"></span> Exemplares físicos · condição e disponibilidade confirmadas no atendimento</span>
        </div>
        <div class="book-grid" id="bookGrid" aria-live="polite"></div>
        <div class="book-more-wrap">
          <button type="button" class="btn btn--ghost" id="bookMore" hidden>Carregar mais livros</button>
        </div>
        <p class="book-empty" id="bookEmpty" hidden>Nenhum livro encontrado. Tente outro título, autor ou categoria.</p>
      </div>
    </section>

    <section class="section section--soft" id="libraryHow">
      <div class="container">
        <div class="section-head section-head--center" data-reveal>
          <span class="eyebrow"><span data-icon="book"></span> Como comprar</span>
          <h2>Reserve seu exemplar pelo WhatsApp</h2>
          <p>Você confere a condição, combina o valor e a entrega com a equipe. A venda é do livro físico.</p>
        </div>
        <div class="steps" data-reveal>
          <article class="step">
            <span class="step__num">01</span>
            <h3>Escolha o livro</h3>
            <p>Filtre por categoria ou busque pelo título e pelo autor.</p>
          </article>
          <article class="step">
            <span class="step__num">02</span>
            <h3>Confirme a condição</h3>
            <p>Cada exemplar tem uma condição e disponibilidade própria.</p>
          </article>
          <article class="step">
            <span class="step__num">03</span>
            <h3>Combine a entrega</h3>
            <p>Finalize pelo WhatsApp ou adicione ao carrinho quando houver preço fechado.</p>
          </article>
        </div>
      </div>
    </section>
  </main>'''


PAGES = [
    ("categorias.html", "/categorias", "Categorias | Kōura Impressões", "Categorias de serviços da Kōura Impressões: Gov.br, documentos, empresa, impressão, digital e acessórios.", "og-categorias.jpg", CATEGORIAS),
    ("servicos.html", "/servicos", "Serviços e produtos | Kōura Impressões", "Conheça os serviços e produtos próprios da Kōura Impressões: documentação, impressão, soluções digitais, acessórios e atendimento direto.", "og-servicos.jpg", SERVICOS),
    ("como-funciona.html", "/como-funciona", "Como funciona | Kōura Impressões", "Veja como funciona o atendimento da Kōura Impressões em 3 passos, documentos, prazos e pagamento.", "og-como-funciona.jpg", COMO_FUNCIONA),
    ("sobre.html", "/sobre", "Sobre | Kōura Impressões", "Conheça a Kōura Impressões: serviços administrativos, documentos, impressão e atendimento humano pelo WhatsApp.", "og-sobre.jpg", SOBRE),
    ("contato.html", "/contato", "Contato | Kōura Impressões", "Fale com a Kōura Impressões pelo WhatsApp +55 11 99542-5863. Atendimento humano das 09:00 às 13:00.", "og-contato.jpg", CONTATO),
    ("calculadora.html", "/calculadora", "Calculadora de impressão | Kōura Impressões", "Calcule uma estimativa de impressão por papel, cor, páginas, cópias e acabamento. Confirme o valor final pelo WhatsApp.", "og-calculadora.jpg", CALCULADORA),
    ("livraria-page.html", "/livraria", "Livraria | Kōura Impressões", "Livros físicos de psicologia, espiritualidade, desenvolvimento pessoal, finanças e filosofia. Consulte condição e disponibilidade pelo WhatsApp.", "og-livraria.jpg", LIVRARIA),
]


def build_page(src: str, filename: str, route: str, title: str, description: str, og_image: str, main_html: str) -> str:
    start = src.index('<main id="inicio"')
    end = src.index("</main>", start) + len("</main>")
    before, after = src[:start], src[end:]

    before = re.sub(r"<title>.*?</title>", f"<title>{esc(title)}</title>", before, count=1, flags=re.S)
    before = re.sub(
        r'<meta name="description" content="[^"]*"',
        f'<meta name="description" content="{esc(description)}"',
        before,
        count=1,
    )
    before = re.sub(
        r'(<link rel="canonical" href=")[^"]*(")',
        rf'\1{SITE}{route}\2',
        before,
        count=1,
    )
    before = re.sub(r'(<meta property="og:title" content=")[^"]*(")', rf'\1{esc(title)}\2', before, count=1)
    before = re.sub(r'(<meta property="og:description" content=")[^"]*(")', rf'\1{esc(description)}\2', before, count=1)
    before = re.sub(r'(<meta property="og:url" content=")[^"]*(")', rf'\1{SITE}{route}\2', before, count=1)
    before = re.sub(r'(<meta name="twitter:title" content=")[^"]*(")', rf'\1{esc(title)}\2', before, count=1)
    before = re.sub(r'(<meta name="twitter:description" content=")[^"]*(")', rf'\1{esc(description)}\2', before, count=1)
    og_url = f"{SITE}/assets/img/og/{og_image}?v={OG_VERSION}"
    before = re.sub(r'(<meta property="og:image" content=")[^"]*(")', rf'\1{og_url}\2', before, count=1)
    before = re.sub(r'(<meta name="twitter:image" content=")[^"]*(")', rf'\1{og_url}\2', before, count=1)
    before = re.sub(r'(<meta property="og:image:alt" content=")[^"]*(")', rf'\1{esc(title)}\2', before, count=1)
    before = re.sub(r'(<meta name="twitter:image:alt" content=")[^"]*(")', rf'\1{esc(title)}\2', before, count=1)

    if filename == "servicos.html":
        before = before.replace(
            '<link rel="preload" href="assets/img/hero-woman.webp" as="image" fetchpriority="high" />',
            '<link rel="preload" href="assets/img/banners/koura-page-services.webp" as="image" fetchpriority="high" />',
        )
        before = re.sub(
            r'(href="assets/css/styles\.css\?v=)[^"]*(")',
            r'\g<1>20261222g\2',
            before,
            count=1,
        )

    # Breadcrumb estruturado por página (id e itens próprios).
    page_url = f"{SITE}{route}"
    after = re.sub(
        r'"@id": "https://kouradigital\.com/#breadcrumb"',
        f'"@id": "{page_url}#breadcrumb"',
        after,
        count=1,
    )
    label = title.split("|")[0].strip()
    breadcrumb = (
        '"itemListElement": [\n'
        f'          {{ "@type": "ListItem", "position": 1, "name": "Início", "item": "{SITE}/" }},\n'
        f'          {{ "@type": "ListItem", "position": 2, "name": "{esc(label)}", "item": "{page_url}" }}\n'
        '        ]'
    )
    after = re.sub(r'"itemListElement":\s*\[[^\]]*\]', breadcrumb, after, count=1)

    # Remove o aria-current da home e marca a rota atual.
    before = before.replace(' aria-current="page"', "")
    marker = f'<a href="{route}"'
    if marker in before:
        before = before.replace(marker, f'<a href="{route}" aria-current="page"', 1)

    before = before.replace("<body>", f'<body class="page-{filename[:-5]}">', 1)
    if filename == "livraria-page.html":
        before = before.replace(
            '<meta name="robots" content="index, follow, max-image-preview:large"',
            '<meta name="robots" content="noindex, follow"',
        )
        after = after.replace("</body>", f'  <script src="assets/js/livraria.js?v={ASSET_VERSION}" defer></script>\n</body>')
    return before + main_html + after


def main() -> None:
    src = INDEX.read_text(encoding="utf-8")
    for filename, route, title, description, og_image, main_html in PAGES:
        page_src = (ROOT / filename).read_text(encoding="utf-8") if filename == "servicos.html" else src
        out = ROOT / filename
        out.write_text(build_page(page_src, filename, route, title, description, og_image, main_html), encoding="utf-8")
        print(f"gerado {filename}")


if __name__ == "__main__":
    main()
