import prisma from '@/lib/prisma';

let xrsNetColumnsEnsured = false;
let xrsNetColumnsPromise: Promise<void> | null = null;

/**
 * Garante de forma idempotente que as colunas de snapshot XRS NET/Markup existam em LocalReservation.
 * Evita falhas em runtime caso a migration ainda não tenha sido aplicada antes do boot.
 */
export async function ensureXrsNetColumns(): Promise<void> {
  if (xrsNetColumnsEnsured) return;
  if (xrsNetColumnsPromise) return xrsNetColumnsPromise;

  xrsNetColumnsPromise = (async () => {
    const ddlStatements = [
      `ALTER TABLE "LocalReservation" ADD COLUMN IF NOT EXISTS "net_amount" DECIMAL(12, 2)`,
      `ALTER TABLE "LocalReservation" ADD COLUMN IF NOT EXISTS "net_currency" TEXT`,
      `ALTER TABLE "LocalReservation" ADD COLUMN IF NOT EXISTS "markup_amount" DECIMAL(12, 2)`,
      `ALTER TABLE "LocalReservation" ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(12, 6)`,
      `ALTER TABLE "LocalReservation" ADD COLUMN IF NOT EXISTS "total_amount" DECIMAL(12, 2)`,
      `ALTER TABLE "LocalReservation" ADD COLUMN IF NOT EXISTS "total_amount_brl" DECIMAL(12, 2)`,
      `ALTER TABLE "LocalReservation" ADD COLUMN IF NOT EXISTS "xrs_quote_breakdown" JSONB`,
    ];
    for (const sql of ddlStatements) {
      await prisma.$executeRawUnsafe(sql);
    }
    xrsNetColumnsEnsured = true;
  })()
    .catch((err: any) => {
      console.warn('[ensureXrsNetColumns] Aviso ao garantir colunas:', err?.message);
    })
    .finally(() => {
      xrsNetColumnsPromise = null;
    });

  return xrsNetColumnsPromise;
}
