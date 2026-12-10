import { parseStringPromise } from 'xml2js';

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
