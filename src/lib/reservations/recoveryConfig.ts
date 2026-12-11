import type { ReservationEventType } from '@/lib/reservations/reservationEventBuilder';

export const MOVIMENTACOES_RECOVERY_CONFIG_KEY = 'MOVIMENTACOES_RECOVERY_CONFIG';

export const ALL_RESERVATION_EVENT_TYPES: ReservationEventType[] = [
  'CANCELADA',
  'NO_SHOW',
  'PIX_GERADO',
  'ON_REQUEST_RECUSADA',
  'EMITIDA',
  'PIX_PAGO',
  'ON_REQUEST_APROVADA',
  'ALTERADA',
  'CHECKOUT',
  'STATUS_ATUALIZADO',
];

export const RECOVERY_TEMPLATE_VARIABLES: { token: string; description: string }[] = [
  { token: '{{primeiro_nome}}', description: 'Primeiro nome do cliente' },
  { token: '{{nome_completo}}', description: 'Nome completo do cliente' },
  { token: '{{email}}', description: 'E-mail do cliente' },
  { token: '{{telefone}}', description: 'Telefone do cliente' },
  { token: '{{reserva}}', description: 'Número da reserva Europcar (resNumber)' },
  { token: '{{pedido}}', description: 'Código interno do pedido' },
  { token: '{{status_evento}}', description: 'Nome amigável do status do evento' },
  { token: '{{motivo}}', description: 'Motivo / detalhe registrado' },
  { token: '{{estacao_retirada}}', description: 'Código da loja de retirada' },
  { token: '{{estacao_devolucao}}', description: 'Código da loja de devolução' },
  { token: '{{data_retirada}}', description: 'Data de retirada (dd/mm/aaaa)' },
  { token: '{{data_devolucao}}', description: 'Data de devolução (dd/mm/aaaa)' },
  { token: '{{categoria}}', description: 'Categoria ACRISS do carro' },
  { token: '{{veiculo}}', description: 'Modelo/nome do veículo' },
  { token: '{{tarifa}}', description: 'Tarifa (ETO / ETO_ZERO / POA)' },
  { token: '{{pagamento}}', description: 'Forma de pagamento' },
  { token: '{{valor_total}}', description: 'Valor total ao cliente em R$' },
  { token: '{{valor_original_xrs}}', description: 'Valor original XRS em R$' },
  { token: '{{cupom}}', description: 'Cupom aplicado (se houver)' },
];

export interface RecoveryStatusTemplate {
  enabled: boolean;
  label: string;
  message: string;
}

export interface MovimentacoesRecoveryConfig {
  webhookUrl: string;
  webhookEnabled: boolean;
  webhookSecret: string;
  autoDispatchOnLiveEvents: boolean;
  templates: Record<ReservationEventType, RecoveryStatusTemplate>;
}

export interface RecoveryEventLike {
  id?: string | null;
  eventKey?: string | null;
  eventType: ReservationEventType | string;
  eventAt?: Date | string | null;
  eventAtBrt?: string | null;
  source?: string | null;
  reason?: string | null;
  reservationId?: string | null;
  resNumber?: string | null;
  merchantOrderId?: string | null;
  previousStatus?: string | null;
  newStatus?: string | null;
  previousOpStatus?: string | null;
  newOpStatus?: string | null;
  customerName?: string | null;
  customerEmail?: string | null;
  customerPhone?: string | null;
  customerDocument?: string | null;
  pickupStation?: string | null;
  returnStation?: string | null;
  pickupDate?: string | null;
  returnDate?: string | null;
  carCategory?: string | null;
  carName?: string | null;
  contractId?: string | null;
  tariffType?: string | null;
  paymentMethod?: string | null;
  currency?: string | null;
  exchangeRate?: any;
  originalXrsBrl?: any;
  originalXrsLocal?: any;
  markupBaseBrl?: any;
  clientTotalBrl?: any;
  cieloPaidBrl?: any;
  onlineXrsBrl?: any;
  counterXrsBrl?: any;
  markupRealBrl?: any;
  markupRealPercent?: any;
  adminMarkupPercent?: any;
  couponCode?: string | null;
  couponDiscountBrl?: any;
  commissionBrl?: any;
  sellerId?: string | null;
  metadata?: any;
}

const DEFAULT_TEMPLATES: Record<ReservationEventType, RecoveryStatusTemplate> = {
  CANCELADA: {
    enabled: true,
    label: 'Cancelada',
    message:
      'Olá {{primeiro_nome}}! Aqui é da equipe Europcar Brasil. Vimos que a reserva {{reserva}} ({{estacao_retirada}}, retirada em {{data_retirada}}) acabou sendo cancelada. Aconteceu algum imprevisto com as datas ou pagamento? Posso verificar uma condição especial ou nova disponibilidade para você retomar sua viagem.',
  },
  NO_SHOW: {
    enabled: true,
    label: 'No-Show',
    message:
      'Olá {{primeiro_nome}}! Tudo bem? Identificamos que não houve retirada do veículo referente à reserva {{reserva}} ({{estacao_retirada}} em {{data_retirada}}). Caso ainda precise do carro ou tenha ocorrido atraso de voo, fale comigo aqui para avaliarmos uma remarcação rápida na Europcar Brasil.',
  },
  PIX_GERADO: {
    enabled: true,
    label: 'PIX Gerado (Pendente)',
    message:
      'Olá {{primeiro_nome}}! Sua pré-reserva {{pedido}} na Europcar Brasil ({{estacao_retirada}} em {{data_retirada}}, valor {{valor_total}}) ficou aguardando confirmação do PIX. Quer que eu gere um novo código PIX ou te ajude a concluir no cartão de crédito para garantir a tarifa?',
  },
  ON_REQUEST_RECUSADA: {
    enabled: true,
    label: 'On-Request Recusada',
    message:
      'Olá {{primeiro_nome}}! A loja {{estacao_retirada}} não tinha disponibilidade imediata na categoria {{categoria}} para {{data_retirada}} (reserva {{reserva}}). Já consigo consultar outras categorias ou horários disponíveis para não atrapalhar sua viagem. Posso te enviar as opções?',
  },
  EMITIDA: {
    enabled: false,
    label: 'Emitida',
    message:
      'Olá {{primeiro_nome}}! Parabéns pela reserva {{reserva}} na Europcar Brasil ({{estacao_retirada}}, retirada em {{data_retirada}}). Qualquer dúvida sobre documentos, seguro ou adicionais até a data da viagem, estou à disposição por aqui!',
  },
  PIX_PAGO: {
    enabled: false,
    label: 'PIX Pago',
    message:
      'Olá {{primeiro_nome}}! Confirmamos o pagamento via PIX da sua reserva {{reserva}} ({{estacao_retirada}}, {{data_retirada}}). Seu voucher já está garantido — conte comigo se precisar incluir algum opcional antes da retirada!',
  },
  ON_REQUEST_APROVADA: {
    enabled: false,
    label: 'On-Request Aprovada',
    message:
      'Ótima notícia, {{primeiro_nome}}! A loja {{estacao_retirada}} confirmou sua reserva {{reserva}} para {{data_retirada}}. Se precisar ajustar horário de voo ou algum acessório, me avise por aqui.',
  },
  ALTERADA: {
    enabled: false,
    label: 'Alterada',
    message:
      'Olá {{primeiro_nome}}! Registramos a atualização da sua reserva {{reserva}} ({{motivo}}). Confira os novos dados: retirada em {{estacao_retirada}} no dia {{data_retirada}} e devolução em {{data_devolucao}}. Qualquer ajuste extra, só me chamar!',
  },
  CHECKOUT: {
    enabled: false,
    label: 'Check-out (CO)',
    message:
      'Olá {{primeiro_nome}}! Vimos que você já retirou seu veículo da reserva {{reserva}} em {{estacao_retirada}}. Desejamos uma excelente viagem pela Europcar Brasil! Se precisar estender diárias ou de suporte, fale conosco.',
  },
  STATUS_ATUALIZADO: {
    enabled: false,
    label: 'Status Atualizado',
    message:
      'Olá {{primeiro_nome}}! Houve uma atualização na sua reserva {{reserva}} na Europcar Brasil ({{motivo}}). Caso precise de qualquer suporte sobre sua locação em {{estacao_retirada}}, estou à disposição!',
  },
};

export function getDefaultRecoveryConfig(): MovimentacoesRecoveryConfig {
  const templates = {} as Record<ReservationEventType, RecoveryStatusTemplate>;
  for (const key of ALL_RESERVATION_EVENT_TYPES) {
    templates[key] = { ...DEFAULT_TEMPLATES[key] };
  }
  return {
    webhookUrl: '',
    webhookEnabled: false,
    webhookSecret: '',
    autoDispatchOnLiveEvents: true,
    templates,
  };
}

export function mergeRecoveryConfig(raw: any): MovimentacoesRecoveryConfig {
  const defaults = getDefaultRecoveryConfig();
  if (!raw) return defaults;

  let parsed: any = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return defaults;
    }
  }
  if (!parsed || typeof parsed !== 'object') return defaults;

  const mergedTemplates = {} as Record<ReservationEventType, RecoveryStatusTemplate>;
  const rawTemplates = parsed.templates && typeof parsed.templates === 'object' ? parsed.templates : {};

  for (const key of ALL_RESERVATION_EVENT_TYPES) {
    const def = defaults.templates[key];
    const incoming = rawTemplates[key];
    if (incoming && typeof incoming === 'object') {
      mergedTemplates[key] = {
        enabled: typeof incoming.enabled === 'boolean' ? incoming.enabled : def.enabled,
        label: typeof incoming.label === 'string' && incoming.label.trim() ? incoming.label.trim() : def.label,
        message: typeof incoming.message === 'string' && incoming.message.trim() ? incoming.message : def.message,
      };
    } else {
      mergedTemplates[key] = { ...def };
    }
  }

  return {
    webhookUrl: typeof parsed.webhookUrl === 'string' ? parsed.webhookUrl.trim() : defaults.webhookUrl,
    webhookEnabled: typeof parsed.webhookEnabled === 'boolean' ? parsed.webhookEnabled : defaults.webhookEnabled,
    webhookSecret: typeof parsed.webhookSecret === 'string' ? parsed.webhookSecret.trim() : defaults.webhookSecret,
    autoDispatchOnLiveEvents:
      typeof parsed.autoDispatchOnLiveEvents === 'boolean'
        ? parsed.autoDispatchOnLiveEvents
        : defaults.autoDispatchOnLiveEvents,
    templates: mergedTemplates,
  };
}

export function isValidWebhookUrl(url: string): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function numOrNull(v: any): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function fmtBrlPlain(v: any): string {
  const n = numOrNull(v);
  if (n === null) return '—';
  const [intPart, decPart] = Math.abs(n).toFixed(2).split('.');
  const intFmt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${n < 0 ? '-' : ''}${intFmt},${decPart}`;
}

function fmtDateBrPlain(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

function toBrtDateTimeString(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  const dateObj = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dateObj.getTime())) return null;
  const brt = new Date(dateObj.getTime() - 3 * 60 * 60 * 1000);
  const iso = brt.toISOString();
  const [y, m, day] = iso.slice(0, 10).split('-');
  return `${day}/${m}/${y} ${iso.slice(11, 19)}`;
}

export function normalizeWhatsAppDigits(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let digits = String(phone).replace(/\D/g, '');
  if (!digits || digits.length < 8) return null;
  if (digits.length === 10 || digits.length === 11) {
    digits = `55${digits}`;
  }
  return digits;
}

export function buildWhatsAppRecoveryUrl(
  phone: string | null | undefined,
  renderedMessage: string
): string | null {
  const digits = normalizeWhatsAppDigits(phone);
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(renderedMessage || '')}`;
}

export function renderRecoveryMessage(
  template: string,
  event: RecoveryEventLike,
  statusLabelOverride?: string
): string {
  const fullName = (event.customerName || '').trim() || 'cliente';
  const firstName = fullName.split(/\s+/)[0] || 'cliente';
  const evType = String(event.eventType || 'STATUS_ATUALIZADO') as ReservationEventType;
  const statusLabel = statusLabelOverride || DEFAULT_TEMPLATES[evType]?.label || evType;

  const replacements: Record<string, string> = {
    '{{primeiro_nome}}': firstName,
    '{{nome_completo}}': fullName,
    '{{email}}': (event.customerEmail || '').trim() || '—',
    '{{telefone}}': (event.customerPhone || '').trim() || '—',
    '{{reserva}}': (event.resNumber || event.merchantOrderId || '').trim() || '—',
    '{{pedido}}': (event.merchantOrderId || '').trim() || '—',
    '{{status_evento}}': statusLabel,
    '{{motivo}}': (event.reason || '').trim() || 'atualização registrada',
    '{{estacao_retirada}}': (event.pickupStation || '').trim() || '—',
    '{{estacao_devolucao}}': (event.returnStation || event.pickupStation || '').trim() || '—',
    '{{data_retirada}}': fmtDateBrPlain(event.pickupDate),
    '{{data_devolucao}}': fmtDateBrPlain(event.returnDate),
    '{{categoria}}': (event.carCategory || '').trim() || '—',
    '{{veiculo}}': (event.carName || event.carCategory || '').trim() || '—',
    '{{tarifa}}': (event.tariffType || '').trim() || '—',
    '{{pagamento}}': (event.paymentMethod || '').trim() || '—',
    '{{valor_total}}': fmtBrlPlain(event.clientTotalBrl),
    '{{valor_original_xrs}}': fmtBrlPlain(event.originalXrsBrl),
    '{{cupom}}': (event.couponCode || '').trim() || '—',
  };

  let output = String(template || '');
  for (const [token, val] of Object.entries(replacements)) {
    output = output.split(token).join(val);
  }
  return output;
}

export type WebhookTriggerMode = 'AUTO' | 'MANUAL' | 'BULK' | 'TEST';

export function buildRecoveryWebhookPayload(
  event: RecoveryEventLike,
  config: MovimentacoesRecoveryConfig,
  trigger: WebhookTriggerMode
) {
  const evType = (String(event.eventType || 'STATUS_ATUALIZADO').toUpperCase()) as ReservationEventType;
  const tpl = config.templates[evType] || DEFAULT_TEMPLATES[evType] || DEFAULT_TEMPLATES.STATUS_ATUALIZADO;
  const renderedMessage = renderRecoveryMessage(tpl.message, event, tpl.label);
  const fullName = (event.customerName || '').trim() || null;
  const firstName = fullName ? fullName.split(/\s+/)[0] : null;
  const phoneDigits = normalizeWhatsAppDigits(event.customerPhone);
  const whatsappUrl = buildWhatsAppRecoveryUrl(event.customerPhone, renderedMessage);

  return {
    trigger,
    sentAt: new Date().toISOString(),
    event: {
      id: event.id || null,
      eventKey: event.eventKey || null,
      eventType: evType,
      eventLabel: tpl.label,
      eventAt: event.eventAt instanceof Date ? event.eventAt.toISOString() : event.eventAt || null,
      eventAtBrt: event.eventAtBrt || toBrtDateTimeString(event.eventAt),
      source: event.source || null,
      reason: event.reason || null,
      previousStatus: event.previousStatus || null,
      newStatus: event.newStatus || null,
      previousOpStatus: event.previousOpStatus || null,
      newOpStatus: event.newOpStatus || null,
    },
    customer: {
      name: fullName,
      firstName,
      email: event.customerEmail || null,
      phone: event.customerPhone || null,
      phoneDigits,
      whatsappUrl,
      document: event.customerDocument || null,
    },
    reservation: {
      reservationId: event.reservationId || null,
      resNumber: event.resNumber || null,
      merchantOrderId: event.merchantOrderId || null,
      pickupStation: event.pickupStation || null,
      returnStation: event.returnStation || null,
      pickupDate: event.pickupDate || null,
      returnDate: event.returnDate || null,
      pickupDateBr: fmtDateBrPlain(event.pickupDate),
      returnDateBr: fmtDateBrPlain(event.returnDate),
      carCategory: event.carCategory || null,
      carName: event.carName || null,
      contractId: event.contractId || null,
      tariffType: event.tariffType || null,
      paymentMethod: event.paymentMethod || null,
      couponCode: event.couponCode || null,
      sellerId: event.sellerId || null,
    },
    financial: {
      currency: event.currency || null,
      exchangeRate: numOrNull(event.exchangeRate),
      originalXrsBrl: numOrNull(event.originalXrsBrl),
      originalXrsLocal: numOrNull(event.originalXrsLocal),
      markupBaseBrl: numOrNull(event.markupBaseBrl),
      clientTotalBrl: numOrNull(event.clientTotalBrl),
      cieloPaidBrl: numOrNull(event.cieloPaidBrl),
      onlineXrsBrl: numOrNull(event.onlineXrsBrl),
      counterXrsBrl: numOrNull(event.counterXrsBrl),
      markupRealBrl: numOrNull(event.markupRealBrl),
      markupRealPercent: numOrNull(event.markupRealPercent),
      adminMarkupPercent: numOrNull(event.adminMarkupPercent),
      couponDiscountBrl: numOrNull(event.couponDiscountBrl),
      commissionBrl: numOrNull(event.commissionBrl),
    },
    recovery: {
      templateEnabled: tpl.enabled,
      templateRaw: tpl.message,
      renderedMessage,
    },
    metadata: event.metadata ?? null,
  };
}
