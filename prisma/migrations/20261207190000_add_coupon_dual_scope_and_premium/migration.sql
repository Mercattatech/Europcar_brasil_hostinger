-- Additive & idempotent dual-scope Coupon fields (National vs International + Mandatory Premium + Base Rate)
ALTER TABLE "Coupon" ADD COLUMN IF NOT EXISTS "nationalDiscountPercent" DOUBLE PRECISION;
ALTER TABLE "Coupon" ADD COLUMN IF NOT EXISTS "internationalDiscountPercent" DOUBLE PRECISION;
ALTER TABLE "Coupon" ADD COLUMN IF NOT EXISTS "requirePremiumForInternational" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Coupon" ADD COLUMN IF NOT EXISTS "applyOnlyToBaseRate" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "CouponUsage" ADD COLUMN IF NOT EXISTS "scopeSnapshot" TEXT;
ALTER TABLE "CouponUsage" ADD COLUMN IF NOT EXISTS "baseRateValue" DOUBLE PRECISION;
ALTER TABLE "CouponUsage" ADD COLUMN IF NOT EXISTS "appliedPercent" DOUBLE PRECISION;
ALTER TABLE "CouponUsage" ADD COLUMN IF NOT EXISTS "premiumTariffApplied" BOOLEAN NOT NULL DEFAULT false;
