import {
  computeDisplayMetricsFromDb,
  computeNoMarkupItemsBrlFromChargeLines,
  computeRealMarkupAudit,
  parseNumOrNull,
  round2,
  type XrsQuoteBreakdown,
} from '@/lib/commissions/xrsNetExtractor';

export type ReservationEventType =
  | 'EMITIDA'
  | 'PIX_GERADO'
  | 'PIX_PAGO'
  | 'ON_REQUEST_APROVADA'
  | 'ON_REQUEST_RECUSADA'
  | 'ALTERADA'
  | 'CANCELADA'
  | 'CHECKOUT'
  | 'NO_SHOW'
  | 'STATUS_ATUALIZADO';

export type ReservationEventSource =
  | 'CHECKOUT'
  | 'PIX_STATUS'
  | 'CRON_SYNC_PIX'
  | 'MODIFY_API'
  | 'CANCEL_API'
  | 'SYNC_GREENWAY'
  | 'SYNC_ON_REQUEST'
  | 'ADMIN_PANEL'
  | 'MANUAL_BOOKING'
  | 'REENVIAR_XRS'
  | 'BACKFILL';

export interface ReservationSnapshotLike {
  id?: string | null;
  resNumber?: string | null;
  merchantOrderId?: string | null;
  customerData?: any;
  amountInCents?: number | null;
  status?: string | null;
  operationalStatus?: string | null;
  netAmount?: any;
  netCurrency?: string | null;
  markupAmount?: any;
  exchangeRate?: any;
  totalAmount?: any;
  totalAmountBrl?: any;
  xrsQuoteBreakdown?: any;
  createdAt?: Date | string | null;
  updatedAt?: Date | string | null;
}

export interface RecordReservationEventInput {
  reservation: ReservationSnapshotLike;
  eventType: ReservationEventType;
  source: ReservationEventSource | string;
  eventKey?: string | null;
  eventAt?: Date | string | null;
  reason?: string | null;
  previousStatus?: string | null;
  newStatus?: string | null;
  previousOpStatus?: string | null;
  newOpStatus?: string | null;
  commissionRate?: number;
  couponDiscountOverrideBrl?: number | null;
  metadata?: Record<string, any> | null;
}

export interface ReservationEventInsertData {
  eventKey?: string;
  eventType: ReservationEventType;
  eventAt: Date;
  source: string;
  reason: string | null;
  reservationId: string | null;
  resNumber: string | null;
  merchantOrderId: string | null;
  previousStatus: string | null;
  newStatus: string | null;
  previousOpStatus: string | null;
  newOpStatus: string | null;
  customerName: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  customerDocument: string | null;
  pickupStation: string | null;
  returnStation: string | null;
  pickupDate: string | null;
  returnDate: string | null;
  carCategory: string | null;
  carName: string | null;
  contractId: string | null;
  tariffType: string | null;
  paymentMethod: string | null;
  currency: string | null;
  exchangeRate: number | null;
  originalXrsBrl: number | null;
  originalXrsLocal: number | null;
  markupBaseBrl: number | null;
  clientTotalBrl: number | null;
  cieloPaidBrl: number | null;
  onlineXrsBrl: number | null;
  counterXrsBrl: number | null;
  markupRealBrl: number | null;
  markupRealPercent: number | null;
  adminMarkupPercent: number | null;
  couponCode: string | null;
  couponDiscountBrl: number | null;
  commissionBrl: number | null;
  sellerId: string | null;
  metadata?: any;
}

export function parseCustomerDataSafe(cd: any): Record<string, any> {
  if (!cd) return {};
  if (typeof cd === 'string') {
    const trimmed = cd.trim();
    if (!trimmed) return {};
    try {
      const parsed = JSON.parse(trimmed);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof cd === 'object' ? cd : {};
}

export function normalizeEventIsoDate(raw: any): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (/^\d{8}$/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.slice(0, 10);
  }
  const brMatch = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (brMatch) {
    return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
  }
  return null;
}

function cleanStr(v: any): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s ? s : null;
}

function classifyPaymentMethod(
  status: string,
  paymentMethod: string | null,
  hasCieloPaymentId: boolean
): 'PIX' | 'PIX_PENDING' | 'CREDIT_CARD' | 'BALCAO' {
  const pm = paymentMethod ? paymentMethod.trim().toUpperCase() : null;
  const st = (status || '').trim().toUpperCase();

  if (pm === 'PIX' || st === 'PENDING_PIX' || (hasCieloPaymentId && st === 'PENDING_PIX')) {
    if (st === 'PENDING_PIX') return 'PIX_PENDING';
    return 'PIX';
  }
  if (pm === 'CREDIT' || pm === 'CREDIT_CARD' || (st === 'CONFIRMED_PREPAID' && pm !== 'PIX')) {
    return 'CREDIT_CARD';
  }
  if (pm === 'BALCAO' || st === 'CONFIRMED_NON_PREPAID') {
    return 'BALCAO';
  }
  return st === 'CONFIRMED_PREPAID' ? 'CREDIT_CARD' : 'BALCAO';
}

/**
 * Converte transição de status / operationalStatus (XRS Greenway) para o tipo de evento padronizado.
 */
export function mapOperationalStatusToEventType(params: {
  previousStatus?: string | null;
  newStatus?: string | null;
  previousOpStatus?: string | null;
  newOpStatus?: string | null;
  amountChanged?: boolean;
}): ReservationEventType {
  const prevStatus = (params.previousStatus || '').trim().toUpperCase();
  const nextStatus = (params.newStatus || '').trim().toUpperCase();
  const prevOp = (params.previousOpStatus || '').trim().toUpperCase();
  const nextOp = (params.newOpStatus || '').trim().toUpperCase();

  if (nextStatus === 'ON_REQUEST_REJECTED' && prevStatus !== 'ON_REQUEST_REJECTED') {
    return 'ON_REQUEST_RECUSADA';
  }
  if (
    (nextStatus === 'CANCELLED' && prevStatus !== 'CANCELLED') ||
    ((nextOp === 'CC' || nextOp === 'CP') && prevOp !== 'CC' && prevOp !== 'CP')
  ) {
    return 'CANCELADA';
  }
  if (nextOp === 'CO' && prevOp !== 'CO') {
    return 'CHECKOUT';
  }
  if (nextOp === 'NS' && prevOp !== 'NS') {
    return 'NO_SHOW';
  }
  if (
    prevStatus === 'ON_REQUEST' &&
    (nextStatus === 'CONFIRMED' || nextStatus === 'CONFIRMED_PREPAID' || nextStatus === 'CONFIRMED_NON_PREPAID')
  ) {
    return 'ON_REQUEST_APROVADA';
  }
  if (params.amountChanged) {
    return 'ALTERADA';
  }
  return 'STATUS_ATUALIZADO';
}

/**
 * Monta um registro plano de ReservationEvent pronto para inserção no Postgres,
 * reutilizando as mesmas regras de auditoria de Markup Real do painel /painel/comissoes-xrs.
 */
export function buildReservationEventRecord(input: RecordReservationEventInput): ReservationEventInsertData {
  const { reservation } = input;
  const cd = parseCustomerDataSafe(reservation.customerData);
  const booking = cd.booking && typeof cd.booking === 'object' ? cd.booking : {};
  const car = booking.car && typeof booking.car === 'object' ? booking.car : {};

  const effectiveStatus = cleanStr(input.newStatus) ?? cleanStr(reservation.status) ?? 'CONFIRMED';
  const effectiveOpStatus = cleanStr(input.newOpStatus) ?? cleanStr(reservation.operationalStatus);

  const rawNome = cleanStr(cd.nome) || cleanStr(cd.name) || cleanStr(cd.firstName);
  const rawSobrenome = cleanStr(cd.sobrenome) || cleanStr(cd.lastName);
  const customerName = cleanStr([rawNome, rawSobrenome].filter(Boolean).join(' '));
  const customerEmail = cleanStr(cd.email);
  const customerPhone = cleanStr(cd.telefone || cd.phone || cd.whatsapp || cd.celular);
  const customerDocument = cleanStr(cd.cpf || cd.passport || cd.passaporte || cd.document);

  const pickupStation = cleanStr(booking.pickupStation || booking.pickupStationCode)?.toUpperCase() || null;
  const returnStation = cleanStr(booking.returnStation || booking.returnStationCode)?.toUpperCase() || pickupStation;
  const pickupDate = normalizeEventIsoDate(booking.pickupDateISO || booking.pickupDate);
  const returnDate = normalizeEventIsoDate(booking.returnDateISO || booking.returnDate);

  const carCategory = cleanStr(car.carCategoryCode || car.carCategorySample || car.category);
  const carName = cleanStr(car.name || car.model || car.carName || carCategory);

  const contractId = cleanStr(booking.contractID || booking.tariffContractId || cd.contractID);
  const rawPaymentMethod = cleanStr(cd.paymentMethod);
  const paymentMethod = classifyPaymentMethod(effectiveStatus, rawPaymentMethod, !!cd.cieloPaymentId);

  let tariffType: string | null = null;
  if (contractId === '56935495') {
    tariffType = 'ETO_ZERO';
  } else if (contractId === '56935466') {
    tariffType = 'ETO';
  } else if (booking.tariffType === 'ETO_ZERO' || (booking.tariffType === 'ETO' && booking.etoZeroExcess === true)) {
    tariffType = 'ETO_ZERO';
  } else if (booking.tariffType === 'ETO' || (booking.etoZeroExcess === false && contractId && contractId !== '57269673')) {
    tariffType = 'ETO';
  } else if (contractId === '57269673' || booking.tariffType === 'POA' || paymentMethod === 'BALCAO' || contractId) {
    tariffType = 'POA';
  }

  const isPoa = tariffType === 'POA' || paymentMethod === 'BALCAO';
  const isZeroExcess = tariffType === 'ETO_ZERO';

  const breakdown =
    reservation.xrsQuoteBreakdown && typeof reservation.xrsQuoteBreakdown === 'object'
      ? (reservation.xrsQuoteBreakdown as Partial<XrsQuoteBreakdown>)
      : null;

  const metrics = computeDisplayMetricsFromDb({
    netAmount: reservation.netAmount,
    netCurrency: reservation.netCurrency,
    markupAmount: reservation.markupAmount,
    exchangeRate: reservation.exchangeRate,
    totalAmount: reservation.totalAmount,
    totalAmountBrl: reservation.totalAmountBrl,
    xrsQuoteBreakdown: breakdown,
  });

  const split = cd.paymentSplit && typeof cd.paymentSplit === 'object' ? cd.paymentSplit : null;
  const splitNetTotalBrl = parseNumOrNull(split?.totalRateEstimateBRL ?? split?.netTotalBRL);
  const splitOnlineNetBrl = parseNumOrNull(split?.online?.netSubtotalBRL);
  const splitCounterNetBrl = parseNumOrNull(split?.counter?.netSubtotalBRL);

  const carTotalRateBrl = parseNumOrNull(car.totalRateEstimateInBookingCurrency);
  const carTotalRateLocal = parseNumOrNull(car.totalRateEstimate);
  const carCurrency = cleanStr(car.currency)?.toUpperCase() || null;
  const carExchangeRate = parseNumOrNull(car.exchangeRate);

  const cieloPaidBrl = reservation.amountInCents ? round2(Number(reservation.amountInCents) / 100) : 0;

  const totalXrsBrl = metrics.totalBrl ?? splitNetTotalBrl ?? carTotalRateBrl;
  const originalXrsLocalRaw = metrics.totalLocal ?? carTotalRateLocal;
  const originalXrsLocal = originalXrsLocalRaw !== null ? round2(originalXrsLocalRaw) : null;
  const currency = metrics.netCurrency ?? carCurrency;
  const exchangeRate = metrics.exchangeRate ?? carExchangeRate;

  const onlineDueBrlRaw = parseNumOrNull(breakdown?.onlineDueBrl) ?? splitOnlineNetBrl;
  const counterDueBrlRaw = parseNumOrNull(breakdown?.counterDueBrl) ?? splitCounterNetBrl;
  const onlineXrsBrl = onlineDueBrlRaw !== null ? round2(onlineDueBrlRaw) : null;
  const counterXrsBrl = counterDueBrlRaw !== null ? round2(counterDueBrlRaw) : null;

  const chargeLines = Array.isArray(breakdown?.chargeLines) ? breakdown.chargeLines : [];
  const noMarkupItemsBrl = computeNoMarkupItemsBrlFromChargeLines(chargeLines, isZeroExcess);

  const rawAdminMarkup = parseNumOrNull(split?.onlineMarkupPercent ?? cd.pricingSnapshot?.markupPercent);
  const adminMarkupPercent = isPoa ? 0 : rawAdminMarkup;

  const couponCode = cleanStr(cd.couponData?.code)?.toUpperCase() || null;
  const rawCouponDiscount =
    input.couponDiscountOverrideBrl ??
    parseNumOrNull(split?.coupon?.discountBRL ?? cd.couponData?.discountBRL) ??
    0;
  const couponDiscountBrl = round2(Math.max(0, rawCouponDiscount));

  const commissionRate = input.commissionRate ?? 7.5;

  const audit = computeRealMarkupAudit({
    isPoa,
    tipoPagamento: paymentMethod,
    status: effectiveStatus,
    commissionRate,
    totalXrsBrl,
    onlineDueBrl: onlineXrsBrl,
    counterDueBrl: counterXrsBrl,
    cieloPaidBrl,
    noMarkupItemsBrl,
    adminMarkupPercent,
    couponDiscountBrl,
  });

  const fallbackClientTotal =
    audit.clientTotalBrl ??
    parseNumOrNull(cd.totalAmountBRL ?? cd.originalAmountBRL) ??
    (cieloPaidBrl > 0 ? cieloPaidBrl : null);

  const eventAtDate =
    input.eventAt instanceof Date
      ? input.eventAt
      : input.eventAt
        ? new Date(input.eventAt)
        : new Date();
  const validEventAt = Number.isNaN(eventAtDate.getTime()) ? new Date() : eventAtDate;

  const sellerId = cleanStr(cd.sellerId || cd.seller?.id);

  const record: ReservationEventInsertData = {
    eventType: input.eventType,
    eventAt: validEventAt,
    source: String(input.source || 'UNKNOWN'),
    reason: cleanStr(input.reason),
    reservationId: cleanStr(reservation.id),
    resNumber: cleanStr(reservation.resNumber),
    merchantOrderId: cleanStr(reservation.merchantOrderId),
    previousStatus: cleanStr(input.previousStatus),
    newStatus: effectiveStatus,
    previousOpStatus: cleanStr(input.previousOpStatus),
    newOpStatus: effectiveOpStatus,
    customerName,
    customerEmail,
    customerPhone,
    customerDocument,
    pickupStation,
    returnStation,
    pickupDate,
    returnDate,
    carCategory,
    carName,
    contractId,
    tariffType,
    paymentMethod,
    currency,
    exchangeRate,
    originalXrsBrl: audit.originalXrsBrl,
    originalXrsLocal,
    markupBaseBrl: audit.markupBaseBrl,
    clientTotalBrl: fallbackClientTotal !== null ? round2(fallbackClientTotal) : null,
    cieloPaidBrl: round2(cieloPaidBrl),
    onlineXrsBrl,
    counterXrsBrl,
    markupRealBrl: audit.markupRealBrl,
    markupRealPercent: audit.markupRealPercent,
    adminMarkupPercent: audit.adminMarkupPercent,
    couponCode,
    couponDiscountBrl,
    commissionBrl: audit.comissaoBrl,
    sellerId,
  };

  if (cleanStr(input.eventKey)) {
    record.eventKey = cleanStr(input.eventKey)!;
  }
  if (input.metadata && Object.keys(input.metadata).length > 0) {
    record.metadata = input.metadata;
  }

  return record;
}
