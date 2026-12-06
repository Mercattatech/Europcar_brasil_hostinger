export interface DestinationItem {
  slug: string;
  locale: 'pt-BR' | 'en' | 'es';
  continent: string;
  country: string;
  countryCode: string;
  region?: string;
  city?: string;
  iataCode?: string;
  stationCode?: string;
  stationName?: string;
  currency: string;
  isInternational: boolean;
  h1: string;
  commercialIntro: string;
  touristGuide: string;
  pickupInfo: string;
  returnInfo: string;
  documentationInfo: string;
  trafficRules: string;
  tollsInfo: string;
  parkingInfo: string;
  vehicleCategories: string[];
  faqs: Array<{ question: string; answer: string }>;
  sources: Array<{ label: string; url: string }>;
  metaTitle: string;
  metaDescription: string;
  hreflangGroup?: string;
  updatedAt: string;
}

export interface StationItem {
  slug: string;
  locale: 'pt-BR';
  stationCode: string;
  name: string;
  address: string;
  city: string;
  state: string;
  postalCode?: string;
  country: string;
  phone: string;
  openingHours: Array<{ dayOfWeek: string[]; opens: string; closes: string; label: string }>;
  latitude: number;
  longitude: number;
  services: string[];
  pickupInfo: string;
  returnInfo: string;
  parkingInfo: string;
  accessibilityInfo: string;
  metaTitle: string;
  metaDescription: string;
  updatedAt: string;
}

export interface GeoArticleItem {
  slug: string;
  locale: 'pt-BR';
  clusterSlug: string;
  clusterName: string;
  category: string;
  title: string;
  directAnswer: string;
  summary: string;
  contentParagraphs: string[];
  tableHeaders?: string[];
  tableRows?: string[][];
  faqs: Array<{ question: string; answer: string }>;
  sources: Array<{ label: string; url: string }>;
  relatedDestinations: string[];
  ctaLabel: string;
  ctaHref: string;
  authorName: string;
  reviewerName: string;
  metaTitle: string;
  metaDescription: string;
  publishedAt: string;
  updatedAt: string;
}

const UPDATED_AT = '2026-12-06T00:00:00.000Z';

export const SEED_DESTINATIONS: DestinationItem[] = [
  {
    slug: 'brasil',
    locale: 'pt-BR',
    continent: 'América do Sul',
    country: 'Brasil',
    countryCode: 'BR',
    currency: 'BRL',
    isInternational: false,
    h1: 'Aluguel de Carros no Brasil — Aeroportos e Cidades',
    commercialIntro:
      'Reserve veículos no Brasil com cotação em tempo real integrada ao sistema oficial Europcar e condições transparentes de proteção, quilometragem e pagamento.',
    touristGuide:
      'Ideal para viagens corporativas e roteiros rodoviários entre capitais, aeroportos internacionais e polos empresariais.',
    pickupInfo:
      'Retirada em aeroportos e lojas urbanas com apresentação de CNH física válida e cartão de crédito em nome do condutor principal.',
    returnInfo:
      'Confira no contrato de locação a tolerância de devolução (até 59 minutos em estações participantes no Brasil) e política de combustível.',
    documentationInfo:
      'Condutores brasileiros precisam de CNH definitiva válida e documento de identificação. Condutores estrangeiros devem portar passaporte e habilitação do país de origem (e PID quando exigida).',
    trafficRules:
      'Uso obrigatório de cinto de segurança, respeito aos limites urbanos (40–60 km/h) e rodoviários (80–110 km/h) e tolerância zero para álcool ao volante.',
    tollsInfo:
      'As principais rodovias concedidas de São Paulo e Rio de Janeiro possuem pedágios eletrônicos e cabines manuais. Verifique disponibilidade de tag na estação.',
    parkingInfo:
      'Utilize estacionamentos oficiais em áreas centrais e terminais aeroportuários; observe áreas de Zona Azul nos grandes centros.',
    vehicleCategories: ['Econômico', 'Compacto Automático', 'Sedan Intermediário', 'SUV', 'Executivo'],
    faqs: [
      {
        question: 'Quais documentos são exigidos para alugar carro no Brasil?',
        answer: 'É necessário apresentar CNH válida, documento de identificação (ou passaporte para estrangeiros) e cartão de crédito em nome do condutor principal para caução.',
      },
      {
        question: 'Posso pagar no cartão ou PIX no Brasil?',
        answer: 'As opções disponíveis (pagamento on-line via cartão/PIX nas tarifas elegíveis ou pagamento no balcão da loja) são exibidas com transparência no checkout conforme a tarifa selecionada.',
      },
    ],
    sources: [{ label: 'Políticas Europcar Brasil', url: 'https://europcar.com.br/termos/locacao' }],
    metaTitle: 'Aluguel de Carros no Brasil | Aeroportos e Cidades | Europcar',
    metaDescription:
      'Alugue carros no Brasil pela Europcar com cotação em tempo real para aeroportos e cidades. Confira requisitos, proteções e condições de pagamento.',
    hreflangGroup: 'br-national',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'sao-paulo',
    locale: 'pt-BR',
    continent: 'América do Sul',
    country: 'Brasil',
    countryCode: 'BR',
    region: 'São Paulo',
    city: 'São Paulo',
    stationCode: 'GRUT01',
    stationName: 'São Paulo - Aeroporto de Guarulhos',
    currency: 'BRL',
    isInternational: false,
    h1: 'Aluguel de Carros em São Paulo — Aeroporto e Região Metropolitana',
    commercialIntro:
      'Planeje sua locomoção na maior metrópole do país com retirada estratégica via Aeroporto de Guarulhos (GRU) e acesso rápido às rodovias Presidente Dutra, Bandeirantes e Imigrantes.',
    touristGuide:
      'São Paulo concentra os principais centros financeiros, feiras internacionais e conexões rápidas para o litoral paulista, Campinas e Campos do Jordão.',
    pickupInfo: 'Consulte o horário exato de atendimento da loja selecionada na etapa de cotação para alinhar a retirada ao seu voo.',
    returnInfo: 'Devolução na mesma estação ou one-way quando autorizado na consulta em tempo real.',
    documentationInfo: 'CNH válida, documento oficial e cartão de crédito do titular com limite disponível para pré-autorização.',
    trafficRules:
      'Atenção ao Rodízio Municipal de Veículos na capital paulista de segunda a sexta-feira em horários de pico conforme final de placa.',
    tollsInfo: 'Acesso direto às rodovias pedagiadas Ayrton Senna, Dutra, Castelo Branco, Anhanguera e Imigrantes.',
    parkingInfo: 'Vagas rotativas Zona Azul via aplicativo oficial CET e ampla rede de estacionamentos em shoppings e polos comerciais.',
    vehicleCategories: ['Econômico', 'Compacto Automático', 'Sedan', 'SUV'],
    faqs: [
      {
        question: 'Como funciona o rodízio ao alugar carro em São Paulo?',
        answer: 'Carros locados seguem a regra municipal pelo último dígito da placa no centro expandido em dias úteis (7h–10h e 17h–20h). Caso precise de placa específica, consulte a estação na retirada.',
      },
    ],
    sources: [{ label: 'Termos de Locação Europcar Brasil', url: 'https://europcar.com.br/termos/locacao' }],
    metaTitle: 'Aluguel de Carros em São Paulo | Europcar Brasil',
    metaDescription:
      'Reserve carro em São Paulo com retirada em Guarulhos (GRUT01). Confira regras locais, rodízio, documentação e cotação oficial Europcar.',
    hreflangGroup: 'br-sao-paulo',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'guarulhos',
    locale: 'pt-BR',
    continent: 'América do Sul',
    country: 'Brasil',
    countryCode: 'BR',
    region: 'São Paulo',
    city: 'Guarulhos',
    iataCode: 'GRU',
    stationCode: 'GRUT01',
    stationName: 'São Paulo - Aeroporto de Guarulhos (GRUT01)',
    currency: 'BRL',
    isInternational: false,
    h1: 'Aluguel de Carros em Guarulhos e Aeroporto GRU',
    commercialIntro:
      'Retire seu veículo diretamente na porta de entrada internacional do Brasil (Terminal GRU — GRUT01) com conexão direta para a capital, interior e Vale do Paraíba.',
    touristGuide:
      'Guarulhos permite seguir viagem sem depender de deslocamentos urbanos até o centro de São Paulo.',
    pickupInfo: 'Informe o número do voo no checkout para facilitar o acompanhamento operacional da chegada.',
    returnInfo: 'Siga a sinalização de devolução de veículos no retorno aos terminais com tempo hábil antes do embarque.',
    documentationInfo: 'CNH física válida (ou passaporte + habilitação para estrangeiros) e cartão de crédito no nome do condutor principal.',
    trafficRules: 'Velocidade controlada na Rodovia Hélio Smidt e Marginal Tietê; radares eletrônicos ativos em todo o trecho.',
    tollsInfo: 'Conexão sem pedágio até a Marginal Tietê pela Rodovia Hélio Smidt/Ayrton Senna dependendo da saída.',
    parkingInfo: 'Estacionamentos dedicados nos Terminais 1, 2 e 3 do Aeroporto Internacional de Guarulhos.',
    vehicleCategories: ['Econômico', 'Compacto Automático', 'SUV', 'Sedan Executivo'],
    faqs: [
      {
        question: 'Qual o código da estação Europcar em Guarulhos?',
        answer: 'A estação oficial em Guarulhos utiliza o identificador GRUT01 no motor de reservas em tempo real.',
      },
    ],
    sources: [{ label: 'Unidade Guarulhos GRUT01', url: 'https://europcar.com.br/unidades/aeroporto-guarulhos-grut01' }],
    metaTitle: 'Aluguel de Carros em Guarulhos (GRU) | Europcar Brasil',
    metaDescription:
      'Alugue carro no Aeroporto Internacional de Guarulhos (GRUT01). Cotação oficial Europcar com informações de retirada e devolução.',
    hreflangGroup: 'br-guarulhos',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'aeroporto-guarulhos',
    locale: 'pt-BR',
    continent: 'América do Sul',
    country: 'Brasil',
    countryCode: 'BR',
    region: 'São Paulo',
    city: 'Guarulhos',
    iataCode: 'GRU',
    stationCode: 'GRUT01',
    stationName: 'Aeroporto Internacional de Guarulhos (GRUT01)',
    currency: 'BRL',
    isInternational: false,
    h1: 'Aluguel de Carros no Aeroporto de Guarulhos (GRU)',
    commercialIntro:
      'Cotação e reserva direta para retirada no Aeroporto Internacional de Guarulhos (GRUT01), ideal para desembarques domésticos e internacionais.',
    touristGuide:
      'A partir de GRU você acessa em minutos a Rodovia Presidente Dutra (eixo Rio–São Paulo) e a Rodovia Ayrton Senna.',
    pickupInfo: 'Apresente o código de reserva gerado pelo site no balcão indicado no voucher/e-mail de confirmação.',
    returnInfo: 'Devolva no mesmo ponto combinado respeitando o horário contratado.',
    documentationInfo: 'CNH física, documento de identidade/passaporte e cartão de crédito do condutor principal.',
    trafficRules: 'Respeite a sinalização interna aeroportuária e limites da Rodovia Hélio Smidt.',
    tollsInfo: 'Acesso imediato à Ayrton Senna e Rodoanel.',
    parkingInfo: 'Área de devolução de locadoras no complexo GRU.',
    vehicleCategories: ['Econômico', 'Automático', 'SUV', 'Minivan'],
    faqs: [
      {
        question: 'Estrangeiros podem retirar carro em Guarulhos sem CPF?',
        answer: 'Sim. Nosso checkout permite selecionar Passaporte (Estrangeiro) e finalizar o pagamento via Cartão de Crédito ou conforme elegibilidade da tarifa.',
      },
    ],
    sources: [{ label: 'Ficha Técnica GRUT01', url: 'https://europcar.com.br/unidades/aeroporto-guarulhos-grut01' }],
    metaTitle: 'Aluguel de Carros Aeroporto Guarulhos (GRU - GRUT01) | Europcar',
    metaDescription:
      'Reserve seu carro no Aeroporto de Guarulhos (GRU - GRUT01) pela Europcar Brasil. Atendimento para brasileiros e passageiros internacionais.',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'rio-de-janeiro',
    locale: 'pt-BR',
    continent: 'América do Sul',
    country: 'Brasil',
    countryCode: 'BR',
    region: 'Rio de Janeiro',
    city: 'Rio de Janeiro',
    iataCode: 'GIG',
    stationCode: 'GIGT01',
    stationName: 'Rio de Janeiro - Aeroporto do Galeão (GIGT01)',
    currency: 'BRL',
    isInternational: false,
    h1: 'Aluguel de Carros no Rio de Janeiro — Aeroporto do Galeão (GIG)',
    commercialIntro:
      'Reserve seu veículo para o Rio de Janeiro com retirada pelo Aeroporto Internacional do Galeão (GIGT01) ou pontos disponíveis no sistema em tempo real.',
    touristGuide:
      'Explore a Zona Sul, Barra da Tijuca, Região dos Lagos (Búzios, Arraial do Cabo) e Serra Fluminense (Petrópolis e Teresópolis) com liberdade.',
    pickupInfo: 'Consulte a estação GIGT01 na busca em tempo real para confirmar disponibilidade e horários.',
    returnInfo: 'Devolução organizada conforme endereço e horário impressos no seu e-mail de confirmação.',
    documentationInfo: 'CNH válida, documento oficial e cartão de crédito em nome do condutor principal.',
    trafficRules: 'Observe faixas seletivas (BRS) na cidade e radares na Linha Vermelha e Ponte Rio–Niterói.',
    tollsInfo: 'Pedágio na Ponte Rio–Niterói, Linha Amarela e Rodovia Rio–Teresópolis.',
    parkingInfo: 'Prefira estacionamentos credenciados na orla e centros comerciais.',
    vehicleCategories: ['Econômico', 'Compacto', 'Automático', 'SUV'],
    faqs: [
      {
        question: 'Qual estação atende o Aeroporto do Galeão no sistema Europcar?',
        answer: 'A referência oficial no Aeroporto Internacional do Galeão é GIGT01.',
      },
    ],
    sources: [{ label: 'Unidade Galeão GIGT01', url: 'https://europcar.com.br/unidades/aeroporto-galeao-gigt01' }],
    metaTitle: 'Aluguel de Carros no Rio de Janeiro (Galeão - GIG) | Europcar',
    metaDescription:
      'Alugue carro no Rio de Janeiro e Aeroporto do Galeão (GIGT01). Confira regras locais, documentação e cotação em tempo real Europcar.',
    hreflangGroup: 'br-rio',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'europa',
    locale: 'pt-BR',
    continent: 'Europa',
    country: 'Europa',
    countryCode: 'EU',
    iataCode: 'LIS',
    stationCode: 'LIST01',
    stationName: 'Europa — Rede Internacional Europcar',
    currency: 'EUR',
    isInternational: true,
    h1: 'Aluguel de Carros na Europa para Brasileiros — Guia e Reservas',
    commercialIntro:
      'A Europcar é líder europeia em locação de veículos. Pelo site oficial da Europcar Brasil você consulta tarifas em tempo real para Portugal, Itália, França, Espanha, Alemanha, Reino Unido e demais países elegíveis.',
    touristGuide:
      'Viajar de carro pela Europa permite conectar cidades históricas, rotas vinícolas e vilarejos fora dos trilhos com autonomia.',
    pickupInfo:
      'Na retirada em estações europeias, apresente o e-mail de confirmação da reserva, passaporte válido, CNH brasileira física (e PID onde obrigatória) e cartão de crédito físico em nome do condutor principal.',
    returnInfo:
      'Em estações fora do Brasil, a tolerância padrão para atraso na devolução informada nas condições da Europcar é de até 29 minutos; após esse prazo pode haver cobrança adicional.',
    documentationInfo:
      'Além do passaporte e da CNH física (não digital), países como Itália e outros destinos europeus exigem a Permissão Internacional para Dirigir (PID) emitida pelo Detran.',
    trafficRules:
      'Respeite zonas de emissões restritas (ZTL na Itália, ZBE na Espanha, Crit’Air na França), faixas exclusivas e limites locais em km/h (ou mph no Reino Unido).',
    tollsInfo:
      'A cobrança varia conforme o país: pedágios eletrônicos (Via Verde em Portugal), cabines físicas (França/Itália/Espanha) ou vinhetas adesivas (Áustria/Suíça).',
    parkingInfo:
      'Zonas azuis pagas em parquímetros, proibições em linhas amarelas/vermelhas e garagens subterrâneas sinalizadas como P.',
    vehicleCategories: ['Econômico Manual', 'Compacto Automático', 'Sedan', 'Station Wagon', 'SUV', '7/9 Lugares'],
    faqs: [
      {
        question: 'Preciso da PID para dirigir na Europa?',
        answer: 'A exigência varia por país. Na Itália a apresentação conjunta de CNH física + PID é obrigatória; recomendamos sempre portar a PID em viagens internacionais.',
      },
      {
        question: 'Como funcionam reservas pagas on-line vs. no balcão na Europa?',
        answer: 'No checkout exibimos exatamente a parcela paga on-line em BRL (quando aplicável à tarifa ETO) e o eventual saldo ou itens opcionais pagos diretamente no balcão na moeda da estação (ex.: EUR).',
      },
    ],
    sources: [
      { label: 'Termos Gerais de Reserva', url: 'https://europcar.com.br/termos/reserva-online' },
      { label: 'Política de Caução Internacional', url: 'https://www.europcar.com/en-us/p/legal-information/deposit-policy' },
    ],
    metaTitle: 'Aluguel de Carros na Europa para Brasileiros | Europcar Brasil',
    metaDescription:
      'Alugue carro na Europa pela Europcar Brasil: Portugal, Itália, França, Espanha e Alemanha com detalhamento claro de proteções, caução, CNH e PID.',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'portugal',
    locale: 'pt-BR',
    continent: 'Europa',
    country: 'Portugal',
    countryCode: 'PT',
    iataCode: 'LIS',
    stationCode: 'LIST01',
    stationName: 'Lisboa Aeroporto (LIST01)',
    currency: 'EUR',
    isInternational: true,
    h1: 'Aluguel de Carros em Portugal — Lisboa, Porto e Faro',
    commercialIntro:
      'Explore Portugal de norte a sul retirando seu carro nos principais aeroportos como Lisboa (LIST01) e Porto com tarifas consultadas diretamente no inventário Europcar.',
    touristGuide:
      'Roteiros populares conectam Lisboa, Sintra, Óbidos, Nazaré, Coimbra, Porto, Vale do Douro e praias do Algarve.',
    pickupInfo: 'Balcões nos terminais aeroportuários com apresentação de passaporte, CNH física e cartão de crédito do titular.',
    returnInfo: 'Respeite a tolerância de até 29 minutos em devoluções internacionais e o nível de combustível contratado.',
    documentationInfo:
      'Brasileiros podem dirigir em Portugal com CNH brasileira válida (verifique regras vigentes de prazo de estadia e recomendações de PID em viagens combinadas com Espanha).',
    trafficRules: 'Limites padrão: 50 km/h urbano, 90–100 km/h estradas e 120 km/h autoestradas.',
    tollsInfo:
      'Portugal possui autoestradas com pórticos exclusivamente eletrônicos (SCUT). Consulte no balcão o aluguel do dispositivo identificador Via Verde.',
    parkingInfo: 'Evite linhas amarelas/vermelhas e centros históricos com restrições de moradores.',
    vehicleCategories: ['Econômico (Citroen C3 / Corsa)', 'Compacto Automático', 'Station Wagon', 'SUV'],
    faqs: [
      {
        question: 'Como funcionam os pedágios eletrônicos (SCUT) em Portugal?',
        answer: 'Diversas vias portuguesas não possuem cabine física. Na retirada do veículo no balcão da Europcar, consulte a ativação do identificador eletrônico Via Verde.',
      },
    ],
    sources: [{ label: 'Políticas Europcar', url: 'https://www.europcar.com/en-us/p/legal-information' }],
    metaTitle: 'Aluguel de Carros em Portugal (Lisboa e Porto) | Europcar Brasil',
    metaDescription:
      'Reserve carro em Portugal pela Europcar Brasil. Saiba tudo sobre Lisboa (LIST01), Porto, pedágios Via Verde, CNH brasileira e proteções.',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'lisboa',
    locale: 'pt-BR',
    continent: 'Europa',
    country: 'Portugal',
    countryCode: 'PT',
    region: 'Lisboa',
    city: 'Lisboa',
    iataCode: 'LIS',
    stationCode: 'LIST01',
    stationName: 'Lisbon Airport (LIST01)',
    currency: 'EUR',
    isInternational: true,
    h1: 'Aluguel de Carros em Lisboa — Aeroporto Humberto Delgado (LIST01)',
    commercialIntro:
      'Retire seu veículo diretamente no Aeroporto de Lisboa (LIST01) com confirmação rápida e detalhamento transparente de valores on-line e no balcão.',
    touristGuide:
      'Base perfeita para visitar Cascais, Sintra, Évora, Fátima e seguir pela autoestrada A1 rumo ao Porto.',
    pickupInfo: 'Estação LIST01 no Aeroporto de Lisboa. Informe o número do voo no checkout.',
    returnInfo: 'Devolução na área de rent-a-car do aeroporto com conferência de vistoria e combustível.',
    documentationInfo: 'Passaporte válido, CNH física (ou PID se cruzar fronteiras) e cartão de crédito em nome do condutor principal.',
    trafficRules: 'Atenção às zonas de baixa emissão (ZER) no centro de Lisboa e rotatórias.',
    tollsInfo: 'Acesso às pontes 25 de Abril e Vasco da Gama e autoestradas com sistema Via Verde disponível no balcão.',
    parkingInfo: 'Em bairros históricos (Alfama, Chiado, Bairro Alto), priorize parques subterrâneos.',
    vehicleCategories: ['Econômico', 'Compacto Automático', 'Sedan', 'SUV'],
    faqs: [
      {
        question: 'Posso retirar em Lisboa (LIST01) e devolver no Porto?',
        answer: 'Sim, basta selecionar a estação de devolução diferente na busca para verificar elegibilidade de one-way e eventuais taxas diretamente no XRS.',
      },
    ],
    sources: [{ label: 'Europcar Legal Information', url: 'https://www.europcar.com/en-us/p/legal-information' }],
    metaTitle: 'Aluguel de Carros em Lisboa Aeroporto (LIST01) | Europcar Brasil',
    metaDescription:
      'Alugue carro no Aeroporto de Lisboa (LIST01) com tarifas Europcar em tempo real, detalhamento transparente de pagamento e suporte em português.',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'porto',
    locale: 'pt-BR',
    continent: 'Europa',
    country: 'Portugal',
    countryCode: 'PT',
    region: 'Norte',
    city: 'Porto',
    iataCode: 'OPO',
    stationCode: 'OPOT01',
    stationName: 'Porto Airport (OPOT01)',
    currency: 'EUR',
    isInternational: true,
    h1: 'Aluguel de Carros no Porto — Aeroporto Francisco Sá Carneiro',
    commercialIntro:
      'Descubra o Norte de Portugal e o Vale do Douro retirando seu veículo no Aeroporto do Porto (OPO) com inventário oficial Europcar.',
    touristGuide:
      'A partir do Porto você alcança facilmente Guimarães, Braga, Peso da Régua, Aveiro e a fronteira da Galiza.',
    pickupInfo: 'Retirada no terminal do Aeroporto do Porto mediante apresentação dos documentos originais do condutor.',
    returnInfo: 'Devolução conforme contrato e tolerância internacional padrão de 29 minutos.',
    documentationInfo: 'Passaporte válido, CNH física e cartão de crédito do condutor principal.',
    trafficRules: 'Estradas sinuosas no Vale do Douro exigem atenção especial em ultrapassagens.',
    tollsInfo: 'Várias vias da região Norte operam exclusivamente por pórticos eletrônicos (SCUT).',
    parkingInfo: 'Estacionamentos municipais próximos à Ribeira e Baixa do Porto.',
    vehicleCategories: ['Econômico', 'Compacto', 'Automático', 'SUV'],
    faqs: [
      {
        question: 'Vale a pena alugar carro automático no Porto?',
        answer: 'Para subir ladeiras no Porto ou percorrer o Vale do Douro com conforto, categorias automáticas costumam oferecer direção mais descansada.',
      },
    ],
    sources: [{ label: 'Europcar Portugal Legal', url: 'https://www.europcar.com/en-us/p/legal-information' }],
    metaTitle: 'Aluguel de Carros no Porto Aeroporto (OPO) | Europcar Brasil',
    metaDescription:
      'Reserve seu carro no Aeroporto do Porto pela Europcar Brasil e explore o Norte de Portugal e o Vale do Douro com segurança.',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'italia',
    locale: 'pt-BR',
    continent: 'Europa',
    country: 'Itália',
    countryCode: 'IT',
    iataCode: 'FCO',
    stationCode: 'FCOT01',
    stationName: 'Itália — Roma / Milão / Florença',
    currency: 'EUR',
    isInternational: true,
    h1: 'Aluguel de Carros na Itália — Roma, Milão e Toscana (CNH + PID)',
    commercialIntro:
      'Reserve na Itália com tarifas oficiais Europcar e orientações completas sobre PID obrigatória, zonas ZTL e equipamentos de inverno quando exigidos.',
    touristGuide:
      'De Roma à Toscana, Costa Amalfitana, Milão, Bolzano e Dolomitas, o carro permite conhecer vilas e regiões rurais inacessíveis por trem.',
    pickupInfo: 'Estações nos aeroportos de Fiumicino (Roma), Linate/Malpensa (Milão), Bolzano e centros ferroviários.',
    returnInfo: 'Respeite o horário do contrato (tolerância de até 29 minutos no exterior).',
    documentationInfo:
      'OBRIGATÓRIO NA ITÁLIA: motoristas com CNH emitida no Brasil precisam apresentar obrigatoriamente a CNH física original + PID (Permissão Internacional para Dirigir) válida junto ao passaporte.',
    trafficRules:
      'Atenção máxima às placas de ZTL (Zona a Traffico Limitato) nos centros históricos — a entrada sem permissão gera multas automáticas por câmera.',
    tollsInfo: 'Autoestradas (Autostrade) com cobrança em cabines Telepass / cartão / dinheiro (retire o ticket na entrada e pague na saída).',
    parkingInfo: 'Linhas brancas (gratuitas com atenção às placas), linhas azuis (pagas) e linhas amarelas (exclusivas para moradores/autorizados).',
    vehicleCategories: ['Econômico', 'Compacto Automático', 'Station Wagon', 'SUV'],
    faqs: [
      {
        question: 'A PID é realmente obrigatória na Itália?',
        answer: 'Sim. Para condutores com carteira brasileira, a legislação e as estações na Itália exigem CNH física + Permissão Internacional para Dirigir (PID) válida no momento da retirada.',
      },
      {
        question: 'Equipamentos de inverno (Snow Chains) aparecem na reserva na Itália?',
        answer: 'Em períodos e regiões com exigência legal de inverno, itens mandatórios como Snow Chains podem constar já incluídos na tarifa ou como pagamento no balcão, detalhados antes da conclusão do checkout.',
      },
    ],
    sources: [{ label: 'Políticas Itália & PID Europcar', url: 'https://europcar.com.br/termos/reserva-online' }],
    metaTitle: 'Aluguel de Carros na Itália (CNH + PID e ZTL) | Europcar Brasil',
    metaDescription:
      'Alugue carro na Itália (Roma, Milão, Toscana e Bolzano) pela Europcar Brasil. Veja exigência obrigatória de PID, regras de ZTL e pedágios.',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'roma',
    locale: 'pt-BR',
    continent: 'Europa',
    country: 'Itália',
    countryCode: 'IT',
    region: 'Lazio',
    city: 'Roma',
    iataCode: 'FCO',
    stationCode: 'FCOT01',
    stationName: 'Rome Fiumicino Airport (FCOT01)',
    currency: 'EUR',
    isInternational: true,
    h1: 'Aluguel de Carros em Roma — Fiumicino (FCO) e Termini',
    commercialIntro:
      'Retire seu veículo em Roma Fiumicino (FCOT01) ou estações centrais para percorrer a Toscana, Úmbria, Nápoles e Costa Amalfitana.',
    touristGuide: 'Ideal para combinar Roma com paradas cênicas no Val d’Orcia, Siena e Nápoles.',
    pickupInfo: 'Leve passaporte, cartão de crédito em seu nome, CNH física e PID física obrigatória.',
    returnInfo: 'Devolução sinalizada na área Rent-a-Car de Fiumicino antes do embarque.',
    documentationInfo: 'CNH física brasileira + PID válida + Passaporte.',
    trafficRules: 'Não entre com o carro alugado nas áreas ZTL do centro histórico romano sem autorização expressa.',
    tollsInfo: 'Acesso imediato ao Grande Raccordo Anulare (GRA) e Autostrada A1.',
    parkingInfo: 'Prefira hotéis com estacionamento próprio ou garagens fora da ZTL.',
    vehicleCategories: ['Econômico', 'Compacto Automático', 'SUV'],
    faqs: [
      {
        question: 'Posso dirigir no centro de Roma com carro alugado?',
        answer: 'Grande parte do centro histórico de Roma possui controle eletrônico de ZTL em horários determinados. Recomendamos estacionar próximo a estações de metrô ou fora do perímetro ZTL.',
      },
    ],
    sources: [{ label: 'Informações Legais Europcar', url: 'https://www.europcar.com/en-us/p/legal-information' }],
    metaTitle: 'Aluguel de Carros em Roma Fiumicino (FCO) | Europcar Brasil',
    metaDescription:
      'Reserve carro em Roma Fiumicino pela Europcar Brasil. Confira requisitos de PID, cuidados com ZTL e cotação oficial em tempo real.',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'milao',
    locale: 'pt-BR',
    continent: 'Europa',
    country: 'Itália',
    countryCode: 'IT',
    region: 'Lombardia',
    city: 'Milão',
    iataCode: 'LIN',
    stationCode: 'LINT01',
    stationName: 'Milan Linate Airport (LINT01)',
    currency: 'EUR',
    isInternational: true,
    h1: 'Aluguel de Carros em Milão — Linate (LINT01) e Malpensa',
    commercialIntro:
      'Milão é o ponto estratégico para os lagos do norte da Itália (Como, Garda), Dolomitas e viagens alpinas, com estação oficial em Linate (LINT01).',
    touristGuide: 'Excelente porta para Lago de Como, Verona, Bolzano e fronteira suíça.',
    pickupInfo: 'Retirada em Linate (LINT01) ou Malpensa com CNH física + PID obrigatória.',
    returnInfo: 'Verifique no voucher os itens incluídos ou cobrados no balcão (como correntes de neve no inverno).',
    documentationInfo: 'CNH física brasileira + PID + Passaporte + Cartão de Crédito em nome do titular.',
    trafficRules: 'Milão adota a Area B (baixas emissões) e Area C (pedágio urbano no centro histórico).',
    tollsInfo: 'Autostrada A4 e conexões alpinas com pedágio por distância percorrida.',
    parkingInfo: 'Utilize estacionamentos integrados (ATM Parcheggi) fora da Area C.',
    vehicleCategories: ['Econômico', 'Compacto Automático', 'Station Wagon', 'SUV'],
    faqs: [
      {
        question: 'O que é a Area C de Milão?',
        answer: 'É uma zona de pedágio urbano no centro de Milão em dias úteis. Caso entre na Area C, é necessário ativar e pagar o ticket correspondente para evitar multa.',
      },
    ],
    sources: [{ label: 'Informações Legais Europcar', url: 'https://www.europcar.com/en-us/p/legal-information' }],
    metaTitle: 'Aluguel de Carros em Milão (Linate - LINT01) | Europcar Brasil',
    metaDescription:
      'Alugue carro em Milão Linate (LINT01) pela Europcar Brasil. Guia prático de PID obrigatória, inverno alpino, Area C e cotação oficial.',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'franca',
    locale: 'pt-BR',
    continent: 'Europa',
    country: 'França',
    countryCode: 'FR',
    iataCode: 'ORY',
    stationCode: 'ORYT01',
    stationName: 'Paris Orly (ORYT01)',
    currency: 'EUR',
    isInternational: true,
    h1: 'Aluguel de Carros na França — Paris, Riviera e Vale do Loire',
    commercialIntro:
      'Explore os castelos do Vale do Loire, Normandia, Borgonha e Côte d’Azur retirando seu carro nas estações oficiais da Europcar na França.',
    touristGuide: 'Conecte Paris (ORYT01 / CDG), Lyon, Nice e Bordeaux com flexibilidade total.',
    pickupInfo: 'Balcões nos aeroportos de Orly (ORYT01), Charles de Gaulle e principais gares TGV.',
    returnInfo: 'Devolução respeitando o contrato e tolerância internacional de 29 minutos.',
    documentationInfo: 'Passaporte válido, CNH brasileira física e PID recomendada (consulte tradução juramentada ou PID válida para estadias turísticas).',
    trafficRules: 'Limites padrão: 50 km/h urbano, 80 km/h vias secundárias e 130 km/h em autoroutes (110 km/h com chuva).',
    tollsInfo: 'Pedágios (Péage) em grande parte das autoroutes com aceitação de cartão internacional.',
    parkingInfo: 'Observe o adesivo Crit’Air nas zonas ZFE-m (Paris, Lyon, Marselha) já presente nos veículos da frota francesa.',
    vehicleCategories: ['Econômico', 'Compacto Automático', 'Sedan', 'SUV'],
    faqs: [
      {
        question: 'Os pedágios na França aceitam cartão de crédito brasileiro?',
        answer: 'Sim, na maioria das cabines (faixas com símbolo de cartão/t), porém é sempre prudente confirmar habilitação internacional do cartão e levar reserva para pedágios.',
      },
    ],
    sources: [{ label: 'Políticas Europcar', url: 'https://www.europcar.com/en-us/p/legal-information' }],
    metaTitle: 'Aluguel de Carros na França (Paris Orly e CDG) | Europcar Brasil',
    metaDescription:
      'Alugue carro na França pela Europcar Brasil com retirada em Paris Orly (ORYT01) e demais aeroportos. Confira regras locais, péage e documentação.',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'paris',
    locale: 'pt-BR',
    continent: 'Europa',
    country: 'França',
    countryCode: 'FR',
    region: 'Île-de-France',
    city: 'Paris',
    iataCode: 'ORY',
    stationCode: 'ORYT01',
    stationName: 'Paris Orly Airport (ORYT01)',
    currency: 'EUR',
    isInternational: true,
    h1: 'Aluguel de Carros em Paris — Orly (ORYT01) e Charles de Gaulle',
    commercialIntro:
      'Reserve seu veículo em Paris Orly (ORYT01) para seguir viagem pela Normandia, Champagne ou Vale do Loire sem enfrentar o trânsito central de carro.',
    touristGuide: 'Excelente para saídas rápidas pela A6/A10 rumo ao sul e oeste da França.',
    pickupInfo: 'Estação ORYT01 localizada no Aeroporto Paris-Orly.',
    returnInfo: 'Siga as placas "Location de voitures / Car Rental" ao retornar para Orly.',
    documentationInfo: 'Passaporte, CNH física, PID e cartão de crédito do condutor principal.',
    trafficRules: 'Limite de 50 km/h no Boulevard Périphérique e preferência à direita em vias sem sinalização contrária.',
    tollsInfo: 'Saídas sul e oeste contam com autoroutes pedagiadas.',
    parkingInfo: 'Prefira garagens subterrâneas Indigo ou Saemes ao estacionar em áreas urbanas.',
    vehicleCategories: ['Econômico', 'Compacto Automático', 'Sedan', 'SUV'],
    faqs: [
      {
        question: 'Qual o código da estação Europcar em Paris Orly?',
        answer: 'O código oficial da estação de Paris Orly no sistema Europcar é ORYT01.',
      },
    ],
    sources: [{ label: 'Europcar Legal Information', url: 'https://www.europcar.com/en-us/p/legal-information' }],
    metaTitle: 'Aluguel de Carros em Paris Orly (ORYT01) | Europcar Brasil',
    metaDescription:
      'Alugue carro em Paris Orly (ORYT01) pela Europcar Brasil com tarifas em tempo real e orientações completas para dirigir na França.',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'espanha',
    locale: 'pt-BR',
    continent: 'Europa',
    country: 'Espanha',
    countryCode: 'ES',
    iataCode: 'MAD',
    stationCode: 'MADT01',
    stationName: 'Madrid Barajas (MADT01)',
    currency: 'EUR',
    isInternational: true,
    h1: 'Aluguel de Carros na Espanha — Madri, Barcelona e Andaluzia',
    commercialIntro:
      'Percorra Madri, Barcelona, Sevilha, Granada e Costa do Sol com veículos revisados da rede oficial Europcar na Espanha.',
    touristGuide: 'Ideal para roteiros pela Andaluzia e País Basco.',
    pickupInfo: 'Balcões nos aeroportos de Barajas (Madri), El Prat (Barcelona), Málaga e estações AVE.',
    returnInfo: 'Tolerância de 29 minutos na devolução conforme condições internacionais.',
    documentationInfo: 'Passaporte válido, CNH física brasileira e PID obrigatória segundo regras locais de trânsito espanholas.',
    trafficRules: 'Atenção às ZBE (Zonas de Baixas Emissões) em Madri e Barcelona e limites de 120 km/h em autopistas.',
    tollsInfo: 'Grande parte das autovías espanholas é gratuita; algumas autopistas (AP) mantêm cobrança de peaje.',
    parkingInfo: 'Zonas SER (azul e verde) com parquímetro.',
    vehicleCategories: ['Econômico', 'Compacto Automático', 'SUV'],
    faqs: [
      {
        question: 'Preciso de PID na Espanha?',
        answer: 'Sim, para dirigir legalmente na Espanha com habilitação emitida fora da União Europeia, recomenda-se e exige-se a PID acompanhada da CNH física original.',
      },
    ],
    sources: [{ label: 'Europcar Legal Information', url: 'https://www.europcar.com/en-us/p/legal-information' }],
    metaTitle: 'Aluguel de Carros na Espanha (Madri e Barcelona) | Europcar Brasil',
    metaDescription:
      'Alugue carro na Espanha pela Europcar Brasil. Informações sobre Madri, Barcelona, obrigatoriedade de PID e zonas ZBE.',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'madri',
    locale: 'pt-BR',
    continent: 'Europa',
    country: 'Espanha',
    countryCode: 'ES',
    region: 'Comunidade de Madri',
    city: 'Madri',
    iataCode: 'MAD',
    stationCode: 'MADT01',
    stationName: 'Madrid Airport (MADT01)',
    currency: 'EUR',
    isInternational: true,
    h1: 'Aluguel de Carros em Madri — Aeroporto Barajas (MAD)',
    commercialIntro:
      'Retire seu veículo no Aeroporto de Madri-Barajas ou Atocha e visite Toledo, Segóvia, Ávila e Salamanca.',
    touristGuide: 'Roteiros históricos a menos de 1 hora da capital espanhola.',
    pickupInfo: 'Terminais T1 e T4 em Madri-Barajas.',
    returnInfo: 'Devolução sinalizada por terminal.',
    documentationInfo: 'Passaporte, CNH física, PID e cartão de crédito no nome do titular.',
    trafficRules: 'Observe as placas de Madrid 360 / ZBE Distrito Centro.',
    tollsInfo: 'Autovías radiais A-1 a A-6 conectando toda a Espanha.',
    parkingInfo: 'Áreas azuis/verdes e estacionamentos públicos subterrâneos.',
    vehicleCategories: ['Econômico', 'Compacto Automático', 'SUV'],
    faqs: [
      {
        question: 'Qual a distância de Madri até Toledo de carro?',
        answer: 'Cerca de 75 km pela rodovia gratuita A-42, aproximadamente 55 minutos de viagem.',
      },
    ],
    sources: [{ label: 'Europcar Legal Information', url: 'https://www.europcar.com/en-us/p/legal-information' }],
    metaTitle: 'Aluguel de Carros em Madri (Barajas) | Europcar Brasil',
    metaDescription:
      'Alugue carro em Madri pela Europcar Brasil e explore Toledo, Segóvia e toda a Espanha com cotação em tempo real.',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'barcelona',
    locale: 'pt-BR',
    continent: 'Europa',
    country: 'Espanha',
    countryCode: 'ES',
    region: 'Catalunha',
    city: 'Barcelona',
    iataCode: 'BCN',
    stationCode: 'BCNT01',
    stationName: 'Barcelona Airport (BCNT01)',
    currency: 'EUR',
    isInternational: true,
    h1: 'Aluguel de Carros em Barcelona — El Prat (BCN) e Sants',
    commercialIntro:
      'Conheça a Catalunha, Costa Brava, Girona e Andorra retirando seu carro no Aeroporto de Barcelona El Prat ou estação Sants.',
    touristGuide: 'Paisagens costeiras e vilas medievais acessíveis em viagens curtas de carro.',
    pickupInfo: 'Terminais T1 e T2 em Barcelona El Prat.',
    returnInfo: 'Siga indicações Rent-a-Car ao regressar ao aeroporto.',
    documentationInfo: 'Passaporte, CNH física, PID e cartão de crédito internacional.',
    trafficRules: 'Barcelona aplica Zona de Baixas Emissões (ZBE) em dias úteis.',
    tollsInfo: 'Rodovias AP-7 e C-32 ligam Barcelona ao sul da França e litoral.',
    parkingInfo: 'Estacionamentos B:SM e garagens privadas.',
    vehicleCategories: ['Econômico', 'Compacto', 'Automático', 'SUV'],
    faqs: [
      {
        question: 'Posso viajar de Barcelona para o sul da França de carro?',
        answer: 'Viagens internacionais transfronteiriças dependem das regras da categoria e contrato no país de retirada; consulte condições locais antes de cruzar fronteiras.',
      },
    ],
    sources: [{ label: 'Europcar Legal Information', url: 'https://www.europcar.com/en-us/p/legal-information' }],
    metaTitle: 'Aluguel de Carros em Barcelona (El Prat) | Europcar Brasil',
    metaDescription:
      'Reserve seu carro em Barcelona El Prat pela Europcar Brasil com transparência tarifária e suporte para viagens pela Catalunha.',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'alemanha',
    locale: 'pt-BR',
    continent: 'Europa',
    country: 'Alemanha',
    countryCode: 'DE',
    iataCode: 'FRA',
    stationCode: 'FRAT01',
    stationName: 'Frankfurt Airport (FRAT01)',
    currency: 'EUR',
    isInternational: true,
    h1: 'Aluguel de Carros na Alemanha — Munique, Frankfurt e Rota Romântica',
    commercialIntro:
      'Percorra a Rota Romântica, Floresta Negra e Alpes Bávaros com frota moderna alemã nos aeroportos de Frankfurt, Munique e Berlim.',
    touristGuide: 'Ideal para férias em família pela Baviera e conexões empresariais.',
    pickupInfo: 'Retirada em Frankfurt (FRA), Munique (MUC) e estações ferroviárias ICE.',
    returnInfo: 'Respeite horários e inspeção no pátio de devolução.',
    documentationInfo: 'Passaporte válido, CNH física brasileira e PID recomendada para condução na Alemanha.',
    trafficRules:
      'Mesmo em trechos da Autobahn sem limite fixo, há velocidade recomendada de 130 km/h e rigorosa observância da faixa da direita; muitos trechos têm limites sinalizados.',
    tollsInfo: 'Atualmente veículos de passeio leves não pagam pedágio em rodovias alemãs (atenção se cruzar para Áustria ou Suíça, que exigem vinheta).',
    parkingInfo: 'Sinalização Parkschein (ticket em parquímetro) e atenção às Umweltplakette em zonas ambientais.',
    vehicleCategories: ['Compacto Automático', 'Sedan Executivo', 'Station Wagon', 'SUV'],
    faqs: [
      {
        question: 'Se dirigir da Alemanha até a Áustria ou Suíça preciso de vinheta?',
        answer: 'Sim. Áustria e Suíça exigem vinheta obrigatória para circular em suas autoestradas; compre antes de cruzar a fronteira e confirme permissão de viagem internacional no contrato.',
      },
    ],
    sources: [{ label: 'Europcar Legal Information', url: 'https://www.europcar.com/en-us/p/legal-information' }],
    metaTitle: 'Aluguel de Carros na Alemanha (Frankfurt e Munique) | Europcar',
    metaDescription:
      'Alugue carro na Alemanha pela Europcar Brasil. Dicas de Autobahn, documentação, vinhetas para países vizinhos e cotação em tempo real.',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'reino-unido',
    locale: 'pt-BR',
    continent: 'Europa',
    country: 'Reino Unido',
    countryCode: 'GB',
    iataCode: 'LHR',
    stationCode: 'LHRT01',
    stationName: 'London Heathrow (LHRT01)',
    currency: 'GBP',
    isInternational: true,
    h1: 'Aluguel de Carros no Reino Unido — Londres, Escócia e Cotswolds',
    commercialIntro:
      'Explore os Cotswolds, Bath, Oxford e as Highlands da Escócia retirando seu carro em Heathrow, Gatwick ou Edimburgo.',
    touristGuide: 'Recomendamos carros automáticos para facilitar a adaptação à mão inglesa.',
    pickupInfo: 'Terminais de Heathrow, Gatwick e estações centrais britânicas.',
    returnInfo: 'Retorne com tempo extra devido ao tráfego do anel M25.',
    documentationInfo: 'Passaporte válido, CNH física e cartão de crédito internacional no nome do condutor.',
    trafficRules: 'Direção pela mão esquerda (volante à direita) e velocidades sinalizadas em milhas por hora (mph).',
    tollsInfo: 'Atenção à Congestion Charge e ULEZ em Londres, além do Dartford Crossing (pagamento online dentro do prazo legal).',
    parkingInfo: 'Linhas amarelas duplas proíbem parada; observe horários restritos.',
    vehicleCategories: ['Compacto Automático', 'SUV Automático', 'Executivo'],
    faqs: [
      {
        question: 'Vale escolher câmbio automático no Reino Unido?',
        answer: 'Sim. Como o câmbio manual fica do lado esquerdo do motorista na mão inglesa, o automático facilita muito a adaptação.',
      },
    ],
    sources: [{ label: 'Europcar Legal Information', url: 'https://www.europcar.com/en-us/p/legal-information' }],
    metaTitle: 'Aluguel de Carros no Reino Unido (Londres e Escócia) | Europcar',
    metaDescription:
      'Reserve carro no Reino Unido pela Europcar Brasil. Saiba sobre mão inglesa, velocidades em mph, Londres ULEZ e cotação em Heathrow.',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'estados-unidos',
    locale: 'pt-BR',
    continent: 'América do Norte',
    country: 'Estados Unidos',
    countryCode: 'US',
    iataCode: 'MIA',
    stationCode: 'MIAT01',
    stationName: 'Estados Unidos — Aeroportos Parceiros',
    currency: 'USD',
    isInternational: true,
    h1: 'Aluguel de Carros nos Estados Unidos — Flórida, Califórnia e Costa Leste',
    commercialIntro:
      'Consulte disponibilidade nos Estados Unidos com transparência sobre quilometragem, proteções e condições locais de retirada.',
    touristGuide: 'Perfeito para roteiros entre Miami, Orlando, Los Angeles, San Francisco e parques nacionais.',
    pickupInfo: 'Consulte o endereço exato da unidade parceira exibido no resultado da sua busca.',
    returnInfo: 'Devolução conforme contrato local em fuso e horário especificados.',
    documentationInfo: 'Passaporte válido, CNH física e cartão de crédito internacional em nome do condutor principal.',
    trafficRules: 'Limites sinalizados em milhas por hora (mph); parada obrigatória total diante de placas STOP e ônibus escolares parados.',
    tollsInfo: 'Flórida e Nordeste usam pedágios eletrônicos (SunPass / E-ZPass); consulte o pacote de pedágio disponível no balcão.',
    parkingInfo: 'Evite vagas sinalizadas como "No Parking / Tow-Away Zone".',
    vehicleCategories: ['Compacto', 'Sedan Intermediário', 'SUV', 'Minivan 7 Lugares'],
    faqs: [
      {
        question: 'Quais seguros observar ao alugar carro nos EUA?',
        answer: 'Verifique atentamente na cotação e no contrato local a inclusão de proteção contra danos (CDW/LDW) e responsabilidade civil complementar (SLI/LIS) exigida em seu roteiro.',
      },
    ],
    sources: [{ label: 'Termos Gerais Europcar Brasil', url: 'https://europcar.com.br/termos/reserva-online' }],
    metaTitle: 'Aluguel de Carros nos Estados Unidos | Europcar Brasil',
    metaDescription:
      'Alugue carro nos Estados Unidos pela Europcar Brasil com transparência nas proteções, pedágios eletrônicos e documentos de viagem.',
    updatedAt: UPDATED_AT,
  },
  // ── English Routes (/en/car-rental/[slug]) ─────────────────────────────────
  {
    slug: 'brazil',
    locale: 'en',
    continent: 'South America',
    country: 'Brazil',
    countryCode: 'BR',
    currency: 'BRL',
    isInternational: false,
    h1: 'Car Rental in Brazil — Major Airports and Cities | Europcar',
    commercialIntro:
      'Book your rental car in Brazil with real-time Europcar availability. Designed for international travelers visiting São Paulo, Guarulhos Airport (GRU) and Rio de Janeiro (GIG).',
    touristGuide:
      'Discover Brazil’s business hubs and scenic coastal highways with clear rental rules and passport-friendly checkout.',
    pickupInfo:
      'Airport counters accept foreign passports, home driver’s licenses (plus IDP where applicable) and an international credit card in the main driver’s name.',
    returnInfo: 'Return the vehicle at the agreed station within contractual hours (standard tolerance applies per contract).',
    documentationInfo:
      'Foreign drivers do not need a Brazilian CPF at checkout: simply select Passport and pay via international Credit Card or pay-at-counter where available.',
    trafficRules: 'Seatbelts are mandatory for all passengers. Brazil enforces zero blood-alcohol tolerance while driving.',
    tollsInfo: 'Major expressways in São Paulo and Rio de Janeiro operate toll plazas.',
    parkingInfo: 'Use official airport and commercial parking facilities in urban areas.',
    vehicleCategories: ['Economy', 'Compact Automatic', 'Sedan', 'SUV'],
    faqs: [
      {
        question: 'Can international visitors rent a car in Brazil without a Brazilian CPF?',
        answer: 'Yes. On europcar.com.br checkout you can switch the document field from CPF to Passport and complete your booking with a Credit Card or pay at the counter.',
      },
    ],
    sources: [{ label: 'Europcar Legal Information', url: 'https://www.europcar.com/en-us/p/legal-information' }],
    metaTitle: 'Car Rental in Brazil | Airports & Cities | Europcar Brasil',
    metaDescription:
      'Rent a car in Brazil with real-time Europcar rates. Foreign drivers can book seamlessly using a passport without a Brazilian CPF.',
    hreflangGroup: 'br-national',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'sao-paulo',
    locale: 'en',
    continent: 'South America',
    country: 'Brazil',
    countryCode: 'BR',
    region: 'São Paulo',
    city: 'São Paulo',
    iataCode: 'GRU',
    stationCode: 'GRUT01',
    stationName: 'São Paulo Guarulhos Airport (GRUT01)',
    currency: 'BRL',
    isInternational: false,
    h1: 'Car Rental in São Paulo — Guarulhos Airport (GRU) & City',
    commercialIntro:
      'Pick up your vehicle at Guarulhos International Airport (GRUT01) with transparent policies for international visitors arriving in São Paulo.',
    touristGuide: 'Seamless access to São Paulo’s financial district, Paulista Avenue, and coastal destinations.',
    pickupInfo: 'Have your passport, physical driver’s license, booking confirmation and credit card ready at pickup.',
    returnInfo: 'Follow airport car-rental return signs to GRUT01.',
    documentationInfo: 'Passport-friendly online booking — no Brazilian tax ID (CPF) required when selecting Credit Card.',
    trafficRules: 'Be aware of São Paulo’s weekday rush-hour license plate rotation (Rodízio) in central zones.',
    tollsInfo: 'Direct expressway access to major highways across São Paulo state.',
    parkingInfo: 'Use monitored garages in commercial districts and hotels.',
    vehicleCategories: ['Economy', 'Compact Automatic', 'SUV', 'Executive'],
    faqs: [
      {
        question: 'Can I complete checkout with a foreign phone number and passport?',
        answer: 'Yes, our checkout supports international phone numbers (+E.164) and passport numbers.',
      },
    ],
    sources: [{ label: 'Guarulhos Station GRUT01', url: 'https://europcar.com.br/unidades/aeroporto-guarulhos-grut01' }],
    metaTitle: 'Car Rental in São Paulo & Guarulhos Airport (GRU) | Europcar',
    metaDescription:
      'Book your car rental in São Paulo and Guarulhos Airport (GRUT01) directly on the official Europcar Brasil site with passport support.',
    hreflangGroup: 'br-sao-paulo',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'rio-de-janeiro',
    locale: 'en',
    continent: 'South America',
    country: 'Brazil',
    countryCode: 'BR',
    region: 'Rio de Janeiro',
    city: 'Rio de Janeiro',
    iataCode: 'GIG',
    stationCode: 'GIGT01',
    stationName: 'Rio de Janeiro Galeão Airport (GIGT01)',
    currency: 'BRL',
    isInternational: false,
    h1: 'Car Rental in Rio de Janeiro — Galeão International Airport (GIG)',
    commercialIntro:
      'Reserve your car for Rio de Janeiro with pickup via Galeão Airport (GIGT01) and clear rental protection information.',
    touristGuide: 'Ideal for exploring Rio, Búzios, Paraty, and the mountain towns of Petrópolis.',
    pickupInfo: 'Present your passport, physical license and main driver credit card.',
    returnInfo: 'Return to GIGT01 following terminal car-rental signs.',
    documentationInfo: 'Foreign travelers can book directly using a passport.',
    trafficRules: 'Respect dedicated bus lanes (BRS) and expressway speed cameras.',
    tollsInfo: 'Tolls apply on the Rio–Niterói Bridge and expressways.',
    parkingInfo: 'Choose guarded garages when visiting beaches and attractions.',
    vehicleCategories: ['Economy', 'Compact Automatic', 'SUV'],
    faqs: [
      {
        question: 'Is a security deposit required at pickup?',
        answer: 'Yes, a credit card pre-authorization in the main driver’s name is determined by the station according to vehicle group and protection package.',
      },
    ],
    sources: [{ label: 'Galeão Station GIGT01', url: 'https://europcar.com.br/unidades/aeroporto-galeao-gigt01' }],
    metaTitle: 'Car Rental in Rio de Janeiro (GIG Airport) | Europcar Brasil',
    metaDescription:
      'Rent a car in Rio de Janeiro at Galeão Airport (GIGT01) via Europcar Brasil with live availability and international passport checkout.',
    hreflangGroup: 'br-rio',
    updatedAt: UPDATED_AT,
  },
  // ── Spanish Routes (/es/alquiler-de-autos/[slug]) ──────────────────────────
  {
    slug: 'brasil',
    locale: 'es',
    continent: 'América del Sur',
    country: 'Brasil',
    countryCode: 'BR',
    currency: 'BRL',
    isInternational: false,
    h1: 'Alquiler de Autos en Brasil — Aeropuertos y Ciudades | Europcar',
    commercialIntro:
      'Reserva tu auto en Brasil con disponibilidad oficial de Europcar en tiempo real, pensado especialmente para viajeros hispanohablantes sin CPF brasileño.',
    touristGuide: 'Recorre São Paulo, Río de Janeiro, el litoral y rutas turísticas con total libertad.',
    pickupInfo: 'En el mostrador presenta tu pasaporte, licencia física vigente y tarjeta de crédito a nombre del conductor titular.',
    returnInfo: 'Devuelve el vehículo en la oficina acordada respetando el horario del contrato.',
    documentationInfo:
      'Nuestro checkout permite seleccionar Pasaporte en lugar de CPF brasileño para pagar con tarjeta de crédito internacional o en destino según tarifa.',
    trafficRules: 'Uso obligatorio del cinturón y tolerancia cero de alcohol al conducir en Brasil.',
    tollsInfo: 'Autopistas principales de São Paulo y Río cuentan con peajes.',
    parkingInfo: 'Utiliza estacionamientos oficiales en aeropuertos y zonas urbanas.',
    vehicleCategories: ['Económico', 'Compacto Automático', 'Sedán', 'SUV'],
    faqs: [
      {
        question: '¿Puedo alquilar un auto en Brasil con pasaporte sin tener CPF?',
        answer: 'Sí. En el checkout puedes seleccionar la opción Pasaporte y completar tu reserva con tarjeta de crédito o pago en mostrador cuando la tarifa lo permita.',
      },
    ],
    sources: [{ label: 'Información Legal Europcar', url: 'https://www.europcar.com/en-us/p/legal-information' }],
    metaTitle: 'Alquiler de Autos en Brasil | Aeropuertos y Ciudades | Europcar',
    metaDescription:
      'Alquila un auto en Brasil con tarifas oficiales de Europcar en tiempo real. Viajeros internacionales pueden reservar fácilmente usando su pasaporte.',
    hreflangGroup: 'br-national',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'sao-paulo',
    locale: 'es',
    continent: 'América del Sur',
    country: 'Brasil',
    countryCode: 'BR',
    region: 'São Paulo',
    city: 'São Paulo',
    iataCode: 'GRU',
    stationCode: 'GRUT01',
    stationName: 'Aeropuerto de Guarulhos (GRUT01)',
    currency: 'BRL',
    isInternational: false,
    h1: 'Alquiler de Autos en São Paulo — Aeropuerto de Guarulhos (GRU)',
    commercialIntro:
      'Retira tu auto en el Aeropuerto Internacional de Guarulhos (GRUT01) con confirmación rápida y soporte para turistas con pasaporte.',
    touristGuide: 'Conexión directa al centro financiero de São Paulo, Campinas y playas del litoral.',
    pickupInfo: 'Presenta pasaporte, licencia física y tarjeta de crédito a nombre del titular.',
    returnInfo: 'Devolución señalizada en la zona de rentadoras del aeropuerto.',
    documentationInfo: 'Checkout habilitado para pasaporte y teléfonos internacionales.',
    trafficRules: 'Ten en cuenta la restricción vehicular por matrícula (Rodízio) de lunes a viernes en horas pico.',
    tollsInfo: 'Acceso inmediato a carreteras principales con peaje.',
    parkingInfo: 'Prefiere garajes vigilados en centros comerciales y hoteles.',
    vehicleCategories: ['Económico', 'Automático', 'SUV'],
    faqs: [
      {
        question: '¿Cómo funciona el pago para turistas extranjeros?',
        answer: 'Puedes abonar con tarjeta de crédito internacional en el sitio o elegir tarifa de pago en mostrador según disponibilidad.',
      },
    ],
    sources: [{ label: 'Estación Guarulhos GRUT01', url: 'https://europcar.com.br/unidades/aeroporto-guarulhos-grut01' }],
    metaTitle: 'Alquiler de Autos en São Paulo y Guarulhos (GRU) | Europcar',
    metaDescription:
      'Reserva tu auto en São Paulo y Aeropuerto de Guarulhos (GRUT01) en Europcar Brasil con soporte para pasaporte.',
    hreflangGroup: 'br-sao-paulo',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'rio-de-janeiro',
    locale: 'es',
    continent: 'América del Sur',
    country: 'Brasil',
    countryCode: 'BR',
    region: 'Río de Janeiro',
    city: 'Río de Janeiro',
    iataCode: 'GIG',
    stationCode: 'GIGT01',
    stationName: 'Aeropuerto de Galeão (GIGT01)',
    currency: 'BRL',
    isInternational: false,
    h1: 'Alquiler de Autos en Río de Janeiro — Aeropuerto de Galeão (GIG)',
    commercialIntro:
      'Alquila un auto en Río de Janeiro con retiro en el Aeropuerto Internacional de Galeão (GIGT01) y condiciones claras de cobertura.',
    touristGuide: 'Ideal para recorrer Río, Búzios, Arraial do Cabo y Paraty.',
    pickupInfo: 'Presenta pasaporte, licencia física vigente y tarjeta de crédito del conductor.',
    returnInfo: 'Devolución en GIGT01 siguiendo la señalización del terminal.',
    documentationInfo: 'Reserva disponible con pasaporte extranjero sin necesidad de CPF.',
    trafficRules: 'Respeta carriles exclusivos de autobuses y cámaras de velocidad.',
    tollsInfo: 'Peaje en el Puente Río–Niterói y vías rápidas.',
    parkingInfo: 'Utiliza estacionamientos privados en zonas turísticas.',
    vehicleCategories: ['Económico', 'Compacto Automático', 'SUV'],
    faqs: [
      {
        question: '¿Qué documentos solicitan al retirar en Río?',
        answer: 'Pasaporte vigente, licencia de conducir física del país de origen y tarjeta de crédito a nombre del titular.',
      },
    ],
    sources: [{ label: 'Estación Galeão GIGT01', url: 'https://europcar.com.br/unidades/aeroporto-galeao-gigt01' }],
    metaTitle: 'Alquiler de Autos en Río de Janeiro (Galeão - GIG) | Europcar',
    metaDescription:
      'Alquila tu auto en Río de Janeiro (Galeão GIGT01) directamente con Europcar Brasil. Reserva con pasaporte y cotización en tiempo real.',
    hreflangGroup: 'br-rio',
    updatedAt: UPDATED_AT,
  },
];

export const SEED_STATIONS: StationItem[] = [
  {
    slug: 'aeroporto-guarulhos-grut01',
    locale: 'pt-BR',
    stationCode: 'GRUT01',
    name: 'Europcar — Aeroporto Internacional de Guarulhos (GRUT01)',
    address: 'Rodovia Hélio Smidt, s/nº — Terminal 2',
    city: 'Guarulhos',
    state: 'SP',
    postalCode: '07190-100',
    country: 'BR',
    phone: '+55 (11) 5542-0500',
    openingHours: [
      {
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
        opens: '06:00',
        closes: '23:59',
        label: 'Consulte o horário exato na cotação para o seu voo (operação aeroportuária diária)',
      },
    ],
    latitude: -23.4356,
    longitude: -46.4731,
    services: ['Retirada Aeroporto', 'Devolução Expressa', 'Cadeira Infantil (sob consulta)', 'Condutor Adicional'],
    pickupInfo:
      'Siga a sinalização para locadoras no Terminal 2 do Aeroporto de Guarulhos. Leve o código da reserva, CNH física (ou passaporte) e cartão de crédito no nome do titular.',
    returnInfo:
      'Ao retornar a GRU, siga as placas "Devolução de Veículos / Car Rental Return" respeitando o horário do contrato.',
    parkingInfo: 'Pátio dedicado dentro do complexo aeroportuário para vistoria de retirada e devolução.',
    accessibilityInfo: 'Acesso por elevadores e rampas do terminal aeroportuário.',
    metaTitle: 'Europcar Aeroporto de Guarulhos (GRUT01) | Unidade Oficial',
    metaDescription:
      'Endereço, orientações de retirada e devolução da unidade Europcar no Aeroporto de Guarulhos (GRUT01). Faça sua cotação em tempo real.',
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'aeroporto-galeao-gigt01',
    locale: 'pt-BR',
    stationCode: 'GIGT01',
    name: 'Europcar — Aeroporto Internacional do Galeão (GIGT01)',
    address: 'Av. Vinte de Janeiro, s/nº — Terminal 2',
    city: 'Rio de Janeiro',
    state: 'RJ',
    postalCode: '21941-900',
    country: 'BR',
    phone: '+55 (11) 5542-0500',
    openingHours: [
      {
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
        opens: '07:00',
        closes: '23:00',
        label: 'Horários sujeitos à confirmação no motor de reservas em tempo real',
      },
    ],
    latitude: -22.8099,
    longitude: -43.2505,
    services: ['Retirada Aeroporto', 'Atendimento Internacional', 'Proteções Opcionais'],
    pickupInfo:
      'Estação localizada no Terminal 2 do Galeão. Informe o número do voo no checkout para acompanhamento operacional.',
    returnInfo:
      'Siga as placas de retorno de locadoras na chegada ao Terminal 2 para inspeção de encerramento.',
    parkingInfo: 'Área operacional aeroportuária para entrega e recebimento dos veículos.',
    accessibilityInfo: 'Terminal com piso tátil, rampas e elevadores.',
    metaTitle: 'Europcar Aeroporto do Galeão Rio de Janeiro (GIGT01) | Unidade',
    metaDescription:
      'Confira endereço, serviços e orientações de retirada na unidade Europcar Aeroporto do Galeão (GIGT01) no Rio de Janeiro.',
    updatedAt: UPDATED_AT,
  },
];

export const SEED_GEO_ARTICLES: GeoArticleItem[] = [
  {
    slug: 'guia-completo-aluguel-de-carros-europa',
    locale: 'pt-BR',
    clusterSlug: 'europa',
    clusterName: 'Cluster 1 — Aluguel de carros na Europa',
    category: 'Viagens Internacionais',
    title: 'Como alugar carro na Europa sendo brasileiro: guia completo e atualizado',
    directAnswer:
      'Para alugar carro na Europa sendo brasileiro é obrigatório ter CNH física válida (não digital), passaporte válido, cartão de crédito físico em nome do condutor principal para caução e, em países como Itália e Espanha, Permissão Internacional para Dirigir (PID). No site oficial da Europcar Brasil você reserva com transparência entre o valor pago on-line e o saldo no balcão em euros.',
    summary:
      'Resumo prático cobrindo documentação obrigatória, escolha de câmbio, pedágios eletrônicos, zonas ZTL e leitura do resumo de pagamento.',
    contentParagraphs: [
      'A locação de carros na Europa oferece liberdade para explorar cidades históricas, litoral e regiões rurais que não contam com cobertura ferroviária densa. Antes de fechar a reserva, confirme sempre o país de retirada e devolução, pois regras de documentação e equipamentos sazonais variam por legislação nacional.',
      'A CNH digital no aplicativo brasileiro não é aceita nos balcões europeus: apresente obrigatoriamente a carteira física original dentro da validade. Em países como a Itália, a apresentação conjunta da PID emitida pelo Detran é exigência rigorosa.',
      'Na Europa, a frota básica costuma ser de câmbio manual; se você prefere câmbio automático, selecione explicitamente categorias cujo código ACRISS termina em A (ex.: CDAR, SGAR) durante a busca de veículos.',
    ],
    tableHeaders: ['País', 'PID para Brasileiros', 'Moeda Local Balcão', 'Ponto de Atenção'],
    tableRows: [
      ['Portugal', 'Recomendada (obrigatória se cruzar para Espanha)', 'EUR', 'Pedágios eletrônicos SCUT / Via Verde'],
      ['Itália', 'Obrigatória junto com CNH física', 'EUR', 'Zonas ZTL e equipamentos de inverno'],
      ['França', 'Recomendada / exigida conforme fiscalização', 'EUR', 'Selo ambiental Crit’Air e péages'],
      ['Espanha', 'Obrigatória / altamente exigida', 'EUR', 'Zonas ZBE em Madri e Barcelona'],
      ['Alemanha', 'Recomendada', 'EUR', 'Vinheta obrigatória se entrar na Áustria/Suíça'],
    ],
    faqs: [
      {
        question: 'Posso usar o cartão de débito para a caução na Europa?',
        answer: 'Em regra geral, é exigido cartão de crédito internacional físico em nome e sobrenome do condutor principal com limite disponível para pré-autorização.',
      },
      {
        question: 'Quanto tempo de atraso é tolerado na devolução na Europa?',
        answer: 'Nas estações no exterior, a tolerância informada nas condições da Europcar Brasil é de até 29 minutos; após esse limite, uma diária adicional pode ser cobrada.',
      },
    ],
    sources: [
      { label: 'Termos de Reserva Europcar Brasil', url: 'https://europcar.com.br/termos/reserva-online' },
      { label: 'Política de Caução Europcar Internacional', url: 'https://www.europcar.com/en-us/p/legal-information/deposit-policy' },
    ],
    relatedDestinations: ['europa', 'portugal', 'italia', 'franca', 'espanha'],
    ctaLabel: 'Simular aluguel de carro na Europa',
    ctaHref: '/aluguel-de-carros/europa',
    authorName: 'Equipe Editorial Europcar Brasil',
    reviewerName: 'Operações Internacionais Europcar Brasil',
    metaTitle: 'Como Alugar Carro na Europa: Guia Oficial para Brasileiros | Europcar',
    metaDescription:
      'Guia factual para brasileiros alugarem carro na Europa: CNH física, PID obrigatória, ZTL, pedágios e como funciona a caução no cartão.',
    publishedAt: UPDATED_AT,
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'guia-aluguel-de-carros-brasil',
    locale: 'pt-BR',
    clusterSlug: 'brasil',
    clusterName: 'Cluster 2 — Aluguel de carros no Brasil',
    category: 'Viagens Nacionais',
    title: 'Aluguel de carros no Brasil: documentos, pagamento e tolerância de devolução',
    directAnswer:
      'Para alugar carro no Brasil pela Europcar são exigidos CNH definitiva válida (ou passaporte + habilitação para estrangeiros), documento de identificação e cartão de crédito em nome do condutor principal. A tolerância de atraso informada nas estações participantes no Brasil é de até 59 minutos.',
    summary:
      'Tudo o que você precisa saber antes de retirar um veículo no Brasil, incluindo regras para estrangeiros sem CPF e opções de pagamento.',
    contentParagraphs: [
      'A busca por disponibilidade no Brasil consulta em tempo real as estações oficiais como Guarulhos (GRUT01) e Galeão (GIGT01). As opções de pagamento disponíveis — pré-pagamento no site ou pagamento direto no balcão — variam conforme a tarifa elegível exibida na etapa de escolha do veículo.',
      'Estrangeiros visitando o Brasil conseguem concluir a reserva selecionando a opção Passaporte no checkout (com pagamento por cartão de crédito ou balcão quando aplicável), sem exigir CPF brasileiro.',
    ],
    faqs: [
      {
        question: 'Qual a tolerância na devolução de carros no Brasil?',
        answer: 'Em estações no Brasil participantes, há tolerância informada de até 59 minutos após o horário previsto de devolução; após esse prazo pode incidir cobrança adicional conforme contrato.',
      },
    ],
    sources: [{ label: 'Termos Gerais de Locação Brasil', url: 'https://europcar.com.br/termos/locacao' }],
    relatedDestinations: ['brasil', 'sao-paulo', 'guarulhos', 'rio-de-janeiro'],
    ctaLabel: 'Ver destinos no Brasil',
    ctaHref: '/aluguel-de-carros/brasil',
    authorName: 'Equipe Editorial Europcar Brasil',
    reviewerName: 'Atendimento Brasil Europcar',
    metaTitle: 'Guia de Aluguel de Carros no Brasil | Documentos e Regras | Europcar',
    metaDescription:
      'Saiba quais documentos levar, como funciona a tolerância de 59 minutos e como reservar com CNH ou passaporte no Brasil.',
    publishedAt: UPDATED_AT,
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'documentacao-internacional-cnh-e-pid',
    locale: 'pt-BR',
    clusterSlug: 'documentacao-internacional',
    clusterName: 'Cluster 3 — Documentação internacional',
    category: 'Documentação',
    title: 'CNH física vs. CNH digital e quando a PID é obrigatória para alugar carro',
    directAnswer:
      'A CNH digital no celular NÃO é aceita em locações no exterior e não substitui o documento físico exigido na retirada internacional. Além da CNH física brasileira e do passaporte, a Permissão Internacional para Dirigir (PID) é obrigatória em países como a Itália e altamente recomendada em Espanha, França e roteiros multi-país.',
    summary:
      'Entenda exatamente como emitir a PID no Detran antes da viagem e por que a idade mínima e tempo de habilitação impactam a retirada.',
    contentParagraphs: [
      'O código de reserva informa idade mínima e tempo mínimo de habilitação exigidos por país e categoria (por exemplo, 18 ou 21 anos e 12 a 36 meses de habilitação definitiva). Motoristas abaixo da idade padrão do país podem estar sujeitos à taxa de condutor jovem cobrada na estação.',
      'A PID é uma tradução padronizada pela Convenção de Viena emitida exclusivamente pelo Detran do estado onde sua CNH foi registrada. Ela só tem validade quando apresentada junto à CNH física original.',
    ],
    faqs: [
      {
        question: 'Posso viajar apenas com a PID sem levar minha CNH física?',
        answer: 'Não. A PID não substitui a CNH original — os dois documentos físicos precisam ser apresentados juntos no balcão.',
      },
    ],
    sources: [{ label: 'Condições de Reserva Europcar', url: 'https://europcar.com.br/termos/reserva-online' }],
    relatedDestinations: ['italia', 'espanha', 'europa', 'portugal'],
    ctaLabel: 'Consultar tarifas internacionais',
    ctaHref: '/aluguel-de-carros/europa',
    authorName: 'Equipe Editorial Europcar Brasil',
    reviewerName: 'Conformidade Operacional Europcar Brasil',
    metaTitle: 'CNH Física e PID Obrigatória para Alugar Carro no Exterior | Europcar',
    metaDescription:
      'Entenda quando a Permissão Internacional para Dirigir (PID) é obrigatória e por que a CNH digital não substitui o documento físico no exterior.',
    publishedAt: UPDATED_AT,
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'pagamento-cambio-e-resumo-online-vs-balcao',
    locale: 'pt-BR',
    clusterSlug: 'pagamento-e-cambio',
    clusterName: 'Cluster 4 — Pagamento e câmbio',
    category: 'Pagamentos',
    title: 'Como funciona o pagamento on-line em reais e o saldo no balcão em reservas internacionais',
    directAnswer:
      'Nas reservas internacionais feitas pelo site da Europcar Brasil, você visualiza no checkout e no e-mail de confirmação exatamente quanto está sendo pago on-line em Reais (BRL) e se existe algum valor complementar (como extras locais ou itens de balcão) a ser pago na retirada na moeda da estação (EUR/GBP/USD).',
    summary:
      'Transparência total sobre tarifas pré-pagas (ETO), tarifas pagas no destino (POA), conversão cambial e pagamento com cartão ou PIX.',
    contentParagraphs: [
      'Algumas tarifas contemplam pré-pagamento on-line do pacote do veículo enquanto acessórios selecionados para retirada (como cadeira infantil ou correntes de neve mandatórias cobradas localmente) permanecem para pagamento no balcão da loja.',
      'Sempre confira a discriminação entre "Pago on-line" e "A pagar no balcão" no e-mail oficial de confirmação da Europcar Brasil para planejar o limite do seu cartão internacional.',
    ],
    faqs: [
      {
        question: 'O valor cobrado no balcão entra na cobrança do site?',
        answer: 'Não. Os itens classificados como "A pagar no balcão" não são cobrados no checkout do site — são pagos diretamente na estação na retirada do veículo.',
      },
    ],
    sources: [{ label: 'Termos de Pagamento Online', url: 'https://europcar.com.br/termos/reserva-online' }],
    relatedDestinations: ['lisboa', 'milao', 'paris', 'europa'],
    ctaLabel: 'Fazer cotação transparente',
    ctaHref: '/',
    authorName: 'Equipe Editorial Europcar Brasil',
    reviewerName: 'Controladoria & Pagamentos Europcar Brasil',
    metaTitle: 'Pagamento On-line vs. Balcão e Câmbio em Reservas Europcar | Guia',
    metaDescription:
      'Entenda a divisão transparente entre valor pago on-line em BRL e saldo no balcão na moeda local em reservas nacionais e internacionais.',
    publishedAt: UPDATED_AT,
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'protecoes-franquia-e-caucao-no-cartao',
    locale: 'pt-BR',
    clusterSlug: 'protecoes-e-caucao',
    clusterName: 'Cluster 5 — Proteções e caução',
    category: 'Proteções e Seguros',
    title: 'Proteções CDW, THW, Franquia Zero e como funciona a caução no cartão de crédito',
    directAnswer:
      'CDW cobre danos por colisão até o limite da franquia e THW cobre roubo/furto com franquia definida por país e categoria; já pacotes de Proteção Premium / Franquia Zero reduzem a franquia aplicável conforme o contrato. A caução é uma pré-autorização temporária no limite do cartão de crédito do condutor definida pela estação na retirada.',
    summary:
      'Diferencie franquia de caução, conheça itens que podem ter exclusões contratuais (vidros, pneus, chaves, fundo do veículo) e saiba quando o bloqueio é liberado.',
    contentParagraphs: [
      'Um erro comum é confundir valor de franquia com valor da caução. A franquia é o valor máximo de responsabilidade do locatário em caso de dano ou roubo coberto; já a caução é o bloqueio temporário no cartão para garantir combustível, diárias extras e eventuais custos contratuais.',
      'Mesmo com cobertura reduzida ou Franquia Zero, itens específicos como vidros, faróis, pneus, chaves, interior e parte inferior do carro podem exigir cobertura adicional específica conforme o país de retirada — confirme no balcão antes de assinar o contrato.',
    ],
    faqs: [
      {
        question: 'Em quanto tempo o valor da caução é liberado após devolver o carro?',
        answer: 'Após a vistoria final e encerramento do contrato pela estação, o desbloqueio é solicitado imediatamente; o prazo para reaparecer no limite depende do banco emissor do cartão.',
      },
    ],
    sources: [{ label: 'Política de Depósito / Caução Europcar', url: 'https://www.europcar.com/en-us/p/legal-information/deposit-policy' }],
    relatedDestinations: ['europa', 'italia', 'portugal', 'brasil'],
    ctaLabel: 'Comparar proteções na cotação',
    ctaHref: '/',
    authorName: 'Equipe Editorial Europcar Brasil',
    reviewerName: 'Operações Europcar Brasil',
    metaTitle: 'CDW, THW, Franquia Zero e Caução no Cartão | Europcar Brasil',
    metaDescription:
      'Entenda a diferença entre CDW, THW, Franquia Zero, o que não está coberto por padrão e como funciona a pré-autorização da caução.',
    publishedAt: UPDATED_AT,
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'retirada-em-aeroportos-e-estacoes-oficiais',
    locale: 'pt-BR',
    clusterSlug: 'aeroportos-e-estacoes',
    clusterName: 'Cluster 6 — Aeroportos e estações',
    category: 'Aeroportos',
    title: 'Dicas para retirar seu carro em aeroportos no Brasil e exterior sem imprevistos',
    directAnswer:
      'Para agilizar a retirada em aeroportos como Guarulhos (GRUT01), Galeão (GIGT01), Lisboa (LIST01), Milão Linate (LINT01) e Paris Orly (ORYT01), informe o número do voo no checkout, leve os documentos físicos originais no nome do condutor principal e respeite os horários locais de atendimento da unidade.',
    summary:
      'Checklist pré-embarque de aeroporto: código do voo, conferência de avarias na vistoria, combustível e endereço de devolução.',
    contentParagraphs: [
      'Informar o número do voo ajuda a estação receptora a acompanhar atrasos na chegada aérea. Antes de sair do pátio, fotografe as condições externas, nível de combustível e quilometragem inicial junto à ficha de vistoria.',
    ],
    faqs: [
      {
        question: 'O endereço de devolução é sempre o mesmo da retirada?',
        answer: 'Quando você seleciona devolução em outra loja (One-Way), o endereço e eventuais taxas locais são informados já na cotação inicial.',
      },
    ],
    sources: [{ label: 'Unidades Oficiais Europcar Brasil', url: 'https://europcar.com.br/unidades' }],
    relatedDestinations: ['aeroporto-guarulhos', 'rio-de-janeiro', 'lisboa', 'milao', 'paris'],
    ctaLabel: 'Ver unidades aeroportuárias',
    ctaHref: '/unidades',
    authorName: 'Equipe Editorial Europcar Brasil',
    reviewerName: 'Operações Aeroportuárias Europcar Brasil',
    metaTitle: 'Como Retirar Carro em Aeroportos no Brasil e Exterior | Europcar',
    metaDescription:
      'Checklist prático para retirada e devolução em aeroportos (GRU, GIG, Lisboa, Milão, Paris): voo, vistoria, combustível e tolerância.',
    publishedAt: UPDATED_AT,
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'roteiros-de-viagem-de-carro',
    locale: 'pt-BR',
    clusterSlug: 'viagens-de-carro',
    clusterName: 'Cluster 7 — Viagens de carro',
    category: 'Roteiros',
    title: 'Planejamento de viagens de carro: bagagem, quilometragem e cruzamento de fronteiras',
    directAnswer:
      'Ao planejar uma viagem de carro (road trip), escolha a categoria pela quantidade real de malas e passageiros — e não apenas pelo preço da diária — verifique no resumo da tarifa se a quilometragem é ilimitada ou limitada por dia e confirme antes da viagem se o cruzamento de fronteiras entre países é permitido pela estação.',
    summary:
      'Critérios objetivos para dimensionar porta-malas, franquia de quilometragem e regras de viagens entre países.',
    contentParagraphs: [
      'Cada veículo exibido na busca traz capacidade oficial de passageiros, portas, número de malas e política de quilometragem extraída diretamente da cotação Europcar.',
      'Quando uma tarifa possui franquia diária de quilometragem (ex.: 250 km/dia), quilômetros excedentes são cobrados por km conforme tarifa local; em viagens longas, compare opções com quilometragem livre.',
    ],
    faqs: [
      {
        question: 'Onde vejo se a quilometragem da minha reserva é livre ou limitada?',
        answer: 'A franquia de quilometragem consta tanto no cartão do veículo na etapa de busca quanto no bloco Veículo do e-mail oficial de confirmação.',
      },
    ],
    sources: [{ label: 'Frota Europcar Brasil', url: 'https://europcar.com.br/frota' }],
    relatedDestinations: ['europa', 'portugal', 'italia', 'alemanha'],
    ctaLabel: 'Explorar destinos internacionais',
    ctaHref: '/aluguel-de-carros/europa',
    authorName: 'Equipe Editorial Europcar Brasil',
    reviewerName: 'Consultoria de Viagens Europcar Brasil',
    metaTitle: 'Viagens de Carro: Malas, Quilometragem e Fronteiras | Europcar',
    metaDescription:
      'Planeje seu roteiro automotivo com segurança: como calcular espaço de bagagem, quilometragem incluída e regras entre países.',
    publishedAt: UPDATED_AT,
    updatedAt: UPDATED_AT,
  },
  {
    slug: 'mobilidade-corporativa-e-aluguel-para-empresas',
    locale: 'pt-BR',
    clusterSlug: 'mobilidade-corporativa',
    clusterName: 'Cluster 8 — Mobilidade corporativa',
    category: 'Corporativo',
    title: 'Aluguel mensal e soluções de mobilidade corporativa para empresas no Brasil e exterior',
    directAnswer:
      'Empresas e viajantes corporativos contam com a rede Europcar para deslocamentos de curta e média duração no Brasil e em destinos internacionais, com emissão transparente de confirmações de reserva e atendimento comercial dedicado pelo canal oficial reservas@europcar.com.br.',
    summary:
      'Alternativas corporativas para equipes em viagem, aluguel mensal sob consulta e centralização de reservas internacionais.',
    contentParagraphs: [
      'Para deslocamentos executivos recorrentes no Brasil e na Europa, centralizar cotações em um canal oficial agiliza a conciliação financeira e garante clareza entre despesas pagas antecipadamente pela empresa e taxas locais.',
      'Solicitações de contratos mensais ou faturamento corporativo específico são analisadas diretamente pela equipe comercial da Europcar Brasil.',
    ],
    faqs: [
      {
        question: 'Como solicitar atendimento para aluguel mensal ou corporativo?',
        answer: 'Você pode simular imediatamente pelo motor de reservas para períodos de até 30 dias ou entrar em contato com nossa equipe pelo e-mail reservas@europcar.com.br ou telefone (11) 5542-0500.',
      },
    ],
    sources: [{ label: 'Aluguel para Empresas', url: 'https://europcar.com.br/aluguel-para-empresas' }],
    relatedDestinations: ['sao-paulo', 'rio-de-janeiro', 'europa'],
    ctaLabel: 'Conhecer soluções corporativas',
    ctaHref: '/aluguel-para-empresas',
    authorName: 'Equipe Comercial Europcar Brasil',
    reviewerName: 'Diretoria Comercial Europcar Brasil',
    metaTitle: 'Mobilidade Corporativa e Aluguel Mensal | Europcar Brasil',
    metaDescription:
      'Soluções Europcar Brasil para viagens corporativas e aluguel mensal no Brasil e exterior com canal comercial oficial.',
    publishedAt: UPDATED_AT,
    updatedAt: UPDATED_AT,
  },
];

export const HREFLANG_MAP: Record<string, Record<string, string>> = {
  'br-national': {
    'pt-BR': '/aluguel-de-carros/brasil',
    en: '/en/car-rental/brazil',
    es: '/es/alquiler-de-autos/brasil',
    'x-default': '/aluguel-de-carros/brasil',
  },
  'br-sao-paulo': {
    'pt-BR': '/aluguel-de-carros/sao-paulo',
    en: '/en/car-rental/sao-paulo',
    es: '/es/alquiler-de-autos/sao-paulo',
    'x-default': '/aluguel-de-carros/sao-paulo',
  },
  'br-rio': {
    'pt-BR': '/aluguel-de-carros/rio-de-janeiro',
    en: '/en/car-rental/rio-de-janeiro',
    es: '/es/alquiler-de-autos/rio-de-janeiro',
    'x-default': '/aluguel-de-carros/rio-de-janeiro',
  },
};
