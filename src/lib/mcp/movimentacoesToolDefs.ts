import type { AIToolDefinition } from '@/lib/ai/aiTools';
import { ALL_RESERVATION_EVENT_TYPES } from '@/lib/reservations/recoveryConfig';

export const MOVIMENTACOES_MCP_WRITE_TOOL_NAMES: string[] = [
  'executar_backfill_movimentacoes',
  'configurar_mensagem_recuperacao',
  'configurar_webhook_n8n',
  'disparar_webhook_n8n',
  'gerenciar_promocao_cid',
];

export const MOVIMENTACOES_MCP_TOOLS: AIToolDefinition[] = [
  {
    name: 'consultar_comissoes_xrs',
    description:
      'Consulta a auditoria oficial de Comissões XRS (NET real, Base onde Markup aplicou, Markup Real aplicado, comparação % Real × % Setado Admin com motivo de divergência, check-outs CO e comissão 7,5%).',
    inputSchema: {
      type: 'object',
      properties: {
        dataInicio: { type: 'string', description: 'Data inicial (YYYY-MM-DD).' },
        dataFim: { type: 'string', description: 'Data final (YYYY-MM-DD).' },
        campoData: {
          type: 'string',
          enum: ['createdAt', 'pickupDate'],
          description: 'Filtrar por data da reserva (createdAt) ou data de retirada (pickupDate). Padrão: createdAt.',
        },
        estacao: { type: 'string', description: 'Código da estação de retirada (ex.: FCOT01, GRUO02) ou ALL.' },
        pagamento: {
          type: 'string',
          enum: ['ALL', 'ONLINE', 'CREDIT_CARD', 'PIX', 'BALCAO', 'PIX_PENDING'],
          description: 'Filtro de forma de pagamento. ONLINE = Cartão + PIX.',
        },
        checkout: {
          type: 'string',
          enum: ['ALL', 'CHECKED_OUT', 'NOT_CHECKED_OUT'],
          description: 'Filtrar se o cliente já retirou o carro (CO) ou ainda não retirou.',
        },
        status: {
          type: 'string',
          enum: ['NOT_CANCELLED', 'ALL', 'CANCELLED'],
          description: 'Padrão: NOT_CANCELLED (ativas).',
        },
        auditoria: {
          type: 'string',
          enum: ['ALL', 'ETO', 'POA', 'MATCH', 'DIVERGENT'],
          description: 'Filtrar por tarifa ETO/POA ou divergência percentual (% Bate / % Diverge).',
        },
        busca: { type: 'string', description: 'Busca por nº da reserva, pedido, cliente, e-mail ou estação.' },
        limit: { type: 'number', description: 'Máximo de reservas retornadas (padrão 30, máx. 100).' },
      },
    },
  },
  {
    name: 'consultar_movimentacoes',
    description:
      'Consulta a Base de Movimentações de Reservas (1 linha por evento: EMITIDA, PIX_GERADO, PIX_PAGO, ALTERADA, CANCELADA, CHECKOUT, NO_SHOW, ON_REQUEST), KPIs do período, fila de reativação, contato dos clientes e mensagem de recuperação pronta.',
    inputSchema: {
      type: 'object',
      properties: {
        dataInicio: { type: 'string', description: 'Data inicial BRT (YYYY-MM-DD).' },
        dataFim: { type: 'string', description: 'Data final BRT (YYYY-MM-DD).' },
        tipoEvento: {
          type: 'string',
          enum: ['ALL', ...ALL_RESERVATION_EVENT_TYPES],
          description: 'Filtrar por um tipo específico de evento ou ALL.',
        },
        somenteReativacao: {
          type: 'boolean',
          description: 'true = retorna apenas leads de reativação (CANCELADA, NO_SHOW, ON_REQUEST_RECUSADA, PIX_GERADO).',
        },
        pagamento: {
          type: 'string',
          enum: ['ALL', 'CARD_PIX', 'CREDIT_CARD', 'PIX', 'BALCAO', 'PIX_PENDING'],
          description: 'Filtro de pagamento.',
        },
        tarifa: {
          type: 'string',
          enum: ['ALL', 'ETO_ALL', 'ETO', 'ETO_ZERO', 'POA'],
          description: 'Filtro de tarifa.',
        },
        estacao: { type: 'string', description: 'Código da estação de retirada (ex.: FCOT01) ou ALL.' },
        busca: { type: 'string', description: 'Busca por reserva, pedido, cliente, telefone, cupom ou motivo.' },
        limit: { type: 'number', description: 'Máximo de eventos retornados (padrão 30, máx. 100).' },
      },
    },
  },
  {
    name: 'executar_backfill_movimentacoes',
    description:
      'Processa um lote idempotente do histórico de reservas (LocalReservation) que ainda não possuem eventos na Base de Movimentações (ReservationEvent). Não dispara webhooks nem altera valores existentes.',
    inputSchema: {
      type: 'object',
      properties: {
        batchSize: { type: 'number', description: 'Tamanho do lote por chamada (padrão 100, máx. 200).' },
      },
    },
  },
  {
    name: 'consultar_config_recuperacao',
    description:
      'Consulta a URL e status do Webhook n8n (sem expor o segredo), as mensagens de recuperação configuradas para cada status e as variáveis {{...}} disponíveis.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'configurar_mensagem_recuperacao',
    description:
      'Configura a mensagem de recuperação e/ou ativa ou desativa o disparo automático ao n8n para um status específico da Base de Movimentações.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ALL_RESERVATION_EVENT_TYPES,
          description: 'Status do evento (ex.: CANCELADA, NO_SHOW, PIX_GERADO, ON_REQUEST_RECUSADA, EMITIDA, CHECKOUT...).',
        },
        mensagem: { type: 'string', description: 'Novo texto da mensagem (suporta variáveis como {{primeiro_nome}}, {{reserva}}, {{data_retirada}}, {{valor_total}}).' },
        ativo: { type: 'boolean', description: 'true para ativar disparo automático n8n neste status; false para desativar.' },
        restaurarPadrao: { type: 'boolean', description: 'true para restaurar o texto e status padrão deste tipo de evento.' },
      },
      required: ['status'],
    },
  },
  {
    name: 'configurar_webhook_n8n',
    description:
      'Configura a URL do webhook do n8n, segredo opcional (header X-Webhook-Secret) e regras de disparo automático para eventos da Base de Movimentações.',
    inputSchema: {
      type: 'object',
      properties: {
        webhookUrl: { type: 'string', description: 'URL http/https do webhook n8n. Envie vazio "" para limpar.' },
        webhookEnabled: { type: 'boolean', description: 'Habilitar/desabilitar integração com o webhook.' },
        autoDispatchOnLiveEvents: {
          type: 'boolean',
          description: 'Disparar automaticamente quando um novo evento ao vivo acontecer nos status ativos.',
        },
        webhookSecret: { type: 'string', description: 'Segredo opcional enviado no header X-Webhook-Secret.' },
        limparSegredo: { type: 'boolean', description: 'true para remover o segredo cadastrado.' },
      },
    },
  },
  {
    name: 'disparar_webhook_n8n',
    description:
      'Dispara manualmente o webhook do n8n enviando todos os dados do cliente, reserva, valores e mensagem renderizada: modo TEST (exemplo), SINGLE (1 evento por eventId ou resNumber) ou BULK (lote de até 25 eventos).',
    inputSchema: {
      type: 'object',
      properties: {
        modo: {
          type: 'string',
          enum: ['TEST', 'SINGLE', 'BULK'],
          description: 'TEST testa conexão com o n8n; SINGLE envia 1 evento; BULK envia até 25 eventos filtrados ou selecionados.',
        },
        tipoEvento: {
          type: 'string',
          enum: ['ALL', ...ALL_RESERVATION_EVENT_TYPES],
          description: 'Para TEST: status simulado (padrão CANCELADA). Para BULK: filtra por tipo de evento.',
        },
        eventId: { type: 'string', description: 'Para SINGLE: ID do evento em ReservationEvent.' },
        resNumber: { type: 'string', description: 'Para SINGLE (alternativo ao eventId): busca o evento mais recente da reserva.' },
        eventIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Para BULK: lista explícita de eventIds (máx. 25).',
        },
        somenteReativacao: { type: 'boolean', description: 'Para BULK sem eventIds: filtra apenas leads de reativação.' },
        dataInicio: { type: 'string', description: 'Para BULK sem eventIds: data inicial BRT (YYYY-MM-DD).' },
        dataFim: { type: 'string', description: 'Para BULK sem eventIds: data final BRT (YYYY-MM-DD).' },
        limit: { type: 'number', description: 'Para BULK sem eventIds: quantidade máxima de disparos (padrão 10, máx. 25).' },
      },
    },
  },
  {
    name: 'listar_promocoes_cid',
    description:
      'Lista todas as promoções por CID (somente POA / Balcão) cadastradas no /painel/promocoes, com desconto até X%, validade, status da faixa na seleção de carros e regras de elegibilidade.',
    inputSchema: {
      type: 'object',
      properties: {
        apenasAtivas: { type: 'boolean', description: 'true = retorna somente promoções ativas no site.' },
      },
    },
  },
  {
    name: 'gerenciar_promocao_cid',
    description:
      'Cria, edita, ativa ou pausa uma promoção por CID (somente tarifa POA / Balcão) exibida como faixa "Aplicar promoção" na seleção de veículos. Não aceita CIDs ETO (56935466 / 56935495).',
    inputSchema: {
      type: 'object',
      properties: {
        acao: { type: 'string', enum: ['CRIAR', 'ATUALIZAR', 'ATIVAR', 'DESATIVAR'], description: 'Ação desejada (padrão ATUALIZAR se informar id, senão CRIAR).' },
        id: { type: 'string', description: 'ID da promoção existente (obrigatório para ATUALIZAR, ATIVAR, DESATIVAR).' },
        titulo: { type: 'string', description: 'Título da promoção (obrigatório ao criar).' },
        subtitulo: { type: 'string', description: 'Subtítulo opcional.' },
        descricao: { type: 'string', description: 'Descrição / regras gerais.' },
        contractID: { type: 'string', description: 'CID oficial da Europcar XRS (somente POA). Ex.: 55138134.' },
        descontoMaximoPercent: { type: 'number', description: 'Percentual "até X%" exibido na faixa.' },
        dataInicio: { type: 'string', description: 'Início de vigência (YYYY-MM-DD).' },
        dataFim: { type: 'string', description: 'Fim de vigência (YYYY-MM-DD).' },
        bannerAtivo: { type: 'boolean', description: 'Exibir faixa na seleção de veículos.' },
        textoBanner: { type: 'string', description: 'Texto personalizado da faixa na seleção de carros.' },
        textoBotao: { type: 'string', description: 'Texto do link/botão da faixa (padrão: Aplicar promoção).' },
        paises: { type: 'array', items: { type: 'string' }, description: 'Lista de códigos ISO de país (ex.: ["PT","ES"]). Vazio = todos.' },
        estacoes: { type: 'array', items: { type: 'string' }, description: 'Lista de códigos de estação (ex.: ["LIST01"]). Vazio = todas.' },
        minDiarias: { type: 'number', description: 'Mínimo de diárias.' },
        maxDiarias: { type: 'number', description: 'Máximo de diárias.' },
        retiradaInicio: { type: 'string', description: 'Data mínima de retirada (YYYY-MM-DD).' },
        retiradaFim: { type: 'string', description: 'Data máxima de retirada (YYYY-MM-DD).' },
        termos: { type: 'string', description: 'Texto das condições/asterisco.' },
      },
    },
  },
];

export const MOVIMENTACOES_MCP_TOOL_NAMES = new Set(MOVIMENTACOES_MCP_TOOLS.map((t) => t.name));
