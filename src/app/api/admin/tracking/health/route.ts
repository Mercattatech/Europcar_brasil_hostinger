import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkAdmin } from '@/lib/checkAdmin';
import { computeReservationMetrics } from '@/lib/europcar/reservationMetrics';
import { getSanitizedTrackingConfigStatus } from '@/lib/tracking/config';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const days = Math.min(Math.max(Number(new URL(req.url).searchParams.get('days') || '30'), 1), 90);
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const [outboxRows, reservations, journeys, attributions] = await Promise.all([
      prisma.trackingEventOutbox.findMany({
        where: { createdAt: { gte: since } },
        orderBy: { createdAt: 'desc' },
        take: 1000,
        select: {
          id: true,
          eventId: true,
          eventName: true,
          destination: true,
          status: true,
          skipReason: true,
          resNumber: true,
          isSandbox: true,
          valueBRL: true,
          attempts: true,
          lastError: true,
          responseStatus: true,
          sentAt: true,
          createdAt: true,
        },
      }),
      prisma.localReservation.findMany({
        where: { createdAt: { gte: since } },
        orderBy: { createdAt: 'desc' },
        take: 1000,
      }),
      prisma.customerJourney.findMany({
        where: { createdAt: { gte: since } },
        select: {
          id: true,
          currentStep: true,
          status: true,
          country: true,
        },
      }),
      prisma.trackingAttribution.findMany({
        where: { createdAt: { gte: since } },
        select: {
          resNumber: true,
          merchantOrderId: true,
          lastTouch: true,
          firstTouch: true,
        },
      }),
    ]);

    const statusCounts: Record<string, number> = { PENDING: 0, PROCESSING: 0, SENT: 0, FAILED: 0, SKIPPED: 0 };
    const eventCounts: Record<string, number> = {};
    const skipReasonCounts: Record<string, number> = {};
    const destinationCounts: Record<string, number> = {};

    for (const row of outboxRows) {
      statusCounts[row.status] = (statusCounts[row.status] || 0) + 1;
      eventCounts[row.eventName] = (eventCounts[row.eventName] || 0) + 1;
      destinationCounts[row.destination] = (destinationCounts[row.destination] || 0) + 1;
      if (row.skipReason) {
        skipReasonCounts[row.skipReason] = (skipReasonCounts[row.skipReason] || 0) + 1;
      }
    }

    const attrByOrder = new Map<string, any>();
    for (const a of attributions) {
      if (a.resNumber) attrByOrder.set(a.resNumber, a);
      if (a.merchantOrderId) attrByOrder.set(a.merchantOrderId, a);
    }

    let grossBRL = 0;
    let onlinePaidBRL = 0;
    let counterDueBRL = 0;
    let activeProductionCount = 0;
    let sandboxExcludedCount = 0;
    let internationalCount = 0;
    let nationalCount = 0;
    const byPaymentMethod: Record<string, { count: number; onlineBRL: number; grossBRL: number }> = {};
    const bySource: Record<string, { count: number; onlineBRL: number }> = {};
    const byCountry: Record<string, { count: number; onlineBRL: number }> = {};

    for (const r of reservations) {
      let cd: any = {};
      try {
        cd = typeof r.customerData === 'string' ? JSON.parse(r.customerData) : (r.customerData || {});
      } catch {}

      if (cd?.isSandbox === true) {
        sandboxExcludedCount++;
        continue;
      }

      const m = computeReservationMetrics(r, cd);
      if (!m.isActive) continue;

      activeProductionCount++;
      const totalGross = m.totalGeralBRL ?? m.amountBRL;
      const paidOnline = m.paymentMethod === 'BALCAO' ? 0 : (m.onlinePaidBRL ?? m.amountBRL);
      const dueCounter = m.paymentMethod === 'BALCAO' ? totalGross : (m.counterDueBRL ?? 0);

      grossBRL += totalGross;
      onlinePaidBRL += paidOnline;
      counterDueBRL += dueCounter;

      const stationCountry = String(cd?.booking?.stationCountry || 'BR').toUpperCase();
      if (stationCountry && stationCountry !== 'BR') internationalCount++;
      else nationalCount++;

      if (!byCountry[stationCountry]) byCountry[stationCountry] = { count: 0, onlineBRL: 0 };
      byCountry[stationCountry].count++;
      byCountry[stationCountry].onlineBRL = Number((byCountry[stationCountry].onlineBRL + paidOnline).toFixed(2));

      if (!byPaymentMethod[m.paymentMethod]) byPaymentMethod[m.paymentMethod] = { count: 0, onlineBRL: 0, grossBRL: 0 };
      byPaymentMethod[m.paymentMethod].count++;
      byPaymentMethod[m.paymentMethod].onlineBRL = Number((byPaymentMethod[m.paymentMethod].onlineBRL + paidOnline).toFixed(2));
      byPaymentMethod[m.paymentMethod].grossBRL = Number((byPaymentMethod[m.paymentMethod].grossBRL + totalGross).toFixed(2));

      const attr = (r.resNumber && attrByOrder.get(r.resNumber)) || attrByOrder.get(r.merchantOrderId);
      const touch = (attr?.lastTouch || attr?.firstTouch || {}) as any;
      const sourceKey = touch?.utm_source
        ? `${touch.utm_source}${touch.utm_campaign ? ' / ' + touch.utm_campaign : ''}`
        : 'direto / orgânico';

      if (!bySource[sourceKey]) bySource[sourceKey] = { count: 0, onlineBRL: 0 };
      bySource[sourceKey].count++;
      bySource[sourceKey].onlineBRL = Number((bySource[sourceKey].onlineBRL + paidOnline).toFixed(2));
    }

    const totalJourneys = journeys.length;
    const reachedCheckout = journeys.filter((j) => j.currentStep >= 4).length;
    const abandonedCheckout = journeys.filter((j) => j.status === 'ABANDONED' && j.currentStep >= 4).length;
    const completedJourneys = journeys.filter((j) => j.status === 'COMPLETED').length;

    const recentFailures = outboxRows
      .filter((row) => row.status === 'FAILED')
      .slice(0, 10)
      .map((row) => ({
        id: row.id,
        eventName: row.eventName,
        destination: row.destination,
        attempts: row.attempts,
        responseStatus: row.responseStatus,
        lastError: row.lastError,
        createdAt: row.createdAt,
      }));

    return NextResponse.json({
      periodDays: days,
      config: getSanitizedTrackingConfigStatus(),
      outbox: {
        total: outboxRows.length,
        statusCounts,
        eventCounts,
        skipReasonCounts,
        destinationCounts,
        recentFailures,
      },
      commercial: {
        activeProductionReservations: activeProductionCount,
        sandboxExcludedCount,
        grossBRL: Number(grossBRL.toFixed(2)),
        onlinePaidBRL: Number(onlinePaidBRL.toFixed(2)),
        counterDueBRL: Number(counterDueBRL.toFixed(2)),
        averageTicketOnlineBRL: activeProductionCount > 0 ? Number((onlinePaidBRL / activeProductionCount).toFixed(2)) : 0,
        nationalCount,
        internationalCount,
        byPaymentMethod,
        bySource,
        byCountry,
      },
      funnel: {
        totalJourneys,
        reachedCheckout,
        abandonedCheckout,
        completedJourneys,
        checkoutAbandonmentRatePct:
          reachedCheckout > 0 ? Number(((abandonedCheckout / reachedCheckout) * 100).toFixed(1)) : 0,
        checkoutConversionRatePct:
          reachedCheckout > 0 ? Number(((completedJourneys / reachedCheckout) * 100).toFixed(1)) : 0,
      },
    });
  } catch (err: any) {
    console.error('[admin/tracking/health Error]', err?.message);
    return NextResponse.json({ error: 'Erro ao consultar saúde do tracking' }, { status: 500 });
  }
}
