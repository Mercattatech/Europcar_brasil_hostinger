import crypto from 'crypto';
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
export const PARTNER_DUAL_COMMISSION_KEY = 'PARTNER_DUAL_COMMISSION_OVERRIDES';

export interface PartnerDualCommissionOverride {
  nationalCommissionValue?: number | null;
  internationalCommissionValue?: number | null;
}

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
  `ALTER TABLE "Coupon" ADD COLUMN IF NOT EXISTS "requirePremiumForInternational" BOOLEAN NOT NULL DEFAULT false`,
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
            : (prev.requirePremiumForInternational ?? false),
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
        : false;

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

export async function readPartnerCommissionOverrides(): Promise<
  Record<string, PartnerDualCommissionOverride>
> {
  try {
    const block = await prisma.contentBlock.findUnique({
      where: { key: PARTNER_DUAL_COMMISSION_KEY },
    });
    if (!block?.value_ptBR) return {};
    const parsed = JSON.parse(block.value_ptBR);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, PartnerDualCommissionOverride>)
      : {};
  } catch {
    return {};
  }
}

export async function savePartnerCommissionOverride(
  partnerId: string,
  data: PartnerDualCommissionOverride
): Promise<void> {
  if (!partnerId) return;
  try {
    const current = await readPartnerCommissionOverrides();
    const prev = current[partnerId] || {};
    const nextMap: Record<string, PartnerDualCommissionOverride> = {
      ...current,
      [partnerId]: {
        nationalCommissionValue:
          data.nationalCommissionValue !== undefined
            ? data.nationalCommissionValue
            : (prev.nationalCommissionValue ?? null),
        internationalCommissionValue:
          data.internationalCommissionValue !== undefined
            ? data.internationalCommissionValue
            : (prev.internationalCommissionValue ?? null),
      },
    };
    const serialized = JSON.stringify(nextMap);
    await prisma.contentBlock.upsert({
      where: { key: PARTNER_DUAL_COMMISSION_KEY },
      update: { value_ptBR: serialized },
      create: { key: PARTNER_DUAL_COMMISSION_KEY, value_ptBR: serialized },
    });
  } catch (err: any) {
    console.warn('[PartnerCommission] Aviso ao gravar override em ContentBlock:', err?.message);
  }
}

export async function deletePartnerCommissionOverride(partnerId: string): Promise<void> {
  if (!partnerId) return;
  try {
    const current = await readPartnerCommissionOverrides();
    if (!current[partnerId]) return;
    const nextMap = { ...current };
    delete nextMap[partnerId];
    const serialized = JSON.stringify(nextMap);
    await prisma.contentBlock.upsert({
      where: { key: PARTNER_DUAL_COMMISSION_KEY },
      update: { value_ptBR: serialized },
      create: { key: PARTNER_DUAL_COMMISSION_KEY, value_ptBR: serialized },
    });
  } catch { /* non-fatal */ }
}

export function mergePartnerCommissionFields<T extends Record<string, any>>(
  partner: T,
  overrides: Record<string, PartnerDualCommissionOverride>
): T & {
  nationalCommissionValue: number | null;
  internationalCommissionValue: number | null;
} {
  const ov = (partner?.id && overrides?.[partner.id]) || undefined;
  return {
    ...partner,
    nationalCommissionValue:
      ov?.nationalCommissionValue !== undefined ? ov.nationalCommissionValue : null,
    internationalCommissionValue:
      ov?.internationalCommissionValue !== undefined ? ov.internationalCommissionValue : null,
  };
}

export function resolvePartnerCommissionValue(
  partner: any,
  scope?: 'NATIONAL' | 'INTERNATIONAL' | string | null
): number {
  if (!partner) return 0;
  const hasDual =
    partner.nationalCommissionValue != null || partner.internationalCommissionValue != null;
  if (hasDual) {
    if (String(scope || '').toUpperCase() === 'NATIONAL') {
      return Math.max(0, Number(partner.nationalCommissionValue) || 0);
    }
    return Math.max(0, Number(partner.internationalCommissionValue) || 0);
  }
  return Math.max(0, Number(partner.commissionValue) || 0);
}

/**
 * Insere em "Coupon" usando exclusivamente as 27 colunas originais via SQL parametrizado.
 * Evita que o Prisma Client injete colunas novas com @default(...) no INSERT quando a tabela em produção ainda não recebeu a migration.
 */
export async function insertCouponLegacy(data: Record<string, any>): Promise<any> {
  const id = `cpn_${crypto.randomBytes(12).toString('hex')}`;
  const now = new Date();
  await prisma.$executeRaw`
    INSERT INTO "Coupon" (
      "id", "code", "name", "description", "couponType", "discountType",
      "discountValue", "maxDiscount", "minimumOrderValue", "stackable",
      "allowedCategories", "excludedCategories", "startsAt", "expiresAt",
      "hasExpiration", "maxUses", "maxUsesPerCustomer", "maxUsesPerDay",
      "maxUsesPerMonth", "currentUses", "status", "partnerId", "campaign",
      "requiresApproval", "createdBy", "createdAt", "updatedAt"
    ) VALUES (
      ${id},
      ${String(data.code)},
      ${String(data.name || data.code)},
      ${data.description ?? null},
      ${String(data.couponType || 'PROMOTIONAL')},
      ${String(data.discountType || 'PERCENTAGE')},
      ${data.discountValue ?? null},
      ${data.maxDiscount ?? null},
      ${data.minimumOrderValue ?? null},
      ${Boolean(data.stackable)},
      ${data.allowedCategories ?? null},
      ${data.excludedCategories ?? null},
      ${data.startsAt ?? null},
      ${data.expiresAt ?? null},
      ${Boolean(data.hasExpiration)},
      ${data.maxUses ?? null},
      ${data.maxUsesPerCustomer ?? 1},
      ${data.maxUsesPerDay ?? null},
      ${data.maxUsesPerMonth ?? null},
      ${Number(data.currentUses ?? 0)},
      ${String(data.status || 'DRAFT')},
      ${data.partnerId ?? null},
      ${data.campaign ?? null},
      ${Boolean(data.requiresApproval)},
      ${data.createdBy ?? null},
      ${now},
      ${now}
    )
  `;
  return prisma.coupon.findUnique({
    where: { id },
    select: { ...COUPON_LEGACY_SELECT, partner: true },
  });
}

/**
 * Insere em "CouponUsage" usando exclusivamente as 16 colunas originais via SQL parametrizado.
 * Evita que o Prisma Client injete "premiumTariffApplied" (@default(false)) no INSERT quando a coluna ainda não existe no banco.
 */
export async function insertCouponUsageLegacy(
  client: Pick<PrismaClient, '$executeRaw'>,
  data: Record<string, any>
): Promise<{ id: string }> {
  const id = `cuse_${crypto.randomBytes(12).toString('hex')}`;
  const usedAt = data.usedAt instanceof Date ? data.usedAt : new Date();
  await client.$executeRaw`
    INSERT INTO "CouponUsage" (
      "id", "couponId", "partnerId", "reservationId", "resNumber",
      "couponCodeSnapshot", "discountTypeSnapshot", "discountValueSnapshot",
      "originalValue", "discountAmount", "finalValue",
      "customerEmail", "customerNamePartial", "commissionAmount",
      "status", "usedAt"
    ) VALUES (
      ${id},
      ${String(data.couponId)},
      ${data.partnerId ?? null},
      ${data.reservationId ?? null},
      ${data.resNumber ?? null},
      ${String(data.couponCodeSnapshot)},
      ${data.discountTypeSnapshot ?? null},
      ${data.discountValueSnapshot ?? null},
      ${Number(data.originalValue ?? 0)},
      ${Number(data.discountAmount ?? 0)},
      ${Number(data.finalValue ?? 0)},
      ${data.customerEmail ?? null},
      ${data.customerNamePartial ?? null},
      ${data.commissionAmount ?? 0},
      ${String(data.status || 'CONFIRMED')},
      ${usedAt}
    )
  `;
  return { id };
}
