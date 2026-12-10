import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkAdmin } from '@/lib/checkAdmin';
import { ensureReservationEventTable } from '@/lib/reservations/ensureReservationEventTable';
import {
  buildReservationEventRecord,
  type ReservationEventInsertData,
  type ReservationEventType,
} from '@/lib/reservations/reservationEventBuilder';

export const dynamic = 'force-dynamic';

const TIME_BUDGET_MS = 14_000;

async function getCoverageStats() {
  const [totalReservations, totalEvents, pendingRow] = await Promise.all([
    prisma.localReservation.count(),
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
  const pendingReservations = Number(pendingRow?.[0]?.pending ?? 0);
  const backfilledReservations = Math.max(0, totalReservations - pendingReservations);
  return {
    totalReservations,
    backfilledReservations,
    pendingReservations,
    totalEvents,
  };
}

export async function GET() {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await ensureReservationEventTable();
    const stats = await getCoverageStats();
    return NextResponse.json(stats);
  } catch (error: any) {
    console.error('[movimentacoes/backfill GET] Erro:', error);
    return NextResponse.json({ error: 'Erro ao verificar cobertura do histórico' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await ensureReservationEventTable();

    const body = await request.json().catch(() => ({}));
    const batchSize = Math.min(200, Math.max(10, Number(body?.batchSize) || 100));

    const startedAt = Date.now();
    let processed = 0;
    let eventsCreated = 0;

    const rateCfg = await prisma.contentBlock.findUnique({ where: { key: 'COMMISSION_RATE' } });
    const commissionRate = rateCfg?.value_ptBR ? parseFloat(rateCfg.value_ptBR) || 7.5 : 7.5;

    while (Date.now() - startedAt < TIME_BUDGET_MS) {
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

      if (!idRows || idRows.length === 0) {
        break;
      }

      const ids = idRows.map((r) => r.id);
      const reservations = await prisma.localReservation.findMany({
        where: { id: { in: ids } },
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
        const initEventType: ReservationEventType = res.status === 'PENDING_PIX' ? 'PIX_GERADO' : 'EMITIDA';

        batchEvents.push(
          buildReservationEventRecord({
            reservation: res,
            eventType: initEventType,
            source: 'BACKFILL',
            eventKey: `backfill:init:${res.id}`,
            eventAt: res.createdAt,
            newStatus: res.status,
            newOpStatus: res.operationalStatus,
            commissionRate,
            couponDiscountOverrideBrl: couponOverride,
            reason:
              initEventType === 'PIX_GERADO'
                ? 'Carga histórica (PIX pendente na criação)'
                : 'Carga histórica (emissão da reserva)',
          })
        );

        const op = String(res.operationalStatus || '').trim().toUpperCase();
        const st = String(res.status || '').trim().toUpperCase();

        let terminalType: ReservationEventType | null = null;
        let terminalReason = '';

        if (st === 'CANCELLED' || op === 'CC' || op === 'CP') {
          terminalType = 'CANCELADA';
          terminalReason = 'Carga histórica (reserva cancelada)';
        } else if (op === 'CO') {
          terminalType = 'CHECKOUT';
          terminalReason = 'Carga histórica (check-out realizado no balcão)';
        } else if (op === 'NS') {
          terminalType = 'NO_SHOW';
          terminalReason = 'Carga histórica (no-show / cliente não compareceu)';
        } else if (st === 'ON_REQUEST_REJECTED') {
          terminalType = 'ON_REQUEST_RECUSADA';
          terminalReason = 'Carga histórica (On-Request recusada pelo XRS)';
        }

        if (terminalType) {
          batchEvents.push(
            buildReservationEventRecord({
              reservation: res,
              eventType: terminalType,
              source: 'BACKFILL',
              eventKey: `backfill:final:${res.id}:${terminalType}`,
              eventAt: res.updatedAt || res.createdAt,
              previousStatus: initEventType === 'PIX_GERADO' ? 'PENDING_PIX' : 'CONFIRMED',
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
        const created = await prisma.reservationEvent.createMany({
          data: batchEvents as any,
          skipDuplicates: true,
        });
        eventsCreated += created.count || 0;
      }

      processed += reservations.length;
    }

    const stats = await getCoverageStats();

    return NextResponse.json({
      processed,
      eventsCreated,
      remaining: stats.pendingReservations,
      done: stats.pendingReservations === 0,
      ...stats,
    });
  } catch (error: any) {
    console.error('[movimentacoes/backfill POST] Erro:', error);
    return NextResponse.json({ error: 'Erro ao executar backfill de movimentações' }, { status: 500 });
  }
}
