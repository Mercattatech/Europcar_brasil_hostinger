import { parseStringPromise } from 'xml2js';
import { isExtraChargeLine, isSnowChainsCharge, type SplitLine } from '@/lib/europcar/paymentSplit';

export type XrsNetSource = 'BOOK_XRS' | 'LOG_XRS' | 'XRS_SEARCHBYID' | 'NOT_FOUND';

export interface XrsChargeLineBreakdown {
  chrgTy: string;
  auxK: string;
  chrgTyDesc: string;
  chrgPct: number | null;
  price: number;
  priceInBookingCurrency: number;
  payerSide: 'online' | 'counter';
  businessAccount: string | null;
  dvrName: string | null;
}

export interface XrsPayerBreakdown {
  side: 'online' | 'counter';
  businessAccount: string | null;
  dvrName: string | null;
  dueLocal: number;
  dueBrl: number;
}

export interface XrsInsuranceBreakdown {
  code: string;
  descr: string;
  type: 'I' | 'M' | 'O' | string;
  dailyPrice: number | null;
  dailyPriceBrl: number | null;
  rentalPriceAI: number | null;
  rentalPriceBrlAI: number | null;
  excessLocal: number | null;
  excessBrl: number | null;
}

export interface XrsEquipmentBreakdown {
  code: string;
  descr: string;
  qty: number;
  type: string;
  dailyPrice: number | null;
  dailyPriceBrl: number | null;
  rentalPriceAI: number | null;
  rentalPriceBrlAI: number | null;
}

export interface XrsQuoteRawSnapshot {
  xrsBasePrice: string | null;
  basePrice: string | null;
  totalRateEstimate: string | null;
  totalRateEstimateInBookingCurrency: string | null;
  totalRateEstimateInRentingCurrency: string | null;
  currency: string | null;
  bookingCurrencyOfTotalRateEstimate: string | null;
  rentingCurrencyOfTotalRateEstimate: string | null;
  exchangeRate: string | null;
  isPrepaid: string | null;
  isPriceSecret: string | null;
  areTaxesIncluded: string | null;
}

export interface XrsQuoteBreakdown {
  version: 1;
  source: XrsNetSource;
  capturedAt: string;
  netAvailable: boolean;
  reason?: string;
  resNumber: string | null;
  xrsStatusCode: string | null;
  quoteRaw: XrsQuoteRawSnapshot;
  chargeLines: XrsChargeLineBreakdown[];
  payers: XrsPayerBreakdown[];
  onlineDueLocal: number | null;
  onlineDueBrl: number | null;
  counterDueLocal: number | null;
  counterDueBrl: number | null;
  includedInsurances: XrsInsuranceBreakdown[];
  mandatoryInsurances: XrsInsuranceBreakdown[];
  optionalInsurances: XrsInsuranceBreakdown[];
  equipments: XrsEquipmentBreakdown[];
}

export interface ExtractedXrsNetResult {
  hasValidNet: boolean;
  netAmount: number | null;
  netCurrency: string | null;
  markupAmount: number | null;
  exchangeRate: number | null;
  totalAmount: number | null;
  totalAmountBrl: number | null;
  netBrl: number | null;
  markupBrl: number | null;
  markupPercent: number | null;
  xrsStatusCode: string | null;
  breakdown: XrsQuoteBreakdown;
}

export interface DbXrsRowLike {
  netAmount?: any;
  netCurrency?: string | null;
  markupAmount?: any;
  exchangeRate?: any;
  totalAmount?: any;
  totalAmountBrl?: any;
  xrsQuoteBreakdown?: any;
}

export interface DisplayMetricsFromDb {
  hasNet: boolean;
  netLocal: number | null;
  netCurrency: string | null;
  netBrl: number | null;
  markupLocal: number | null;
  markupBrl: number | null;
  totalLocal: number | null;
  totalBrl: number | null;
  exchangeRate: number | null;
  markupPercent: number | null;
}

export function parseNumOrNull(v: any): number | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  if (!s) return null;
  const n = parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function round6(n: number): number {
  return Math.round((n + Number.EPSILON) * 1_000_000) / 1_000_000;
}

function attrsOf(node: any): Record<string, any> {
  if (!node || typeof node !== 'object') return {};
  return node.$ && typeof node.$ === 'object' ? node.$ : node;
}

function asArray<T>(v: T | T[] | undefined | null): T[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

function strOrNull(v: any): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s ? s : null;
}

function parseInsuranceItem(raw: any): XrsInsuranceBreakdown {
  const a = attrsOf(raw);
  return {
    code: String(a.code || '').trim().toUpperCase(),
    descr: String(a.descr || a.description || '').trim(),
    type: String(a.type || '').trim().toUpperCase(),
    dailyPrice: parseNumOrNull(a.price),
    dailyPriceBrl: parseNumOrNull(a.priceInBookingCurrency),
    rentalPriceAI: parseNumOrNull(a.rentalPriceAI),
    rentalPriceBrlAI: parseNumOrNull(a.rentalPriceInBookingCurrencyAI),
    excessLocal: parseNumOrNull(a.excessWithPOM),
    excessBrl: parseNumOrNull(a.bkExcessWithPOM),
  };
}

function parseEquipmentItem(raw: any): XrsEquipmentBreakdown {
  const a = attrsOf(raw);
  const qtyRaw = parseNumOrNull(a.qty ?? a.quantity);
  return {
    code: String(a.code || '').trim().toUpperCase(),
    descr: String(a.descr || a.description || '').trim(),
    qty: qtyRaw !== null && qtyRaw > 0 ? qtyRaw : 1,
    type: String(a.type || '').trim().toUpperCase(),
    dailyPrice: parseNumOrNull(a.price),
    dailyPriceBrl: parseNumOrNull(a.priceInBookingCurrency),
    rentalPriceAI: parseNumOrNull(a.rentalPriceAI),
    rentalPriceBrlAI: parseNumOrNull(a.rentalPriceInBookingCurrencyAI),
  };
}

/**
 * Extrai todos os valores oficiais do nó <reservation> devolvido pelo XRS.
 * Regras seguidas:
 * - NET e markup vêm exclusivamente de quote.xrsBasePrice e quote.totalRateEstimate (nunca estimados de markup%).
 * - Opcionais (<insurance type="O">) são listados à parte com price (diária) e rentalPriceAI (total) separados, sem alterar Net/Total.
 * - Subtração totalRateEstimate - xrsBasePrice e multiplicação pelo exchangeRate acontecem antes do arredondamento final para exibição.
 * - Quando não há xrsBasePrice, netAmount/markupAmount ficam null (Regra 5: net indisponível).
 */
export function extractXrsNetFromReservationNode(
  resNode: any,
  source: Exclude<XrsNetSource, 'NOT_FOUND'> = 'BOOK_XRS'
): ExtractedXrsNetResult | null {
  if (!resNode || typeof resNode !== 'object') return null;

  const resAttrs = attrsOf(resNode);
  const resNumber = strOrNull(resAttrs.resNumber);
  const xrsStatusCode = strOrNull(resAttrs.statusCode)?.toUpperCase() ?? null;

  const quote = resNode.quote;
  if (!quote || typeof quote !== 'object') return null;
  const q = attrsOf(quote);

  const xrsBasePriceRaw = parseNumOrNull(q.xrsBasePrice);
  const totalRateEstimateRaw = parseNumOrNull(q.totalRateEstimate ?? q.totalRateEstimateInRentingCurrency);
  const totalRateEstimateBrlRaw = parseNumOrNull(q.totalRateEstimateInBookingCurrency);
  const currency = strOrNull(q.currency || q.rentingCurrencyOfTotalRateEstimate)?.toUpperCase() ?? null;
  const bookingCurrency = strOrNull(q.bookingCurrencyOfTotalRateEstimate || q.bookingCurrency)?.toUpperCase() ?? 'BRL';

  let exchangeRateRaw = parseNumOrNull(q.exchangeRate);
  if (exchangeRateRaw === null && currency === 'BRL') {
    exchangeRateRaw = 1;
  }

  const hasValidNet =
    xrsBasePriceRaw !== null &&
    xrsBasePriceRaw > 0 &&
    totalRateEstimateRaw !== null &&
    totalRateEstimateRaw > 0;

  let netAmount: number | null = null;
  let markupAmount: number | null = null;
  let netBrl: number | null = null;
  let markupBrl: number | null = null;
  let markupPercent: number | null = null;

  const totalAmount = totalRateEstimateRaw !== null ? round2(totalRateEstimateRaw) : null;
  const totalAmountBrl =
    totalRateEstimateBrlRaw !== null
      ? round2(totalRateEstimateBrlRaw)
      : totalRateEstimateRaw !== null && exchangeRateRaw !== null
        ? round2(totalRateEstimateRaw * exchangeRateRaw)
        : null;

  if (hasValidNet) {
    // Subtrair e converter antes de arredondar (Regra 4)
    const rawMarkup = totalRateEstimateRaw! - xrsBasePriceRaw!;
    netAmount = round2(xrsBasePriceRaw!);
    markupAmount = round2(rawMarkup);
    markupPercent = round2((rawMarkup / xrsBasePriceRaw!) * 100);

    if (exchangeRateRaw !== null) {
      netBrl = round2(xrsBasePriceRaw! * exchangeRateRaw);
      markupBrl = round2(rawMarkup * exchangeRateRaw);
    } else if (currency === 'BRL') {
      netBrl = netAmount;
      markupBrl = markupAmount;
    }
  }

  // Separação das chargeLines
  const chargeLines: XrsChargeLineBreakdown[] = asArray(quote?.chargeList?.chargeLine).map((raw) => {
    const a = attrsOf(raw);
    const payer = attrsOf(raw?.payer);
    const ba = strOrNull(payer.ba);
    const dvrName = strOrNull(payer.dvrName);
    return {
      chrgTy: String(a.chrgTy || '').trim(),
      auxK: String(a.auxK || '').trim().toUpperCase(),
      chrgTyDesc: String(a.chrgTyDesc || '').trim(),
      chrgPct: parseNumOrNull(a.chrgPct),
      price: round2(parseNumOrNull(a.price) ?? 0),
      priceInBookingCurrency: round2(parseNumOrNull(a.priceInBookingCurrency) ?? 0),
      payerSide: ba ? 'online' : 'counter',
      businessAccount: ba,
      dvrName,
    };
  });

  // Separação do payerList (Online BA vs Balcão Condutor)
  let onlineDueLocal: number | null = null;
  let onlineDueBrl: number | null = null;
  let counterDueLocal: number | null = null;
  let counterDueBrl: number | null = null;

  const payers: XrsPayerBreakdown[] = asArray(quote?.payerList?.payer).map((raw) => {
    const a = attrsOf(raw);
    const ba = strOrNull(a.ba);
    const dvrName = strOrNull(a.dvrName);
    const dueLocal = round2(parseNumOrNull(a.dueToPayInRentingCurrency ?? a.dueToPay) ?? 0);
    const dueBrl = round2(parseNumOrNull(a.dueToPayInBookingCurrency) ?? 0);
    const side: 'online' | 'counter' = ba ? 'online' : 'counter';
    if (side === 'online') {
      onlineDueLocal = round2((onlineDueLocal ?? 0) + dueLocal);
      onlineDueBrl = round2((onlineDueBrl ?? 0) + dueBrl);
    } else {
      counterDueLocal = round2((counterDueLocal ?? 0) + dueLocal);
      counterDueBrl = round2((counterDueBrl ?? 0) + dueBrl);
    }
    return { side, businessAccount: ba, dvrName, dueLocal, dueBrl };
  });

  // Separação do insuranceList por type: I (Incluso), M (Mandatório), O (Opcional)
  const includedInsurances: XrsInsuranceBreakdown[] = [];
  const mandatoryInsurances: XrsInsuranceBreakdown[] = [];
  const optionalInsurances: XrsInsuranceBreakdown[] = [];

  for (const rawIns of asArray(quote?.insuranceList?.insurance)) {
    const item = parseInsuranceItem(rawIns);
    if (item.type === 'I') includedInsurances.push(item);
    else if (item.type === 'M') mandatoryInsurances.push(item);
    else optionalInsurances.push(item);
  }

  // Equipamentos (quando retornados em quote.equipmentList ou reservation.equipmentList)
  const rawEqs = asArray(quote?.equipmentList?.equipment).length > 0
    ? asArray(quote?.equipmentList?.equipment)
    : asArray(resNode?.equipmentList?.equipment);
  const equipments: XrsEquipmentBreakdown[] = rawEqs.map(parseEquipmentItem);

  const exchangeRateRounded = exchangeRateRaw !== null ? round6(exchangeRateRaw) : null;

  const breakdown: XrsQuoteBreakdown = {
    version: 1,
    source,
    capturedAt: new Date().toISOString(),
    netAvailable: hasValidNet,
    ...(hasValidNet ? {} : { reason: 'xrsBasePrice ausente no XML do XRS' }),
    resNumber,
    xrsStatusCode,
    quoteRaw: {
      xrsBasePrice: strOrNull(q.xrsBasePrice),
      basePrice: strOrNull(q.basePrice),
      totalRateEstimate: strOrNull(q.totalRateEstimate),
      totalRateEstimateInBookingCurrency: strOrNull(q.totalRateEstimateInBookingCurrency),
      totalRateEstimateInRentingCurrency: strOrNull(q.totalRateEstimateInRentingCurrency),
      currency,
      bookingCurrencyOfTotalRateEstimate: bookingCurrency,
      rentingCurrencyOfTotalRateEstimate: strOrNull(q.rentingCurrencyOfTotalRateEstimate)?.toUpperCase() ?? null,
      exchangeRate: strOrNull(q.exchangeRate),
      isPrepaid: strOrNull(q.isPrepaid),
      isPriceSecret: strOrNull(q.isPriceSecret),
      areTaxesIncluded: strOrNull(q.areTaxesIncluded),
    },
    chargeLines,
    payers,
    onlineDueLocal,
    onlineDueBrl,
    counterDueLocal,
    counterDueBrl,
    includedInsurances,
    mandatoryInsurances,
    optionalInsurances,
    equipments,
  };

  return {
    hasValidNet,
    netAmount,
    netCurrency: currency,
    markupAmount,
    exchangeRate: exchangeRateRounded,
    totalAmount,
    totalAmountBrl,
    netBrl,
    markupBrl,
    markupPercent,
    xrsStatusCode,
    breakdown,
  };
}

/**
 * Faz parse do XML bruto retornado pelo XRS e extrai os valores de <reservation><quote>.
 */
export async function extractXrsNetFromXml(
  xml: string,
  expectedResNumber?: string,
  source: 'LOG_XRS' | 'XRS_SEARCHBYID' = 'LOG_XRS'
): Promise<ExtractedXrsNetResult | null> {
  if (!xml || typeof xml !== 'string' || !xml.includes('<quote')) return null;

  let parsed: any;
  try {
    parsed = await parseStringPromise(xml, { explicitArray: false });
  } catch {
    return null;
  }

  const sr = parsed?.message?.serviceResponse || parsed?.serviceResponse || parsed;
  const rawRes = sr?.reservation || sr?.reservationList?.reservation;
  const candidates = asArray(rawRes).filter(Boolean);
  if (candidates.length === 0) return null;

  let chosen = candidates[0];
  if (expectedResNumber) {
    const cleanTarget = String(expectedResNumber).trim();
    const matched = candidates.find((c) => String(attrsOf(c).resNumber || '').trim() === cleanTarget);
    if (!matched) {
      // Se o XML traz resNumber diferente do esperado, não associar por engano
      const firstNum = strOrNull(attrsOf(chosen).resNumber);
      if (firstNum && firstNum !== cleanTarget) return null;
    } else {
      chosen = matched;
    }
  }

  return extractXrsNetFromReservationNode(chosen, source);
}

/**
 * Calcula valores BRL e % markup para exibição lendo exclusivamente o snapshot gravado no banco.
 * Nunca consulta câmbio do dia e nunca estima net ausente.
 */
export function computeDisplayMetricsFromDb(row: DbXrsRowLike): DisplayMetricsFromDb {
  const netLocal = parseNumOrNull(row.netAmount);
  const markupLocal = parseNumOrNull(row.markupAmount);
  const totalLocal = parseNumOrNull(row.totalAmount);
  const totalAmountBrl = parseNumOrNull(row.totalAmountBrl);
  const netCurrency = row.netCurrency ? String(row.netCurrency).trim().toUpperCase() : null;

  let exchangeRate = parseNumOrNull(row.exchangeRate);
  if (exchangeRate === null && netCurrency === 'BRL') {
    exchangeRate = 1;
  }

  const hasNet = netLocal !== null && netLocal > 0 && markupLocal !== null;

  // Preferir atributos originais do quoteRaw se presentes no breakdown para respeitar Regra 4 (não arredondar antes de multiplicar pelo câmbio)
  const rawQuote = (row.xrsQuoteBreakdown && typeof row.xrsQuoteBreakdown === 'object')
    ? (row.xrsQuoteBreakdown as XrsQuoteBreakdown).quoteRaw
    : null;
  const rawXrsBase = rawQuote ? parseNumOrNull(rawQuote.xrsBasePrice) : null;
  const rawTotal = rawQuote ? parseNumOrNull(rawQuote.totalRateEstimate ?? rawQuote.totalRateEstimateInRentingCurrency) : null;
  const rawExch = rawQuote ? (parseNumOrNull(rawQuote.exchangeRate) ?? exchangeRate) : exchangeRate;

  let netBrl: number | null = null;
  let markupBrl: number | null = null;
  let markupPercent: number | null = null;

  if (hasNet) {
    const baseForCalc = rawXrsBase !== null && rawXrsBase > 0 ? rawXrsBase : netLocal!;
    const mkForCalc =
      rawXrsBase !== null && rawTotal !== null && rawXrsBase > 0 && rawTotal > 0
        ? rawTotal - rawXrsBase
        : markupLocal!;
    const fxForCalc = rawExch ?? exchangeRate;

    markupPercent = baseForCalc > 0 ? round2((mkForCalc / baseForCalc) * 100) : null;

    if (fxForCalc !== null) {
      netBrl = round2(baseForCalc * fxForCalc);
      markupBrl = round2(mkForCalc * fxForCalc);
    } else if (netCurrency === 'BRL') {
      netBrl = round2(baseForCalc);
      markupBrl = round2(mkForCalc);
    }
  }

  const totalBrl =
    totalAmountBrl !== null
      ? round2(totalAmountBrl)
      : totalLocal !== null && exchangeRate !== null
        ? round2(totalLocal * exchangeRate)
        : netCurrency === 'BRL' && totalLocal !== null
          ? round2(totalLocal)
          : null;

  return {
    hasNet,
    netLocal: hasNet ? round2(netLocal!) : null,
    netCurrency,
    netBrl,
    markupLocal: hasNet ? round2(markupLocal!) : null,
    markupBrl,
    totalLocal: totalLocal !== null ? round2(totalLocal) : null,
    totalBrl,
    exchangeRate,
    markupPercent,
  };
}

/**
 * Converte o resultado extraído no objeto pronto para persistir no Prisma (LocalReservation).
 */
export function toPrismaXrsNetData(extracted: ExtractedXrsNetResult) {
  return {
    netAmount: extracted.netAmount,
    netCurrency: extracted.netCurrency,
    markupAmount: extracted.markupAmount,
    exchangeRate: extracted.exchangeRate,
    totalAmount: extracted.totalAmount,
    totalAmountBrl: extracted.totalAmountBrl,
    xrsQuoteBreakdown: extracted.breakdown as any,
  };
}

export type AuditMarkupStatus =
  | 'POA_NO_MARKUP'
  | 'NET_UNAVAILABLE'
  | 'MATCH'
  | 'DIVERGENT'
  | 'NO_ADMIN_RECORD';

export type DivergenceReasonCode =
  | 'NONE'
  | 'ONLINE_ONLY_MARKUP'
  | 'EXTRAS_OR_SNOW_ZERO'
  | 'LOWER_THAN_SET_MARKUP'
  | 'HIGHER_THAN_SET_MARKUP';

export interface RealMarkupAuditParams {
  isPoa: boolean;
  tipoPagamento: 'CREDIT_CARD' | 'PIX' | 'BALCAO' | 'PIX_PENDING';
  status: string;
  commissionRate: number;
  totalXrsBrl: number | null;
  onlineDueBrl: number | null;
  counterDueBrl: number | null;
  cieloPaidBrl: number;
  noMarkupItemsBrl?: number;
  adminMarkupPercent?: number | null;
  couponDiscountBrl?: number;
}

export interface RealMarkupAuditResult {
  hasNet: boolean;
  originalXrsBrl: number | null;
  markupBaseBrl: number | null;
  noMarkupItemsBrl: number;
  clientTotalBrl: number | null;
  markupRealBrl: number | null;
  markupBeforeCouponBrl: number | null;
  markupRealPercent: number | null;
  markupBeforeCouponPercent: number | null;
  adminMarkupPercent: number | null;
  expectedMarkupBrl: number | null;
  diffPercentPoints: number | null;
  auditStatus: AuditMarkupStatus;
  divergenceReasonCode: DivergenceReasonCode;
  divergenceShortLabel: string | null;
  divergenceExplanation: string | null;
  baseComissaoBrl: number | null;
  comissaoBrl: number;
}

/**
 * Soma em BRL os itens das chargeLines do XRS que NÃO recebem markup comercial (0% margem):
 * - Extras opcionais (cadeira de bebê, GPS, condutor adicional, proteções extras)
 * - Snow Chains obrigatórias no balcão (00700 / SNOW-IT / WINT) + IVA proporcional no balcão
 */
export function computeNoMarkupItemsBrlFromChargeLines(
  chargeLines: XrsChargeLineBreakdown[] | null | undefined,
  isZeroExcess = false
): number {
  if (!Array.isArray(chargeLines) || chargeLines.length === 0) return 0;

  let extrasBrl = 0;
  let snowPreVatBrl = 0;
  let counterVatPct = 0;
  let counterVatTotalBrl = 0;
  let counterNonVatBaseBrl = 0;
  let counterSnowCount = 0;
  let counterBaseNonVatCount = 0;

  for (const cl of chargeLines) {
    const lineForSplit: SplitLine = {
      chrgTy: String(cl.chrgTy || ''),
      auxK: String(cl.auxK || '').toUpperCase(),
      originalDesc: String(cl.chrgTyDesc || ''),
      label: String(cl.chrgTyDesc || ''),
      mapped: false,
      side: cl.payerSide === 'online' ? 'online' : 'counter',
      priceBRL: Number(cl.priceInBookingCurrency) || 0,
      priceLocal: Number(cl.price) || 0,
    };

    const brl = Number(cl.priceInBookingCurrency) || 0;
    if (cl.payerSide === 'counter' && lineForSplit.chrgTy === '00028') {
      const pct = Number(cl.chrgPct || 0);
      if (pct > 0 && pct <= 100) counterVatPct = pct;
      counterVatTotalBrl += brl;
      continue;
    }

    const isExtra = isExtraChargeLine(lineForSplit, isZeroExcess);
    if (isExtra) {
      extrasBrl += brl;
      continue;
    }

    if (cl.payerSide === 'counter') {
      counterBaseNonVatCount += 1;
      counterNonVatBaseBrl += brl;
      if (isSnowChainsCharge(lineForSplit)) {
        counterSnowCount += 1;
        snowPreVatBrl += brl;
      }
    }
  }

  let snowTotalBrl = 0;
  if (snowPreVatBrl > 0) {
    if (counterBaseNonVatCount === counterSnowCount) {
      snowTotalBrl = snowPreVatBrl + counterVatTotalBrl;
    } else if (counterVatPct > 0) {
      snowTotalBrl = Math.min(snowPreVatBrl + counterVatTotalBrl, snowPreVatBrl * (1 + counterVatPct / 100));
    } else if (counterNonVatBaseBrl > 0) {
      snowTotalBrl = snowPreVatBrl + counterVatTotalBrl * (snowPreVatBrl / counterNonVatBaseBrl);
    } else {
      snowTotalBrl = snowPreVatBrl;
    }
  }

  return round2(Math.max(0, extrasBrl + snowTotalBrl));
}

/**
 * Calcula e comprova o Markup Real Aplicado comparando o NET oficial do XRS (totalRateEstimate)
 * com o valor efetivamente cobrado do cliente (Cielo + Balcão) e o % configurado no /painel/margem.
 */
export const EUROPCAR_POA_COMMISSION_RATE = 10;

export interface EuropcarPoaCommissionResult {
  hasBasicRental: boolean;
  basicRentalLocal: number | null;
  basicRentalBrl: number | null;
  basicRentalDiscountLocal: number;
  basicRentalDiscountBrl: number;
  commissionRate: number;
  europcarPoaCommissionLocal: number | null;
  europcarPoaCommissionBrl: number;
  eligibleForCommission: boolean;
}

/**
 * Calcula a comissão da Europcar Brasil sobre reservas POA (Pagar no Balcão):
 * 10% exclusivamente sobre o item Basic Rental (chrgTy = "00001") da XRS.
 * Reservas canceladas / no-show / recusadas ficam inelegíveis (R$ 0,00).
 * Reservas ETO não entram nesta regra (comissão POA = 0).
 */
export function computeEuropcarPoaCommissionFromChargeLines(params: {
  isPoa: boolean;
  status: string;
  operationalStatus?: string | null;
  chargeLines: XrsChargeLineBreakdown[] | null | undefined;
  exchangeRate?: number | null;
  currency?: string | null;
  commissionRate?: number;
}): EuropcarPoaCommissionResult {
  const rate =
    params.commissionRate !== undefined && Number.isFinite(Number(params.commissionRate))
      ? Number(params.commissionRate)
      : EUROPCAR_POA_COMMISSION_RATE;

  const op = String(params.operationalStatus || '').trim().toUpperCase();
  const isCancelledOrNoShow =
    params.status === 'CANCELLED' ||
    op === 'CC' ||
    op === 'CP' ||
    op === 'TD' ||
    op === 'NS';

  const eligibleForCommission = Boolean(params.isPoa && !isCancelledOrNoShow);
  const lines = Array.isArray(params.chargeLines) ? params.chargeLines : [];

  let basicRentalLines = lines.filter((cl) => String(cl?.chrgTy || '').trim() === '00001');
  if (basicRentalLines.length === 0) {
    basicRentalLines = lines.filter((cl) =>
      /^basic\s+rental$/i.test(String(cl?.chrgTyDesc || '').trim())
    );
  }

  let discountLocalRaw = 0;
  let discountBrlRaw = 0;
  for (const cl of lines) {
    const chrgTy = String(cl?.chrgTy || '').trim();
    const desc = String(cl?.chrgTyDesc || '').trim();
    if (chrgTy === '00005' || /basic\s+rental[\s-]*discount/i.test(desc)) {
      discountLocalRaw += Number(cl?.price) || 0;
      discountBrlRaw += Number(cl?.priceInBookingCurrency) || 0;
    }
  }

  if (basicRentalLines.length === 0) {
    return {
      hasBasicRental: false,
      basicRentalLocal: null,
      basicRentalBrl: null,
      basicRentalDiscountLocal: round2(discountLocalRaw),
      basicRentalDiscountBrl: round2(discountBrlRaw),
      commissionRate: rate,
      europcarPoaCommissionLocal: null,
      europcarPoaCommissionBrl: 0,
      eligibleForCommission,
    };
  }

  let rawLocal = 0;
  let rawBrl = 0;
  for (const cl of basicRentalLines) {
    rawLocal += Number(cl?.price) || 0;
    rawBrl += Number(cl?.priceInBookingCurrency) || 0;
  }

  const cur = String(params.currency || '').trim().toUpperCase();
  const ex = params.exchangeRate !== null && params.exchangeRate !== undefined ? Number(params.exchangeRate) : NaN;
  if (rawBrl <= 0 && rawLocal > 0) {
    if (cur === 'BRL') {
      rawBrl = rawLocal;
    } else if (Number.isFinite(ex) && ex > 0) {
      rawBrl = rawLocal * ex;
    }
  }

  if (discountBrlRaw === 0 && discountLocalRaw !== 0) {
    if (cur === 'BRL') {
      discountBrlRaw = discountLocalRaw;
    } else if (Number.isFinite(ex) && ex > 0) {
      discountBrlRaw = discountLocalRaw * ex;
    }
  }

  if (rawBrl <= 0 && rawLocal <= 0) {
    return {
      hasBasicRental: false,
      basicRentalLocal: null,
      basicRentalBrl: null,
      basicRentalDiscountLocal: round2(discountLocalRaw),
      basicRentalDiscountBrl: round2(discountBrlRaw),
      commissionRate: rate,
      europcarPoaCommissionLocal: null,
      europcarPoaCommissionBrl: 0,
      eligibleForCommission,
    };
  }

  const basicRentalLocal = round2(rawLocal);
  const basicRentalBrl = round2(rawBrl);
  const europcarPoaCommissionLocal = eligibleForCommission
    ? round2(rawLocal * (rate / 100))
    : 0;
  const europcarPoaCommissionBrl = eligibleForCommission
    ? round2(rawBrl * (rate / 100))
    : 0;

  return {
    hasBasicRental: true,
    basicRentalLocal,
    basicRentalBrl,
    basicRentalDiscountLocal: round2(discountLocalRaw),
    basicRentalDiscountBrl: round2(discountBrlRaw),
    commissionRate: rate,
    europcarPoaCommissionLocal,
    europcarPoaCommissionBrl,
    eligibleForCommission,
  };
}

export function computeRealMarkupAudit(params: RealMarkupAuditParams): RealMarkupAuditResult {
  const {
    isPoa,
    tipoPagamento,
    status,
    commissionRate,
    totalXrsBrl,
    onlineDueBrl,
    counterDueBrl,
    cieloPaidBrl,
    noMarkupItemsBrl = 0,
    adminMarkupPercent = null,
    couponDiscountBrl = 0,
  } = params;

  const cleanCielo = round2(Math.max(0, Number(cieloPaidBrl) || 0));
  const cleanCounter = counterDueBrl !== null && Number.isFinite(counterDueBrl) ? round2(Math.max(0, counterDueBrl)) : null;
  const cleanOnline = onlineDueBrl !== null && Number.isFinite(onlineDueBrl) ? round2(Math.max(0, onlineDueBrl)) : null;

  if (isPoa) {
    const original = totalXrsBrl !== null && totalXrsBrl > 0
      ? round2(totalXrsBrl)
      : (cleanCielo > 0 ? cleanCielo : null);
    return {
      hasNet: original !== null && original > 0,
      originalXrsBrl: original,
      markupBaseBrl: 0,
      noMarkupItemsBrl: 0,
      clientTotalBrl: original ?? cleanCielo,
      markupRealBrl: 0,
      markupBeforeCouponBrl: 0,
      markupRealPercent: 0,
      markupBeforeCouponPercent: 0,
      adminMarkupPercent: 0,
      expectedMarkupBrl: 0,
      diffPercentPoints: 0,
      auditStatus: 'POA_NO_MARKUP',
      divergenceReasonCode: 'NONE',
      divergenceShortLabel: null,
      divergenceExplanation: null,
      baseComissaoBrl: 0,
      comissaoBrl: 0,
    };
  }

  const originalXrsBrl = totalXrsBrl !== null && totalXrsBrl > 0 ? round2(totalXrsBrl) : null;
  if (originalXrsBrl === null) {
    const fallbackClient = cleanCielo > 0 ? round2(cleanCielo + (cleanCounter ?? 0)) : null;
    return {
      hasNet: false,
      originalXrsBrl: null,
      markupBaseBrl: null,
      noMarkupItemsBrl: 0,
      clientTotalBrl: fallbackClient,
      markupRealBrl: null,
      markupBeforeCouponBrl: null,
      markupRealPercent: null,
      markupBeforeCouponPercent: null,
      adminMarkupPercent: adminMarkupPercent !== null && adminMarkupPercent !== undefined && Number.isFinite(Number(adminMarkupPercent))
        ? round2(Number(adminMarkupPercent))
        : null,
      expectedMarkupBrl: null,
      diffPercentPoints: null,
      auditStatus: 'NET_UNAVAILABLE',
      divergenceReasonCode: 'NONE',
      divergenceShortLabel: null,
      divergenceExplanation: null,
      baseComissaoBrl: null,
      comissaoBrl: 0,
    };
  }

  const cleanNoMarkup = round2(Math.min(originalXrsBrl, Math.max(0, Number(noMarkupItemsBrl) || 0)));
  const markupBaseBrl = round2(Math.max(0, originalXrsBrl - cleanNoMarkup));
  const counterBrl = cleanCounter ?? 0;
  const clientTotalBrl = cleanCielo > 0 ? round2(cleanCielo + counterBrl) : originalXrsBrl;

  let markupRealBrl = 0;
  if (cleanCielo > 0) {
    if (cleanOnline !== null) {
      markupRealBrl = round2(cleanCielo - cleanOnline);
    } else {
      markupRealBrl = round2(clientTotalBrl - originalXrsBrl);
    }
  }

  const cleanCoupon = round2(Math.max(0, Number(couponDiscountBrl) || 0));
  const markupBeforeCouponBrl = round2(markupRealBrl + cleanCoupon);

  const markupRealPercent = markupBaseBrl > 0 ? round2((markupRealBrl / markupBaseBrl) * 100) : null;
  const markupBeforeCouponPercent = markupBaseBrl > 0 ? round2((markupBeforeCouponBrl / markupBaseBrl) * 100) : null;

  const adminPct =
    adminMarkupPercent !== null && adminMarkupPercent !== undefined && Number.isFinite(Number(adminMarkupPercent))
      ? round2(Number(adminMarkupPercent))
      : null;

  const expectedMarkupBrl = adminPct !== null ? round2(markupBaseBrl * (adminPct / 100)) : null;
  const diffPercentPoints =
    adminPct !== null && markupBeforeCouponPercent !== null ? round2(markupBeforeCouponPercent - adminPct) : null;

  let auditStatus: AuditMarkupStatus = 'NO_ADMIN_RECORD';
  if (adminPct !== null && diffPercentPoints !== null) {
    auditStatus = Math.abs(diffPercentPoints) <= 0.6 ? 'MATCH' : 'DIVERGENT';
  }

  let divergenceReasonCode: DivergenceReasonCode = 'NONE';
  let divergenceShortLabel: string | null = null;
  let divergenceExplanation: string | null = null;

  if (auditStatus === 'DIVERGENT' && adminPct !== null && diffPercentPoints !== null) {
    const brlFmt = (n: number) => `R$ ${n.toFixed(2).replace('.', ',')}`;
    const pctFmt = (n: number) => `${n.toFixed(2).replace('.', ',')}%`;

    const expectedOnlineOnlyBrl =
      cleanOnline !== null && cleanOnline > 0 ? round2(cleanOnline * (adminPct / 100)) : null;

    if (
      cleanOnline !== null &&
      cleanOnline > 0 &&
      counterBrl > 0 &&
      expectedOnlineOnlyBrl !== null &&
      Math.abs(markupBeforeCouponBrl - expectedOnlineOnlyBrl) <= Math.max(1.5, cleanOnline * 0.01)
    ) {
      divergenceReasonCode = 'ONLINE_ONLY_MARKUP';
      divergenceShortLabel = 'Markup aplicado só no Online (BA)';
      divergenceExplanation =
        `Os ${pctFmt(adminPct)} do painel foram aplicados somente sobre a parte paga Online (${brlFmt(cleanOnline)}), ` +
        `gerando ${brlFmt(markupBeforeCouponBrl)} de margem. A parte paga no Balcão (${brlFmt(counterBrl)}) entrou sem markup (0%). ` +
        `Quando dividimos esses ${brlFmt(markupBeforeCouponBrl)} pelo pacote total com Balcão (${brlFmt(markupBaseBrl)}), o % efetivo cai para ${pctFmt(markupBeforeCouponPercent ?? 0)}.`;
    } else if (cleanNoMarkup > 0 && diffPercentPoints < 0) {
      divergenceReasonCode = 'EXTRAS_OR_SNOW_ZERO';
      divergenceShortLabel = 'Extras / itens 0% ou regra por país';
      divergenceExplanation =
        `Esta reserva possui ${brlFmt(cleanNoMarkup)} em itens sem margem (0%, como extras opcionais ou equipamento de inverno), ` +
        `e/ou teve regra de margem por país/promoção vigente no checkout diferente do % setado (${pctFmt(adminPct)}), ` +
        `além de possível variação cambial entre o valor cobrado na Cielo (${brlFmt(cleanCielo)}) e o retorno final do XRS.`;
    } else if (diffPercentPoints < 0) {
      divergenceReasonCode = 'LOWER_THAN_SET_MARKUP';
      divergenceShortLabel = 'Margem menor que o % setado no pacote';
      divergenceExplanation =
        `O valor cobrado na Cielo (${brlFmt(cleanCielo)}) ficou abaixo do esperado para ${pctFmt(adminPct)} sobre o pacote inteiro (${brlFmt(markupBaseBrl)}). ` +
        `Motivos comuns: (1) markup aplicado só sobre o Online/BA (${cleanOnline !== null ? brlFmt(cleanOnline) : '—'}) deixando taxas locais do Balcão (${brlFmt(counterBrl)}) a 0%, ` +
        `(2) regra específica por país/promoção no momento da compra, ou (3) diferença de câmbio entre o checkout e a emissão final no XRS.`;
    } else {
      divergenceReasonCode = 'HIGHER_THAN_SET_MARKUP';
      divergenceShortLabel = 'Margem acima do % registrado';
      divergenceExplanation =
        `O valor cobrado na Cielo (${brlFmt(cleanCielo)}) resultou em ${pctFmt(markupBeforeCouponPercent ?? 0)} sobre a base, acima dos ${pctFmt(adminPct)} registrados. ` +
        `Isso acontece quando a tarifa ou o câmbio retornado no XRS caiu entre a cotação do checkout e a confirmação final, ou quando a margem configurada no dia da venda era maior que a registrada na reserva.`;
    }
  }

  const geraComissao = (tipoPagamento === 'CREDIT_CARD' || tipoPagamento === 'PIX') && status !== 'CANCELLED';
  const baseComissaoBrl = Math.max(0, round2(markupRealBrl));
  const comissaoBrl = geraComissao ? round2(baseComissaoBrl * (commissionRate / 100)) : 0;

  return {
    hasNet: true,
    originalXrsBrl,
    markupBaseBrl,
    noMarkupItemsBrl: cleanNoMarkup,
    clientTotalBrl,
    markupRealBrl,
    markupBeforeCouponBrl,
    markupRealPercent,
    markupBeforeCouponPercent,
    adminMarkupPercent: adminPct,
    expectedMarkupBrl,
    diffPercentPoints,
    auditStatus,
    divergenceReasonCode,
    divergenceShortLabel,
    divergenceExplanation,
    baseComissaoBrl,
    comissaoBrl,
  };
}
