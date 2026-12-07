# Biblioteca Kōura — livros físicos

Esta pasta organiza o **estoque de livros físicos** da loja. Os arquivos PDF usados como referência **não entram no Git** e não são entregues ao cliente.

## Estrutura

```text
biblioteca/
  estoque.csv        # fonte do estoque e dos dados de venda
  categorias.json    # categorias da livraria
  capas/             # capas ilustrativas geradas pelo script
  referencias/       # PDFs locais de referência (ignorado pelo Git)
  referencias.csv    # mapa id → arquivo local (ignorado pelo Git)
```

## Como atualizar

1. Abra `estoque.csv` e preencha por livro:
   - `preco` — preço de venda em reais (ex.: `39,90`); vazio = “Sob consulta”;
   - `custo` — custo de compra (controle interno);
   - `estoque` — quantidade física disponível;
   - `condicao` — `novo`, `usado` ou `a-confirmar`;
   - `localizacao` — prateleira, caixa ou depósito;
   - `ativo` — `sim` ou `nao`;
   - `destaque` — `sim` para aparecer na home.
2. Rode:

```bash
python3 tools/build_biblioteca.py
python3 tools/build_catalog_base.py
```

3. Confira o site em `/livraria` e o admin em **Produtos & Serviços**.

## Regras

- O PDF é **referência interna**. Não é vendido, não é entregue e não é publicado.
- A venda é do **exemplar físico**.
- Toda capa é ilustrativa e gerada pelo projeto; não usa arte de editora.
- Para vender um e-book ou entregar PDF, é necessário contrato de licença de distribuição digital por título.

## Campos do CSV

`id;titulo;autor;categoria;editora;ano;isbn;idioma;paginas;condicao;preco;custo;estoque;sku;localizacao;capa;capa_fonte;capa_url;descricao;ativo;destaque`

O mapa `referencias.csv` guarda apenas o **nome do arquivo local** para conferência de estoque. Ele é ignorado pelo Git e não é publicado no site.
