import prisma from '@/lib/prisma';
import { ensureReservationEventTable } from '@/lib/reservations/ensureReservationEventTable';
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
 * Grava um evento imutável na tabela ReservationEvent.
 * Sempre non-blocking: erros são apenas logados e nunca interrompem o fluxo da reserva.
 */
export async function recordReservationEvent(input: RecordReservationEventInput): Promise<void> {
  try {
    await ensureReservationEventTable();
    const record = buildReservationEventRecord(input);

    if (record.eventKey) {
      await prisma.reservationEvent.createMany({
        data: [record as any],
        skipDuplicates: true,
      });
    } else {
      await prisma.reservationEvent.create({
        data: record as any,
      });
    }
  } catch (err: any) {
    console.warn('[recordReservationEvent] Falha não-bloqueante ao registrar movimentação:', err?.message);
  }
}
