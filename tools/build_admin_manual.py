#!/usr/bin/env python3
"""Gera o manual PDF do painel administrativo da Kōura."""
from pathlib import Path

from PIL import Image as PILImage
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    Image, KeepTogether, ListFlowable, ListItem, PageBreak, Paragraph,
    SimpleDocTemplate, Spacer, Table, TableStyle,
)

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
IMG = DOCS / "manual-img"
OUT = DOCS / "manual-admin-koura.pdf"

GREEN = colors.HexColor("#0B3B2E")
GOLD = colors.HexColor("#B08D57")
CREAM = colors.HexColor("#F7F5EF")
MUTED = colors.HexColor("#516B67")

pdfmetrics.registerFont(TTFont("Koura", "/System/Library/Fonts/Supplemental/Arial.ttf"))
pdfmetrics.registerFont(TTFont("Koura-Bold", "/System/Library/Fonts/Supplemental/Arial Bold.ttf"))

styles = getSampleStyleSheet()
body = ParagraphStyle("body", parent=styles["BodyText"], fontName="Koura", fontSize=10.5, leading=15, textColor=colors.HexColor("#1D3A35"), spaceAfter=6)
small = ParagraphStyle("small", parent=body, fontSize=9, leading=13, textColor=MUTED)
h1 = ParagraphStyle("h1", parent=styles["Heading1"], fontName="Koura-Bold", fontSize=20, leading=24, textColor=GREEN, spaceAfter=8)
h2 = ParagraphStyle("h2", parent=styles["Heading2"], fontName="Koura-Bold", fontSize=13, leading=17, textColor=GREEN, spaceBefore=10, spaceAfter=6)
cover_title = ParagraphStyle("cover_title", parent=h1, fontSize=27, leading=32, alignment=TA_CENTER, spaceBefore=18)
cover_sub = ParagraphStyle("cover_sub", parent=body, fontSize=12, leading=17, alignment=TA_CENTER, textColor=MUTED)
caption = ParagraphStyle("caption", parent=small, alignment=TA_CENTER, spaceBefore=4)


def footer(canvas, doc):
    canvas.saveState()
    canvas.setFont("Koura", 8)
    canvas.setFillColor(MUTED)
    canvas.drawString(18 * mm, 10 * mm, "Kōura Impressões · Manual do painel administrativo")
    canvas.drawRightString(A4[0] - 18 * mm, 10 * mm, f"Página {doc.page}")
    canvas.restoreState()


def bullets(items):
    return ListFlowable(
        [ListItem(Paragraph(item, body), leftIndent=12) for item in items],
        bulletType="bullet", start="•", leftIndent=14, bulletFontSize=9, spaceAfter=6,
    )


def numbered(items):
    return ListFlowable(
        [ListItem(Paragraph(item, body), leftIndent=12) for item in items],
        bulletType="1", leftIndent=16, bulletFontSize=10, spaceAfter=6,
    )


CAPTIONS = {
    "01-visao-geral.png": "Visão Geral do painel",
    "02-pedidos.png": "Pedidos & CRM",
    "03-pedido-manual.png": "Novo pedido manual com a calculadora",
    "04-clientes.png": "Clientes e cadastros",
    "05-catalogo.png": "Produtos e serviços",
    "06-financeiro.png": "Gastos e lucro",
    "07-documentos.png": "Prévia A4 com controles de zoom",
    "08-precos.png": "Calculadora & Preços",
    "09-pagamentos.png": "Pagamentos online com Mercado Pago",
}

def picture(name, max_h=125 * mm):
    path = IMG / name
    with PILImage.open(path) as im:
        w, h = im.size
    width = 170 * mm
    height = width * h / w
    if height > max_h:
        height = max_h
        width = height * w / h
    return KeepTogether([Image(str(path), width=width, height=height), Paragraph(CAPTIONS.get(name, name), caption)])


def section(title, intro, items=None, image=None, numbered_items=False):
    flow = [Paragraph(title, h2)]
    if intro:
        flow.append(Paragraph(intro, body))
    if items:
        flow.append(numbered(items) if numbered_items else bullets(items))
    if image:
        flow.append(Spacer(1, 5 * mm))
        flow.append(picture(image))
    return flow


def main():
    doc = SimpleDocTemplate(
        str(OUT), pagesize=A4,
        leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=18 * mm,
        title="Manual do painel administrativo — Kōura Impressões",
        author="Kōura Impressões",
    )
    story = []

    story.append(Spacer(1, 10 * mm))
    logo = ROOT / "assets/img/koura-logo-oficial.png"
    story.append(Image(str(logo), width=95 * mm, height=95 * mm * 643 / 1121))
    story.append(Paragraph("Manual do painel administrativo", cover_title))
    story.append(Paragraph("Pedidos, clientes, catálogo, financeiro, pagamentos online e documentos A4", cover_sub))
    story.append(Spacer(1, 8 * mm))
    story.append(Paragraph("Versão de 08/12/2026 · kouradigital.com/admin", cover_sub))
    story.append(Spacer(1, 12 * mm))
    box = Table([[Paragraph(
        "<b>Atendimento oficial</b><br/>WhatsApp +55 11 99542-5863<br/>09:00 às 13:00 · exclusivo via WhatsApp<br/><br/>"
        "<b>Acesso</b><br/>E-mail do administrador + senha definida em <font name='Koura'><i>ADMIN_PASSWORD</i></font> na Vercel. Sessão de 12 horas.",
        body)]], colWidths=[150 * mm])
    box.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), CREAM),
        ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#DCE7E3")),
        ("LEFTPADDING", (0, 0), (-1, -1), 12), ("RIGHTPADDING", (0, 0), (-1, -1), 12),
        ("TOPPADDING", (0, 0), (-1, -1), 12), ("BOTTOMPADDING", (0, 0), (-1, -1), 12),
    ]))
    story.append(box)
    story.append(PageBreak())

    story += section(
        "1. Visão geral",
        "Ao entrar, o painel mostra os principais indicadores: clientes, receita paga, valores a receber, pedidos ativos e arquivados. Use o menu para navegar; no computador ele pode ser recolhido, no celular abre e fecha no botão Menu.",
        image="01-visao-geral.png",
    )
    story.append(PageBreak())

    story += section(
        "2. Pedidos & CRM",
        "É a tela principal da operação. Acompanhe o funil, pagamentos, arquivamento e entregas.",
        [
            "Use os filtros <b>Todos ativos</b>, <b>Pagos</b>, <b>Não pagos</b> e <b>Arquivados</b>.",
            "No card do pedido, altere o status do funil e a situação de pagamento.",
            "Preencha Serviço, Repasse/taxa e Sinal pago e clique em <b>Salvar valores</b>.",
            "A nota interna é restrita ao admin; o cliente não vê.",
            "Use os botões de WhatsApp para pedir documentos, cobrar ou avisar conclusão.",
            "No carrinho, o cliente escolhe <b>Pagar online</b> ou <b>Pagar direto na loja</b>. Na loja, o pedido fica como <b>Não pago</b> e ainda pode ser pago online depois pelo <b>/conta</b>.",
            "Itens com preço vazio entram como <b>orçamento</b>. Confirme o valor no card, salve e o total oficial passa a valer.",
            "Arquive pedidos encerrados para limpar a fila.",
        ],
        image="02-pedidos.png",
    )
    story.append(PageBreak())

    story += section(
        "3. Novo pedido manual e calculadora",
        "Para pedidos feitos pelo WhatsApp ou balcão.",
        [
            "Clique em <b>+ Novo pedido manual</b>.",
            "Preencha nome, WhatsApp e e-mail.",
            "Na Calculadora rápida, escolha papel, cor, impressão, acabamento, páginas e cópias.",
            "Clique em <b>Usar no pedido</b>: itens, valor e observações são preenchidos.",
            "Revise qualquer campo antes de salvar.",
            "Escolha status e pagamento e clique em <b>Salvar pedido</b>. O protocolo KOU-... é gerado.",
        ],
        image="03-pedido-manual.png",
        numbered_items=True,
    )
    story.append(Paragraph(
        "Preços da calculadora: abra a aba <b>Calculadora &amp; Preços</b>, ajuste os valores e use <b>Aplicar no cálculo</b>, <b>Salvar tabela</b> ou <b>Restaurar padrão</b>. A loja pública usa a tabela salva e, sem configuração, volta ao padrão.",
        body,
    ))
    story.append(Paragraph(
        "Na loja pública, o cliente também pode preencher nome, WhatsApp e e-mail e clicar em <b>Gerar pedido</b>. O servidor recalcula o valor e cria o protocolo KOU-... diretamente, sem aceitar preço manipulado no navegador.",
        body,
    ))
    story.append(Paragraph(
        "Pix local: configure <i>pixKey</i> em assets/js/config.js. No /conta, o cliente vê <b>Pagar com Pix</b> com QR e código copia-e-cola; a confirmação é manual no admin, marcando o pedido como Pago.",
        body,
    ))
    story.append(Spacer(1, 5 * mm))
    story.append(picture("08-precos.png"))
    story.append(PageBreak())

    story += section(
        "4. Clientes / Cadastros",
        "Reúne cadastros e contatos que só compraram, com busca por nome, e-mail, WhatsApp ou protocolo.",
        [
            "Clique no cliente para abrir a ficha, o histórico e o ticket médio.",
            "Use <b>+ Novo cliente</b> (Administrador ou Atendimento) para cadastrar manualmente nome, e-mail, WhatsApp e observações. O e-mail é a chave; se o cliente ainda não tiver login, ele pode criar a senha em <b>/conta</b> com o mesmo e-mail.",
            "Use <b>Exportar clientes</b> para gerar CSV.",
            "A exclusão/anonimização atende pedidos de LGPD; use com conferência.",
        ],
        image="04-clientes.png",
    )
    story.append(PageBreak())

    story += section(
        "5. Produtos & Serviços",
        "Gerencie o catálogo da loja.",
        [
            "<b>+ Novo item</b> cria um serviço; <b>Editar</b> altera nome, descrição, preço, imagem e detalhes.",
            "Preço vazio significa “sob consulta”.",
            "<b>Destacar</b> coloca o item na home; <b>Ocultar</b> tira da loja sem apagar.",
            "<b>Arquivar</b> preserva o histórico.",
            "<b>Importar do Mercado Livre</b>: cole o link/ID MLB... e o sistema cria um <b>rascunho inativo</b> com custo, margem, preço sugerido .90, prazo, estoque e galeria de fotos. Revise e publique manualmente.",
            "O custo do fornecedor fica visível apenas no admin e é lançado em <b>Gastos &amp; Lucro</b> quando o pedido é pago; ajuste o valor para o custo real se necessário.",
            "Leitura do Mercado Livre via <b>OAuth da conta</b>: em <b>Catálogo → Mercado Livre → Conectar Mercado Livre</b>, autorize uma vez e o token é renovado automaticamente. A aplicação ML precisa estar aprovada e com a permissão <b>Publicação e sincronização (leitura)</b>.",
            "Na loja, o cliente vê galeria, escolhe quantidade (respeitando estoque), paga online (cartão/Pix) ou direto na loja. O servidor recalcula preço × quantidade.",
            "No pedido, o bloco <b>Compra de Fornecedor (Bastidores)</b> controla status do repasse, pedido no fornecedor, custo real (reflete em Gastos &amp; Lucro) e rastreio (aparece no /conta).",
        ],
        image="05-catalogo.png",
    )
    story.append(PageBreak())

    story += section(
        "6. Gastos & Lucro",
        "Compare entradas realizadas, despesas e lucro líquido do mês.",
        [
            "Escolha o período no filtro.",
            "Lance papel, toner, taxas, assinaturas, divulgação e outros gastos.",
            "Valores a receber ficam separados e não entram no lucro até o pagamento.",
            "Exporte o período ou tudo em CSV.",
        ],
        image="06-financeiro.png",
    )
    story.append(PageBreak())

    story += section(
        "7. Mercado Livre: revenda nativa (Modelo A)",
        "A Kōura opera com dois modelos separados: A) Revenda Nativa (esta seção) e B) Ofertas Parceiras/Afiliado (seção 8). Escolha por produto e nunca misture os dois no mesmo fluxo.",
        [
            "<b>Modelo A — Revenda Nativa:</b> o cliente compra 100% na Kōura (cartão/Pix online ou na loja), gera pedido <b>KOU-...</b>, o administrador compra do fornecedor nos bastidores e a margem é a venda menos o custo real registrado em <b>Gastos &amp; Lucro</b>.",
            "<b>Modelo B — Ofertas Parceiras/Afiliado:</b> o cliente é levado ao Mercado Livre por um link oficial de afiliado, paga e recebe lá. Não entra no carrinho, não gera <b>KOU-...</b> e não entra em <b>Gastos &amp; Lucro</b>; a comissão fica no Painel de Afiliados do ML.",
            "<b>Antes de conectar:</b> crie/solicite uma aplicação no DevCenter do Mercado Livre. A aprovação do OpenPlatform pode levar até 10 dias.",
            "Em <b>Permissões</b>, habilite <b>Publicação e sincronização</b> com escopo de <b>leitura</b> para importar anúncios. Use leitura e escrita somente se for enviar dados de volta ao Mercado Livre.",
            "Cadastre a redirect URI <code>https://kouradigital.com/api/mercadolivre/oauth/callback</code> na aplicação ML.",
            "Na Vercel, configure <code>MERCADOLIVRE_CLIENT_ID</code> e <code>MERCADOLIVRE_CLIENT_SECRET</code>. A aplicação do Mercado Livre é separada da aplicação do Mercado Pago.",
            "Faça o deploy e abra <b>Catálogo → Mercado Livre → Conectar Mercado Livre</b>. Autorize a conta uma vez; o token é renovado automaticamente.",
            "<b>Importar:</b> em Catálogo ou Livraria, clique em <b>Importar do Mercado Livre</b>, cole o link/ID MLB..., escolha destino, margem, estoque, prazo e retirada, e clique em <b>Importar rascunho</b>.",
            "O item nasce <b>active:false</b> e não aparece na loja. Revise título, fotos, descrição, preço, condição e estoque. Publique em <b>Editar → Status na loja → Ativo</b>.",
            "<b>Margem:</b> percentual (padrão 25%) ou valor fixo; o preço sugerido termina em <b>.90</b> e pode ser editado antes de publicar.",
            "<b>Estoque:</b> sob encomenda aceita quantidade livre; em estoque usa a quantidade do anúncio. O servidor valida o estoque e recalcula preço × quantidade no pedido.",
            "<b>Custo do fornecedor:</b> quando o pedido é pago, o custo previsto é lançado em <b>Gastos &amp; Lucro → Custo de Fornecedor</b>, vinculado ao KOU-... e ao item. Ajuste o custo real; estorno/desfazer pagamento remove o lançamento.",
            "<b>Bastidores:</b> no card do pedido, Administrador/Financeiro/Produção veem quantidade, total vendido, custo previsto, lucro estimado, link do anúncio, status do repasse, pedido no fornecedor, custo real e rastreio. Tudo na Auditoria.",
            "<b>Re-sincronizar:</b> no item importado, compare custo, preço sugerido e estoque antes de aplicar. O cliente nunca vê <code>mlUrl</code>, <code>mlItemId</code> ou <code>supplierCost</code>.",
            "<b>403 PolicyAgent:</b> use uma aplicação do Mercado Livre separada da do Mercado Pago e habilite a permissão “Publicação e sincronização” com leitura.",
        ],
        image="05-catalogo.png",
    )
    story.append(PageBreak())

    story += section(
        "8. Ofertas Parceiras / Afiliado (Modelo B)",
        "Uma vitrine separada para links oficiais de afiliado do Mercado Livre. Fica fora do carrinho e do checkout da Kōura: o cliente é levado ao site parceiro.",
        [
            "Este é o <b>Modelo B</b>. Para revenda nativa (Modelo A), use a seção 7. Nunca misture os dois no mesmo produto/fluxo.",
            "Abra <b>Admin → Indicações</b> (Administrador ou Produção/Arte). Clique em <b>+ Nova indicação</b>.",
            "Preencha título, <b>link de afiliado</b> oficial, fotos, categoria/tag, preço de referência opcional, selo e ordem. Marque <b>Ativo</b> e salve.",
            "O link é validado no servidor: apenas <b>https</b> de <code>mercadolivre.com.br</code>, <code>mercadolivre.com</code> ou <code>meli.la</code>. A URL é preservada exatamente como informada.",
            "Para preencher título e fotos automaticamente, cole um <b>MLB...</b> ou link em <b>Buscar título e fotos</b> (quando a conta ML estiver conectada). O link de afiliado não é alterado.",
            "Também é possível informar as fotos manualmente (uma URL por linha; a primeira é a principal) ou enviar uma imagem do computador.",
            "A página pública é <b>/indicacoes</b>. Cada card mostra foto principal, miniaturas clicáveis, título, categoria/tag, preço de referência e o botão <b>Comprar no Mercado Livre</b>.",
            "O botão abre em nova aba com <code>rel=\"noopener noreferrer nofollow sponsored\"</code>. O cliente vê o aviso de que a compra e a entrega são finalizadas no Mercado Livre.",
            "Cada clique na foto, título ou botão registra um evento em <code>koura:ml:affiliate_clicks</code>, com oferta, data/hora e cliente (ou “Visitante anônimo”). Há rate limit contra spam.",
            "No <b>/admin</b>, acompanhe o total de cliques por oferta e o histórico recente. A venda e a comissão são acompanhadas no <b>Painel de Afiliados do Mercado Livre</b>; o ML não envia retorno de compra externa.",
            "Não há carrinho, pedido <b>KOU-...</b> nem lançamento em <b>Gastos &amp; Lucro</b> para estas ofertas. O catálogo/livraria nativo continua 100% separado.",
            "<b>RBAC:</b> Administrador e Produção/Arte cadastram indicações; Financeiro e Atendimento não acessam esta aba. A página pública mostra apenas ofertas ativas.",
            "Alterações de cadastro ficam na <b>Auditoria</b>.",
        ],
        image="05-catalogo.png",
    )
    story.append(PageBreak())

    story += section(
        "9. Pagamentos online (Mercado Pago)",
        "A loja recebe pagamentos pela conta Mercado Pago do próprio lojista, conectada por OAuth. O dinheiro cai direto na conta recebedora; a plataforma não guarda cartão nem senha.",
        [
            "<b>Antes de conectar:</b> no painel do Mercado Pago, use a aplicação de produção, cadastre a redirect URI <code>https://kouradigital.com/api/mercadopago/oauth/callback</code> e o webhook <code>https://kouradigital.com/api/mercadopago/webhook</code>.",
            "Na Vercel, configure <code>MERCADOPAGO_CLIENT_ID</code>, <code>MERCADOPAGO_CLIENT_SECRET</code>, <code>MERCADOPAGO_REDIRECT_URI</code>, <code>MERCADOPAGO_WEBHOOK_URL</code>, <code>MERCADOPAGO_WEBHOOK_SECRET</code> e <code>MERCADOPAGO_TOKEN_ENCRYPTION_KEY</code>.",
            "Somente o <b>Administrador</b> conecta, reconecta ou desconecta a conta em <b>Pagamentos</b>.",
            "Clique em <b>Conectar minha conta Mercado Pago</b>, faça login na conta que recebe os pagamentos e autorize. O retorno é automático para o painel.",
            "O status mostra <b>Conectado (produção)</b>, o <b>user_id</b> e a validade do token. Tokens nunca aparecem na tela.",
            "Para cobrar, abra <b>Pagamentos</b>, informe o protocolo <b>KOU-...</b> e clique em <b>Gerar link</b>; ou use <b>Cobrar no Mercado Pago</b> no card do pedido.",
            "O valor é recalculado no servidor pelo saldo real do pedido. O link pode ser copiado ou enviado no WhatsApp do cliente.",
            "O cliente também pode pagar em <b>/conta</b> pelo botão <b>Pagar online</b>, quando houver saldo e a conexão estiver ativa.",
            "O checkout aceita <b>cartão de crédito/débito</b> e <b>Pix</b>. No Pix transparente, o cliente vê QR Code e código copia-e-cola no carrinho e em /conta.",
            "Se o cliente escolheu <b>Pagar direto na loja</b>, o pedido fica <b>Não pago</b>. Administrador ou Financeiro confirmam a baixa manual no card, com registro na Auditoria e em Gastos &amp; Lucro.",
            "O <b>webhook</b> confirma o pagamento e atualiza o pedido automaticamente: <b>Pago</b>, valor pago, forma, data e histórico financeiro. Eventos repetidos não duplicam.",
            "A confirmação manual continua disponível para Pix/dinheiro ou contingência do webhook.",
            "<b>Sandbox oficial:</b> no card do pedido, <b>Teste sandbox (não cobra)</b> → Gerar cobrança sandbox. Usa a conta e o cartão de teste do Mercado Pago; exige <code>MERCADOPAGO_TEST_MODE=true</code> + <code>MERCADOPAGO_TEST_ACCESS_TOKEN</code>. A rota antiga de simulação foi removida e responde <b>404</b>.",
            "<b>Sandbox oficial:</b> com <code>MERCADOPAGO_TEST_MODE=true</code> e <code>MERCADOPAGO_TEST_ACCESS_TOKEN</code> (TEST-...), o botão <b>Gerar cobrança sandbox</b> abre o checkout de teste. Use comprador e cartão de teste; o checkout público continua live.",
            "Se o token expirar ou a conta for trocada, use <b>Desconectar → Conectar</b> com a conta correta.",
        ],
        image="09-pagamentos.png",
    )
    story.append(Paragraph(
        "<b>Segurança:</b> nunca copie Access Token, Client Secret ou Public Key para o WhatsApp, e-mail ou caderno. A conexão é feita pelo botão OAuth e os tokens ficam criptografados no servidor. O Financeiro pode gerar cobranças, mas não pode conectar/desconectar a conta.",
        body,
    ))
    story.append(PageBreak())

    story += section(
        "10. Gerador de documentos A4",
        "Crie currículos, declarações, recibos, contratos, procurações, NDA, LOI, notificações, ofícios e representação.",
        [
            "Abra a aba <b>Gerador de Documentos</b>.",
            "Escolha o cliente/pedido no topo ou abra pelo botão <b>Gerar documento</b> no card do pedido.",
            "Busque o modelo por nome (currículo, contrato, NDA, recibo...).",
            "Preencha os campos e confira a prévia A4. Cada modelo tem seus próprios campos específicos.",
            "Para <b>Declaração de Imposto de Renda</b>: escolha o modelo <b>Declaração</b>, selecione o título, informe exercício/ano e período e clique em <b>Adicionar valor</b> quantas vezes precisar (origem + valor). O total declarado é calculado automaticamente e vai para o PDF. É um documento informativo e não substitui a declaração oficial da Receita Federal.",
            "Use <b>Imprimir / Salvar PDF</b>.",
            "Se abriu por um pedido, clique em <b>Anexar ao pedido</b> para publicar no /conta.",
            "Use <b>Ajustar</b>, <b>75%</b>, <b>100%</b>, <b>−</b> e <b>+</b> para o zoom apenas na tela; a folha começa ajustada à coluna e a impressão continua A4 na proporção original.",
        ],
        image="07-documentos.png",
        numbered_items=True,
    )
    story.append(Paragraph("Rascunho x publicado: “Anexar ao pedido” publica. Para deixar oculto, use o diálogo <b>Entregar</b> e desmarque Publicado.", body))
    story.append(PageBreak())

    story += section(
        "11. Equipe, auditoria e segurança",
        "O acesso deve ser individual.",
        [
            "Em <b>Equipe</b>, crie um usuário por pessoa e escolha o papel: Administrador, Financeiro, Produção/Arte ou Atendimento.",
            "Trocar senha, mudar papel ou desativar revoga a sessão imediatamente.",
            "Em <b>Auditoria</b>, veja login, alterações de pedido, catálogo, clientes, gastos e usuários; exporte CSV.",
            "Nunca compartilhe sua senha. Em computador compartilhado, clique em <b>Sair</b>.",
            "A sessão dura 12 horas. Se esquecer a senha, altere <i>ADMIN_PASSWORD</i> na Vercel e faça redeploy.",
        ],
        numbered_items=False,
    )
    story.append(PageBreak())

    story += section(
        "12. Rotina recomendada",
        "Um caminho simples para o dia a dia.",
        [
            "<b>Manhã:</b> abra Pedidos & CRM, veja pedidos novos e aguardando dados, responda no WhatsApp.",
            "<b>Produção:</b> atualize status para Em Andamento, Pronto e Concluído; anexe documentos.",
            "<b>Financeiro:</b> confira cobranças online e pagamentos, lance gastos do mês e confira o lucro.",
            "<b>Fim do dia:</b> arquive pedidos encerrados e confira a fila do dia seguinte.",
        ],
        numbered_items=True,
    )
    story.append(Spacer(1, 4 * mm))
    story.append(Paragraph("Dúvidas frequentes", h2))
    faq = [
        ("O pedido sumiu.", "Confira os filtros Ativos/Pagos/Não pagos/Arquivados e limpe a busca."),
        ("O documento não aparece no /conta.", "Verifique se está publicado e anexado ao pedido correto."),
        ("O valor da calculadora está errado.", "Ajuste a tabela de preços e clique em Salvar tabela."),
        ("O pedido tem item sob consulta.", "O valor aparece como orçamento. Confirme o valor no card do pedido, salve e o total oficial passa a valer."),
        ("O cliente vai pagar na loja.", "O pedido fica Não pago. Administrador ou Financeiro confirmam a baixa manual no card; o cliente ainda pode pagar online pelo /conta."),
        ("A cobrança online não aparece no /conta.", "Confira em Pagamentos se a conexão está ativa e se o pedido tem saldo. O botão só aparece com conexão Mercado Pago disponível."),
        ("O pagamento foi aprovado, mas o pedido não mudou.", "O webhook pode levar alguns instantes. Atualize o painel; se persistir, confira a Auditoria e fale no WhatsApp oficial."),
        ("Preciso trocar a conta que recebe.", "O Administrador deve clicar em Desconectar e depois em Conectar minha conta Mercado Pago, autorizando a nova conta."),
        ("A tela está apertada.", "Recolha o menu e use o zoom da prévia A4; no celular, use o botão Menu."),
    ]
    for q, a in faq:
        story.append(Paragraph(f"<b>{q}</b> {a}", body))

    story.append(Spacer(1, 8 * mm))
    story.append(Paragraph("Kōura Impressões · kouradigital.com · WhatsApp +55 11 99542-5863 · 09:00 às 13:00", small))

    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    print(f"{OUT.relative_to(ROOT)} · {OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
