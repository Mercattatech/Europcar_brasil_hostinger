import prisma from '@/lib/prisma';
import { ensureReservationEventTable } from '@/lib/reservations/ensureReservationEventTable';
import { maybeDispatchLiveEventWebhook } from '@/lib/reservations/recoveryWebhook';
import {
  buildReservationEventRecord,
  mapOperationalStatusToEventType,
  normalizeEventIsoDate,
  parseCustomerDataSafe,
  type RecordReservationEventInput,
  type ReservationEventInsertData,
  type ReservationEventSource,
  type ReservationEventType,
  type ReservationSnapshotLike,
} from '@/lib/reservations/reservationEventBuilder';

export {
  buildReservationEventRecord,
  mapOperationalStatusToEventType,
  normalizeEventIsoDate,
  parseCustomerDataSafe,
  type RecordReservationEventInput,
  type ReservationEventInsertData,
  type ReservationEventSource,
  type ReservationEventType,
  type ReservationSnapshotLike,
};

/**
 * Grava um evento imutável na tabela ReservationEvent e, quando aplicável,
 * notifica o webhook n8n configurado de forma 100% não-bloqueante.
 */
export async function recordReservationEvent(input: RecordReservationEventInput): Promise<void> {
  try {
    await ensureReservationEventTable();
    const record = buildReservationEventRecord(input);

    let insertedId: string | null = null;
    let shouldNotify = false;

    if (record.eventKey) {
      const res = await prisma.reservationEvent.createMany({
        data: [record as any],
        skipDuplicates: true,
      });
      if ((res.count || 0) > 0) {
        shouldNotify = true;
        const created = await prisma.reservationEvent
          .findUnique({ where: { eventKey: record.eventKey }, select: { id: true } })
          .catch(() => null);
        insertedId = created?.id ?? null;
      }
    } else {
      const created = await prisma.reservationEvent.create({
        data: record as any,
      });
      insertedId = created.id;
      shouldNotify = true;
    }

    if (shouldNotify && String(record.source).toUpperCase() !== 'BACKFILL') {
      maybeDispatchLiveEventWebhook({
        ...record,
        id: insertedId,
      }).catch(() => {});
    }
  } catch (err: any) {
    console.warn('[recordReservationEvent] Falha não-bloqueante ao registrar movimentação:', err?.message);
  }
}
