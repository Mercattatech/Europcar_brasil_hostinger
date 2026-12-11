import type { Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { ensureXrsNetColumns } from '@/lib/commissions/ensureXrsNetColumns';
import {
  computeDisplayMetricsFromDb,
  computeEuropcarPoaCommissionFromChargeLines,
  computeNoMarkupItemsBrlFromChargeLines,
  computeRealMarkupAudit,
  round2,
  type XrsQuoteBreakdown,
} from '@/lib/commissions/xrsNetExtractor';
import { ensureReservationEventTable } from '@/lib/reservations/ensureReservationEventTable';
import {
  ALL_RESERVATION_EVENT_TYPES,
  RECOVERY_TEMPLATE_VARIABLES,
  buildWhatsAppRecoveryUrl,
  getDefaultRecoveryConfig,
  isValidWebhookUrl,
  renderRecoveryMessage,
  type RecoveryEventLike,
} from '@/lib/reservations/recoveryConfig';
import { dispatchRecoveryWebhook, loadRecoveryConfig, saveRecoveryConfig } from '@/lib/reservations/recoveryWebhook';
import {
  buildReservationEventRecord,
  type ReservationEventInsertData,
  type ReservationEventType,
} from '@/lib/reservations/reservationEventBuilder';
import { ensurePromotionRulesColumn } from '@/lib/promotions/ensurePromotionRulesColumn';
import { isForbiddenEtoCid, normalizePromotionRules } from '@/lib/promotions/poaPromotionEngine';
import {
  MOVIMENTACOES_MCP_TOOLS,
  MOVIMENTACOES_MCP_TOOL_NAMES,
  MOVIMENTACOES_MCP_WRITE_TOOL_NAMES,
} from '@/lib/mcp/movimentacoesToolDefs';
import type { AdminToolContext } from '@/lib/mcp/adminTools';

export {
  MOVIMENTACOES_MCP_TOOLS,
  MOVIMENTACOES_MCP_TOOL_NAMES,
  MOVIMENTACOES_MCP_WRITE_TOOL_NAMES,
};

const REACTIVATION_TYPES = ['CANCELADA', 'NO_SHOW', 'ON_REQUEST_RECUSADA', 'PIX_GERADO'];
const OP_CODES = new Set(['R', 'S', 'CF', 'CC', 'CP', 'CO', 'TD', 'NS']);

function parseCd(cd: any): any {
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

function numOrNull(v: any): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normalizeIsoDate(raw: any): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return null;
}

function toBrtDateString(d: Date): string {
  const brt = new Date(d.getTime() - 3 * 60 * 60 * 1000);
  return brt.toISOString().slice(0, 10);
}

function toBrtDateTimeString(d: Date): string {
  const brt = new Date(d.getTime() - 3 * 60 * 60 * 1000);
  const iso = brt.toISOString();
  const [y, m, day] = iso.slice(0, 10).split('-');
  return `${day}/${m}/${y} ${iso.slice(11, 19)}`;
}

function classifyPayment(
  status: string,
  paymentMethod: string | null,
  hasCieloPaymentId: boolean
): 'PIX' | 'PIX_PENDING' | 'CREDIT_CARD' | 'BALCAO' {
  const pm = paymentMethod || (hasCieloPaymentId && status === 'PENDING_PIX' ? 'PIX' : null);
  if (pm === 'PIX' || status === 'PENDING_PIX') {
    if (status === 'CONFIRMED_PREPAID' || status === 'CONFIRMED' || status === 'ON_REQUEST') return 'PIX';
    if (status === 'PENDING_PIX') return 'PIX_PENDING';
    return 'PIX';
  }
  if (pm === 'CREDIT' || (status === 'CONFIRMED_PREPAID' && pm !== 'PIX')) return 'CREDIT_CARD';
  if (pm === 'BALCAO' || status === 'CONFIRMED_NON_PREPAID') return 'BALCAO';
  return status === 'CONFIRMED_PREPAID' ? 'CREDIT_CARD' : 'BALCAO';
}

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
  carTotalRateBrl: any;
  carTotalRateLocal: any;
  carCurrency: string | null;
  carExchangeRate: any;
  xrsSource: string | null;
  onlineDueBrl: any;
  counterDueBrl: any;
  quoteRaw: any;
  chargeLines: any;
}

async function fetchProjectedComissoesRows(): Promise<ProjectedRow[]> {
  try {
    return await prisma.$queryRaw<ProjectedRow[]>`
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
        NULLIF(cd#>>'{booking,car,totalRateEstimateInBookingCurrency}', '')::double precision AS "carTotalRateBrl",
        NULLIF(cd#>>'{booking,car,totalRateEstimate}', '')::double precision AS "carTotalRateLocal",
        cd#>>'{booking,car,currency}' AS "carCurrency",
        NULLIF(cd#>>'{booking,car,exchangeRate}', '')::double precision AS "carExchangeRate",
        breakdown->>'source' AS "xrsSource",
        NULLIF(breakdown->>'onlineDueBrl', '')::double precision AS "onlineDueBrl",
        NULLIF(breakdown->>'counterDueBrl', '')::double precision AS "counterDueBrl",
        breakdown->'quoteRaw' AS "quoteRaw",
        breakdown->'chargeLines' AS "chargeLines"
      FROM base
      ORDER BY "createdAt" DESC
    `;
  } catch {
    const rows = await prisma.localReservation.findMany({
      orderBy: { createdAt: 'desc' },
      take: 2500,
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
    return rows.map((row) => {
      const parsed = parseCd(row.customerData);
      const booking = parsed?.booking || {};
      const bd = (row.xrsQuoteBreakdown && typeof row.xrsQuoteBreakdown === 'object'
        ? row.xrsQuoteBreakdown
        : null) as XrsQuoteBreakdown | null;
      return {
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
        carTotalRateBrl: booking?.car?.totalRateEstimateInBookingCurrency ?? null,
        carTotalRateLocal: booking?.car?.totalRateEstimate ?? null,
        carCurrency: booking?.car?.currency ?? null,
        carExchangeRate: booking?.car?.exchangeRate ?? null,
        xrsSource: bd?.source ?? null,
        onlineDueBrl: bd?.onlineDueBrl ?? null,
        counterDueBrl: bd?.counterDueBrl ?? null,
        quoteRaw: bd?.quoteRaw ?? null,
        chargeLines: bd?.chargeLines ?? null,
      };
    });
  }
}

function buildSampleTestEvent(eventType: string): RecoveryEventLike {
  return {
    id: 'mcp-test-event',
    eventKey: 'mcp:test',
    eventType: eventType || 'CANCELADA',
    eventAt: new Date().toISOString(),
    source: 'MCP_TEST',
    reason: 'Teste de integração com n8n via MCP',
    reservationId: 'test-res-id',
    resNumber: '1209999999',
    merchantOrderId: 'ORD_MCP_TESTE',
    previousStatus: 'CONFIRMED_PREPAID',
    newStatus: eventType === 'CANCELADA' ? 'CANCELLED' : 'CONFIRMED_PREPAID',
    previousOpStatus: 'S',
    newOpStatus: eventType === 'CANCELADA' ? 'CC' : eventType === 'CHECKOUT' ? 'CO' : eventType === 'NO_SHOW' ? 'NS' : 'S',
    customerName: 'Cliente Exemplo Europcar',
    customerEmail: 'cliente.teste@europcar.com.br',
    customerPhone: '(11) 99999-8888',
    pickupStation: 'FCOT01',
    returnStation: 'FCOT01',
    pickupDate: '2027-01-15',
    returnDate: '2027-01-22',
    carCategory: 'CDMR',
    carName: 'Volkswagen Golf ou similar',
    tariffType: 'ETO',
    paymentMethod: 'CREDIT_CARD',
    currency: 'EUR',
    exchangeRate: 6.42,
    originalXrsBrl: 1850.0,
    clientTotalBrl: 2312.5,
    cieloPaidBrl: 2012.5,
    onlineXrsBrl: 1550.0,
    counterXrsBrl: 300.0,
    markupRealBrl: 462.5,
    markupRealPercent: 25.0,
    adminMarkupPercent: 25.0,
    commissionBrl: 34.69,
    metadata: { test: true, via: 'MCP' },
  };
}

export async function executeMovimentacoesMcpTool(
  name: string,
  args: Record<string, any>,
  ctx: AdminToolContext
): Promise<any> {
  switch (name) {
    case 'consultar_comissoes_xrs': {
      await ensureXrsNetColumns();
      const startDate = String(args.dataInicio || '').trim();
      const endDate = String(args.dataFim || '').trim();
      const dateField = args.campoData === 'pickupDate' ? 'pickupDate' : 'createdAt';
      const stationFilter = String(args.estacao || 'ALL').trim().toUpperCase();
      const paymentFilter = String(args.pagamento || 'ALL').trim().toUpperCase();
      const checkoutFilter = String(args.checkout || 'ALL').trim().toUpperCase();
      const statusFilter = String(args.status || 'NOT_CANCELLED').trim().toUpperCase();
      const auditFilter = String(args.auditoria || 'ALL').trim().toUpperCase();
      const searchQ = String(args.busca || '').trim().toLowerCase();
      const limit = Math.min(100, Math.max(1, Number(args.limit) || 30));

      const [rateCfg, projectedRows, couponUsages] = await Promise.all([
        prisma.contentBlock.findUnique({ where: { key: 'COMMISSION_RATE' } }),
        fetchProjectedComissoesRows(),
        prisma.couponUsage
          .findMany({
            where: { resNumber: { not: null }, status: { notIn: ['CANCELLED', 'REFUNDED'] } },
            select: { resNumber: true, discountAmount: true },
          })
          .catch(() => []),
      ]);

      const rate = rateCfg?.value_ptBR ? parseFloat(rateCfg.value_ptBR) || 0 : 0;
      const couponByRes = new Map<string, number>();
      for (const u of couponUsages) {
        if (u.resNumber) couponByRes.set(String(u.resNumber).trim(), Number(u.discountAmount || 0));
      }

      const mapped = projectedRows.map((row) => {
        const pickupStation = row.pickupStation ? String(row.pickupStation).trim().toUpperCase() : null;
        const returnStation = row.returnStation ? String(row.returnStation).trim().toUpperCase() : pickupStation;
        const pickupDateIso = normalizeIsoDate(row.pickupDate);
        const returnDateIso = normalizeIsoDate(row.returnDate);
        const createdAtIsoBrt = toBrtDateString(new Date(row.createdAt));

        const tipoPagamento = classifyPayment(row.status, row.paymentMethod, !!row.cieloPaymentId);
        const opStatus = String(row.operationalStatus || 'R').trim().toUpperCase();
        const checkedOut = opStatus === 'CO';

        const cid = String(row.contractID || '').trim();
        const tarifa = cid === '56935495' ? 'ETO_ZERO' : cid === '56935466' || row.tariffType === 'ETO' ? 'ETO' : cid ? 'POA' : null;
        const isPoa = tarifa === 'POA' || tipoPagamento === 'BALCAO';
        const isZeroExcess = tarifa === 'ETO_ZERO';

        const lightBreakdown = row.quoteRaw ? ({ quoteRaw: row.quoteRaw } as Partial<XrsQuoteBreakdown>) : null;
        const metrics = computeDisplayMetricsFromDb({
          netAmount: row.netAmount,
          netCurrency: row.netCurrency,
          markupAmount: row.markupAmount,
          exchangeRate: row.exchangeRate,
          totalAmount: row.totalAmount,
          totalAmountBrl: row.totalAmountBrl,
          xrsQuoteBreakdown: lightBreakdown,
        });

        const cieloPaidBrl = row.amountInCents ? round2(row.amountInCents / 100) : 0;
        const totalXrsBrl = metrics.totalBrl ?? numOrNull(row.splitNetTotalBrl) ?? numOrNull(row.carTotalRateBrl);
        const onlineDueBrl = numOrNull(row.onlineDueBrl) ?? numOrNull(row.splitOnlineNetBrl);
        const counterDueBrl = numOrNull(row.counterDueBrl) ?? numOrNull(row.splitCounterNetBrl);

        const chargeLinesArr = Array.isArray(row.chargeLines) ? row.chargeLines : [];
        const noMarkupItemsBrl = computeNoMarkupItemsBrlFromChargeLines(chargeLinesArr, isZeroExcess);
        const adminMarkupPercent = isPoa ? 0 : numOrNull(row.adminMarkupPercent);
        const couponCode = row.couponCode ? String(row.couponCode).toUpperCase() : null;
        const couponFromUsage = row.resNumber ? couponByRes.get(String(row.resNumber).trim()) : undefined;
        const couponDiscountBrl = round2(Math.max(0, couponFromUsage ?? (numOrNull(row.couponDiscountBrl) || 0)));

        const audit = computeRealMarkupAudit({
          isPoa,
          tipoPagamento,
          status: row.status,
          commissionRate: rate,
          totalXrsBrl,
          onlineDueBrl,
          counterDueBrl,
          cieloPaidBrl,
          noMarkupItemsBrl,
          adminMarkupPercent,
          couponDiscountBrl,
        });

        const poaCom = computeEuropcarPoaCommissionFromChargeLines({
          isPoa,
          status: row.status,
          operationalStatus: opStatus,
          chargeLines: chargeLinesArr,
          exchangeRate: metrics.exchangeRate ?? numOrNull(row.carExchangeRate),
          currency: metrics.netCurrency ?? (row.carCurrency ? String(row.carCurrency).trim().toUpperCase() : null),
        });

        return {
          resNumber: row.resNumber,
          merchantOrderId: row.merchantOrderId,
          status: row.status,
          operationalStatus: opStatus,
          checkedOut,
          createdAtIsoBrt,
          pickupDate: pickupDateIso,
          returnDate: returnDateIso,
          pickupStation,
          returnStation,
          tarifa,
          isPoa,
          carCategory: row.carCategory,
          customerName: `${row.nome || ''} ${row.sobrenome || ''}`.trim() || '—',
          customerEmail: row.email || '',
          tipoPagamento,
          cieloPaidBrl,
          onlineDueBrl: onlineDueBrl !== null ? round2(onlineDueBrl) : null,
          counterDueBrl: counterDueBrl !== null ? round2(counterDueBrl) : null,
          couponCode,
          couponDiscountBrl,
          basicRentalBrl: poaCom.basicRentalBrl,
          europcarPoaEligible: poaCom.eligibleForCommission,
          europcarPoaComissaoBrl: poaCom.europcarPoaCommissionBrl,
          ...audit,
        };
      });

      const filtered = mapped.filter((r) => {
        if (startDate || endDate) {
          const targetDate = dateField === 'pickupDate' ? r.pickupDate : r.createdAtIsoBrt;
          if (!targetDate) return false;
          if (startDate && targetDate < startDate) return false;
          if (endDate && targetDate > endDate) return false;
        }
        if (stationFilter !== 'ALL' && r.pickupStation !== stationFilter) return false;
        if (paymentFilter === 'ONLINE' && r.tipoPagamento !== 'CREDIT_CARD' && r.tipoPagamento !== 'PIX') return false;
        if (paymentFilter !== 'ALL' && paymentFilter !== 'ONLINE' && r.tipoPagamento !== paymentFilter) return false;
        if (checkoutFilter === 'CHECKED_OUT' && !r.checkedOut) return false;
        if (checkoutFilter === 'NOT_CHECKED_OUT' && r.checkedOut) return false;
        if (statusFilter === 'NOT_CANCELLED' && r.status === 'CANCELLED') return false;
        else if (statusFilter === 'CANCELLED' && r.status !== 'CANCELLED') return false;
        else if (statusFilter !== 'ALL' && statusFilter !== 'NOT_CANCELLED' && statusFilter !== 'CANCELLED') {
          if (OP_CODES.has(statusFilter) && r.operationalStatus !== statusFilter) return false;
        }
        if (auditFilter === 'ETO' && r.isPoa) return false;
        if (auditFilter === 'POA' && !r.isPoa) return false;
        if (auditFilter === 'MATCH' && r.auditStatus !== 'MATCH') return false;
        if (auditFilter === 'DIVERGENT' && r.auditStatus !== 'DIVERGENT') return false;
        if (searchQ) {
          const hay = `${r.resNumber || ''} ${r.merchantOrderId} ${r.customerName} ${r.customerEmail} ${r.pickupStation || ''}`.toLowerCase();
          if (!hay.includes(searchQ)) return false;
        }
        return true;
      });

      let totalOriginalXrsBrl = 0;
      let totalMarkupBaseBrl = 0;
      let totalClientBrl = 0;
      let totalCieloPaidBrl = 0;
      let totalCounterXrsBrl = 0;
      let totalMarkupRealBrl = 0;
      let totalComissaoBrl = 0;
      let checkedOutCount = 0;
      let etoCount = 0;
      let poaCount = 0;
      let matchCount = 0;
      let divergentCount = 0;
      let poaWithBasicRentalCount = 0;
      let totalPoaBasicRentalBrl = 0;
      let totalEuropcarPoaComissaoBrl = 0;
      let totalEuropcarPoaComissaoCoBrl = 0;

      for (const r of filtered) {
        if (r.checkedOut) checkedOutCount += 1;
        if (r.isPoa) {
          poaCount += 1;
          if (r.basicRentalBrl !== null) poaWithBasicRentalCount += 1;
          if (r.europcarPoaEligible && r.basicRentalBrl !== null) {
            totalPoaBasicRentalBrl += r.basicRentalBrl;
          }
          totalEuropcarPoaComissaoBrl += r.europcarPoaComissaoBrl || 0;
          if (r.checkedOut) {
            totalEuropcarPoaComissaoCoBrl += r.europcarPoaComissaoBrl || 0;
          }
        } else {
          etoCount += 1;
        }
        if (r.auditStatus === 'MATCH') matchCount += 1;
        if (r.auditStatus === 'DIVERGENT') divergentCount += 1;
        totalOriginalXrsBrl += r.originalXrsBrl || 0;
        totalMarkupBaseBrl += r.markupBaseBrl || 0;
        totalClientBrl += r.clientTotalBrl || 0;
        totalCieloPaidBrl += r.cieloPaidBrl || 0;
        totalCounterXrsBrl += r.counterDueBrl || 0;
        totalMarkupRealBrl += r.markupRealBrl || 0;
        totalComissaoBrl += r.comissaoBrl || 0;
      }

      const weightedMarkupPercent = totalMarkupBaseBrl > 0 ? round2((totalMarkupRealBrl / totalMarkupBaseBrl) * 100) : null;

      return {
        taxaComissaoPercent: rate,
        totaisFiltrados: {
          totalReservas: filtered.length,
          etoCount,
          poaCount,
          poaWithBasicRentalCount,
          checkedOutCount,
          matchCount,
          divergentCount,
          totalOriginalXrsBrl: round2(totalOriginalXrsBrl),
          totalMarkupBaseBrl: round2(totalMarkupBaseBrl),
          totalClientBrl: round2(totalClientBrl),
          totalCieloPaidBrl: round2(totalCieloPaidBrl),
          totalCounterXrsBrl: round2(totalCounterXrsBrl),
          totalMarkupRealBrl: round2(totalMarkupRealBrl),
          weightedMarkupPercent,
          totalComissaoBrl: round2(totalComissaoBrl),
          totalPoaBasicRentalBrl: round2(totalPoaBasicRentalBrl),
          totalEuropcarPoaComissaoBrl: round2(totalEuropcarPoaComissaoBrl),
          totalEuropcarPoaComissaoCoBrl: round2(totalEuropcarPoaComissaoCoBrl),
        },
        reservas: filtered.slice(0, limit),
      };
    }

    case 'consultar_movimentacoes': {
      await ensureReservationEventTable();
      const startDate = String(args.dataInicio || '').trim();
      const endDate = String(args.dataFim || '').trim();
      const tipoEvento = String(args.tipoEvento || 'ALL').trim().toUpperCase();
      const somenteReativacao = Boolean(args.somenteReativacao);
      const pagamento = String(args.pagamento || 'ALL').trim().toUpperCase();
      const tarifa = String(args.tarifa || 'ALL').trim().toUpperCase();
      const estacao = String(args.estacao || 'ALL').trim().toUpperCase();
      const busca = String(args.busca || '').trim();
      const limit = Math.min(100, Math.max(1, Number(args.limit) || 30));

      const where: Prisma.ReservationEventWhereInput = {};
      if (/^\d{4}-\d{2}-\d{2}$/.test(startDate) || /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
        where.eventAt = {};
        if (/^\d{4}-\d{2}-\d{2}$/.test(startDate)) where.eventAt.gte = new Date(`${startDate}T00:00:00.000-03:00`);
        if (/^\d{4}-\d{2}-\d{2}$/.test(endDate)) where.eventAt.lte = new Date(`${endDate}T23:59:59.999-03:00`);
      }
      if (somenteReativacao) {
        where.eventType = { in: REACTIVATION_TYPES };
      } else if (tipoEvento && tipoEvento !== 'ALL') {
        where.eventType = tipoEvento;
      }
      if (pagamento && pagamento !== 'ALL') {
        where.paymentMethod = pagamento === 'CARD_PIX' ? { in: ['CREDIT_CARD', 'PIX'] } : pagamento;
      }
      if (tarifa && tarifa !== 'ALL') {
        where.tariffType = tarifa === 'ETO_ALL' ? { in: ['ETO', 'ETO_ZERO'] } : tarifa;
      }
      if (estacao && estacao !== 'ALL') {
        where.pickupStation = estacao;
      }
      if (busca) {
        where.OR = [
          { resNumber: { contains: busca, mode: 'insensitive' } },
          { merchantOrderId: { contains: busca, mode: 'insensitive' } },
          { customerName: { contains: busca, mode: 'insensitive' } },
          { customerEmail: { contains: busca, mode: 'insensitive' } },
          { customerPhone: { contains: busca, mode: 'insensitive' } },
          { pickupStation: { contains: busca, mode: 'insensitive' } },
          { couponCode: { contains: busca, mode: 'insensitive' } },
          { reason: { contains: busca, mode: 'insensitive' } },
        ];
      }

      const [config, totalItems, rows, grouped, totalReservations, pendingRow] = await Promise.all([
        loadRecoveryConfig(),
        prisma.reservationEvent.count({ where }),
        prisma.reservationEvent.findMany({
          where,
          orderBy: [{ eventAt: 'desc' }, { createdAt: 'desc' }],
          take: limit,
        }),
        prisma.reservationEvent.groupBy({
          by: ['eventType'],
          where,
          _count: { _all: true },
          _sum: { clientTotalBrl: true, markupRealBrl: true, commissionBrl: true },
        }),
        prisma.localReservation.count(),
        prisma.$queryRaw<{ pending: number }[]>`
          SELECT COUNT(*)::int AS pending
          FROM "LocalReservation" r
          WHERE NOT EXISTS (
            SELECT 1 FROM "ReservationEvent" e
            WHERE e."event_key" = 'backfill:init:' || r."id"
          )
        `.catch(() => [{ pending: 0 }]),
      ]);

      const porTipo: Record<string, { qtd: number; totalClienteBrl: number; markupRealBrl: number }> = {};
      for (const g of grouped) {
        porTipo[g.eventType] = {
          qtd: g._count._all || 0,
          totalClienteBrl: round2(Number(g._sum.clientTotalBrl || 0)),
          markupRealBrl: round2(Number(g._sum.markupRealBrl || 0)),
        };
      }

      return {
        totalFiltrado: totalItems,
        exibindo: rows.length,
        coberturaHistorico: {
          totalReservas: totalReservations,
          pendentesBackfill: Number(pendingRow?.[0]?.pending ?? 0),
        },
        resumoPorTipo: porTipo,
        eventos: rows.map((ev) => {
          const evType = ev.eventType as ReservationEventType;
          const tpl = config.templates[evType] || config.templates.STATUS_ATUALIZADO;
          const mensagemRecuperacaoPronta = renderRecoveryMessage(tpl.message, ev, tpl.label);
          return {
            id: ev.id,
            tipoEvento: ev.eventType,
            dataHoraBrt: toBrtDateTimeString(new Date(ev.eventAt)),
            origem: ev.source,
            motivo: ev.reason,
            resNumber: ev.resNumber,
            merchantOrderId: ev.merchantOrderId,
            transicaoStatus: `${ev.previousStatus || '—'} -> ${ev.newStatus || '—'}`,
            transicaoOp: `${ev.previousOpStatus || '—'} -> ${ev.newOpStatus || '—'}`,
            cliente: {
              nome: ev.customerName,
              email: ev.customerEmail,
              telefone: ev.customerPhone,
              documento: ev.customerDocument,
              whatsappUrl: buildWhatsAppRecoveryUrl(ev.customerPhone, mensagemRecuperacaoPronta),
            },
            locacao: {
              estacaoRetirada: ev.pickupStation,
              estacaoDevolucao: ev.returnStation,
              dataRetirada: ev.pickupDate,
              dataDevolucao: ev.returnDate,
              categoria: ev.carCategory,
              tarifa: ev.tariffType,
              pagamento: ev.paymentMethod,
            },
            financeiro: {
              originalXrsBrl: numOrNull(ev.originalXrsBrl),
              markupRealBrl: numOrNull(ev.markupRealBrl),
              markupRealPercent: numOrNull(ev.markupRealPercent),
              totalClienteBrl: numOrNull(ev.clientTotalBrl),
              cupom: ev.couponCode,
              comissaoBrl: numOrNull(ev.commissionBrl),
            },
            mensagemRecuperacaoPronta,
          };
        }),
      };
    }

    case 'executar_backfill_movimentacoes': {
      await ensureReservationEventTable();
      const batchSize = Math.min(200, Math.max(10, Number(args.batchSize) || 100));
      const startedAt = Date.now();
      let processed = 0;
      let eventsCreated = 0;

      const rateCfg = await prisma.contentBlock.findUnique({ where: { key: 'COMMISSION_RATE' } });
      const commissionRate = rateCfg?.value_ptBR ? parseFloat(rateCfg.value_ptBR) || 7.5 : 7.5;

      while (Date.now() - startedAt < 12_000) {
        const idRows = await prisma.$queryRaw<{ id: string }[]>`
          SELECT r."id"
          FROM "LocalReservation" r
          WHERE NOT EXISTS (
            SELECT 1 FROM "ReservationEvent" e
            WHERE e."event_key" = 'backfill:init:' || r."id"
          )
          ORDER BY r."createdAt" ASC, r."id" ASC
          LIMIT ${batchSize}
        `;
        if (!idRows || idRows.length === 0) break;

        const reservations = await prisma.localReservation.findMany({
          where: { id: { in: idRows.map((x) => x.id) } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        });

        const resNumbers = reservations.map((r) => r.resNumber).filter((x): x is string => Boolean(x));
        const couponUsages = resNumbers.length
          ? await prisma.couponUsage
              .findMany({
                where: { resNumber: { in: resNumbers }, status: { notIn: ['CANCELLED', 'REFUNDED'] } },
                select: { resNumber: true, discountAmount: true },
              })
              .catch(() => [])
          : [];
        const couponByRes = new Map<string, number>();
        for (const u of couponUsages) {
          if (u.resNumber) couponByRes.set(String(u.resNumber).trim(), Number(u.discountAmount || 0));
        }

        const batchEvents: ReservationEventInsertData[] = [];
        for (const res of reservations) {
          const couponOverride = res.resNumber ? couponByRes.get(String(res.resNumber).trim()) : undefined;
          const initType: ReservationEventType = res.status === 'PENDING_PIX' ? 'PIX_GERADO' : 'EMITIDA';
          batchEvents.push(
            buildReservationEventRecord({
              reservation: res,
              eventType: initType,
              source: 'BACKFILL',
              eventKey: `backfill:init:${res.id}`,
              eventAt: res.createdAt,
              newStatus: res.status,
              newOpStatus: res.operationalStatus,
              commissionRate,
              couponDiscountOverrideBrl: couponOverride,
              reason: initType === 'PIX_GERADO' ? 'Carga histórica (PIX pendente)' : 'Carga histórica (emissão)',
            })
          );

          const op = String(res.operationalStatus || '').trim().toUpperCase();
          const st = String(res.status || '').trim().toUpperCase();
          let terminalType: ReservationEventType | null = null;
          let terminalReason = '';
          if (st === 'CANCELLED' || op === 'CC' || op === 'CP') {
            terminalType = 'CANCELADA';
            terminalReason = 'Carga histórica (cancelada)';
          } else if (op === 'CO') {
            terminalType = 'CHECKOUT';
            terminalReason = 'Carga histórica (check-out realizado)';
          } else if (op === 'NS') {
            terminalType = 'NO_SHOW';
            terminalReason = 'Carga histórica (no-show)';
          } else if (st === 'ON_REQUEST_REJECTED') {
            terminalType = 'ON_REQUEST_RECUSADA';
            terminalReason = 'Carga histórica (On-Request recusada)';
          }

          if (terminalType) {
            batchEvents.push(
              buildReservationEventRecord({
                reservation: res,
                eventType: terminalType,
                source: 'BACKFILL',
                eventKey: `backfill:final:${res.id}:${terminalType}`,
                eventAt: res.updatedAt || res.createdAt,
                previousStatus: initType === 'PIX_GERADO' ? 'PENDING_PIX' : 'CONFIRMED',
                newStatus: res.status,
                newOpStatus: res.operationalStatus,
                commissionRate,
                couponDiscountOverrideBrl: couponOverride,
                reason: terminalReason,
              })
            );
          }
        }

        if (batchEvents.length > 0) {
          const created = await prisma.reservationEvent.createMany({ data: batchEvents as any, skipDuplicates: true });
          eventsCreated += created.count || 0;
        }
        processed += reservations.length;
      }

      const [totalEvents, pendingRow] = await Promise.all([
        prisma.reservationEvent.count(),
        prisma.$queryRaw<{ pending: number }[]>`
          SELECT COUNT(*)::int AS pending
          FROM "LocalReservation" r
          WHERE NOT EXISTS (
            SELECT 1 FROM "ReservationEvent" e
            WHERE e."event_key" = 'backfill:init:' || r."id"
          )
        `,
      ]);
      const restantes = Number(pendingRow?.[0]?.pending ?? 0);

      return {
        sucesso: true,
        executadoPor: `${ctx.actorEmail} (token MCP "${ctx.tokenName}")`,
        processadas: processed,
        eventosCriados: eventsCreated,
        restantes,
        concluido: restantes === 0,
        totalEventosNaBase: totalEvents,
      };
    }

    case 'consultar_config_recuperacao': {
      const cfg = await loadRecoveryConfig(true);
      return {
        webhook: {
          url: cfg.webhookUrl || null,
          ativo: cfg.webhookEnabled,
          disparoAutomaticoAoVivo: cfg.autoDispatchOnLiveEvents,
          temSegredo: Boolean(cfg.webhookSecret),
        },
        statusTemplates: ALL_RESERVATION_EVENT_TYPES.map((st) => ({
          status: st,
          label: cfg.templates[st]?.label || st,
          disparoAutomaticoAtivo: Boolean(cfg.templates[st]?.enabled),
          mensagem: cfg.templates[st]?.message || '',
        })),
        variaveisDisponiveis: RECOVERY_TEMPLATE_VARIABLES,
      };
    }

    case 'configurar_mensagem_recuperacao': {
      const st = String(args.status || '').trim().toUpperCase() as ReservationEventType;
      if (!ALL_RESERVATION_EVENT_TYPES.includes(st)) {
        throw new Error(`Status inválido. Use um de: ${ALL_RESERVATION_EVENT_TYPES.join(', ')}`);
      }
      const hasMsg = typeof args.mensagem === 'string';
      const hasAtivo = typeof args.ativo === 'boolean';
      const restaurar = args.restaurarPadrao === true;
      if (!hasMsg && !hasAtivo && !restaurar) {
        throw new Error('Informe "mensagem", "ativo" ou "restaurarPadrao=true".');
      }

      const current = await loadRecoveryConfig(true);
      const antes = { ...current.templates[st] };
      const defaults = getDefaultRecoveryConfig();

      const nextTpl = restaurar
        ? { ...defaults.templates[st] }
        : {
            ...current.templates[st],
            ...(hasMsg ? { message: String(args.mensagem) } : {}),
            ...(hasAtivo ? { enabled: Boolean(args.ativo) } : {}),
          };

      const saved = await saveRecoveryConfig({
        ...current,
        templates: {
          ...current.templates,
          [st]: nextTpl,
        },
      });

      return {
        sucesso: true,
        status: st,
        alteradoPor: `${ctx.actorEmail} (token MCP "${ctx.tokenName}")`,
        antes: { ativo: antes.enabled, mensagem: antes.message },
        depois: { ativo: saved.templates[st].enabled, mensagem: saved.templates[st].message },
      };
    }

    case 'configurar_webhook_n8n': {
      const current = await loadRecoveryConfig(true);
      const nextUrl = args.webhookUrl !== undefined ? String(args.webhookUrl).trim() : current.webhookUrl;
      const nextEnabled = args.webhookEnabled !== undefined ? Boolean(args.webhookEnabled) : current.webhookEnabled;
      const nextAuto =
        args.autoDispatchOnLiveEvents !== undefined
          ? Boolean(args.autoDispatchOnLiveEvents)
          : current.autoDispatchOnLiveEvents;
      const nextSecret = args.limparSegredo === true
        ? ''
        : args.webhookSecret !== undefined
          ? String(args.webhookSecret).trim()
          : current.webhookSecret;

      if (nextUrl && !isValidWebhookUrl(nextUrl)) {
        throw new Error('webhookUrl inválida. Use uma URL iniciando com http:// ou https://');
      }
      if (nextEnabled && !nextUrl) {
        throw new Error('Informe uma webhookUrl válida antes de ativar o webhook.');
      }

      const saved = await saveRecoveryConfig({
        ...current,
        webhookUrl: nextUrl,
        webhookEnabled: nextEnabled,
        autoDispatchOnLiveEvents: nextAuto,
        webhookSecret: nextSecret,
      });

      return {
        sucesso: true,
        alteradoPor: `${ctx.actorEmail} (token MCP "${ctx.tokenName}")`,
        webhook: {
          url: saved.webhookUrl || null,
          ativo: saved.webhookEnabled,
          disparoAutomaticoAoVivo: saved.autoDispatchOnLiveEvents,
          temSegredo: Boolean(saved.webhookSecret),
        },
      };
    }

    case 'disparar_webhook_n8n': {
      await ensureReservationEventTable();
      const cfg = await loadRecoveryConfig(true);
      if (!isValidWebhookUrl(cfg.webhookUrl)) {
        throw new Error('Webhook n8n não configurado. Execute configurar_webhook_n8n primeiro.');
      }
      const modo = String(args.modo || 'SINGLE').trim().toUpperCase();

      if (modo === 'TEST') {
        const tipoEvento = String(args.tipoEvento || 'CANCELADA').trim().toUpperCase();
        const latest = await prisma.reservationEvent
          .findFirst({ where: { eventType: tipoEvento === 'ALL' ? 'CANCELADA' : tipoEvento }, orderBy: [{ eventAt: 'desc' }] })
          .catch(() => null);
        const target = latest || buildSampleTestEvent(tipoEvento === 'ALL' ? 'CANCELADA' : tipoEvento);
        const res = await dispatchRecoveryWebhook({ event: target, config: cfg, trigger: 'TEST' });
        return {
          sucesso: res.ok,
          modo: 'TEST',
          usouReservaReal: Boolean(latest),
          httpStatus: res.status,
          statusText: res.statusText,
          resposta: res.responseSnippet,
          payload: res.payload,
        };
      }

      if (modo === 'SINGLE') {
        const eventId = String(args.eventId || '').trim();
        const resNumber = String(args.resNumber || '').trim();
        if (!eventId && !resNumber) {
          throw new Error('Para modo SINGLE informe "eventId" ou "resNumber".');
        }
        const ev = eventId
          ? await prisma.reservationEvent.findUnique({ where: { id: eventId } })
          : await prisma.reservationEvent.findFirst({
              where: { resNumber },
              orderBy: [{ eventAt: 'desc' }, { createdAt: 'desc' }],
            });
        if (!ev) {
          return { sucesso: false, mensagem: 'Nenhum evento encontrado na Base de Movimentações para os parâmetros informados.' };
        }
        const res = await dispatchRecoveryWebhook({ event: ev, config: cfg, trigger: 'MANUAL' });
        return {
          sucesso: res.ok,
          modo: 'SINGLE',
          eventId: ev.id,
          resNumber: ev.resNumber,
          tipoEvento: ev.eventType,
          httpStatus: res.status,
          statusText: res.statusText,
          resposta: res.responseSnippet,
        };
      }

      if (modo === 'BULK') {
        let events = [];
        if (Array.isArray(args.eventIds) && args.eventIds.length > 0) {
          const ids: string[] = Array.from(
            new Set<string>(args.eventIds.map((x: any) => String(x || '').trim()).filter(Boolean))
          ).slice(0, 25);
          events = await prisma.reservationEvent.findMany({ where: { id: { in: ids } } });
        } else {
          const limit = Math.min(25, Math.max(1, Number(args.limit) || 10));
          const where: Prisma.ReservationEventWhereInput = {};
          const tipoEvento = String(args.tipoEvento || 'ALL').trim().toUpperCase();
          const dataInicio = String(args.dataInicio || '').trim();
          const dataFim = String(args.dataFim || '').trim();

          if (args.somenteReativacao === true) {
            where.eventType = { in: REACTIVATION_TYPES };
          } else if (tipoEvento && tipoEvento !== 'ALL') {
            where.eventType = tipoEvento;
          }
          if (/^\d{4}-\d{2}-\d{2}$/.test(dataInicio) || /^\d{4}-\d{2}-\d{2}$/.test(dataFim)) {
            where.eventAt = {};
            if (/^\d{4}-\d{2}-\d{2}$/.test(dataInicio)) where.eventAt.gte = new Date(`${dataInicio}T00:00:00.000-03:00`);
            if (/^\d{4}-\d{2}-\d{2}$/.test(dataFim)) where.eventAt.lte = new Date(`${dataFim}T23:59:59.999-03:00`);
          }
          events = await prisma.reservationEvent.findMany({
            where,
            orderBy: [{ eventAt: 'desc' }],
            take: limit,
          });
        }

        if (events.length === 0) {
          return { sucesso: false, modo: 'BULK', total: 0, enviados: 0, falhas: 0, mensagem: 'Nenhum evento encontrado para disparar.' };
        }

        let enviados = 0;
        let falhas = 0;
        const erros: { eventId: string; resNumber: string | null; erro: string }[] = [];
        for (let i = 0; i < events.length; i += 5) {
          const chunk = events.slice(i, i + 5);
          const results = await Promise.all(
            chunk.map(async (ev) => ({
              ev,
              res: await dispatchRecoveryWebhook({ event: ev, config: cfg, trigger: 'BULK' }),
            }))
          );
          for (const { ev, res } of results) {
            if (res.ok) enviados += 1;
            else {
              falhas += 1;
              erros.push({ eventId: ev.id, resNumber: ev.resNumber, erro: `${res.status ?? ''} ${res.statusText}`.trim() });
            }
          }
        }

        return {
          sucesso: falhas === 0,
          modo: 'BULK',
          disparadoPor: `${ctx.actorEmail} (token MCP "${ctx.tokenName}")`,
          total: events.length,
          enviados,
          falhas,
          erros,
        };
      }

      throw new Error('modo inválido. Use TEST, SINGLE ou BULK.');
    }

    case 'listar_promocoes_cid': {
      await ensurePromotionRulesColumn();
      const apenasAtivas = Boolean(args.apenasAtivas);
      const promos = await prisma.promotion.findMany({
        where: apenasAtivas ? { isActive: true, status: 'ACTIVE' } : undefined,
        orderBy: { createdAt: 'desc' },
      });
      return {
        total: promos.length,
        promocoes: promos.map((p) => ({
          id: p.id,
          titulo: p.title,
          subtitulo: p.subtitle,
          contractID: p.contractID,
          descontoMaximoPercent: p.discountValue,
          ativa: p.isActive,
          status: p.status,
          vigenciaInicio: p.startDate ? p.startDate.toISOString().slice(0, 10) : null,
          vigenciaFim: p.endDate ? p.endDate.toISOString().slice(0, 10) : null,
          regras: normalizePromotionRules(p.rulesJson, { discountValue: p.discountValue, title: p.title }),
        })),
      };
    }

    case 'gerenciar_promocao_cid': {
      await ensurePromotionRulesColumn();
      const id = args.id ? String(args.id).trim() : '';
      const acao = String(args.acao || (id ? 'ATUALIZAR' : 'CRIAR')).trim().toUpperCase();

      if (args.contractID !== undefined) {
        const cleanCid = String(args.contractID || '').trim();
        if (cleanCid && isForbiddenEtoCid(cleanCid)) {
          throw new Error(`CID ${cleanCid} é exclusivo da tarifa ETO. Promoções aceitam apenas CIDs POA (Pagar no Balcão).`);
        }
      }

      if (acao === 'ATIVAR' || acao === 'DESATIVAR') {
        if (!id) throw new Error('Informe o "id" da promoção para ativar ou desativar.');
        const updated = await prisma.promotion.update({
          where: { id },
          data: { isActive: acao === 'ATIVAR', status: acao === 'ATIVAR' ? 'ACTIVE' : 'ARCHIVED' },
        });
        return {
          sucesso: true,
          acao,
          alteradoPor: `${ctx.actorEmail} (token MCP "${ctx.tokenName}")`,
          promocao: { id: updated.id, titulo: updated.title, contractID: updated.contractID, ativa: updated.isActive, status: updated.status },
        };
      }

      if (acao === 'CRIAR') {
        const titulo = String(args.titulo || '').trim();
        if (!titulo) throw new Error('Informe "titulo" para criar a promoção.');
        const cleanCid = args.contractID ? String(args.contractID).trim() : null;
        const discountVal =
          args.descontoMaximoPercent !== undefined && args.descontoMaximoPercent !== null
            ? Number(args.descontoMaximoPercent)
            : null;
        const rules = normalizePromotionRules(
          {
            bannerEnabled: args.bannerAtivo !== undefined ? Boolean(args.bannerAtivo) : true,
            bannerText: args.textoBanner,
            ctaLabel: args.textoBotao,
            countries: args.paises,
            stations: args.estacoes,
            minDays: args.minDiarias,
            maxDays: args.maxDiarias,
            pickupStartDate: args.retiradaInicio,
            pickupEndDate: args.retiradaFim,
            termsText: args.termos,
          },
          { discountValue: discountVal, title: titulo }
        );
        const created = await prisma.promotion.create({
          data: {
            title: titulo,
            subtitle: args.subtitulo ? String(args.subtitulo) : null,
            description: args.descricao ? String(args.descricao) : null,
            contractID: cleanCid,
            discountValue: discountVal,
            rulesJson: rules as any,
            startDate: args.dataInicio ? new Date(String(args.dataInicio)) : null,
            endDate: args.dataFim ? new Date(String(args.dataFim)) : null,
            isActive: true,
            status: 'ACTIVE',
          },
        });
        return {
          sucesso: true,
          acao: 'CRIAR',
          alteradoPor: `${ctx.actorEmail} (token MCP "${ctx.tokenName}")`,
          promocao: { ...created, regras: rules },
        };
      }

      if (acao === 'ATUALIZAR') {
        if (!id) throw new Error('Informe o "id" da promoção para atualizar.');
        const existing = await prisma.promotion.findUnique({ where: { id } });
        if (!existing) throw new Error(`Promoção "${id}" não encontrada.`);

        const nextTitle = args.titulo !== undefined ? String(args.titulo).trim() : existing.title;
        const nextDiscount =
          args.descontoMaximoPercent !== undefined ? Number(args.descontoMaximoPercent) : existing.discountValue;
        const prevRules = normalizePromotionRules(existing.rulesJson, {
          discountValue: existing.discountValue,
          title: existing.title,
        });
        const rules = normalizePromotionRules(
          {
            ...prevRules,
            ...(args.bannerAtivo !== undefined ? { bannerEnabled: Boolean(args.bannerAtivo) } : {}),
            ...(args.textoBanner !== undefined ? { bannerText: String(args.textoBanner) } : {}),
            ...(args.textoBotao !== undefined ? { ctaLabel: String(args.textoBotao) } : {}),
            ...(args.paises !== undefined ? { countries: args.paises } : {}),
            ...(args.estacoes !== undefined ? { stations: args.estacoes } : {}),
            ...(args.minDiarias !== undefined ? { minDays: args.minDiarias } : {}),
            ...(args.maxDiarias !== undefined ? { maxDays: args.maxDiarias } : {}),
            ...(args.retiradaInicio !== undefined ? { pickupStartDate: args.retiradaInicio } : {}),
            ...(args.retiradaFim !== undefined ? { pickupEndDate: args.retiradaFim } : {}),
            ...(args.termos !== undefined ? { termsText: args.termos } : {}),
          },
          { discountValue: nextDiscount, title: nextTitle }
        );

        const updated = await prisma.promotion.update({
          where: { id },
          data: {
            title: nextTitle,
            ...(args.subtitulo !== undefined ? { subtitle: args.subtitulo ? String(args.subtitulo) : null } : {}),
            ...(args.descricao !== undefined ? { description: args.descricao ? String(args.descricao) : null } : {}),
            ...(args.contractID !== undefined ? { contractID: args.contractID ? String(args.contractID).trim() : null } : {}),
            discountValue: nextDiscount,
            rulesJson: rules as any,
            ...(args.dataInicio !== undefined ? { startDate: args.dataInicio ? new Date(String(args.dataInicio)) : null } : {}),
            ...(args.dataFim !== undefined ? { endDate: args.dataFim ? new Date(String(args.dataFim)) : null } : {}),
          },
        });

        return {
          sucesso: true,
          acao: 'ATUALIZAR',
          alteradoPor: `${ctx.actorEmail} (token MCP "${ctx.tokenName}")`,
          promocao: { ...updated, regras: rules },
        };
      }

      throw new Error('acao inválida. Use CRIAR, ATUALIZAR, ATIVAR ou DESATIVAR.');
    }

    default:
      throw new Error(`Ferramenta não implementada neste módulo: "${name}"`);
  }
}
