Você é um pesquisador de capas de livros para uma livraria física brasileira.

Preciso das URLs DIRETAS das capas oficiais das 49 edições listadas abaixo. Não quero página de busca, não quero link de redirecionamento, não quero imagem de blog, Pinterest, scan ou screenshot.

REGRAS OBRIGATÓRIAS

1. Encontre a capa da edição em PORTUGUÊS, do mesmo autor e do mesmo título.
2. Considere editora, ano e ISBN quando informados. Se houver várias edições, escolha a que corresponde ao ISBN/editora/ano; se não houver, use a edição brasileira mais recente.
3. Se só existir capa de edição em outro idioma, NÃO use. Marque status IDIOMA_ERRADO.
4. A URL deve apontar direto para o arquivo de imagem (jpg, jpeg, png, webp) ou para um endpoint de imagem que devolva Content-Type image/*.
5. Verifique cada URL com uma requisição HTTP. Só marque OK se retornar HTTP 200, Content-Type de imagem e uma capa real.
6. Se não conseguir verificar, marque DUVIDOSO e deixe capa_url vazia.
7. É proibido inventar URL. Se não encontrar, marque NAO_ENCONTRADO.
8. A capa deve ser a frente do livro, sem marca d'água, sem fundo de mesa, sem screenshot, sem imagem cortada. Largura mínima de 300 px.
9. Prefira fonte oficial: site da editora, distribuidor, Open Library, Google Books, Skoob, Travessa ou Amazon (imagem do produto). Evite blogs, sites de download e páginas de terceiros sem licença.
10. Não altere os IDs. Uma linha por ID, exatamente 49 linhas.
11. Na dúvida entre uma capa errada e nenhuma capa, escolha nenhuma capa.

FORMATO DE SAÍDA

Responda apenas com um bloco de código CSV, separador ponto e vírgula, com o cabeçalho:

id;titulo;autor;capa_url;fonte;edicao;status;observacao

Status permitidos: OK, NAO_ENCONTRADO, DUVIDOSO, IDIOMA_ERRADO.

Exemplo de linha:
livro-exemplo;Título do Livro;Autor do Livro;https://exemplo.com/capa.jpg;Site da editora;Editora X, 2020, ISBN 978-...;OK;capa frontal verificada

LISTA DE LIVROS (id | título | autor | ISBN | editora | ano)

livro-os-arquetipos-e-o-inconsciente-coletivo | Os Arquétipos e o Inconsciente Coletivo | C. G. Jung | 85-326-2354-9 | Editora Vozes | 1976
livro-a-chave-do-segredo | A Chave do Segredo | Abraham Hicks |  | Ediouro | 
livro-a-cura-atraves-da-terapia-de-vidas-passadas | A Cura Através da Terapia de Vidas Passadas | Brian L. Weiss |  | Editora Salamandra | 
livro-a-ciencia-de-ficar-rico | A Ciência de Ficar Rico | Wallace D. Wattles |  |  | 1910
livro-a-escola-dos-deuses | A Escola dos Deuses | Elio D'Anna | 978-85-61080-23-5 | Barany Editora | 2012
livro-o-antigo-segredo-da-flor-da-vida | O Antigo Segredo da Flor da Vida | Drunvalo Melchizedek |  | Editora Pensamento | 
livro-basta-sentir | Basta Sentir | Mariana Rios | 978-65-5535-207-8 | Planeta | 2020
livro-carl-jung-introducao-e-conceitos | Carl Jung — Introdução e Conceitos | Kellen Vicensi |  |  | 2025
livro-como-se-tornar-dinheiro | Como se Tornar Dinheiro | Gary M. Douglas | 978-1-63493-019-2 | Access Consciousness Publishing | 2015
livro-dinheiro-nao-e-o-problema-voce-e | Dinheiro Não é o Problema, Você É | Gary M. Douglas e Dain Heer | 978-1-63493-311-7 | Access Consciousness Publishing | 2020
livro-dinheiro-e-a-lei-da-atracao | Dinheiro e a Lei da Atração | Esther Hicks |  |  | 
livro-fala-a-eterna-validade-da-alma | Fala, a Eterna Validade da Alma | Jane Roberts |  |  | 
livro-gratidao | Gratidão | Gary Vaynerchuk | 978-85-6306-696-1 | Texto Editores / LeYa | 2011
livro-quebrando-o-habito-de-ser-voce-mesmo | Quebrando o Hábito de Ser Você Mesmo | Joe Dispenza |  |  | 
livro-a-cabala-tradicao-secreta-do-ocidente | A Cabala — Tradição Secreta do Ocidente | Papus |  |  | 
livro-a-lei-do-uno-livro-i | A Lei do Uno — Livro I | Ra (Carla Rueckert) |  |  | 
livro-a-lei-do-uno-livro-ii | A Lei do Uno — Livro II | Ra (Carla Rueckert) |  |  | 
livro-a-lei-do-uno-livro-iii | A Lei do Uno — Livro III | Ra (Carla Rueckert) |  |  | 
livro-a-lei-do-uno-livro-iv | A Lei do Uno — Livro IV | Ra (Carla Rueckert) |  |  | 
livro-a-lei-do-uno-livro-v | A Lei do Uno — Livro V | Ra (Carla Rueckert) |  |  | 
livro-limite-zero | Limite Zero | Joe Vitale e Ihaleakala Hew Len |  |  | 
livro-mentes-in-formadas | Mentes In-Formadas | Kellen Vicensi |  |  | 
livro-mais-esperto-que-o-diabo | Mais Esperto que o Diabo | Napoleon Hill |  |  | 
livro-neville-goddard-a-colecao-completa | Neville Goddard — A Coleção Completa | Neville Goddard |  |  | 
livro-o-despertar-da-consciencia | O Despertar da Consciência | Neville Goddard |  |  | 
livro-o-homem-e-seus-simbolos | O Homem e Seus Símbolos | Carl Gustav Jung |  | Editora Vozes | 
livro-o-poder-da-consciencia | O Poder da Consciência | Neville Goddard |  |  | 
livro-o-poder-do-agora | O Poder do Agora | Eckhart Tolle |  | Sextante | 
livro-o-verdadeiro-ho-oponopono | O Verdadeiro Ho'oponopono | Amanda Dreher |  | Luz da Serra | 2022
livro-o-milagre-da-manha-para-transformar-seu-relacionamen | O Milagre da Manhã para Transformar Seu Relacionamento | Hal Elrod e Stacey Martino |  |  | 
livro-os-7-niveis-da-consciencia | Os 7 Níveis da Consciência | Rodrigo Duprat |  |  | 
livro-pnl-programacao-neurolinguistica | PNL — Programação Neurolinguística | Hélio Couto |  |  | 
livro-a-mente-que-atrai-fortuna | A Mente que Atrai Fortuna | Guilherme Esteves |  |  | 
livro-eu-minhas-lutas-internas-e-deus | Eu, Minhas Lutas Internas e Deus | Estela Costa |  |  | 
livro-liberte-o-poder-do-seu-subconsciente | Liberte o Poder do Seu Subconsciente | Joseph Murphy |  |  | 
livro-mentes-dispersas | Mentes Dispersas | Gabor Maté |  |  | 
livro-perdas-necessarias | Perdas Necessárias | Judith Viorst |  |  | 
livro-seth-a-natureza-da-realidade-pessoal | Seth — A Natureza da Realidade Pessoal | Jane Roberts |  |  | 
livro-transurfing-4-dirigindo-a-realidade | Transurfing 4 — Dirigindo a Realidade | Vadim Zeland |  |  | 
livro-transurfing-5-macas-caem-no-ceu | Transurfing 5 — Maçãs Caem no Céu | Vadim Zeland |  |  | 
livro-transurfing-2-murmurio-das-estrelas-matutinas | Transurfing 2 — Murmúrio das Estrelas Matutinas | Vadim Zeland |  |  | 
livro-a-arte-de-meditar | A Arte de Meditar | Joel S. Goldsmith |  |  | 
livro-conversando-com-deus | Conversando com Deus | Joseph Murphy |  | Nova Era | 
livro-o-despertar-de-uma-nova-consciencia | O Despertar de uma Nova Consciência | Eckhart Tolle |  |  | 
livro-o-codigo-de-salomao | O Código de Salomão | Richard D. Weber |  |  | 
livro-ondas-de-vida-ondas-de-morte | Ondas de Vida, Ondas de Morte | Jean de la Foye |  |  | 
livro-telepsiquismo | Telepsiquismo | Joseph Murphy |  |  | 
livro-transurfing-3-avante-para-o-passado | Transurfing 3 — Avante para o Passado | Vadim Zeland |  |  | 
livro-um-curso-em-milagres | Um Curso em Milagres | Fundação para a Paz Interior |  |  | 

Confira antes de responder:
- todas as 49 linhas estão presentes?
- todos os IDs estão iguais aos da lista?
- as URLs marcadas como OK retornam imagem de verdade?
- nenhuma capa é de autor, título ou idioma diferente?
