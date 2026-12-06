/* =========================================================
   CATÁLOGO — edite nomes, descrições, preços e categorias.
   price: número em reais (ex.: 17) ou null para "Consultar".
   ========================================================= */
window.CATEGORIES = [
  {
    id: "gov",
    name: "Serviços Governamentais",
    short: "Gov.br, passaporte, MEI e imposto de renda",
    icon: "landmark",
    image: "assets/img/services/passaporte.webp",
    page: "servicos-governamentais.html",
    desc: "Resolva pendências com Gov.br, passaporte, MEI, imposto de renda e outros serviços públicos com orientação completa em cada etapa."
  },
  {
    id: "docs",
    name: "Documentação e Certidões",
    short: "Certidões, carteirinhas e licenciamento",
    icon: "fileBadge",
    image: "assets/img/services/certidoes.webp",
    page: "documentacao-e-certidoes.html",
    desc: "Certidões, carteirinhas, licenciamento e documentos emitidos com conferência, orientação e agilidade."
  },
  {
    id: "emp",
    name: "Serviços Empresariais",
    short: "Currículos, contratos e apoio administrativo",
    icon: "briefcase",
    image: "assets/img/services/curriculo.webp",
    page: "servicos-empresariais.html",
    desc: "Currículos, contratos e apoio administrativo para pessoas e pequenos negócios que precisam resolver rápido."
  },
  {
    id: "impressao",
    name: "Impressão e Papelaria",
    short: "Impressão, plastificação, encadernação e scanner",
    icon: "printer",
    image: "assets/img/services/laser-a3.webp",
    page: "impressao-e-papelaria.html",
    desc: "Impressão, plastificação, encadernação, scanner e serviços de papelaria com envio de arquivo pelo WhatsApp."
  },
  {
    id: "digital",
    name: "Serviços Digitais",
    short: "Boletos, contas, senhas e Lan House",
    icon: "monitor",
    image: "assets/img/services/boletos.webp",
    page: "servicos-digitais.html",
    desc: "Boletos, segunda via de contas, senhas e Lan House: soluções digitais sem complicação, com atendimento humano."
  },
  {
    id: "produtos",
    name: "Produtos e Acessórios",
    short: "Carregadores, fones, pen drives e acessórios",
    icon: "smartphone",
    image: "assets/img/services/acessorios.webp",
    page: "produtos-e-acessorios.html",
    desc: "Carregadores, fones, pen drives e acessórios para o seu dia a dia, com orientação na escolha."
  }
];

window.SERVICES = [
  {
    id: "boletos",
    name: "Boletos e segunda via de contas",
    short: "Segunda via de contas de água, luz, telefone e outros boletos.",
    desc: "Emitimos, conferimos e imprimimos a segunda via de contas e boletos. Ideal para quem precisa pagar ou comprovar um pagamento com rapidez.",
    category: "digital",
    price: 2.5,
    unit: "por boleto",
    icon: "barcode",
    image: "assets/img/services/boletos.webp",
    details: ["Conta em seu nome ou com autorização", "CPF ou CNPJ do titular", "Envie a fatura por foto ou PDF"]
  },
  {
    id: "senha-gov",
    name: "Recuperação de senha Gov.br",
    short: "Recupere o acesso à sua conta Gov.br com segurança.",
    desc: "Auxiliamos na recuperação de senha e no desbloqueio da conta Gov.br, com orientação em todas as etapas do processo.",
    category: "gov",
    price: 17,
    unit: "por atendimento",
    icon: "lock",
    image: "assets/img/services/senha-gov.webp",
    popular: true,
    details: ["CPF", "Documento com foto", "Acesso ao e-mail ou celular cadastrado"]
  },
  {
    id: "passaporte",
    name: "Solicitação e agendamento de passaporte",
    short: "Cuidamos da solicitação, taxa e agendamento na Polícia Federal.",
    desc: "Fazemos a solicitação do passaporte, o pagamento da taxa e o agendamento no posto da Polícia Federal mais próximo, com orientação sobre os documentos.",
    category: "gov",
    price: 99,
    unit: "por solicitação",
    icon: "passport",
    image: "assets/img/services/passaporte.webp",
    popular: true,
    details: ["CPF", "Documento de identidade", "Comprovante de residência", "Título de eleitor (quando aplicável)"]
  },
  {
    id: "carteirinha-visitante",
    name: "Carteirinha de visitante",
    short: "Emissão da carteirinha conforme as regras do local.",
    desc: "Emitimos a carteirinha de visitante de acordo com as exigências do condomínio, empresa ou instituição, com conferência dos dados.",
    category: "docs",
    price: 25,
    unit: "por carteirinha",
    icon: "idcard",
    image: "assets/img/services/carteirinha-visitante.webp",
    details: ["Documento com foto", "Comprovante de vínculo ou indicação", "Foto 3x4 (quando exigida)"]
  },
  {
    id: "curriculo",
    name: "Elaboração de currículo",
    short: "Currículo profissional, objetivo e pronto para envio.",
    desc: "Montamos ou atualizamos seu currículo com layout moderno, palavras-chave para recrutadores e versão final em PDF.",
    category: "emp",
    price: 17,
    unit: "por currículo",
    icon: "resume",
    image: "assets/img/services/curriculo.webp",
    popular: true,
    featured: true,
    featuredOrder: 1,
    badge: "Carro-Chefe",
    details: ["Dados pessoais e de contato", "Experiências e formação", "Cargo ou área desejada"]
  },
  {
    id: "carteirinha-pesca",
    name: "Carteirinha de pesca",
    short: "Solicitação da licença de pesca amadora.",
    desc: "Solicitamos a licença de pescador amador (carteirinha de pesca) e orientamos sobre validade, categoria e documentos necessários.",
    category: "docs",
    price: 17,
    unit: "por solicitação",
    icon: "fish",
    image: "assets/img/services/carteirinha-pesca.webp",
    details: ["CPF", "Documento com foto", "Comprovante de residência"]
  },
  {
    id: "cpfl",
    name: "Troca de nome na conta CPFL",
    short: "Atualização do titular da conta de energia.",
    desc: "Realizamos a troca de titularidade da conta de energia (CPFL) e acompanhamos a confirmação da atualização.",
    category: "digital",
    price: 17,
    unit: "por troca",
    icon: "bolt",
    image: "assets/img/services/cpfl.webp",
    details: ["Conta de luz atual", "Documento do novo titular", "Comprovante de residência"]
  },
  {
    id: "contratos",
    name: "Contratos de locação, compra e venda",
    short: "Contratos personalizados, revisados e prontos para assinar.",
    desc: "Elaboramos contratos de locação, compra e venda e outros documentos particulares, com cláusulas ajustadas ao seu caso.",
    category: "emp",
    price: null,
    unit: "orçamento personalizado",
    icon: "contract",
    image: "assets/img/services/contratos.webp",
    details: ["Dados completos das partes", "Objeto do contrato", "Condições, prazos e valores"]
  },
  {
    id: "lanhouse",
    name: "Serviços de Lan House",
    short: "Computadores, internet, digitação e apoio digital.",
    desc: "Uso de computadores e internet, digitação, pesquisas, envio de documentos e serviços digitais do dia a dia.",
    category: "digital",
    price: null,
    unit: "consulte o tempo de uso",
    icon: "monitor",
    image: "assets/img/services/lanhouse.webp",
    details: ["Atendimento combinado pelo WhatsApp", "Impressão e digitalização opcionais", "Apoio para tarefas online"]
  },
  {
    id: "apostilas",
    name: "Impressão de apostilas",
    short: "Impressão frente e verso com acabamento.",
    desc: "Imprimimos apostilas e materiais de estudo com opção frente e verso, encadernação e capa.",
    category: "impressao",
    price: null,
    unit: "a partir do número de páginas",
    icon: "printer",
    image: "assets/img/services/apostilas.webp",
    details: ["Arquivo em PDF", "Quantidade de páginas", "Opção frente e verso"]
  },
  {
    id: "plastificacao",
    name: "Plastificação até A3",
    short: "Proteção e acabamento para documentos e materiais.",
    desc: "Plastificamos documentos, certificados, cardápios e materiais até o tamanho A3, com acabamento profissional.",
    category: "impressao",
    price: null,
    unit: "por documento",
    icon: "layers",
    image: "assets/img/services/plastificacao.webp",
    details: ["Documento até A3", "Escolha de acabamento", "Consulte o valor pelo tamanho"]
  },
  {
    id: "encadernacao",
    name: "Encadernação de apostilas",
    short: "Encadernação com capa e acabamento profissional.",
    desc: "Encadernamos apostilas, trabalhos e materiais impressos com capa e acabamento, deixando tudo organizado e durável.",
    category: "impressao",
    price: null,
    unit: "por volume",
    icon: "book",
    image: "assets/img/services/encadernacao.webp",
    details: ["Material impresso", "Quantidade de volumes", "Capa opcional"]
  },
  {
    id: "mei",
    name: "Abertura e fechamento de MEI",
    short: "Formalize ou encerre seu MEI sem complicação.",
    desc: "Fazemos a abertura, alteração e encerramento do MEI, com orientação sobre obrigações, emissão de guias e regularização.",
    category: "gov",
    price: 80,
    unit: "por serviço",
    icon: "briefcase",
    image: "assets/img/services/mei.webp",
    popular: true,
    details: ["CPF e data de nascimento", "Dados do negócio", "Conta Gov.br ativa"]
  },
  {
    id: "gov-prata",
    name: "Alteração da conta Gov.br para nível Prata",
    short: "Eleve o nível da sua conta e libere mais serviços.",
    desc: "Ajudamos a elevar o nível da conta Gov.br para Prata, ampliando o acesso a serviços digitais do governo.",
    category: "gov",
    price: 20,
    unit: "por conta",
    icon: "shieldstar",
    image: "assets/img/services/gov-prata.webp",
    details: ["Conta Gov.br ativa", "Documento com foto", "Reconhecimento facial ou validação bancária"]
  },
  {
    id: "scanner",
    name: "Scanner e digitalização de documentos",
    short: "Digitalização em alta resolução e envio em PDF.",
    desc: "Digitalizamos documentos, livros e fotos em alta resolução, com entrega em PDF ou imagem por e-mail ou WhatsApp.",
    category: "impressao",
    price: 5,
    unit: "por documento",
    icon: "scan",
    image: "assets/img/services/scanner.webp",
    details: ["Documentos originais", "Formato desejado (PDF ou JPG)", "Envio por e-mail ou WhatsApp"]
  },
  {
    id: "laser-a3",
    name: "Impressão a laser tamanho A3",
    short: "Impressão A3 em preto e branco ou colorida.",
    desc: "Impressão a laser em tamanho A3 para cartazes, plantas, mapas e materiais especiais, em preto e branco ou colorido.",
    category: "impressao",
    price: 8,
    unit: "por página",
    icon: "a3",
    image: "assets/img/services/laser-a3.webp",
    details: ["Arquivo pronto", "Quantidade de cópias", "Cor ou preto e branco"]
  },
  {
    id: "imposto-renda",
    name: "Declaração de Imposto de Renda",
    short: "Declaração completa com conferência e transmissão.",
    desc: "Preparamos e transmitimos sua declaração de Imposto de Renda, com conferência de documentos e orientação sobre restituição.",
    category: "gov",
    price: 150,
    unit: "por declaração",
    icon: "calculator",
    image: "assets/img/services/imposto-renda.webp",
    popular: true,
    details: ["Informes de rendimento", "Documentos de bens e dívidas", "Recibos e comprovantes", "Acesso Gov.br"]
  },
  {
    id: "certidoes",
    name: "Antecedentes criminais e certidões",
    short: "Emissão e impressão de certidões negativas.",
    desc: "Emitimos antecedentes criminais e certidões negativas de diversos órgãos, com conferência e impressão.",
    category: "docs",
    price: 7,
    unit: "por certidão",
    icon: "seal",
    image: "assets/img/services/certidoes.webp",
    details: ["CPF", "Documento com foto", "Tipo de certidão desejada"]
  },
  {
    id: "acessorios",
    name: "Acessórios para celular",
    short: "Carregadores, fones, pen drives e mais.",
    desc: "Consulte a disponibilidade de carregadores, fones, pen drives, cabos e outros acessórios para o seu celular.",
    category: "produtos",
    price: null,
    unit: "consulte modelos e valores",
    icon: "accessory",
    image: "assets/img/services/acessorios.webp",
    details: ["Modelo do aparelho", "Cores e modelos disponíveis", "Valores informados pelo WhatsApp"]
  },
  {
    id: "licenciamento",
    name: "Licenciamento veicular",
    short: "Emissão do licenciamento e orientação sobre taxas.",
    desc: "Emitimos o licenciamento do veículo e orientamos sobre taxas, débitos e prazos para regularização.",
    category: "docs",
    price: 25,
    unit: "por veículo",
    icon: "car",
    image: "assets/img/services/licenciamento.webp",
    details: ["Placa e Renavam", "CPF do proprietário", "Quitação de débitos"]
  }
];
