export type CheckoutPopupCategory = 'security' | 'reward' | 'antifraud' | 'operational';
export type CheckoutPopupTrigger = 'ON_OPEN' | 'ON_PIX' | 'BOTH';

export interface CheckoutPopupDetailRow {
  label: string;
  value: string;
}

export interface CheckoutPopupItem {
  id: string;
  templateKey?: string;
  category: CheckoutPopupCategory;
  trigger: CheckoutPopupTrigger;
  active: boolean;
  badgeText: string;
  title: string;
  message: string;
  details: CheckoutPopupDetailRow[];
  footnote?: string;
  requireAcknowledge: boolean;
  acknowledgeLabel: string;
  buttonText: string;
  startAt: string | null; // ISO string ou null (sem limite inicial)
  endAt: string | null;   // ISO string ou null (sem limite final)
  createdAt: string;
  updatedAt: string;
}

export const CHECKOUT_POPUPS_BLOCK_KEY = 'CHECKOUT_POPUP_ALERTS';

export const CHECKOUT_POPUP_TEMPLATES: Omit<CheckoutPopupItem, 'id' | 'createdAt' | 'updatedAt'>[] = [
  {
    templateKey: 'pix_dados_oficiais',
    category: 'security',
    trigger: 'BOTH',
    active: false,
    badgeText: 'Verificação Oficial PIX',
    title: 'Confira os dados da Europcar antes de pagar seu PIX',
    message:
      'Para sua total segurança, todos os pagamentos via PIX no site da Europcar Brasil são processados exclusivamente pela Cielo. Antes de confirmar no aplicativo do seu banco, confira se os dados do destinatário correspondem às informações abaixo:',
    details: [
      { label: 'Favorecido oficial', value: 'Europcar Brasil — Rental Line Locadora Ltda.' },
      { label: 'CNPJ oficial', value: '00.938.766/0001-11' },
      { label: 'Instituição processadora', value: 'Cielo S.A.' },
      { label: 'Ambiente seguro', value: 'www.europcar.com.br' },
    ],
    footnote:
      'Importante: caso o aplicativo do seu banco exiba nome de pessoa física ou CNPJ diferente do informado acima, cancele a operação imediatamente e fale com nossa central.',
    requireAcknowledge: true,
    acknowledgeLabel: 'Li e vou conferir o nome e o CNPJ da Europcar Brasil no aplicativo do meu banco.',
    buttonText: 'Confirmar e prosseguir para o pagamento',
    startAt: null,
    endAt: null,
  },
  {
    templateKey: 'voce_ganhou',
    category: 'reward',
    trigger: 'ON_OPEN',
    active: false,
    badgeText: 'Você Ganhou',
    title: 'Você ganhou condições especiais para pagar online!',
    message:
      'Sua cotação já desbloqueou nossas vantagens exclusivas para pagamento antecipado no site via PIX ou Cartão de Crédito:',
    details: [
      { label: 'Desconto imediato', value: 'Até 6% de economia sobre a tarifa de balcão' },
      { label: 'Reservas internacionais', value: 'Zero IOF pagando em Reais (R$) no Brasil' },
      { label: 'Parcelamento', value: 'Em até 6x sem juros no cartão de crédito' },
      { label: 'Tranquilidade', value: 'Confirmação prioritária da sua categoria' },
    ],
    footnote: 'Selecione Cartão de Crédito ou PIX na forma de pagamento para garantir o benefício.',
    requireAcknowledge: false,
    acknowledgeLabel: '',
    buttonText: 'Aproveitar meu benefício agora',
    startAt: null,
    endAt: null,
  },
  {
    templateKey: 'alerta_canais_oficiais',
    category: 'antifraud',
    trigger: 'ON_OPEN',
    active: false,
    badgeText: 'Comunicado de Segurança',
    title: 'A Europcar nunca solicita pagamentos extras por WhatsApp',
    message:
      'Todo o pagamento antecipado da sua locação é concluído exclusivamente dentro desta página oficial (europcar.com.br). Proteja seus dados observando nossas regras de atendimento:',
    details: [
      { label: 'Cobranças por mensagem', value: 'Jamais enviamos chaves PIX avulsas ou boletos via WhatsApp/SMS' },
      { label: 'Códigos de segurança', value: 'Nossa equipe nunca pede códigos recebidos no seu e-mail' },
      { label: 'E-mails oficiais', value: 'Enviados sempre a partir do domínio @europcar.com.br' },
    ],
    footnote: 'Em caso de qualquer contato suspeito, não realize transferências e consulte sua reserva diretamente no site.',
    requireAcknowledge: false,
    acknowledgeLabel: '',
    buttonText: 'Entendi, continuar no checkout seguro',
    startAt: null,
    endAt: null,
  },
  {
    templateKey: 'checklist_retirada',
    category: 'operational',
    trigger: 'ON_OPEN',
    active: false,
    badgeText: 'Prepare sua Viagem',
    title: 'Documentos obrigatórios para retirar seu veículo sem fila',
    message:
      'Falta pouco para confirmar sua reserva! Para garantir uma retirada rápida no balcão da agência, lembre-se de apresentar os documentos físicos originais no dia da locação:',
    details: [
      { label: 'Habilitação', value: 'CNH física original válida (e PID física quando exigida no destino)' },
      { label: 'Caução no balcão', value: 'Cartão de crédito físico em nome do condutor principal com limite disponível' },
      { label: 'Tolerância de horário', value: 'Reserva mantida por até 1 hora após o horário agendado (informe seu voo se aplicável)' },
    ],
    footnote: 'Documentos digitais no celular podem não ser aceitos pelas autoridades e balcões internacionais.',
    requireAcknowledge: false,
    acknowledgeLabel: '',
    buttonText: 'Perfeito, estou ciente',
    startAt: null,
    endAt: null,
  },
];

function cleanStr(val: any, maxLen = 600): string {
  return String(val ?? '')
    .replace(/[<>]/g, '') // bloqueia injeção de tags HTML
    .trim()
    .slice(0, maxLen);
}

function normalizeIsoDate(val: any): string | null {
  if (!val || typeof val !== 'string' || !val.trim()) return null;
  const d = new Date(val.trim());
  if (isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function sanitizePopupInput(
  raw: any,
  existing?: CheckoutPopupItem
): CheckoutPopupItem {
  const nowIso = new Date().toISOString();
  const validCategories: CheckoutPopupCategory[] = ['security', 'reward', 'antifraud', 'operational'];
  const validTriggers: CheckoutPopupTrigger[] = ['ON_OPEN', 'ON_PIX', 'BOTH'];

  const category: CheckoutPopupCategory = validCategories.includes(raw?.category)
    ? raw.category
    : existing?.category || 'security';

  const trigger: CheckoutPopupTrigger = validTriggers.includes(raw?.trigger)
    ? raw.trigger
    : existing?.trigger || 'ON_OPEN';

  const rawDetails = Array.isArray(raw?.details) ? raw.details : existing?.details || [];
  const details: CheckoutPopupDetailRow[] = rawDetails
    .slice(0, 8)
    .map((r: any) => ({
      label: cleanStr(r?.label, 90),
      value: cleanStr(r?.value, 220),
    }))
    .filter((r: CheckoutPopupDetailRow) => r.label || r.value);

  const startAt = raw?.startAt !== undefined ? normalizeIsoDate(raw.startAt) : existing?.startAt ?? null;
  const endAt = raw?.endAt !== undefined ? normalizeIsoDate(raw.endAt) : existing?.endAt ?? null;

  return {
    id: existing?.id || cleanStr(raw?.id, 64) || `popup_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    templateKey: cleanStr(raw?.templateKey ?? existing?.templateKey ?? '', 64) || undefined,
    category,
    trigger,
    active: raw?.active !== undefined ? Boolean(raw.active) : existing?.active ?? false,
    badgeText: cleanStr(raw?.badgeText ?? existing?.badgeText ?? 'Aviso Importante', 80),
    title: cleanStr(raw?.title ?? existing?.title ?? 'Comunicado Europcar Brasil', 160),
    message: cleanStr(raw?.message ?? existing?.message ?? '', 1000),
    details,
    footnote: cleanStr(raw?.footnote ?? existing?.footnote ?? '', 400) || undefined,
    requireAcknowledge:
      raw?.requireAcknowledge !== undefined
        ? Boolean(raw.requireAcknowledge)
        : existing?.requireAcknowledge ?? false,
    acknowledgeLabel:
      cleanStr(
        raw?.acknowledgeLabel ??
          existing?.acknowledgeLabel ??
          'Confirmo que li as informações acima.',
        220
      ),
    buttonText: cleanStr(raw?.buttonText ?? existing?.buttonText ?? 'Entendi e continuar', 80),
    startAt,
    endAt,
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };
}

export function getPopupScheduleStatus(
  item: CheckoutPopupItem,
  now: Date = new Date()
): 'LIVE' | 'PAUSED' | 'SCHEDULED' | 'EXPIRED' {
  if (!item.active) return 'PAUSED';
  const nowMs = now.getTime();
  if (item.startAt) {
    const startMs = new Date(item.startAt).getTime();
    if (!isNaN(startMs) && nowMs < startMs) return 'SCHEDULED';
  }
  if (item.endAt) {
    const endMs = new Date(item.endAt).getTime();
    if (!isNaN(endMs) && nowMs > endMs) return 'EXPIRED';
  }
  return 'LIVE';
}

export function buildInitialSeededPopups(): CheckoutPopupItem[] {
  const nowIso = new Date().toISOString();
  return CHECKOUT_POPUP_TEMPLATES.map((tpl, idx) => ({
    ...tpl,
    id: `seed_${tpl.templateKey || idx}`,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));
}
