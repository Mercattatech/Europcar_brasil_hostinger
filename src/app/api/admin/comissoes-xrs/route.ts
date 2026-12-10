import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkAdmin } from '@/lib/checkAdmin';
import { ensureXrsNetColumns } from '@/lib/commissions/ensureXrsNetColumns';
import { computeDisplayMetricsFromDb, round2, type XrsQuoteBreakdown } from '@/lib/commissions/xrsNetExtractor';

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

function classifyPayment(status: string, parsed: any): 'PIX' | 'PIX_PENDING' | 'CREDIT_CARD' | 'BALCAO' {
  const pm = parsed?.paymentMethod || (parsed?.cieloPaymentId && status === 'PENDING_PIX' ? 'PIX' : null);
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
  // Converte Date para YYYY-MM-DD no fuso UTC-3 (Brasília)
  const brt = new Date(d.getTime() - 3 * 60 * 60 * 1000);
  return brt.toISOString().slice(0, 10);
}

const OP_CODES = new Set(['R', 'S', 'CF', 'CC', 'CP', 'CO', 'TD', 'NS']);

export async function GET(request: Request) {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await ensureXrsNetColumns();

    const { searchParams } = new URL(request.url);
    const startDate = (searchParams.get('startDate') || '').trim();
    const endDate = (searchParams.get('endDate') || '').trim();
    const dateField = searchParams.get('dateField') === 'pickupDate' ? 'pickupDate' : 'createdAt';
    const stationFilter = (searchParams.get('station') || 'ALL').trim().toUpperCase();
    const paymentFilter = (searchParams.get('payment') || 'ALL').trim().toUpperCase();
    const checkoutFilter = (searchParams.get('checkout') || 'ALL').trim().toUpperCase();
    const statusFilter = (searchParams.get('status') || 'NOT_CANCELLED').trim().toUpperCase();
    const netStatusFilter = (searchParams.get('netStatus') || 'ALL').trim().toUpperCase();
    const searchQ = (searchParams.get('q') || '').trim().toLowerCase();

    const [rateCfg, allRows] = await Promise.all([
      prisma.contentBlock.findUnique({ where: { key: 'COMMISSION_RATE' } }),
      prisma.localReservation.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          resNumber: true,
          merchantOrderId: true,
          amountInCents: true,
          status: true,
          operationalStatus: true,
          createdAt: true,
          updatedAt: true,
          customerData: true,
          netAmount: true,
          netCurrency: true,
          markupAmount: true,
          exchangeRate: true,
          totalAmount: true,
          totalAmountBrl: true,
          xrsQuoteBreakdown: true,
        },
      }),
    ]);

    const rate = rateCfg?.value_ptBR ? parseFloat(rateCfg.value_ptBR) || 0 : 0;

    const stationsSet = new Set<string>();
    const mappedRows = allRows.map((row) => {
      const parsed = parseCustomerData(row.customerData);
      const booking = parsed?.booking || {};
      const pickupStation = booking?.pickupStation ? String(booking.pickupStation).trim().toUpperCase() : null;
      const returnStation = booking?.returnStation ? String(booking.returnStation).trim().toUpperCase() : pickupStation;
      if (pickupStation) stationsSet.add(pickupStation);

      const pickupDateIso = normalizeIsoDate(booking?.pickupDate);
      const returnDateIso = normalizeIsoDate(booking?.returnDate);
      const createdAtIsoBrt = toBrtDateString(row.createdAt);

      const tipoPagamento = classifyPayment(row.status, parsed);
      const opStatus = String(row.operationalStatus || 'R').trim().toUpperCase();
      const checkedOut = opStatus === 'CO';

      const cid = String(booking?.contractID || '').trim();
      const tarifa = cid === '56935495' ? 'ETO_ZERO' : cid === '56935466' || booking?.tariffType === 'ETO' ? 'ETO' : cid ? 'POA' : null;

      const metrics = computeDisplayMetricsFromDb({
        netAmount: row.netAmount,
        netCurrency: row.netCurrency,
        markupAmount: row.markupAmount,
        exchangeRate: row.exchangeRate,
        totalAmount: row.totalAmount,
        totalAmountBrl: row.totalAmountBrl,
        xrsQuoteBreakdown: row.xrsQuoteBreakdown,
      });

      const breakdown = (row.xrsQuoteBreakdown && typeof row.xrsQuoteBreakdown === 'object'
        ? row.xrsQuoteBreakdown
        : null) as XrsQuoteBreakdown | null;

      const cieloPaidBrl = row.amountInCents ? round2(row.amountInCents / 100) : 0;
      const geraComissao = (tipoPagamento === 'CREDIT_CARD' || tipoPagamento === 'PIX') && row.status !== 'CANCELLED';

      const baseComissaoBrl = metrics.hasNet && metrics.markupBrl !== null ? Math.max(0, round2(metrics.markupBrl)) : null;
      const comissaoBrl = geraComissao && baseComissaoBrl !== null ? round2(baseComissaoBrl * (rate / 100)) : 0;

      const customerName = `${parsed?.nome || ''} ${parsed?.sobrenome || ''}`.trim() || '—';
      const customerEmail = parsed?.email ? String(parsed.email) : '';
      const carCategory = booking?.car?.carCategoryCode || booking?.car?.carCategorySample || booking?.car?.name || null;
      const couponCode = parsed?.couponData?.code ? String(parsed.couponData.code).toUpperCase() : null;

      const optionalTotalBrl = breakdown?.optionalInsurances?.length
        ? round2(
            breakdown.optionalInsurances.reduce((acc, ins) => {
              const v = ins.rentalPriceBrlAI ?? ins.rentalPriceAI ?? 0;
              return acc + (Number.isFinite(v) ? v : 0);
            }, 0)
          )
        : 0;

      return {
        id: row.id,
        resNumber: row.resNumber,
        merchantOrderId: row.merchantOrderId,
        status: row.status,
        operationalStatus: opStatus,
        checkedOut,
        createdAt: row.createdAt,
        createdAtIsoBrt,
        pickupDate: pickupDateIso,
        returnDate: returnDateIso,
        pickupStation,
        returnStation,
        contractID: cid || null,
        tarifa,
        carCategory,
        couponCode,
        customerName,
        customerEmail,
        tipoPagamento,
        geraComissao,
        cieloPaidBrl,
        hasNet: metrics.hasNet,
        netLocal: metrics.netLocal,
        netCurrency: metrics.netCurrency,
        netBrl: metrics.netBrl,
        markupLocal: metrics.markupLocal,
        markupBrl: metrics.markupBrl,
        totalLocal: metrics.totalLocal,
        totalBrl: metrics.totalBrl,
        exchangeRate: metrics.exchangeRate,
        markupPercent: metrics.markupPercent,
        baseComissaoBrl,
        comissaoBrl,
        optionalTotalBrl,
        xrsSource: breakdown?.source ?? null,
        xrsBreakdown: breakdown,
      };
    });

    const filtered = mappedRows.filter((r) => {
      // Filtro de data (Data da reserva ou Data de retirada/checkout)
      const refDate = dateField === 'pickupDate' ? r.pickupDate : r.createdAtIsoBrt;
      if (startDate && (!refDate || refDate < startDate)) return false;
      if (endDate && (!refDate || refDate > endDate)) return false;

      // Filtro de estação
      if (stationFilter !== 'ALL' && (r.pickupStation || '') !== stationFilter) return false;

      // Filtro de pagamento: Todos | Cartão + PIX | Cartão | PIX | Balcão | PIX Pendente
      if (paymentFilter === 'ONLINE') {
        if (r.tipoPagamento !== 'CREDIT_CARD' && r.tipoPagamento !== 'PIX') return false;
      } else if (paymentFilter !== 'ALL') {
        if (r.tipoPagamento !== paymentFilter) return false;
      }

      // Filtro de check-out do carro (status operacional CO)
      if (checkoutFilter === 'CHECKED_OUT' && !r.checkedOut) return false;
      if (checkoutFilter === 'NOT_CHECKED_OUT' && r.checkedOut) return false;

      // Filtro de status (sistema ou operacional)
      if (statusFilter === 'NOT_CANCELLED') {
        if (r.status === 'CANCELLED' || r.operationalStatus === 'CC' || r.operationalStatus === 'CP') return false;
      } else if (statusFilter === 'CONFIRMED') {
        if (!['CONFIRMED', 'CONFIRMED_PREPAID', 'CONFIRMED_NON_PREPAID'].includes(r.status)) return false;
      } else if (statusFilter === 'ON_REQUEST') {
        if (r.status !== 'ON_REQUEST' && r.operationalStatus !== 'R') return false;
      } else if (statusFilter === 'CANCELLED') {
        if (r.status !== 'CANCELLED' && r.operationalStatus !== 'CC' && r.operationalStatus !== 'CP') return false;
      } else if (statusFilter === 'PENDING_PIX') {
        if (r.status !== 'PENDING_PIX') return false;
      } else if (OP_CODES.has(statusFilter)) {
        if (r.operationalStatus !== statusFilter) return false;
      }

      // Filtro de disponibilidade do NET
      if (netStatusFilter === 'AVAILABLE' && !r.hasNet) return false;
      if (netStatusFilter === 'UNAVAILABLE' && r.hasNet) return false;

      // Busca livre
      if (searchQ) {
        const hay = [r.resNumber || '', r.merchantOrderId || '', r.customerName || '', r.customerEmail || '', r.pickupStation || '']
          .join(' ')
          .toLowerCase();
        if (!hay.includes(searchQ)) return false;
      }

      return true;
    });

    // Totalizadores em BRL estritamente sobre o conjunto filtrado
    let totalNetBrl = 0;
    let totalMarkupBrl = 0;
    let totalAmountBrl = 0;
    let totalBaseComissaoBrl = 0;
    let totalComissaoBrl = 0;
    let totalOnlineXrsBrl = 0;
    let totalCounterXrsBrl = 0;
    let totalCieloPaidBrl = 0;
    let withNetCount = 0;
    let unavailableNetCount = 0;
    let checkedOutCount = 0;

    for (const r of filtered) {
      if (r.hasNet) {
        withNetCount += 1;
        totalNetBrl += r.netBrl || 0;
        totalMarkupBrl += r.markupBrl || 0;
        totalBaseComissaoBrl += r.baseComissaoBrl || 0;
      } else {
        unavailableNetCount += 1;
      }
      if (r.totalBrl !== null) totalAmountBrl += r.totalBrl;
      totalComissaoBrl += r.comissaoBrl || 0;
      totalCieloPaidBrl += r.cieloPaidBrl || 0;
      if (r.xrsBreakdown?.onlineDueBrl != null) totalOnlineXrsBrl += r.xrsBreakdown.onlineDueBrl;
      if (r.xrsBreakdown?.counterDueBrl != null) totalCounterXrsBrl += r.xrsBreakdown.counterDueBrl;
      if (r.checkedOut) checkedOutCount += 1;
    }

    const totals = {
      count: filtered.length,
      withNetCount,
      unavailableNetCount,
      checkedOutCount,
      totalNetBrl: round2(totalNetBrl),
      totalMarkupBrl: round2(totalMarkupBrl),
      totalAmountBrl: round2(totalAmountBrl),
      weightedMarkupPercent: totalNetBrl > 0 ? round2((totalMarkupBrl / totalNetBrl) * 100) : null,
      totalBaseComissaoBrl: round2(totalBaseComissaoBrl),
      totalComissaoBrl: round2(totalComissaoBrl),
      totalOnlineXrsBrl: round2(totalOnlineXrsBrl),
      totalCounterXrsBrl: round2(totalCounterXrsBrl),
      totalCieloPaidBrl: round2(totalCieloPaidBrl),
    };

    return NextResponse.json({
      rate,
      stations: Array.from(stationsSet).sort(),
      totals,
      reservations: filtered,
      totalRecordsInDb: mappedRows.length,
    });
  } catch (error: any) {
    console.error('[comissoes-xrs GET] Erro:', error);
    return NextResponse.json({ error: 'Erro ao carregar painel de comissões XRS' }, { status: 500 });
  }
}
