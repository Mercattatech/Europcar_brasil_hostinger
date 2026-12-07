import prisma from '@/lib/prisma';

let couponColumnsEnsured = false;
let couponColumnsPromise: Promise<void> | null = null;

/**
 * Garante de forma idempotente em runtime que as novas colunas de cupom
 * (Nacional vs Internacional + Tarifa Premium + Base Rate) existam no PostgreSQL.
 */
export async function ensureCouponColumns(): Promise<void> {
  if (couponColumnsEnsured) return;
  if (couponColumnsPromise) return couponColumnsPromise;

  couponColumnsPromise = (async () => {
    const ddlStatements = [
      `ALTER TABLE "Coupon" ADD COLUMN IF NOT EXISTS "nationalDiscountPercent" DOUBLE PRECISION`,
      `ALTER TABLE "Coupon" ADD COLUMN IF NOT EXISTS "internationalDiscountPercent" DOUBLE PRECISION`,
      `ALTER TABLE "Coupon" ADD COLUMN IF NOT EXISTS "requirePremiumForInternational" BOOLEAN NOT NULL DEFAULT true`,
      `ALTER TABLE "Coupon" ADD COLUMN IF NOT EXISTS "applyOnlyToBaseRate" BOOLEAN NOT NULL DEFAULT true`,
      `ALTER TABLE "CouponUsage" ADD COLUMN IF NOT EXISTS "scopeSnapshot" TEXT`,
      `ALTER TABLE "CouponUsage" ADD COLUMN IF NOT EXISTS "baseRateValue" DOUBLE PRECISION`,
      `ALTER TABLE "CouponUsage" ADD COLUMN IF NOT EXISTS "appliedPercent" DOUBLE PRECISION`,
      `ALTER TABLE "CouponUsage" ADD COLUMN IF NOT EXISTS "premiumTariffApplied" BOOLEAN NOT NULL DEFAULT false`,
    ];
    for (const sql of ddlStatements) {
      await prisma.$executeRawUnsafe(sql);
    }
    couponColumnsEnsured = true;
  })()
    .catch((err: any) => {
      console.warn('[CouponColumns] Aviso ao garantir colunas:', err?.message);
    })
    .finally(() => {
      couponColumnsPromise = null;
    });

  return couponColumnsPromise;
}
