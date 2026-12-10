import prisma from '@/lib/prisma';

let reservationEventTableEnsured = false;
let reservationEventTablePromise: Promise<void> | null = null;

/**
 * Garante de forma idempotente que a tabela ReservationEvent e seus índices existam no banco.
 * Evita falhas em runtime caso a migration ainda não tenha sido aplicada antes do boot.
 */
export async function ensureReservationEventTable(): Promise<void> {
  if (reservationEventTableEnsured) return;
  if (reservationEventTablePromise) return reservationEventTablePromise;

  reservationEventTablePromise = (async () => {
    const ddlStatements = [
      `CREATE TABLE IF NOT EXISTS "ReservationEvent" (
        "id" TEXT NOT NULL,
        "event_key" TEXT,
        "event_type" TEXT NOT NULL,
        "event_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "source" TEXT NOT NULL,
        "reason" TEXT,
        "reservation_id" TEXT,
        "res_number" TEXT,
        "merchant_order_id" TEXT,
        "previous_status" TEXT,
        "new_status" TEXT,
        "previous_op_status" TEXT,
        "new_op_status" TEXT,
        "customer_name" TEXT,
        "customer_email" TEXT,
        "customer_phone" TEXT,
        "customer_document" TEXT,
        "pickup_station" TEXT,
        "return_station" TEXT,
        "pickup_date" TEXT,
        "return_date" TEXT,
        "car_category" TEXT,
        "car_name" TEXT,
        "contract_id" TEXT,
        "tariff_type" TEXT,
        "payment_method" TEXT,
        "currency" TEXT,
        "exchange_rate" DECIMAL(12, 6),
        "original_xrs_brl" DECIMAL(12, 2),
        "original_xrs_local" DECIMAL(12, 2),
        "markup_base_brl" DECIMAL(12, 2),
        "client_total_brl" DECIMAL(12, 2),
        "cielo_paid_brl" DECIMAL(12, 2),
        "online_xrs_brl" DECIMAL(12, 2),
        "counter_xrs_brl" DECIMAL(12, 2),
        "markup_real_brl" DECIMAL(12, 2),
        "markup_real_percent" DECIMAL(8, 2),
        "admin_markup_percent" DECIMAL(8, 2),
        "coupon_code" TEXT,
        "coupon_discount_brl" DECIMAL(12, 2),
        "commission_brl" DECIMAL(12, 2),
        "seller_id" TEXT,
        "metadata" JSONB,
        "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "ReservationEvent_pkey" PRIMARY KEY ("id")
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "ReservationEvent_event_key_key" ON "ReservationEvent"("event_key")`,
      `CREATE INDEX IF NOT EXISTS "ReservationEvent_event_at_idx" ON "ReservationEvent"("event_at")`,
      `CREATE INDEX IF NOT EXISTS "ReservationEvent_event_type_idx" ON "ReservationEvent"("event_type")`,
      `CREATE INDEX IF NOT EXISTS "ReservationEvent_res_number_idx" ON "ReservationEvent"("res_number")`,
      `CREATE INDEX IF NOT EXISTS "ReservationEvent_reservation_id_idx" ON "ReservationEvent"("reservation_id")`,
      `CREATE INDEX IF NOT EXISTS "ReservationEvent_pickup_station_idx" ON "ReservationEvent"("pickup_station")`,
    ];

    for (const sql of ddlStatements) {
      await prisma.$executeRawUnsafe(sql);
    }
    reservationEventTableEnsured = true;
  })()
    .catch((err: any) => {
      console.warn('[ensureReservationEventTable] Aviso ao garantir tabela:', err?.message);
    })
    .finally(() => {
      reservationEventTablePromise = null;
    });

  return reservationEventTablePromise;
}
