import { PrismaClient } from '@prisma/client';
import prisma from '@/lib/prisma';

export interface CouponSchemaCapabilities {
  hasCouponDualColumns: boolean;
  hasUsageDualColumns: boolean;
}

export interface CouponDualOverride {
  code?: string;
  nationalDiscountPercent?: number | null;
  internationalDiscountPercent?: number | null;
  requirePremiumForInternational?: boolean;
  applyOnlyToBaseRate?: boolean;
}

export const COUPON_DUAL_OVERRIDES_KEY = 'COUPON_DUAL_SCOPE_OVERRIDES';

export const COUPON_LEGACY_SELECT = {
  id: true,
  code: true,
  name: true,
  description: true,
  couponType: true,
  discountType: true,
  discountValue: true,
  maxDiscount: true,
  minimumOrderValue: true,
  stackable: true,
  allowedCategories: true,
  excludedCategories: true,
  startsAt: true,
  expiresAt: true,
  hasExpiration: true,
  maxUses: true,
  maxUsesPerCustomer: true,
  maxUsesPerDay: true,
  maxUsesPerMonth: true,
  currentUses: true,
  status: true,
  partnerId: true,
  campaign: true,
  requiresApproval: true,
  createdBy: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const COUPON_USAGE_LEGACY_SELECT = {
  id: true,
  couponId: true,
  partnerId: true,
  reservationId: true,
  resNumber: true,
  couponCodeSnapshot: true,
  discountTypeSnapshot: true,
  discountValueSnapshot: true,
  originalValue: true,
  discountAmount: true,
  finalValue: true,
  customerEmail: true,
  customerNamePartial: true,
  commissionAmount: true,
  status: true,
  usedAt: true,
} as const;

const REQUIRED_COUPON_COLUMNS = [
  'nationalDiscountPercent',
  'internationalDiscountPercent',
  'requirePremiumForInternational',
  'applyOnlyToBaseRate',
];

const REQUIRED_USAGE_COLUMNS = [
  'scopeSnapshot',
  'baseRateValue',
  'appliedPercent',
  'premiumTariffApplied',
];

const DDL_STATEMENTS = [
  `ALTER TABLE "Coupon" ADD COLUMN IF NOT EXISTS "nationalDiscountPercent" DOUBLE PRECISION`,
  `ALTER TABLE "Coupon" ADD COLUMN IF NOT EXISTS "internationalDiscountPercent" DOUBLE PRECISION`,
  `ALTER TABLE "Coupon" ADD COLUMN IF NOT EXISTS "requirePremiumForInternational" BOOLEAN NOT NULL DEFAULT true`,
  `ALTER TABLE "Coupon" ADD COLUMN IF NOT EXISTS "applyOnlyToBaseRate" BOOLEAN NOT NULL DEFAULT true`,
  `ALTER TABLE "CouponUsage" ADD COLUMN IF NOT EXISTS "scopeSnapshot" TEXT`,
  `ALTER TABLE "CouponUsage" ADD COLUMN IF NOT EXISTS "baseRateValue" DOUBLE PRECISION`,
  `ALTER TABLE "CouponUsage" ADD COLUMN IF NOT EXISTS "appliedPercent" DOUBLE PRECISION`,
  `ALTER TABLE "CouponUsage" ADD COLUMN IF NOT EXISTS "premiumTariffApplied" BOOLEAN NOT NULL DEFAULT false`,
];

const CACHE_RETRY_TTL_MS = 60_000;

let cachedCaps: CouponSchemaCapabilities | null = null;
let cachedAt = 0;
let pendingCapsPromise: Promise<CouponSchemaCapabilities> | null = null;

async function inspectSchemaCapabilities(client: PrismaClient): Promise<CouponSchemaCapabilities> {
  try {
    const rows = await client.$queryRaw<Array<{ table_name: string; column_name: string }>>`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name IN ('Coupon', 'CouponUsage')
        AND column_name IN (
          'nationalDiscountPercent',
          'internationalDiscountPercent',
          'requirePremiumForInternational',
          'applyOnlyToBaseRate',
          'scopeSnapshot',
          'baseRateValue',
          'appliedPercent',
          'premiumTariffApplied'
        )
    `;
    const couponCols = new Set(rows.filter((r) => r.table_name === 'Coupon').map((r) => r.column_name));
    const usageCols = new Set(rows.filter((r) => r.table_name === 'CouponUsage').map((r) => r.column_name));
    return {
      hasCouponDualColumns: REQUIRED_COUPON_COLUMNS.every((c) => couponCols.has(c)),
      hasUsageDualColumns: REQUIRED_USAGE_COLUMNS.every((c) => usageCols.has(c)),
    };
  } catch (err: any) {
    console.warn('[CouponColumns] Falha ao consultar information_schema:', err?.message);
    return { hasCouponDualColumns: false, hasUsageDualColumns: false };
  }
}

async function runDdlStatements(client: PrismaClient): Promise<void> {
  for (const sql of DDL_STATEMENTS) {
    try {
      await client.$executeRawUnsafe(sql);
    } catch (err: any) {
      console.warn('[CouponColumns] Aviso DDL individual:', err?.message);
    }
  }
}

/**
 * Garante de forma idempotente em runtime que as novas colunas de cupom
 * existam no PostgreSQL (tentando também via DIRECT_URL quando aplicável) e
 * retorna as capacidades reais do schema para fallback seguro contra P2022.
 */
export async function ensureCouponColumns(): Promise<CouponSchemaCapabilities> {
  if (cachedCaps && cachedCaps.hasCouponDualColumns && cachedCaps.hasUsageDualColumns) {
    return cachedCaps;
  }
  if (cachedCaps && Date.now() - cachedAt < CACHE_RETRY_TTL_MS) {
    return cachedCaps;
  }
  if (pendingCapsPromise) return pendingCapsPromise;

  pendingCapsPromise = (async () => {
    let caps = await inspectSchemaCapabilities(prisma);

    if (!caps.hasCouponDualColumns || !caps.hasUsageDualColumns) {
      await runDdlStatements(prisma);
      caps = await inspectSchemaCapabilities(prisma);
    }

    if (
      (!caps.hasCouponDualColumns || !caps.hasUsageDualColumns) &&
      process.env.DIRECT_URL &&
      process.env.DIRECT_URL !== process.env.DATABASE_URL
    ) {
      const directClient = new PrismaClient({
        datasources: { db: { url: process.env.DIRECT_URL } },
      });
      try {
        await runDdlStatements(directClient);
        caps = await inspectSchemaCapabilities(directClient);
      } catch (err: any) {
        console.warn('[CouponColumns] Falha no fallback DIRECT_URL:', err?.message);
      } finally {
        await directClient.$disconnect().catch(() => {});
      }
    }

    cachedCaps = caps;
    cachedAt = Date.now();
    return caps;
  })()
    .catch((err: any) => {
      console.warn('[CouponColumns] Erro ao verificar colunas:', err?.message);
      return { hasCouponDualColumns: false, hasUsageDualColumns: false };
    })
    .finally(() => {
      pendingCapsPromise = null;
    });

  return pendingCapsPromise;
}

export async function readCouponDualOverrides(): Promise<Record<string, CouponDualOverride>> {
  try {
    const block = await prisma.contentBlock.findUnique({
      where: { key: COUPON_DUAL_OVERRIDES_KEY },
    });
    if (!block?.value_ptBR) return {};
    const parsed = JSON.parse(block.value_ptBR);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, CouponDualOverride>)
      : {};
  } catch {
    return {};
  }
}

export async function saveCouponDualOverride(
  couponId: string,
  code: string,
  data: CouponDualOverride
): Promise<void> {
  if (!couponId) return;
  try {
    const current = await readCouponDualOverrides();
    const prev = current[couponId] || {};
    const nextMap: Record<string, CouponDualOverride> = {
      ...current,
      [couponId]: {
        code: String(code || data.code || prev.code || '').toUpperCase().trim(),
        nationalDiscountPercent:
          data.nationalDiscountPercent !== undefined
            ? data.nationalDiscountPercent
            : (prev.nationalDiscountPercent ?? null),
        internationalDiscountPercent:
          data.internationalDiscountPercent !== undefined
            ? data.internationalDiscountPercent
            : (prev.internationalDiscountPercent ?? null),
        requirePremiumForInternational:
          data.requirePremiumForInternational !== undefined
            ? Boolean(data.requirePremiumForInternational)
            : (prev.requirePremiumForInternational ?? true),
        applyOnlyToBaseRate:
          data.applyOnlyToBaseRate !== undefined
            ? Boolean(data.applyOnlyToBaseRate)
            : (prev.applyOnlyToBaseRate ?? true),
      },
    };
    const serialized = JSON.stringify(nextMap);
    await prisma.contentBlock.upsert({
      where: { key: COUPON_DUAL_OVERRIDES_KEY },
      update: { value_ptBR: serialized },
      create: { key: COUPON_DUAL_OVERRIDES_KEY, value_ptBR: serialized },
    });
  } catch (err: any) {
    console.warn('[CouponColumns] Aviso ao gravar override em ContentBlock:', err?.message);
  }
}

export function mergeCouponDualFields<T extends Record<string, any>>(
  coupon: T,
  overrides: Record<string, CouponDualOverride>
): T & {
  nationalDiscountPercent: number | null;
  internationalDiscountPercent: number | null;
  requirePremiumForInternational: boolean;
  applyOnlyToBaseRate: boolean;
} {
  const codeKey = coupon?.code ? String(coupon.code).toUpperCase().trim() : '';
  const ov =
    (coupon?.id && overrides?.[coupon.id]) ||
    (codeKey
      ? Object.values(overrides || {}).find(
          (entry) => String(entry?.code || '').toUpperCase().trim() === codeKey
        )
      : undefined);

  const nat =
    coupon?.nationalDiscountPercent !== undefined
      ? coupon.nationalDiscountPercent
      : ov?.nationalDiscountPercent !== undefined
        ? ov.nationalDiscountPercent
        : null;

  const intl =
    coupon?.internationalDiscountPercent !== undefined
      ? coupon.internationalDiscountPercent
      : ov?.internationalDiscountPercent !== undefined
        ? ov.internationalDiscountPercent
        : null;

  const reqPrem =
    typeof coupon?.requirePremiumForInternational === 'boolean'
      ? coupon.requirePremiumForInternational
      : typeof ov?.requirePremiumForInternational === 'boolean'
        ? ov.requirePremiumForInternational
        : true;

  const baseOnly =
    typeof coupon?.applyOnlyToBaseRate === 'boolean'
      ? coupon.applyOnlyToBaseRate
      : typeof ov?.applyOnlyToBaseRate === 'boolean'
        ? ov.applyOnlyToBaseRate
        : true;

  return {
    ...coupon,
    nationalDiscountPercent: nat,
    internationalDiscountPercent: intl,
    requirePremiumForInternational: reqPrem,
    applyOnlyToBaseRate: baseOnly,
  };
}
