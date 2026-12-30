import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkAdmin } from '@/lib/checkAdmin';
import { ensureXrsNetColumns } from '@/lib/commissions/ensureXrsNetColumns';
import { ALL_MARGIN_KEYS, resolveEffectiveMarginFromMap } from '@/lib/europcar/marginConfig';
import {
  getCachedCouponMap,
  getCachedMarginConfig,
  getCachedXrsEntry,
  setCachedCouponMap,
  setCachedMarginConfig,
  setCachedXrsRows,
} from '@/lib/commissions/commissionsCache';
import {
  aggregatePayerListTotals,
  computeClientDiffMarkupAndCommission,
  computeDisplayMetricsFromDb,
  computeEuropcarPoaCommissionFromChargeLines,
  computeNoMarkupItemsBrlFromChargeLines,
  computeRealMarkupAudit,
  convertLocalOrBrl,
  EUROPCAR_POA_COMMISSION_RATE,
  reconstructBreakdownFromPaymentSplit,
  resolveRowPayerSplit,
  round2,
  type XrsQuoteBreakdown,
} from '@/lib/commissions/xrsNetExtractor';

export const dynamic = 'force-dynamic';

function parseCustomerData(cd: any): any {
  if (!cd) return {};
  if (typeof cd === 'string') {
    try {
      return JSON.parse(cd);
    } catch {
      return {};
    }
  }
  return cd;
}

function classifyPayment(
  status: string,
  paymentMethod: string | null,
  hasCieloPaymentId: boolean
): 'PIX' | 'PIX_PENDING' | 'CREDIT_CARD' | 'BALCAO' {
  const pm = paymentMethod || (hasCieloPaymentId && status === 'PENDING_PIX' ? 'PIX' : null);
  if (pm === 'PIX' || status === 'PENDING_PIX') {
    if (status === 'CONFIRMED_PREPAID' || status === 'CONFIRMED' || status === 'ON_REQUEST') {
      return 'PIX';
    }
    if (status === 'PENDING_PIX') return 'PIX_PENDING';
    return 'PIX';
  }
  if (pm === 'CREDIT' || (status === 'CONFIRMED_PREPAID' && pm !== 'PIX')) return 'CREDIT_CARD';
  if (pm === 'BALCAO' || status === 'CONFIRMED_NON_PREPAID') return 'BALCAO';
  return status === 'CONFIRMED_PREPAID' ? 'CREDIT_CARD' : 'BALCAO';
}

function normalizeIsoDate(raw: any): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (/^\d{8}$/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.slice(0, 10);
  }
  return null;
}

function toBrtDateString(d: Date): string {
  const brt = new Date(d.getTime() - 3 * 60 * 60 * 1000);
  return brt.toISOString().slice(0, 10);
}

function numOrNull(v: any): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  const s = String(v).replace(/"/g, '""');
  return `"${s}"`;
}

const OP_CODES = new Set(['R', 'S', 'CF', 'CC', 'CP', 'CO', 'TD', 'NS']);

interface ProjectedRow {
  id: string;
  resNumber: string | null;
  merchantOrderId: string;
  amountInCents: number | null;
  status: string;
  operationalStatus: string | null;
  createdAt: Date;
  netAmount: any;
  netCurrency: string | null;
  markupAmount: any;
  exchangeRate: any;
  totalAmount: any;
  totalAmountBrl: any;
  paymentMethod: string | null;
  cieloPaymentId: string | null;
  nome: string | null;
  sobrenome: string | null;
  email: string | null;
  pickupStation: string | null;
  stationCountry: string | null;
  returnStation: string | null;
  pickupDate: string | null;
  returnDate: string | null;
  contractID: string | null;
  tariffType: string | null;
  carCategory: string | null;
  couponCode: string | null;
  couponDiscountBrl: any;
  adminMarkupPercent: any;
  splitNetTotalBrl: any;
  splitOnlineNetBrl: any;
  splitCounterNetBrl: any;
  splitOnlineNetLocal: any;
  splitCounterNetLocal: any;
  carTotalRateBrl: any;
  carTotalRateLocal: any;
  carCurrency: string | null;
  carExchangeRate: any;
  xrsSource: string | null;
  onlineDueLocal: any;
  counterDueLocal: any;
  onlineDueBrl: any;
  counterDueBrl: any;
  quoteRaw?: any;
  qrXrsBasePrice: string | null;
  qrTotalRateEstimate: string | null;
  qrTotalRateEstimateBrl: string | null;
  qrCurrency: string | null;
  qrExchangeRate: string | null;
  chargeLines: any;
  payers: any;
  optionalTotalLocal: any;
  optionalTotalBrlSaved: any;
  fallbackPaymentSplit: any;
}

interface PreparedXrsRow {
  id: string;
  resNumber: string | null;
  merchantOrderId: string;
  status: string;
  operationalStatus: string;
  checkedOut: boolean;
  createdAt: Date;
  createdAtMs: number;
  createdAtIsoBrt: string;
  pickupDate: string | null;
  returnDate: string | null;
  pickupStation: string | null;
  returnStation: string | null;
  stationCountry: string | null;
  contractID: string | null;
  tarifa: string | null;
  isPoa: boolean;
  isZeroExcess: boolean;
  carCategory: string | null;
  tipoPagamento: 'PIX' | 'PIX_PENDING' | 'CREDIT_CARD' | 'BALCAO';
  customerName: string;
  customerEmail: string;
  cieloPaidBrl: number;
  couponCode: string | null;
  couponDiscountRaw: number;
  savedAdminMarkup: number | null;
  xrsSource: string | null;
  searchHaystack: string;
  rawCurrency: string | null;
  xmlExchangeRate: number | null;
  netAmount: any;
  netCurrency: string | null;
  markupAmount: any;
  exchangeRateCol: any;
  totalAmount: any;
  totalAmountBrl: any;
  qrXrsBasePrice: string | null;
  qrTotalRateEstimate: string | null;
  qrTotalRateEstimateBrl: string | null;
  qrCurrency: string | null;
  qrExchangeRate: string | null;
  carTotalRateLocal: number | null;
  carTotalRateBrl: number | null;
  splitNetTotalBrl: number | null;
  businessAccount: string | null;
  onlineDueLocal: number | null;
  onlineDueBrlSaved: number | null;
  counterDueLocal: number | null;
  counterDueBrlSaved: number | null;
  hasBasicRental: boolean;
  basicRentalLocal: number | null;
  basicRentalBrlSaved: number | null;
  basicRentalDiscountLocal: number;
  basicRentalDiscountBrlSaved: number;
  noMarkupItemsLocal: number;
  noMarkupItemsBrlSaved: number;
  optionalTotalLocal: number;
  optionalTotalBrlSaved: number;
}

function flattenProjectedRow(row: ProjectedRow): PreparedXrsRow {
  const pickupStation = row.pickupStation ? String(row.pickupStation).trim().toUpperCase() : null;
  const returnStation = row.returnStation ? String(row.returnStation).trim().toUpperCase() : pickupStation;
  const pickupDateIso = normalizeIsoDate(row.pickupDate);
  const returnDateIso = normalizeIsoDate(row.returnDate);
  const createdAtDate = new Date(row.createdAt);
  const createdAtMs = createdAtDate.getTime();
  const createdAtIsoBrt = toBrtDateString(createdAtDate);

  const tipoPagamento = classifyPayment(row.status, row.paymentMethod, !!row.cieloPaymentId);
  const opStatus = String(row.operationalStatus || 'R').trim().toUpperCase();
  const checkedOut = opStatus === 'CO';

  const cid = String(row.contractID || '').trim();
  const tarifa = cid === '56935495' ? 'ETO_ZERO' : cid === '56935466' || row.tariffType === 'ETO' ? 'ETO' : cid ? 'POA' : null;
  const isPoa = tarifa === 'POA' || tipoPagamento === 'BALCAO';
  const isZeroExcess = tarifa === 'ETO_ZERO';

  const qrObj = row.quoteRaw && typeof row.quoteRaw === 'object' ? row.quoteRaw : null;
  const qrXrsBasePrice = row.qrXrsBasePrice ?? (qrObj?.xrsBasePrice ? String(qrObj.xrsBasePrice) : null);
  const qrTotalRateEstimate = row.qrTotalRateEstimate ?? (qrObj?.totalRateEstimate ? String(qrObj.totalRateEstimate) : null);
  const qrTotalRateEstimateBrl =
    row.qrTotalRateEstimateBrl ??
    (qrObj?.totalRateEstimateInBookingCurrency ? String(qrObj.totalRateEstimateInBookingCurrency) : null);
  const qrCurrency = row.qrCurrency ?? (qrObj?.currency ? String(qrObj.currency) : null);
  const qrExchangeRate = row.qrExchangeRate ?? (qrObj?.exchangeRate ? String(qrObj.exchangeRate) : null);

  const rawCurrencyStr = row.netCurrency || qrCurrency || row.carCurrency || null;
  const rawCurrency = rawCurrencyStr ? String(rawCurrencyStr).trim().toUpperCase() : null;

  const xmlExchangeRate =
    numOrNull(row.exchangeRate) ??
    numOrNull(qrExchangeRate) ??
    numOrNull(row.carExchangeRate) ??
    (rawCurrency === 'BRL' ? 1 : null);

  const customerName = `${row.nome || ''} ${row.sobrenome || ''}`.trim() || '—';
  const customerEmail = row.email ? String(row.email) : '';
  const cieloPaidBrl = row.amountInCents ? round2(row.amountInCents / 100) : 0;

  const chargeLinesArr = Array.isArray(row.chargeLines) ? row.chargeLines : [];
  const payersArr = Array.isArray(row.payers) ? row.payers : [];
  const needRecovery = (chargeLinesArr.length === 0 || payersArr.length === 0) && row.fallbackPaymentSplit;
  const recovered = needRecovery
    ? reconstructBreakdownFromPaymentSplit({
        paymentSplit: row.fallbackPaymentSplit,
        contractID: cid || null,
        isZeroExcess,
        customerName,
      })
    : null;

  const effectiveChargeLines = chargeLinesArr.length > 0 ? chargeLinesArr : (recovered?.chargeLines ?? []);
  const effectivePayers = payersArr.length > 0 ? payersArr : (recovered?.payers ?? []);

  const payerSplitBase = resolveRowPayerSplit({
    payers: effectivePayers,
    chargeLines: effectiveChargeLines,
    onlineDueLocal: row.onlineDueLocal ?? recovered?.onlineDueLocal,
    counterDueLocal: row.counterDueLocal ?? recovered?.counterDueLocal,
    onlineDueBrl: row.onlineDueBrl ?? recovered?.onlineDueBrl,
    counterDueBrl: row.counterDueBrl ?? recovered?.counterDueBrl,
    splitOnlineNetLocal: row.splitOnlineNetLocal,
    splitCounterNetLocal: row.splitCounterNetLocal,
    splitOnlineNetBrl: row.splitOnlineNetBrl,
    splitCounterNetBrl: row.splitCounterNetBrl,
    currency: rawCurrency,
    liveExchangeRate: null,
  });

  const noMarkupItemsLocal =
    rawCurrency && rawCurrency !== 'BRL'
      ? computeNoMarkupItemsBrlFromChargeLines(effectiveChargeLines, isZeroExcess, {
          liveExchangeRate: 1,
          currency: 'USD',
        })
      : computeNoMarkupItemsBrlFromChargeLines(effectiveChargeLines, isZeroExcess, {
          liveExchangeRate: null,
          currency: 'BRL',
        });
  const noMarkupItemsBrlSaved = computeNoMarkupItemsBrlFromChargeLines(effectiveChargeLines, isZeroExcess, {
    liveExchangeRate: null,
    currency: rawCurrency,
  });

  const poaComBase = computeEuropcarPoaCommissionFromChargeLines({
    isPoa,
    status: row.status,
    operationalStatus: opStatus,
    chargeLines: effectiveChargeLines,
    exchangeRate: xmlExchangeRate,
    currency: rawCurrency,
    useLiveExchangeRate: false,
  });

  const searchHaystack = [
    row.resNumber || '',
    row.merchantOrderId || '',
    customerName || '',
    customerEmail || '',
    pickupStation || '',
  ]
    .join(' ')
    .toLowerCase();

  return {
    id: row.id,
    resNumber: row.resNumber,
    merchantOrderId: row.merchantOrderId,
    status: row.status,
    operationalStatus: opStatus,
    checkedOut,
    createdAt: createdAtDate,
    createdAtMs,
    createdAtIsoBrt,
    pickupDate: pickupDateIso,
    returnDate: returnDateIso,
    pickupStation,
    returnStation,
    stationCountry: row.stationCountry ? String(row.stationCountry) : null,
    contractID: cid || null,
    tarifa,
    isPoa,
    isZeroExcess,
    carCategory: row.carCategory,
    tipoPagamento,
    customerName,
    customerEmail,
    cieloPaidBrl,
    couponCode: row.couponCode ? String(row.couponCode).toUpperCase() : null,
    couponDiscountRaw: numOrNull(row.couponDiscountBrl) || 0,
    savedAdminMarkup: numOrNull(row.adminMarkupPercent),
    xrsSource: row.xrsSource ?? (recovered ? 'LOG_XRS' : null),
    searchHaystack,
    rawCurrency,
    xmlExchangeRate,
    netAmount: row.netAmount,
    netCurrency: row.netCurrency,
    markupAmount: row.markupAmount,
    exchangeRateCol: row.exchangeRate,
    totalAmount: row.totalAmount,
    totalAmountBrl: row.totalAmountBrl,
    qrXrsBasePrice,
    qrTotalRateEstimate,
    qrTotalRateEstimateBrl,
    qrCurrency,
    qrExchangeRate,
    carTotalRateLocal: numOrNull(row.carTotalRateLocal),
    carTotalRateBrl: numOrNull(row.carTotalRateBrl),
    splitNetTotalBrl: numOrNull(row.splitNetTotalBrl),
    businessAccount: payerSplitBase.businessAccount,
    onlineDueLocal: payerSplitBase.onlineDueLocal,
    onlineDueBrlSaved: payerSplitBase.onlineDueBrl,
    counterDueLocal: payerSplitBase.counterDueLocal,
    counterDueBrlSaved: payerSplitBase.counterDueBrl,
    hasBasicRental: poaComBase.hasBasicRental,
    basicRentalLocal: poaComBase.basicRentalLocal,
    basicRentalBrlSaved: poaComBase.basicRentalBrl,
    basicRentalDiscountLocal: poaComBase.basicRentalDiscountLocal,
    basicRentalDiscountBrlSaved: poaComBase.basicRentalDiscountBrl,
    noMarkupItemsLocal,
    noMarkupItemsBrlSaved,
    optionalTotalLocal: numOrNull(row.optionalTotalLocal) ?? 0,
    optionalTotalBrlSaved: numOrNull(row.optionalTotalBrlSaved) ?? 0,
  };
}

const ALL_PREPARED_CACHE_KEY = 'xrs:v4:all';
let inflightAllLoad: Promise<PreparedXrsRow[]> | null = null;

async function loadAllPreparedFromDb(): Promise<PreparedXrsRow[]> {
  try {
    const rows = await prisma.$queryRaw<ProjectedRow[]>`
      WITH base AS (
        SELECT
          id,
          "resNumber",
          "merchantOrderId",
          "amountInCents",
          status,
          "operationalStatus",
          "createdAt",
          "net_amount" AS "netAmount",
          "net_currency" AS "netCurrency",
          "markup_amount" AS "markupAmount",
          "exchange_rate" AS "exchangeRate",
          "total_amount" AS "totalAmount",
          "total_amount_brl" AS "totalAmountBrl",
          "xrs_quote_breakdown" AS breakdown,
          CASE
            WHEN jsonb_typeof("customerData"::jsonb) = 'object' THEN "customerData"::jsonb
            WHEN jsonb_typeof("customerData"::jsonb) = 'string' AND left(("customerData"::jsonb #>> '{}'), 1) = '{'
              THEN ("customerData"::jsonb #>> '{}')::jsonb
            ELSE '{}'::jsonb
          END AS cd
        FROM "LocalReservation"
      )
      SELECT
        id,
        "resNumber",
        "merchantOrderId",
        "amountInCents",
        status,
        "operationalStatus",
        "createdAt",
        "netAmount",
        "netCurrency",
        "markupAmount",
        "exchangeRate",
        "totalAmount",
        "totalAmountBrl",
        cd->>'paymentMethod' AS "paymentMethod",
        cd->>'cieloPaymentId' AS "cieloPaymentId",
        cd->>'nome' AS "nome",
        cd->>'sobrenome' AS "sobrenome",
        cd->>'email' AS "email",
        cd#>>'{booking,pickupStation}' AS "pickupStation",
        cd#>>'{booking,stationCountry}' AS "stationCountry",
        cd#>>'{booking,returnStation}' AS "returnStation",
        cd#>>'{booking,pickupDate}' AS "pickupDate",
        cd#>>'{booking,returnDate}' AS "returnDate",
        cd#>>'{booking,contractID}' AS "contractID",
        cd#>>'{booking,tariffType}' AS "tariffType",
        COALESCE(
          cd#>>'{booking,car,carCategoryCode}',
          cd#>>'{booking,car,carCategorySample}',
          cd#>>'{booking,car,name}'
        ) AS "carCategory",
        cd#>>'{couponData,code}' AS "couponCode",
        COALESCE(
          NULLIF(cd#>>'{paymentSplit,coupon,discountBRL}', '')::double precision,
          NULLIF(cd#>>'{couponData,discountBRL}', '')::double precision
        ) AS "couponDiscountBrl",
        COALESCE(
          NULLIF(cd#>>'{paymentSplit,onlineMarkupPercent}', '')::double precision,
          NULLIF(cd#>>'{pricingSnapshot,markupPercent}', '')::double precision
        ) AS "adminMarkupPercent",
        COALESCE(
          NULLIF(cd#>>'{paymentSplit,totalRateEstimateBRL}', '')::double precision,
          NULLIF(cd#>>'{paymentSplit,netTotalBRL}', '')::double precision
        ) AS "splitNetTotalBrl",
        NULLIF(cd#>>'{paymentSplit,online,netSubtotalBRL}', '')::double precision AS "splitOnlineNetBrl",
        NULLIF(cd#>>'{paymentSplit,counter,netSubtotalBRL}', '')::double precision AS "splitCounterNetBrl",
        NULLIF(cd#>>'{paymentSplit,online,netSubtotalLocal}', '')::double precision AS "splitOnlineNetLocal",
        NULLIF(cd#>>'{paymentSplit,counter,netSubtotalLocal}', '')::double precision AS "splitCounterNetLocal",
        NULLIF(cd#>>'{booking,car,totalRateEstimateInBookingCurrency}', '')::double precision AS "carTotalRateBrl",
        NULLIF(cd#>>'{booking,car,totalRateEstimate}', '')::double precision AS "carTotalRateLocal",
        cd#>>'{booking,car,currency}' AS "carCurrency",
        NULLIF(cd#>>'{booking,car,exchangeRate}', '')::double precision AS "carExchangeRate",
        breakdown->>'source' AS "xrsSource",
        NULLIF(breakdown->>'onlineDueLocal', '')::double precision AS "onlineDueLocal",
        NULLIF(breakdown->>'counterDueLocal', '')::double precision AS "counterDueLocal",
        NULLIF(breakdown->>'onlineDueBrl', '')::double precision AS "onlineDueBrl",
        NULLIF(breakdown->>'counterDueBrl', '')::double precision AS "counterDueBrl",
        breakdown->'quoteRaw'->>'xrsBasePrice' AS "qrXrsBasePrice",
        breakdown->'quoteRaw'->>'totalRateEstimate' AS "qrTotalRateEstimate",
        breakdown->'quoteRaw'->>'totalRateEstimateInBookingCurrency' AS "qrTotalRateEstimateBrl",
        breakdown->'quoteRaw'->>'currency' AS "qrCurrency",
        breakdown->'quoteRaw'->>'exchangeRate' AS "qrExchangeRate",
        breakdown->'chargeLines' AS "chargeLines",
        breakdown->'payers' AS "payers",
        COALESCE((
          SELECT SUM(NULLIF(elem->>'rentalPriceAI', '')::double precision)
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(breakdown->'optionalInsurances') = 'array' THEN breakdown->'optionalInsurances' ELSE '[]'::jsonb END
          ) elem
        ), 0) AS "optionalTotalLocal",
        COALESCE((
          SELECT SUM(COALESCE(NULLIF(elem->>'rentalPriceBrlAI', '')::double precision, NULLIF(elem->>'rentalPriceAI', '')::double precision))
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(breakdown->'optionalInsurances') = 'array' THEN breakdown->'optionalInsurances' ELSE '[]'::jsonb END
          ) elem
        ), 0) AS "optionalTotalBrlSaved",
        CASE
          WHEN breakdown IS NULL
            OR jsonb_array_length(CASE WHEN jsonb_typeof(breakdown->'chargeLines') = 'array' THEN breakdown->'chargeLines' ELSE '[]'::jsonb END) = 0
            OR jsonb_array_length(CASE WHEN jsonb_typeof(breakdown->'payers') = 'array' THEN breakdown->'payers' ELSE '[]'::jsonb END) = 0
          THEN cd->'paymentSplit'
          ELSE NULL
        END AS "fallbackPaymentSplit"
      FROM base
      ORDER BY "createdAt" DESC
    `;
    const prepared = rows.map(flattenProjectedRow);
    setCachedXrsRows(ALL_PREPARED_CACHE_KEY, prepared);
    return prepared;
  } catch (sqlErr) {
    console.warn('[comissoes-xrs GET] Fallback para findMany:', (sqlErr as any)?.message);
    const rows = await prisma.localReservation.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        resNumber: true,
        merchantOrderId: true,
        amountInCents: true,
        status: true,
        operationalStatus: true,
        createdAt: true,
        customerData: true,
        netAmount: true,
        netCurrency: true,
        markupAmount: true,
        exchangeRate: true,
        totalAmount: true,
        totalAmountBrl: true,
        xrsQuoteBreakdown: true,
      },
    });
    const prepared = rows.map((row) => {
      const parsed = parseCustomerData(row.customerData);
      const booking = parsed?.booking || {};
      const bd = (row.xrsQuoteBreakdown && typeof row.xrsQuoteBreakdown === 'object'
        ? row.xrsQuoteBreakdown
        : null) as XrsQuoteBreakdown | null;
      const optList = Array.isArray(bd?.optionalInsurances) ? bd.optionalInsurances : [];
      const optLocal = optList.reduce((acc: number, ins: any) => acc + (numOrNull(ins?.rentalPriceAI) ?? 0), 0);
      const optBrlSaved = optList.reduce(
        (acc: number, ins: any) => acc + (numOrNull(ins?.rentalPriceBrlAI) ?? numOrNull(ins?.rentalPriceAI) ?? 0),
        0
      );
      const hasMissingBreakdownParts =
        !bd ||
        !Array.isArray(bd.chargeLines) ||
        bd.chargeLines.length === 0 ||
        !Array.isArray(bd.payers) ||
        bd.payers.length === 0;
      return flattenProjectedRow({
        id: row.id,
        resNumber: row.resNumber,
        merchantOrderId: row.merchantOrderId,
        amountInCents: row.amountInCents,
        status: row.status,
        operationalStatus: row.operationalStatus,
        createdAt: row.createdAt,
        netAmount: row.netAmount,
        netCurrency: row.netCurrency,
        markupAmount: row.markupAmount,
        exchangeRate: row.exchangeRate,
        totalAmount: row.totalAmount,
        totalAmountBrl: row.totalAmountBrl,
        paymentMethod: parsed?.paymentMethod ? String(parsed.paymentMethod) : null,
        cieloPaymentId: parsed?.cieloPaymentId ? String(parsed.cieloPaymentId) : null,
        nome: parsed?.nome ? String(parsed.nome) : null,
        sobrenome: parsed?.sobrenome ? String(parsed.sobrenome) : null,
        email: parsed?.email ? String(parsed.email) : null,
        pickupStation: booking?.pickupStation ? String(booking.pickupStation) : null,
        stationCountry: booking?.stationCountry ? String(booking.stationCountry) : null,
        returnStation: booking?.returnStation ? String(booking.returnStation) : null,
        pickupDate: booking?.pickupDate ? String(booking.pickupDate) : null,
        returnDate: booking?.returnDate ? String(booking.returnDate) : null,
        contractID: booking?.contractID ? String(booking.contractID) : null,
        tariffType: booking?.tariffType ? String(booking.tariffType) : null,
        carCategory: booking?.car?.carCategoryCode || booking?.car?.carCategorySample || booking?.car?.name || null,
        couponCode: parsed?.couponData?.code ? String(parsed.couponData.code) : null,
        couponDiscountBrl: parsed?.paymentSplit?.coupon?.discountBRL ?? parsed?.couponData?.discountBRL ?? null,
        adminMarkupPercent: parsed?.paymentSplit?.onlineMarkupPercent ?? parsed?.pricingSnapshot?.markupPercent ?? null,
        splitNetTotalBrl: parsed?.paymentSplit?.totalRateEstimateBRL ?? parsed?.paymentSplit?.netTotalBRL ?? null,
        splitOnlineNetBrl: parsed?.paymentSplit?.online?.netSubtotalBRL ?? null,
        splitCounterNetBrl: parsed?.paymentSplit?.counter?.netSubtotalBRL ?? null,
        splitOnlineNetLocal: parsed?.paymentSplit?.online?.netSubtotalLocal ?? null,
        splitCounterNetLocal: parsed?.paymentSplit?.counter?.netSubtotalLocal ?? null,
        carTotalRateBrl: booking?.car?.totalRateEstimateInBookingCurrency ?? null,
        carTotalRateLocal: booking?.car?.totalRateEstimate ?? null,
        carCurrency: booking?.car?.currency ?? null,
        carExchangeRate: booking?.car?.exchangeRate ?? null,
        xrsSource: bd?.source ?? null,
        onlineDueLocal: bd?.onlineDueLocal ?? null,
        counterDueLocal: bd?.counterDueLocal ?? null,
        onlineDueBrl: bd?.onlineDueBrl ?? null,
        counterDueBrl: bd?.counterDueBrl ?? null,
        qrXrsBasePrice: bd?.quoteRaw?.xrsBasePrice ?? null,
        qrTotalRateEstimate: bd?.quoteRaw?.totalRateEstimate ?? null,
        qrTotalRateEstimateBrl: bd?.quoteRaw?.totalRateEstimateInBookingCurrency ?? null,
        qrCurrency: bd?.quoteRaw?.currency ?? null,
        qrExchangeRate: bd?.quoteRaw?.exchangeRate ?? null,
        chargeLines: bd?.chargeLines ?? null,
        payers: bd?.payers ?? null,
        optionalTotalLocal: optLocal,
        optionalTotalBrlSaved: optBrlSaved,
        fallbackPaymentSplit: hasMissingBreakdownParts ? (parsed?.paymentSplit ?? null) : null,
      });
    });
    setCachedXrsRows(ALL_PREPARED_CACHE_KEY, prepared);
    return prepared;
  }
}

function getAllPreparedRowsSwr(): Promise<PreparedXrsRow[]> {
  const entry = getCachedXrsEntry<PreparedXrsRow[]>(ALL_PREPARED_CACHE_KEY);
  if (entry) {
    if (entry.isStale && !inflightAllLoad) {
      inflightAllLoad = loadAllPreparedFromDb().finally(() => {
        inflightAllLoad = null;
      });
    }
    return Promise.resolve(entry.data);
  }
  if (inflightAllLoad) return inflightAllLoad;
  inflightAllLoad = loadAllPreparedFromDb().finally(() => {
    inflightAllLoad = null;
  });
  return inflightAllLoad;
}

async function fetchPreparedRows(
  startDate: string,
  endDate: string,
  dateField: 'createdAt' | 'pickupDate'
): Promise<{ rows: PreparedXrsRow[]; totalInDb: number }> {
  const allRows = await getAllPreparedRowsSwr();
  if (dateField === 'createdAt' && (startDate || endDate)) {
    const gteDate = startDate ? new Date(`${startDate}T00:00:00.000-03:00`) : null;
    const lteDate = endDate ? new Date(`${endDate}T23:59:59.999-03:00`) : null;
    const gteMs = gteDate && !isNaN(gteDate.getTime()) ? gteDate.getTime() : null;
    const lteMs = lteDate && !isNaN(lteDate.getTime()) ? lteDate.getTime() : null;
    const sliced = allRows.filter((r) => {
      if (gteMs !== null && r.createdAtMs < gteMs) return false;
      if (lteMs !== null && r.createdAtMs > lteMs) return false;
      return true;
    });
    return { rows: sliced, totalInDb: allRows.length };
  }
  return { rows: allRows, totalInDb: allRows.length };
}

export async function GET(request: Request) {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await ensureXrsNetColumns();

    const { searchParams } = new URL(request.url);
    const detailId = (searchParams.get('detailId') || '').trim();
    if (detailId) {
      const detailRow = await prisma.localReservation.findUnique({
        where: { id: detailId },
        select: { id: true, resNumber: true, customerData: true, xrsQuoteBreakdown: true },
      });
      if (!detailRow) {
        return NextResponse.json({ error: 'Reserva não encontrada' }, { status: 404 });
      }
      const parsedCd = parseCustomerData(detailRow.customerData);
      const existingBd =
        detailRow.xrsQuoteBreakdown && typeof detailRow.xrsQuoteBreakdown === 'object'
          ? (detailRow.xrsQuoteBreakdown as unknown as XrsQuoteBreakdown)
          : null;

      let finalBreakdown: XrsQuoteBreakdown | null = existingBd;
      const missingCharges = !existingBd || !Array.isArray(existingBd.chargeLines) || existingBd.chargeLines.length === 0;
      const missingPayers = !existingBd || !Array.isArray(existingBd.payers) || existingBd.payers.length === 0;

      if ((missingCharges || missingPayers) && parsedCd?.paymentSplit) {
        const cid = String(parsedCd?.booking?.contractID || '').trim();
        const recovered = reconstructBreakdownFromPaymentSplit({
          paymentSplit: parsedCd.paymentSplit,
          contractID: cid || null,
          isZeroExcess: cid === '56935495',
          customerName: `${parsedCd?.nome || ''} ${parsedCd?.sobrenome || ''}`.trim() || null,
        });
        if (recovered.chargeLines.length > 0 || recovered.payers.length > 0) {
          finalBreakdown = existingBd
            ? {
                ...existingBd,
                chargeLines: missingCharges && recovered.chargeLines.length > 0 ? recovered.chargeLines : existingBd.chargeLines,
                payers: missingPayers && recovered.payers.length > 0 ? recovered.payers : existingBd.payers,
                onlineDueLocal: existingBd.onlineDueLocal ?? recovered.onlineDueLocal,
                onlineDueBrl: existingBd.onlineDueBrl ?? recovered.onlineDueBrl,
                counterDueLocal: existingBd.counterDueLocal ?? recovered.counterDueLocal,
                counterDueBrl: existingBd.counterDueBrl ?? recovered.counterDueBrl,
              }
            : {
                version: 1,
                source: 'LOG_XRS',
                capturedAt: new Date().toISOString(),
                netAvailable: false,
                resNumber: detailRow.resNumber,
                xrsStatusCode: null,
                quoteRaw: {
                  xrsBasePrice: null,
                  basePrice: null,
                  totalRateEstimate: null,
                  totalRateEstimateInBookingCurrency: null,
                  totalRateEstimateInRentingCurrency: null,
                  currency: null,
                  bookingCurrencyOfTotalRateEstimate: 'BRL',
                  rentingCurrencyOfTotalRateEstimate: null,
                  exchangeRate: null,
                  isPrepaid: null,
                  isPriceSecret: null,
                  areTaxesIncluded: null,
                },
                chargeLines: recovered.chargeLines,
                payers: recovered.payers,
                onlineDueLocal: recovered.onlineDueLocal,
                onlineDueBrl: recovered.onlineDueBrl,
                counterDueLocal: recovered.counterDueLocal,
                counterDueBrl: recovered.counterDueBrl,
                includedInsurances: [],
                mandatoryInsurances: [],
                optionalInsurances: [],
                equipments: [],
              };
        }
      }

      return NextResponse.json({ id: detailRow.id, xrsBreakdown: finalBreakdown });
    }

    const startDate = (searchParams.get('startDate') || '').trim();
    const endDate = (searchParams.get('endDate') || '').trim();
    const dateField = searchParams.get('dateField') === 'pickupDate' ? 'pickupDate' : 'createdAt';
    const stationFilter = (searchParams.get('station') || 'ALL').trim().toUpperCase();
    const paymentFilter = (searchParams.get('payment') || 'ALL').trim().toUpperCase();
    const checkoutFilter = (searchParams.get('checkout') || 'ALL').trim().toUpperCase();
    const statusFilter = (searchParams.get('status') || 'NOT_CANCELLED').trim().toUpperCase();
    const netStatusFilter = (searchParams.get('netStatus') || 'ALL').trim().toUpperCase();
    const auditFilter = (searchParams.get('audit') || 'ALL').trim().toUpperCase();
    const searchQ = (searchParams.get('q') || '').trim().toLowerCase();
    const exportMode = (searchParams.get('export') || '').trim().toLowerCase();
    const isCsvExport = exportMode === 'csv';
    const isPoaCsvExport = exportMode === 'csv_poa';
    const page = Math.max(1, Number(searchParams.get('page')) || 1);
    const pageSize = Math.min(100, Math.max(10, Number(searchParams.get('pageSize')) || 25));

    const MARGIN_CONFIG_KEYS = [
      'COMMISSION_RATE',
      ...ALL_MARGIN_KEYS,
    ];

    const cachedCouponMap = getCachedCouponMap();
    const cachedMarginMap = getCachedMarginConfig();

    const [configRows, preparedResult, couponUsages] = await Promise.all([
      cachedMarginMap
        ? Promise.resolve(null)
        : prisma.contentBlock.findMany({ where: { key: { in: MARGIN_CONFIG_KEYS } } }).catch(() => []),
      fetchPreparedRows(startDate, endDate, dateField),
      cachedCouponMap
        ? Promise.resolve(null)
        : prisma.couponUsage.findMany({
            where: { resNumber: { not: null }, status: { notIn: ['CANCELLED', 'REFUNDED'] } },
            select: { resNumber: true, discountAmount: true },
          }).catch(() => []),
    ]);

    const preparedRows = preparedResult.rows;
    const totalInDbAll = preparedResult.totalInDb;

    let cfgMap = cachedMarginMap;
    if (!cfgMap) {
      cfgMap = new Map<string, number>();
      for (const c of configRows || []) {
        const n = c?.value_ptBR ? parseFloat(String(c.value_ptBR).replace(',', '.')) : NaN;
        if (Number.isFinite(n) && n >= 0) cfgMap.set(c.key, n);
      }
      setCachedMarginConfig(cfgMap);
    }

    const savedRate = cfgMap.get('COMMISSION_RATE') ?? 0;
    const rawRateOverride = searchParams.get('commissionRate');
    const parsedRateOverride = rawRateOverride !== null ? parseFloat(rawRateOverride.replace(',', '.')) : NaN;
    const rate = Number.isFinite(parsedRateOverride) && parsedRateOverride >= 0 ? parsedRateOverride : savedRate;

    const resolveFallbackAdminMarkup = (isZeroExcessFlag: boolean, country: string | null): number | null => {
      if (cfgMap.size === 0) return null;
      const resolved = resolveEffectiveMarginFromMap(cfgMap, country);
      return isZeroExcessFlag ? resolved.zeroExcessPercent : resolved.percent;
    };
    let couponByRes = cachedCouponMap;
    if (!couponByRes) {
      couponByRes = new Map<string, number>();
      for (const u of couponUsages || []) {
        if (u.resNumber) couponByRes.set(String(u.resNumber).trim(), Number(u.discountAmount || 0));
      }
      setCachedCouponMap(couponByRes);
    }

    const stationsSet = new Set<string>();
    const mappedRows = preparedRows.map((p) => {
      if (p.pickupStation) stationsSet.add(p.pickupStation);

      // Sempre usar o câmbio original do XML XRS (nunca câmbio atual ao vivo)
      const exchangeRate = p.xmlExchangeRate ?? (p.rawCurrency === 'BRL' ? 1 : null);

      const lightBreakdown: Partial<XrsQuoteBreakdown> | null =
        p.qrXrsBasePrice !== null ||
        p.qrTotalRateEstimate !== null ||
        p.qrTotalRateEstimateBrl !== null ||
        p.qrCurrency !== null ||
        p.qrExchangeRate !== null
          ? {
              quoteRaw: {
                xrsBasePrice: p.qrXrsBasePrice,
                basePrice: null,
                totalRateEstimate: p.qrTotalRateEstimate,
                totalRateEstimateInBookingCurrency: p.qrTotalRateEstimateBrl,
                totalRateEstimateInRentingCurrency: null,
                currency: p.qrCurrency,
                bookingCurrencyOfTotalRateEstimate: 'BRL',
                rentingCurrencyOfTotalRateEstimate: null,
                exchangeRate: p.qrExchangeRate,
                isPrepaid: null,
                isPriceSecret: null,
                areTaxesIncluded: null,
              },
            }
          : null;

      const metrics = computeDisplayMetricsFromDb(
        {
          netAmount: p.netAmount,
          netCurrency: p.netCurrency,
          markupAmount: p.markupAmount,
          exchangeRate: p.exchangeRateCol,
          totalAmount: p.totalAmount,
          totalAmountBrl: p.totalAmountBrl,
          xrsQuoteBreakdown: lightBreakdown,
        },
        { liveExchangeRate: null }
      );

      const netCurrency = metrics.netCurrency ?? p.rawCurrency;

      const resolveXmlBrl = (localVal: number | null, savedBrl: number | null): number | null => {
        if (netCurrency === 'BRL') {
          return convertLocalOrBrl(localVal, savedBrl, 'BRL', null);
        }
        if (savedBrl !== null && (savedBrl > 0 || !localVal)) {
          return round2(savedBrl);
        }
        return convertLocalOrBrl(localVal, savedBrl, netCurrency, exchangeRate);
      };

      const originalXrsLocal = metrics.totalLocal ?? p.carTotalRateLocal;
      const totalXrsBrl =
        metrics.totalBrl ??
        resolveXmlBrl(originalXrsLocal, p.splitNetTotalBrl ?? p.carTotalRateBrl);

      const onlineDueBrl = resolveXmlBrl(p.onlineDueLocal, p.onlineDueBrlSaved);
      const counterDueBrl = resolveXmlBrl(p.counterDueLocal, p.counterDueBrlSaved);

      const noMarkupItemsBrl = p.noMarkupItemsBrlSaved;

      const adminMarkupPercent = p.isPoa
        ? 0
        : (p.savedAdminMarkup ?? resolveFallbackAdminMarkup(p.isZeroExcess, p.stationCountry));
      const couponFromUsage = p.resNumber ? couponByRes.get(String(p.resNumber).trim()) : undefined;
      const couponDiscountBrl = round2(Math.max(0, couponFromUsage ?? p.couponDiscountRaw));

      const audit = computeRealMarkupAudit({
        isPoa: p.isPoa,
        tipoPagamento: p.tipoPagamento,
        status: p.status,
        commissionRate: rate,
        totalXrsBrl,
        onlineDueBrl,
        counterDueBrl,
        cieloPaidBrl: p.cieloPaidBrl,
        noMarkupItemsBrl,
        adminMarkupPercent,
        couponDiscountBrl,
      });

      const isCancelledOrNoShow =
        p.status === 'CANCELLED' ||
        p.status === 'CANCELLED_GREENWAY' ||
        p.status === 'ON_REQUEST_REJECTED' ||
        p.operationalStatus === 'CC' ||
        p.operationalStatus === 'CP' ||
        p.operationalStatus === 'TD' ||
        p.operationalStatus === 'NS';
      const europcarPoaEligible = Boolean(p.isPoa && !isCancelledOrNoShow);

      let basicRentalBrl: number | null = null;
      let europcarPoaComissaoLocal: number | null = null;
      let europcarPoaComissaoBrl = 0;

      if (p.hasBasicRental) {
        const localVal = p.basicRentalLocal ?? 0;
        const savedBrlVal = p.basicRentalBrlSaved ?? 0;
        const rawBrl =
          savedBrlVal > 0
            ? savedBrlVal
            : netCurrency === 'BRL'
              ? localVal
              : exchangeRate && exchangeRate > 0
                ? localVal * exchangeRate
                : savedBrlVal;
        basicRentalBrl = round2(rawBrl);
        europcarPoaComissaoLocal = europcarPoaEligible ? round2(localVal * (EUROPCAR_POA_COMMISSION_RATE / 100)) : 0;
        europcarPoaComissaoBrl = europcarPoaEligible ? round2(rawBrl * (EUROPCAR_POA_COMMISSION_RATE / 100)) : 0;
      }

      const basicRentalDiscountBrl =
        p.basicRentalDiscountLocal !== 0 || p.basicRentalDiscountBrlSaved !== 0
          ? (resolveXmlBrl(p.basicRentalDiscountLocal, p.basicRentalDiscountBrlSaved) ?? 0)
          : 0;

      const diffCalc = computeClientDiffMarkupAndCommission({
        isPoa: p.isPoa,
        tipoPagamento: p.tipoPagamento,
        status: p.status,
        originalXrsBrl: audit.originalXrsBrl,
        clientTotalBrl: audit.clientTotalBrl,
        basicRentalBrl,
        adminMarkupPercent,
        commissionRate: rate,
      });

      const optionalTotalBrl =
        p.optionalTotalLocal > 0 || p.optionalTotalBrlSaved > 0
          ? (resolveXmlBrl(p.optionalTotalLocal, p.optionalTotalBrlSaved) ?? 0)
          : 0;

      return {
        id: p.id,
        resNumber: p.resNumber,
        merchantOrderId: p.merchantOrderId,
        status: p.status,
        operationalStatus: p.operationalStatus,
        checkedOut: p.checkedOut,
        createdAt: p.createdAt,
        createdAtIsoBrt: p.createdAtIsoBrt,
        pickupDate: p.pickupDate,
        returnDate: p.returnDate,
        pickupStation: p.pickupStation,
        returnStation: p.returnStation,
        contractID: p.contractID,
        tarifa: p.tarifa,
        isPoa: p.isPoa,
        carCategory: p.carCategory,
        couponCode: p.couponCode,
        couponDiscountBrl,
        customerName: p.customerName,
        customerEmail: p.customerEmail,
        tipoPagamento: p.tipoPagamento,
        geraComissao: diffCalc.geraComissao,
        cieloPaidBrl: p.isPoa ? 0 : p.cieloPaidBrl,
        searchHaystack: p.searchHaystack,
        // Valores originais XRS e auditoria do Markup Real
        hasNet: audit.hasNet,
        originalXrsBrl: audit.originalXrsBrl,
        originalXrsLocal: originalXrsLocal !== null ? round2(originalXrsLocal) : null,
        netCurrency,
        exchangeRate,
        exchangeRateIsLive: false,
        xmlExchangeRate: p.xmlExchangeRate,
        markupBaseBrl: diffCalc.baseMarkupBrl,
        noMarkupItemsBrl: audit.noMarkupItemsBrl,
        clientTotalBrl: audit.clientTotalBrl,
        markupRealBrl: diffCalc.markupRealBrl,
        markupBeforeCouponBrl: diffCalc.markupRealBrl,
        markupRealPercent: diffCalc.markupSetadoPercent,
        markupBeforeCouponPercent: diffCalc.markupSetadoPercent,
        adminMarkupPercent: diffCalc.markupSetadoPercent,
        expectedMarkupBrl: diffCalc.markupRealBrl,
        diffPercentPoints: diffCalc.markupSetadoPercent !== null ? 0 : null,
        auditStatus: p.isPoa ? 'POA_NO_MARKUP' : diffCalc.markupSetadoPercent !== null ? 'MATCH' : 'NO_ADMIN_RECORD',
        divergenceReasonCode: 'NONE',
        divergenceShortLabel: null,
        divergenceExplanation: null,
        baseComissaoBrl: diffCalc.baseComissaoBrl,
        comissaoBrl: diffCalc.comissaoBrl,
        hasBasicRental: p.hasBasicRental,
        basicRentalLocal: p.basicRentalLocal,
        basicRentalBrl,
        basicRentalDiscountBrl,
        europcarPoaEligible,
        europcarPoaComissaoLocal,
        europcarPoaComissaoBrl,
        // Campos brutos informativos xrsBasePrice (mantidos apenas para transparência/detalhes XRS)
        xrsBasePriceLocal: metrics.netLocal,
        xrsBasePriceBrl: metrics.netBrl,
        optionalTotalBrl,
        businessAccount: p.businessAccount,
        onlineDueLocal: p.onlineDueLocal,
        counterDueLocal: p.counterDueLocal,
        onlineDueBrl,
        counterDueBrl,
        xrsSource: p.xrsSource,
      };
    });

    const filtered = mappedRows.filter((r) => {
      const refDate = dateField === 'pickupDate' ? r.pickupDate : r.createdAtIsoBrt;
      if (startDate && (!refDate || refDate < startDate)) return false;
      if (endDate && (!refDate || refDate > endDate)) return false;

      if (stationFilter !== 'ALL' && (r.pickupStation || '') !== stationFilter) return false;

      if (paymentFilter === 'ONLINE') {
        if (r.tipoPagamento !== 'CREDIT_CARD' && r.tipoPagamento !== 'PIX') return false;
      } else if (paymentFilter !== 'ALL') {
        if (r.tipoPagamento !== paymentFilter) return false;
      }

      if (checkoutFilter === 'CHECKED_OUT' && !r.checkedOut) return false;
      if (checkoutFilter === 'NOT_CHECKED_OUT' && r.checkedOut) return false;

      const isRowCancelled =
        r.status === 'CANCELLED' ||
        r.status === 'CANCELLED_GREENWAY' ||
        r.status === 'ON_REQUEST_REJECTED' ||
        r.operationalStatus === 'CC' ||
        r.operationalStatus === 'CP' ||
        r.operationalStatus === 'TD';

      if (statusFilter === 'NOT_CANCELLED') {
        if (isRowCancelled) return false;
        if (r.status === 'PENDING_PIX' && paymentFilter !== 'PIX_PENDING') return false;
      } else if (statusFilter === 'CONFIRMED') {
        if (!['CONFIRMED', 'CONFIRMED_PREPAID', 'CONFIRMED_NON_PREPAID'].includes(r.status)) return false;
      } else if (statusFilter === 'ON_REQUEST') {
        if (r.status !== 'ON_REQUEST' && r.operationalStatus !== 'R') return false;
      } else if (statusFilter === 'CANCELLED') {
        if (!isRowCancelled) return false;
      } else if (statusFilter === 'PENDING_PIX') {
        if (r.status !== 'PENDING_PIX') return false;
      } else if (OP_CODES.has(statusFilter)) {
        if (r.operationalStatus !== statusFilter) return false;
      }

      if (netStatusFilter === 'AVAILABLE' && !r.hasNet) return false;
      if (netStatusFilter === 'UNAVAILABLE' && r.hasNet) return false;

      if (auditFilter === 'ETO' && r.isPoa) return false;
      if (auditFilter === 'POA' && !r.isPoa) return false;
      if (auditFilter === 'MATCH' && r.auditStatus !== 'MATCH') return false;
      if (auditFilter === 'DIVERGENT' && r.auditStatus !== 'DIVERGENT') return false;

      if (searchQ && !r.searchHaystack.includes(searchQ)) {
        return false;
      }

      return true;
    });

    // Totalizadores em BRL sobre TODAS as reservas filtradas
    let totalOriginalXrsBrl = 0;
    let totalEtoOriginalXrsBrl = 0;
    let totalMarkupBaseBrl = 0;
    let totalClientBrl = 0;
    let totalMarkupRealBrl = 0;
    let totalBaseComissaoBrl = 0;
    let totalComissaoBrl = 0;
    let totalOnlineXrsBrl = 0;
    let totalCounterXrsBrl = 0;
    let totalCieloPaidBrl = 0;
    let totalCouponDiscountBrl = 0;
    let withNetCount = 0;
    let unavailableNetCount = 0;
    let checkedOutCount = 0;
    let poaCount = 0;
    let etoCount = 0;
    let matchCount = 0;
    let divergentCount = 0;
    let poaWithBasicRentalCount = 0;
    let poaCheckedOutCount = 0;
    let totalPoaBasicRentalBrl = 0;
    let totalEuropcarPoaComissaoBrl = 0;
    let totalEuropcarPoaComissaoCoBrl = 0;

    for (const r of filtered) {
      if (r.hasNet) {
        withNetCount += 1;
        totalOriginalXrsBrl += r.originalXrsBrl || 0;
        if (!r.isPoa) {
          totalEtoOriginalXrsBrl += r.originalXrsBrl || 0;
        }
      } else {
        unavailableNetCount += 1;
      }

      if (r.isPoa) {
        poaCount += 1;
        if (r.hasBasicRental) poaWithBasicRentalCount += 1;
        if (r.checkedOut) poaCheckedOutCount += 1;
        if (r.europcarPoaEligible && r.basicRentalBrl !== null) {
          totalPoaBasicRentalBrl += r.basicRentalBrl;
        }
        totalEuropcarPoaComissaoBrl += r.europcarPoaComissaoBrl || 0;
        if (r.checkedOut) {
          totalEuropcarPoaComissaoCoBrl += r.europcarPoaComissaoBrl || 0;
        }
      } else {
        etoCount += 1;
        if (r.markupBaseBrl !== null) totalMarkupBaseBrl += r.markupBaseBrl;
        if (r.markupRealBrl !== null) totalMarkupRealBrl += r.markupRealBrl;
        totalBaseComissaoBrl += r.baseComissaoBrl || 0;
      }

      if (r.auditStatus === 'MATCH') matchCount += 1;
      if (r.auditStatus === 'DIVERGENT') divergentCount += 1;

      if (r.clientTotalBrl !== null) totalClientBrl += r.clientTotalBrl;
      totalComissaoBrl += r.comissaoBrl || 0;
      if (!r.isPoa) totalCieloPaidBrl += r.cieloPaidBrl || 0;
      totalCouponDiscountBrl += r.couponDiscountBrl || 0;
      if (r.onlineDueBrl != null) totalOnlineXrsBrl += r.onlineDueBrl;
      const rowCounterBrl = r.isPoa ? (r.clientTotalBrl ?? r.counterDueBrl ?? 0) : (r.counterDueBrl ?? 0);
      totalCounterXrsBrl += rowCounterBrl;
      if (r.checkedOut) checkedOutCount += 1;
    }

    const { payerByCurrency, payerByBa } = isCsvExport
      ? aggregatePayerListTotals(filtered)
      : { payerByCurrency: [], payerByBa: [] };

    const totals = {
      count: filtered.length,
      withNetCount,
      unavailableNetCount,
      checkedOutCount,
      poaCount,
      etoCount,
      matchCount,
      divergentCount,
      poaWithBasicRentalCount,
      poaCheckedOutCount,
      totalOriginalXrsBrl: round2(totalOriginalXrsBrl),
      totalMarkupBaseBrl: round2(totalMarkupBaseBrl),
      totalClientBrl: round2(totalClientBrl),
      totalMarkupRealBrl: round2(totalMarkupRealBrl),
      weightedMarkupPercent: totalEtoOriginalXrsBrl > 0 ? round2((totalMarkupRealBrl / totalEtoOriginalXrsBrl) * 100) : null,
      totalBaseComissaoBrl: round2(totalBaseComissaoBrl),
      totalComissaoBrl: round2(totalComissaoBrl),
      totalPoaBasicRentalBrl: round2(totalPoaBasicRentalBrl),
      totalEuropcarPoaComissaoBrl: round2(totalEuropcarPoaComissaoBrl),
      totalEuropcarPoaComissaoCoBrl: round2(totalEuropcarPoaComissaoCoBrl),
      totalOnlineXrsBrl: round2(totalOnlineXrsBrl),
      totalCounterXrsBrl: round2(totalCounterXrsBrl),
      totalCieloPaidBrl: round2(totalCieloPaidBrl),
      totalCouponDiscountBrl: round2(totalCouponDiscountBrl),
      payerByCurrency,
      payerByBa,
    };

    if (isPoaCsvExport) {
      const poaRows = filtered.filter((r) => r.isPoa);
      const poaHeaders = [
        'Reserva',
        'Pedido',
        'Data Reserva (BRT)',
        'Data Retirada',
        'Data Devolucao',
        'Estacao Retirada',
        'Estacao Devolucao',
        'Categoria',
        'CID',
        'Cliente',
        'Email',
        'Status Sistema',
        'Status Operacional XRS',
        'Check-out Realizado (CO)',
        'Moeda Origem',
        'Cambio XRS',
        'Valor Total XRS (Moeda Origem)',
        'Valor Total XRS (BRL)',
        'Basic Rental 00001 (Moeda Origem)',
        'Basic Rental 00001 (BRL)',
        'Basic Rental Discount 00005 (BRL)',
        'Taxa Comissao Europcar POA',
        'Comissao Europcar POA 10% (Moeda Origem)',
        'Comissao Europcar POA 10% (BRL)',
        'Elegivel Comissao',
      ];
      const poaLines = [poaHeaders.map(csvCell).join(';')];
      let poaTotalXrsSum = 0;
      for (const r of poaRows) {
        if (r.originalXrsBrl !== null) poaTotalXrsSum += r.originalXrsBrl;
        poaLines.push(
          [
            r.resNumber || '—',
            r.merchantOrderId,
            r.createdAtIsoBrt,
            r.pickupDate || '',
            r.returnDate || '',
            r.pickupStation || '',
            r.returnStation || '',
            r.carCategory || '',
            r.contractID || '',
            r.customerName,
            r.customerEmail,
            r.status,
            r.operationalStatus,
            r.checkedOut ? 'SIM' : 'NAO',
            r.netCurrency || '',
            r.exchangeRate !== null ? r.exchangeRate.toFixed(6).replace('.', ',') : '',
            r.originalXrsLocal !== null ? r.originalXrsLocal.toFixed(2).replace('.', ',') : '—',
            r.originalXrsBrl !== null ? r.originalXrsBrl.toFixed(2).replace('.', ',') : '—',
            r.basicRentalLocal !== null ? r.basicRentalLocal.toFixed(2).replace('.', ',') : '—',
            r.basicRentalBrl !== null ? r.basicRentalBrl.toFixed(2).replace('.', ',') : '—',
            r.basicRentalDiscountBrl.toFixed(2).replace('.', ','),
            `${EUROPCAR_POA_COMMISSION_RATE}%`,
            r.europcarPoaComissaoLocal !== null ? r.europcarPoaComissaoLocal.toFixed(2).replace('.', ',') : '—',
            r.europcarPoaComissaoBrl.toFixed(2).replace('.', ','),
            r.europcarPoaEligible ? 'SIM' : 'NAO',
          ]
            .map(csvCell)
            .join(';')
        );
      }

      poaLines.push(
        [
          'TOTAIS POA FILTRADAS',
          `${poaRows.length} reservas POA (${totals.poaWithBasicRentalCount} c/ Basic Rental)`,
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          `${totals.poaCheckedOutCount} CO`,
          'BRL',
          '',
          '',
          round2(poaTotalXrsSum).toFixed(2).replace('.', ','),
          '',
          totals.totalPoaBasicRentalBrl.toFixed(2).replace('.', ','),
          '',
          `${EUROPCAR_POA_COMMISSION_RATE}%`,
          '',
          totals.totalEuropcarPoaComissaoBrl.toFixed(2).replace('.', ','),
          '',
        ]
          .map(csvCell)
          .join(';')
      );

      return new NextResponse('\uFEFF' + poaLines.join('\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="comissao-europcar-poa-10pct_${toBrtDateString(new Date())}.csv"`,
        },
      });
    }

    if (isCsvExport) {
      const headers = [
        'Reserva',
        'Pedido',
        'Data Reserva (BRT)',
        'Data Retirada',
        'Data Devolucao',
        'Estacao Retirada',
        'Estacao Devolucao',
        'Tarifa',
        'Categoria',
        'Cliente',
        'Email',
        'Pagamento',
        'Status Sistema',
        'Status Operacional XRS',
        'Check-out Realizado (CO)',
        'Moeda Origem',
        'Cambio XML XRS',
        'Valor Original XRS (Moeda Origem)',
        'Valor Original XRS (BRL)',
        'Itens 0% Margem (BRL)',
        'Base onde Markup Aplicou - Basic Rental 00001 (BRL)',
        'Valor Cobrado Cliente c/ Markup (BRL)',
        'Cobrado Cielo Online (BRL)',
        'Codigo BA (Conta Empresarial)',
        'Conta Empresarial BA (Moeda Origem)',
        'Conta Empresarial BA (BRL)',
        'Balcao Condutor (Moeda Origem)',
        'Balcao Condutor (BRL)',
        'Desconto Cupom (BRL)',
        'Markup Real - Valor Cliente menos Valor Original NET (BRL)',
        '% Markup Setado',
        'Base Comissao (BRL)',
        `Comissao (${rate}%) BRL`,
        'Basic Rental 00001 (Moeda Origem)',
        'Basic Rental 00001 (BRL)',
        'Comissao Europcar POA 10% (Moeda Origem)',
        'Comissao Europcar POA 10% (BRL)',
        'xrsBasePrice Informativo (Moeda Origem)',
        'Opcionais Type O Fora do Net (BRL)',
        'Origem Snapshot XRS',
      ];

      const lines = [headers.map(csvCell).join(';')];
      for (const r of filtered) {
        lines.push(
          [
            r.resNumber || '—',
            r.merchantOrderId,
            r.createdAtIsoBrt,
            r.pickupDate || '',
            r.returnDate || '',
            r.pickupStation || '',
            r.returnStation || '',
            r.tarifa || '',
            r.carCategory || '',
            r.customerName,
            r.customerEmail,
            r.tipoPagamento,
            r.status,
            r.operationalStatus,
            r.checkedOut ? 'SIM' : 'NAO',
            r.netCurrency || '',
            r.exchangeRate !== null ? r.exchangeRate.toFixed(6).replace('.', ',') : '',
            r.originalXrsLocal !== null ? r.originalXrsLocal.toFixed(2).replace('.', ',') : '—',
            r.originalXrsBrl !== null ? r.originalXrsBrl.toFixed(2).replace('.', ',') : '—',
            r.noMarkupItemsBrl.toFixed(2).replace('.', ','),
            r.markupBaseBrl !== null ? r.markupBaseBrl.toFixed(2).replace('.', ',') : '—',
            r.clientTotalBrl !== null ? r.clientTotalBrl.toFixed(2).replace('.', ',') : '—',
            r.cieloPaidBrl.toFixed(2).replace('.', ','),
            r.businessAccount || '',
            r.onlineDueLocal != null ? r.onlineDueLocal.toFixed(2).replace('.', ',') : '0,00',
            r.onlineDueBrl != null ? r.onlineDueBrl.toFixed(2).replace('.', ',') : '0,00',
            r.counterDueLocal != null ? r.counterDueLocal.toFixed(2).replace('.', ',') : '0,00',
            r.counterDueBrl != null ? r.counterDueBrl.toFixed(2).replace('.', ',') : '0,00',
            r.couponDiscountBrl.toFixed(2).replace('.', ','),
            r.markupRealBrl !== null ? r.markupRealBrl.toFixed(2).replace('.', ',') : '—',
            r.adminMarkupPercent !== null ? r.adminMarkupPercent.toFixed(2).replace('.', ',') + '%' : '—',
            r.baseComissaoBrl !== null ? r.baseComissaoBrl.toFixed(2).replace('.', ',') : '—',
            r.comissaoBrl.toFixed(2).replace('.', ','),
            r.basicRentalLocal !== null ? r.basicRentalLocal.toFixed(2).replace('.', ',') : '—',
            r.basicRentalBrl !== null ? r.basicRentalBrl.toFixed(2).replace('.', ',') : '—',
            r.europcarPoaComissaoLocal !== null ? r.europcarPoaComissaoLocal.toFixed(2).replace('.', ',') : '—',
            r.europcarPoaComissaoBrl.toFixed(2).replace('.', ','),
            r.xrsBasePriceLocal !== null ? r.xrsBasePriceLocal.toFixed(2).replace('.', ',') : '—',
            r.optionalTotalBrl ? r.optionalTotalBrl.toFixed(2).replace('.', ',') : '0,00',
            r.xrsSource || '',
          ]
            .map(csvCell)
            .join(';')
        );
      }

      lines.push(
        [
          'TOTAIS FILTRADOS',
          `${totals.count} reservas (${totals.etoCount} ETO / ${totals.poaCount} POA)`,
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          `${totals.checkedOutCount} CO`,
          'BRL',
          '',
          '',
          totals.totalOriginalXrsBrl.toFixed(2).replace('.', ','),
          '',
          totals.totalMarkupBaseBrl.toFixed(2).replace('.', ','),
          totals.totalClientBrl.toFixed(2).replace('.', ','),
          totals.totalCieloPaidBrl.toFixed(2).replace('.', ','),
          '',
          totals.payerByCurrency.length === 1 ? totals.payerByCurrency[0].onlineLocal.toFixed(2).replace('.', ',') : '',
          totals.totalOnlineXrsBrl.toFixed(2).replace('.', ','),
          totals.payerByCurrency.length === 1 ? totals.payerByCurrency[0].counterLocal.toFixed(2).replace('.', ',') : '',
          totals.totalCounterXrsBrl.toFixed(2).replace('.', ','),
          totals.totalCouponDiscountBrl.toFixed(2).replace('.', ','),
          totals.totalMarkupRealBrl.toFixed(2).replace('.', ','),
          totals.weightedMarkupPercent !== null ? totals.weightedMarkupPercent.toFixed(2).replace('.', ',') + '%' : '—',
          totals.totalBaseComissaoBrl.toFixed(2).replace('.', ','),
          totals.totalComissaoBrl.toFixed(2).replace('.', ','),
          '',
          totals.totalPoaBasicRentalBrl.toFixed(2).replace('.', ','),
          '',
          totals.totalEuropcarPoaComissaoBrl.toFixed(2).replace('.', ','),
          '',
          '',
          '',
        ]
          .map(csvCell)
          .join(';')
      );

      if (totals.payerByCurrency.length > 0) {
        lines.push('');
        lines.push(
          [
            'RESUMO DIVISAO PAYERLIST POR MOEDA',
            'Moeda',
            'Reservas',
            'Conta Empresarial BA (Moeda Origem)',
            'Conta Empresarial BA (BRL)',
            'Balcao Condutor (Moeda Origem)',
            'Balcao Condutor (BRL)',
          ]
            .map(csvCell)
            .join(';')
        );
        for (const c of totals.payerByCurrency) {
          lines.push(
            [
              '',
              c.currency,
              String(c.count),
              c.onlineLocal.toFixed(2).replace('.', ','),
              c.onlineBrl.toFixed(2).replace('.', ','),
              c.counterLocal.toFixed(2).replace('.', ','),
              c.counterBrl.toFixed(2).replace('.', ','),
            ]
              .map(csvCell)
              .join(';')
          );
        }
      }

      if (totals.payerByBa.length > 0) {
        lines.push('');
        lines.push(
          [
            'RESUMO POR CONTA EMPRESARIAL (BA)',
            'Codigo BA',
            'Moeda',
            'Reservas',
            'Total BA (Moeda Origem)',
            'Total BA (BRL)',
          ]
            .map(csvCell)
            .join(';')
        );
        for (const ba of totals.payerByBa) {
          lines.push(
            [
              '',
              ba.businessAccount,
              ba.currency,
              String(ba.count),
              ba.totalLocal.toFixed(2).replace('.', ','),
              ba.totalBrl.toFixed(2).replace('.', ','),
            ]
              .map(csvCell)
              .join(';')
          );
        }
      }

      return new NextResponse('\uFEFF' + lines.join('\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="comissoes-xrs-auditoria_${toBrtDateString(new Date())}.csv"`,
        },
      });
    }

    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.min(page, totalPages);
    const startIdx = (safePage - 1) * pageSize;
    const pageRows = filtered.slice(startIdx, startIdx + pageSize);

    const reservationsWithDetails = pageRows.map(({ searchHaystack: _h, ...r }) => ({
      ...r,
      hasBreakdown: Boolean(r.xrsSource),
      xrsBreakdown: null,
    }));

    return NextResponse.json({
      rate,
      europcarPoaRate: EUROPCAR_POA_COMMISSION_RATE,
      stations: Array.from(stationsSet).sort(),
      exchangeRates: {
        source: 'XML_XRS',
        updatedAt: null,
        ratesToBrl: null,
      },
      totals,
      pagination: {
        page: safePage,
        pageSize,
        totalItems,
        totalPages,
      },
      reservations: reservationsWithDetails,
      totalRecordsInDb: totalInDbAll !== null ? totalInDbAll : mappedRows.length,
    });
  } catch (error: any) {
    console.error('[comissoes-xrs GET] Erro:', error);
    return NextResponse.json({ error: 'Erro ao carregar painel de comissões XRS' }, { status: 500 });
  }
}
