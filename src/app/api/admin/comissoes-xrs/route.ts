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
  returnStation: string | null;
  pickupDate: string | null;
  returnDate: string | null;
  contractID: string | null;
  tariffType: string | null;
  carCategory: string | null;
  couponCode: string | null;
  xrsSource: string | null;
  onlineDueBrl: any;
  counterDueBrl: any;
  quoteRaw: any;
  optionalInsurances: any;
}

async function fetchProjectedRows(): Promise<ProjectedRow[]> {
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
        breakdown->>'source' AS "xrsSource",
        (breakdown->>'onlineDueBrl')::double precision AS "onlineDueBrl",
        (breakdown->>'counterDueBrl')::double precision AS "counterDueBrl",
        breakdown->'quoteRaw' AS "quoteRaw",
        breakdown->'optionalInsurances' AS "optionalInsurances"
      FROM base
      ORDER BY "createdAt" DESC
    `;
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
    return rows.map((row) => {
      const parsed = parseCustomerData(row.customerData);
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
        xrsSource: bd?.source ?? null,
        onlineDueBrl: bd?.onlineDueBrl ?? null,
        counterDueBrl: bd?.counterDueBrl ?? null,
        quoteRaw: bd?.quoteRaw ?? null,
        optionalInsurances: bd?.optionalInsurances ?? null,
      };
    });
  }
}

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
    const isCsvExport = searchParams.get('export') === 'csv';
    const page = Math.max(1, Number(searchParams.get('page')) || 1);
    const pageSize = Math.min(100, Math.max(10, Number(searchParams.get('pageSize')) || 25));

    const [rateCfg, projectedRows] = await Promise.all([
      prisma.contentBlock.findUnique({ where: { key: 'COMMISSION_RATE' } }),
      fetchProjectedRows(),
    ]);

    const rate = rateCfg?.value_ptBR ? parseFloat(rateCfg.value_ptBR) || 0 : 0;

    const stationsSet = new Set<string>();
    const mappedRows = projectedRows.map((row) => {
      const pickupStation = row.pickupStation ? String(row.pickupStation).trim().toUpperCase() : null;
      const returnStation = row.returnStation ? String(row.returnStation).trim().toUpperCase() : pickupStation;
      if (pickupStation) stationsSet.add(pickupStation);

      const pickupDateIso = normalizeIsoDate(row.pickupDate);
      const returnDateIso = normalizeIsoDate(row.returnDate);
      const createdAtIsoBrt = toBrtDateString(new Date(row.createdAt));

      const tipoPagamento = classifyPayment(row.status, row.paymentMethod, !!row.cieloPaymentId);
      const opStatus = String(row.operationalStatus || 'R').trim().toUpperCase();
      const checkedOut = opStatus === 'CO';

      const cid = String(row.contractID || '').trim();
      const tarifa = cid === '56935495' ? 'ETO_ZERO' : cid === '56935466' || row.tariffType === 'ETO' ? 'ETO' : cid ? 'POA' : null;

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
      const geraComissao = (tipoPagamento === 'CREDIT_CARD' || tipoPagamento === 'PIX') && row.status !== 'CANCELLED';

      const baseComissaoBrl = metrics.hasNet && metrics.markupBrl !== null ? Math.max(0, round2(metrics.markupBrl)) : null;
      const comissaoBrl = geraComissao && baseComissaoBrl !== null ? round2(baseComissaoBrl * (rate / 100)) : 0;

      const customerName = `${row.nome || ''} ${row.sobrenome || ''}`.trim() || '—';
      const customerEmail = row.email ? String(row.email) : '';
      const couponCode = row.couponCode ? String(row.couponCode).toUpperCase() : null;

      const optArr = Array.isArray(row.optionalInsurances) ? row.optionalInsurances : [];
      const optionalTotalBrl = optArr.length
        ? round2(
            optArr.reduce((acc: number, ins: any) => {
              const v = Number(ins?.rentalPriceBrlAI ?? ins?.rentalPriceAI ?? 0);
              return acc + (Number.isFinite(v) ? v : 0);
            }, 0)
          )
        : 0;

      const onlineDueBrl =
        row.onlineDueBrl !== null && row.onlineDueBrl !== undefined && Number.isFinite(Number(row.onlineDueBrl))
          ? round2(Number(row.onlineDueBrl))
          : null;
      const counterDueBrl =
        row.counterDueBrl !== null && row.counterDueBrl !== undefined && Number.isFinite(Number(row.counterDueBrl))
          ? round2(Number(row.counterDueBrl))
          : null;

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
        carCategory: row.carCategory,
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
        onlineDueBrl,
        counterDueBrl,
        xrsSource: row.xrsSource ?? null,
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

      if (netStatusFilter === 'AVAILABLE' && !r.hasNet) return false;
      if (netStatusFilter === 'UNAVAILABLE' && r.hasNet) return false;

      if (searchQ) {
        const hay = [r.resNumber || '', r.merchantOrderId || '', r.customerName || '', r.customerEmail || '', r.pickupStation || '']
          .join(' ')
          .toLowerCase();
        if (!hay.includes(searchQ)) return false;
      }

      return true;
    });

    // Totalizadores em BRL sobre TODAS as reservas filtradas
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
      if (r.onlineDueBrl != null) totalOnlineXrsBrl += r.onlineDueBrl;
      if (r.counterDueBrl != null) totalCounterXrsBrl += r.counterDueBrl;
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
        'Disponibilidade NET',
        'Moeda Origem',
        'Cambio XRS',
        'Net (Moeda Origem)',
        'Net (BRL)',
        'Markup (Moeda Origem)',
        'Markup (BRL)',
        'Total XRS (Moeda Origem)',
        'Total XRS (BRL)',
        '% Markup sobre Net',
        'Base Comissao (BRL)',
        `Comissao (${rate}%) BRL`,
        'Online XRS PayerList (BRL)',
        'Balcao XRS PayerList (BRL)',
        'Opcionais Type O Fora do Net (BRL)',
        'Valor Cobrado Cielo/Site (BRL)',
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
            r.hasNet ? 'DISPONIVEL' : 'NET INDISPONIVEL',
            r.netCurrency || '',
            r.exchangeRate !== null ? r.exchangeRate.toFixed(6).replace('.', ',') : '',
            r.hasNet && r.netLocal !== null ? r.netLocal.toFixed(2).replace('.', ',') : '—',
            r.hasNet && r.netBrl !== null ? r.netBrl.toFixed(2).replace('.', ',') : '—',
            r.hasNet && r.markupLocal !== null ? r.markupLocal.toFixed(2).replace('.', ',') : '—',
            r.hasNet && r.markupBrl !== null ? r.markupBrl.toFixed(2).replace('.', ',') : '—',
            r.totalLocal !== null ? r.totalLocal.toFixed(2).replace('.', ',') : '—',
            r.totalBrl !== null ? r.totalBrl.toFixed(2).replace('.', ',') : '—',
            r.hasNet && r.markupPercent !== null ? r.markupPercent.toFixed(2).replace('.', ',') + '%' : '—',
            r.baseComissaoBrl !== null ? r.baseComissaoBrl.toFixed(2).replace('.', ',') : '—',
            r.comissaoBrl.toFixed(2).replace('.', ','),
            r.onlineDueBrl != null ? r.onlineDueBrl.toFixed(2).replace('.', ',') : '',
            r.counterDueBrl != null ? r.counterDueBrl.toFixed(2).replace('.', ',') : '',
            r.optionalTotalBrl ? r.optionalTotalBrl.toFixed(2).replace('.', ',') : '0,00',
            r.cieloPaidBrl.toFixed(2).replace('.', ','),
            r.xrsSource || '',
          ]
            .map(csvCell)
            .join(';')
        );
      }

      lines.push(
        [
          'TOTAIS FILTRADOS',
          `${totals.count} reservas`,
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
          `${totals.withNetCount} com NET / ${totals.unavailableNetCount} indisponiveis`,
          'BRL',
          '',
          '',
          totals.totalNetBrl.toFixed(2).replace('.', ','),
          '',
          totals.totalMarkupBrl.toFixed(2).replace('.', ','),
          '',
          totals.totalAmountBrl.toFixed(2).replace('.', ','),
          totals.weightedMarkupPercent !== null ? totals.weightedMarkupPercent.toFixed(2).replace('.', ',') + '%' : '—',
          totals.totalBaseComissaoBrl.toFixed(2).replace('.', ','),
          totals.totalComissaoBrl.toFixed(2).replace('.', ','),
          totals.totalOnlineXrsBrl.toFixed(2).replace('.', ','),
          totals.totalCounterXrsBrl.toFixed(2).replace('.', ','),
          '',
          totals.totalCieloPaidBrl.toFixed(2).replace('.', ','),
          '',
        ]
          .map(csvCell)
          .join(';')
      );

      return new NextResponse('\uFEFF' + lines.join('\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="comissoes-xrs-net_${toBrtDateString(new Date())}.csv"`,
        },
      });
    }

    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.min(page, totalPages);
    const startIdx = (safePage - 1) * pageSize;
    const pageRows = filtered.slice(startIdx, startIdx + pageSize);

    // Carrega o xrsQuoteBreakdown completo somente para os itens da página atual
    const pageIds = pageRows.map((r) => r.id);
    const breakdownById = new Map<string, XrsQuoteBreakdown | null>();
    if (pageIds.length > 0) {
      const details = await prisma.localReservation.findMany({
        where: { id: { in: pageIds } },
        select: { id: true, xrsQuoteBreakdown: true },
      });
      for (const d of details) {
        breakdownById.set(
          d.id,
          d.xrsQuoteBreakdown && typeof d.xrsQuoteBreakdown === 'object'
            ? (d.xrsQuoteBreakdown as unknown as XrsQuoteBreakdown)
            : null
        );
      }
    }

    const reservationsWithDetails = pageRows.map((r) => ({
      ...r,
      xrsBreakdown: breakdownById.get(r.id) ?? null,
    }));

    return NextResponse.json({
      rate,
      stations: Array.from(stationsSet).sort(),
      totals,
      pagination: {
        page: safePage,
        pageSize,
        totalItems,
        totalPages,
      },
      reservations: reservationsWithDetails,
      totalRecordsInDb: mappedRows.length,
    });
  } catch (error: any) {
    console.error('[comissoes-xrs GET] Erro:', error);
    return NextResponse.json({ error: 'Erro ao carregar painel de comissões XRS' }, { status: 500 });
  }
}
