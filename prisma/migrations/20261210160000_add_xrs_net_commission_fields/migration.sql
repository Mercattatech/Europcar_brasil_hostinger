-- Additive & idempotent XRS NET/Markup snapshot columns on LocalReservation
ALTER TABLE "LocalReservation" ADD COLUMN IF NOT EXISTS "net_amount" DECIMAL(12, 2);
ALTER TABLE "LocalReservation" ADD COLUMN IF NOT EXISTS "net_currency" TEXT;
ALTER TABLE "LocalReservation" ADD COLUMN IF NOT EXISTS "markup_amount" DECIMAL(12, 2);
ALTER TABLE "LocalReservation" ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(12, 6);
ALTER TABLE "LocalReservation" ADD COLUMN IF NOT EXISTS "total_amount" DECIMAL(12, 2);
ALTER TABLE "LocalReservation" ADD COLUMN IF NOT EXISTS "total_amount_brl" DECIMAL(12, 2);
ALTER TABLE "LocalReservation" ADD COLUMN IF NOT EXISTS "xrs_quote_breakdown" JSONB;
