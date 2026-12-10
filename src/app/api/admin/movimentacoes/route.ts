import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { checkAdmin } from '@/lib/checkAdmin';
import { ensureReservationEventTable } from '@/lib/reservations/ensureReservationEventTable';

export const dynamic = 'force-dynamic';

function toBrtDateTimeParts(d: Date): { isoDate: string; brDateTime: string } {
  const brt = new Date(d.getTime() - 3 * 60 * 60 * 1000);
  const iso = brt.toISOString();
  const isoDate = iso.slice(0, 10);
  const [y, m, day] = isoDate.split('-');
  const hhmmss = iso.slice(11, 19);
  return {
    isoDate,
    brDateTime: `${day}/${m}/${y} ${hhmmss}`,
  };
}

function numOrNull(v: any): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function fmtCsvNum(v: number | null, decimals = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '';
  return v.toFixed(decimals).replace('.', ',');
}

function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  const s = String(v).replace(/"/g, '""');
  return `"${s}"`;
}

const REACTIVATION_TYPES = ['CANCELADA', 'NO_SHOW', 'ON_REQUEST_RECUSADA', 'PIX_GERADO'];

export async function GET(request: Request) {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await ensureReservationEventTable();

    const { searchParams } = new URL(request.url);
    const startDate = (searchParams.get('startDate') || '').trim();
    const endDate = (searchParams.get('endDate') || '').trim();
    const eventType = (searchParams.get('eventType') || 'ALL').trim().toUpperCase();
    const reactivationOnly = searchParams.get('reactivationOnly') === 'true';
    const paymentMethod = (searchParams.get('paymentMethod') || 'ALL').trim().toUpperCase();
    const tariffType = (searchParams.get('tariffType') || 'ALL').trim().toUpperCase();
    const station = (searchParams.get('station') || 'ALL').trim().toUpperCase();
    const q = (searchParams.get('q') || '').trim();
    const isCsvExport = searchParams.get('export') === 'csv';
    const page = Math.max(1, Number(searchParams.get('page')) || 1);
    const pageSize = Math.min(100, Math.max(10, Number(searchParams.get('pageSize')) || 25));

    const where: Prisma.ReservationEventWhereInput = {};

    if (/^\d{4}-\d{2}-\d{2}$/.test(startDate) || /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      where.eventAt = {};
      if (/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
        where.eventAt.gte = new Date(`${startDate}T00:00:00.000-03:00`);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
        where.eventAt.lte = new Date(`${endDate}T23:59:59.999-03:00`);
      }
    }

    if (reactivationOnly) {
      where.eventType = { in: REACTIVATION_TYPES };
    } else if (eventType && eventType !== 'ALL') {
      where.eventType = eventType;
    }

    if (paymentMethod && paymentMethod !== 'ALL') {
      if (paymentMethod === 'CARD_PIX') {
        where.paymentMethod = { in: ['CREDIT_CARD', 'PIX'] };
      } else {
        where.paymentMethod = paymentMethod;
      }
    }

    if (tariffType && tariffType !== 'ALL') {
      if (tariffType === 'ETO_ALL') {
        where.tariffType = { in: ['ETO', 'ETO_ZERO'] };
      } else {
        where.tariffType = tariffType;
      }
    }

    if (station && station !== 'ALL') {
      where.pickupStation = station;
    }

    if (q) {
      where.OR = [
        { resNumber: { contains: q, mode: 'insensitive' } },
        { merchantOrderId: { contains: q, mode: 'insensitive' } },
        { customerName: { contains: q, mode: 'insensitive' } },
        { customerEmail: { contains: q, mode: 'insensitive' } },
        { customerPhone: { contains: q, mode: 'insensitive' } },
        { pickupStation: { contains: q, mode: 'insensitive' } },
        { couponCode: { contains: q, mode: 'insensitive' } },
        { reason: { contains: q, mode: 'insensitive' } },
      ];
    }

    if (isCsvExport) {
      const exportRows = await prisma.reservationEvent.findMany({
        where,
        orderBy: [{ eventAt: 'desc' }, { createdAt: 'desc' }],
        take: 15000,
      });

      const headers = [
        'Data/Hora (BRT)',
        'Data (BRT)',
        'Tipo Evento',
        'Origem',
        'Motivo / Detalhe',
        'N Reserva',
        'Pedido (MerchantOrderId)',
        'Status Anterior',
        'Novo Status',
        'OpStatus Anterior',
        'OpStatus Novo',
        'Cliente',
        'Email',
        'Telefone',
        'Documento',
        'Estacao Retirada',
        'Estacao Devolucao',
        'Data Retirada',
        'Data Devolucao',
        'Categoria',
        'Veiculo',
        'Contrato ID',
        'Tarifa',
        'Pagamento',
        'Moeda',
        'Cambio',
        'Valor Original XRS (BRL)',
        'Valor Original XRS (Moeda)',
        'Base Markup (BRL)',
        'Total Cliente (BRL)',
        'Pago Cielo (BRL)',
        'BA Online XRS (BRL)',
        'Saldo Balcao XRS (BRL)',
        'Markup Real (BRL)',
        '% Markup Real',
        '% Markup Setado Admin',
        'Cupom',
        'Desconto Cupom (BRL)',
        'Comissao 7,5% (BRL)',
        'Vendedor ID',
      ];

      const lines = [headers.map(csvCell).join(';')];
      for (const r of exportRows) {
        const dt = toBrtDateTimeParts(new Date(r.eventAt));
        lines.push(
          [
            dt.brDateTime,
            dt.isoDate,
            r.eventType,
            r.source,
            r.reason || '',
            r.resNumber || '',
            r.merchantOrderId || '',
            r.previousStatus || '',
            r.newStatus || '',
            r.previousOpStatus || '',
            r.newOpStatus || '',
            r.customerName || '',
            r.customerEmail || '',
            r.customerPhone || '',
            r.customerDocument || '',
            r.pickupStation || '',
            r.returnStation || '',
            r.pickupDate || '',
            r.returnDate || '',
            r.carCategory || '',
            r.carName || '',
            r.contractId || '',
            r.tariffType || '',
            r.paymentMethod || '',
            r.currency || '',
            fmtCsvNum(numOrNull(r.exchangeRate), 6),
            fmtCsvNum(numOrNull(r.originalXrsBrl)),
            fmtCsvNum(numOrNull(r.originalXrsLocal)),
            fmtCsvNum(numOrNull(r.markupBaseBrl)),
            fmtCsvNum(numOrNull(r.clientTotalBrl)),
            fmtCsvNum(numOrNull(r.cieloPaidBrl)),
            fmtCsvNum(numOrNull(r.onlineXrsBrl)),
            fmtCsvNum(numOrNull(r.counterXrsBrl)),
            fmtCsvNum(numOrNull(r.markupRealBrl)),
            numOrNull(r.markupRealPercent) !== null ? `${fmtCsvNum(numOrNull(r.markupRealPercent))}%` : '',
            numOrNull(r.adminMarkupPercent) !== null ? `${fmtCsvNum(numOrNull(r.adminMarkupPercent))}%` : '',
            r.couponCode || '',
            fmtCsvNum(numOrNull(r.couponDiscountBrl)),
            fmtCsvNum(numOrNull(r.commissionBrl)),
            r.sellerId || '',
          ]
            .map(csvCell)
            .join(';')
        );
      }

      const todayBrt = toBrtDateTimeParts(new Date()).isoDate;
      return new NextResponse('\uFEFF' + lines.join('\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="movimentacoes-europcar-${todayBrt}.csv"`,
        },
      });
    }

    const [
      totalItems,
      events,
      groupedByType,
      distinctStations,
      totalReservations,
      totalEventsInDb,
      pendingBackfillRow,
    ] = await Promise.all([
      prisma.reservationEvent.count({ where }),
      prisma.reservationEvent.findMany({
        where,
        orderBy: [{ eventAt: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.reservationEvent.groupBy({
        by: ['eventType'],
        where,
        _count: { _all: true },
        _sum: {
          clientTotalBrl: true,
          markupRealBrl: true,
          commissionBrl: true,
        },
      }),
      prisma.reservationEvent.findMany({
        where: { pickupStation: { not: null } },
        select: { pickupStation: true },
        distinct: ['pickupStation'],
        orderBy: { pickupStation: 'asc' },
      }),
      prisma.localReservation.count(),
      prisma.reservationEvent.count(),
      prisma.$queryRaw<{ pending: number }[]>`
        SELECT COUNT(*)::int AS pending
        FROM "LocalReservation" r
        WHERE NOT EXISTS (
          SELECT 1 FROM "ReservationEvent" e
          WHERE e."event_key" = 'backfill:init:' || r."id"
        )
      `.catch(() => [{ pending: 0 }]),
    ]);

    const kpis = {
      totalEvents: totalItems,
      emitidasCount: 0,
      emitidasVolumeBrl: 0,
      pixGeradoCount: 0,
      pixPagosCount: 0,
      alteradasCount: 0,
      canceladasCount: 0,
      canceladasVolumeBrl: 0,
      checkoutsCount: 0,
      noShowsCount: 0,
      onRequestAprovadasCount: 0,
      onRequestRecusadasCount: 0,
      reativacaoCount: 0,
      reativacaoVolumeBrl: 0,
      markupRealEmitidasBrl: 0,
      commissionEmitidasBrl: 0,
    };

    for (const g of groupedByType) {
      const cnt = g._count._all || 0;
      const clientSum = Number(g._sum.clientTotalBrl || 0);
      const markupSum = Number(g._sum.markupRealBrl || 0);
      const commSum = Number(g._sum.commissionBrl || 0);

      switch (g.eventType) {
        case 'EMITIDA':
          kpis.emitidasCount += cnt;
          kpis.emitidasVolumeBrl += clientSum;
          kpis.markupRealEmitidasBrl += markupSum;
          kpis.commissionEmitidasBrl += commSum;
          break;
        case 'PIX_GERADO':
          kpis.pixGeradoCount += cnt;
          kpis.reativacaoCount += cnt;
          kpis.reativacaoVolumeBrl += clientSum;
          break;
        case 'PIX_PAGO':
          kpis.pixPagosCount += cnt;
          kpis.emitidasCount += cnt;
          kpis.emitidasVolumeBrl += clientSum;
          kpis.markupRealEmitidasBrl += markupSum;
          kpis.commissionEmitidasBrl += commSum;
          break;
        case 'ALTERADA':
          kpis.alteradasCount += cnt;
          break;
        case 'CANCELADA':
          kpis.canceladasCount += cnt;
          kpis.canceladasVolumeBrl += clientSum;
          kpis.reativacaoCount += cnt;
          kpis.reativacaoVolumeBrl += clientSum;
          break;
        case 'CHECKOUT':
          kpis.checkoutsCount += cnt;
          break;
        case 'NO_SHOW':
          kpis.noShowsCount += cnt;
          kpis.reativacaoCount += cnt;
          kpis.reativacaoVolumeBrl += clientSum;
          break;
        case 'ON_REQUEST_APROVADA':
          kpis.onRequestAprovadasCount += cnt;
          break;
        case 'ON_REQUEST_RECUSADA':
          kpis.onRequestRecusadasCount += cnt;
          kpis.reativacaoCount += cnt;
          kpis.reativacaoVolumeBrl += clientSum;
          break;
      }
    }

    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const pendingBackfill = Number(pendingBackfillRow?.[0]?.pending ?? 0);

    const serializedEvents = events.map((ev) => {
      const dt = toBrtDateTimeParts(new Date(ev.eventAt));
      return {
        id: ev.id,
        eventKey: ev.eventKey,
        eventType: ev.eventType,
        eventAt: ev.eventAt,
        eventAtBrt: dt.brDateTime,
        eventDateBrt: dt.isoDate,
        source: ev.source,
        reason: ev.reason,
        reservationId: ev.reservationId,
        resNumber: ev.resNumber,
        merchantOrderId: ev.merchantOrderId,
        previousStatus: ev.previousStatus,
        newStatus: ev.newStatus,
        previousOpStatus: ev.previousOpStatus,
        newOpStatus: ev.newOpStatus,
        customerName: ev.customerName,
        customerEmail: ev.customerEmail,
        customerPhone: ev.customerPhone,
        customerDocument: ev.customerDocument,
        pickupStation: ev.pickupStation,
        returnStation: ev.returnStation,
        pickupDate: ev.pickupDate,
        returnDate: ev.returnDate,
        carCategory: ev.carCategory,
        carName: ev.carName,
        contractId: ev.contractId,
        tariffType: ev.tariffType,
        paymentMethod: ev.paymentMethod,
        currency: ev.currency,
        exchangeRate: numOrNull(ev.exchangeRate),
        originalXrsBrl: numOrNull(ev.originalXrsBrl),
        originalXrsLocal: numOrNull(ev.originalXrsLocal),
        markupBaseBrl: numOrNull(ev.markupBaseBrl),
        clientTotalBrl: numOrNull(ev.clientTotalBrl),
        cieloPaidBrl: numOrNull(ev.cieloPaidBrl),
        onlineXrsBrl: numOrNull(ev.onlineXrsBrl),
        counterXrsBrl: numOrNull(ev.counterXrsBrl),
        markupRealBrl: numOrNull(ev.markupRealBrl),
        markupRealPercent: numOrNull(ev.markupRealPercent),
        adminMarkupPercent: numOrNull(ev.adminMarkupPercent),
        couponCode: ev.couponCode,
        couponDiscountBrl: numOrNull(ev.couponDiscountBrl),
        commissionBrl: numOrNull(ev.commissionBrl),
        sellerId: ev.sellerId,
        metadata: ev.metadata,
      };
    });

    return NextResponse.json({
      events: serializedEvents,
      kpis,
      stations: distinctStations.map((s) => s.pickupStation).filter(Boolean),
      coverage: {
        totalReservations,
        reservationsWithEvents: Math.max(0, totalReservations - pendingBackfill),
        pendingBackfill,
        totalEventsInDb,
      },
      pagination: {
        page: Math.min(page, totalPages),
        pageSize,
        totalItems,
        totalPages,
      },
    });
  } catch (error: any) {
    console.error('[movimentacoes GET] Erro:', error);
    return NextResponse.json({ error: 'Erro ao carregar base de movimentações' }, { status: 500 });
  }
}
