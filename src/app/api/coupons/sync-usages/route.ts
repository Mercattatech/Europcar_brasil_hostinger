import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkAdmin } from '@/lib/checkAdmin';
import {
  ensureCouponColumns,
  COUPON_LEGACY_SELECT,
  COUPON_USAGE_LEGACY_SELECT,
  readPartnerCommissionOverrides,
  mergePartnerCommissionFields,
  resolvePartnerCommissionValue,
  insertCouponUsageLegacy,
} from '@/lib/coupon/ensureCouponColumns';
import { resolveStationScope } from '@/lib/coupon/couponPricing';
export const dynamic = 'force-dynamic';

function maskName(name: string): string {
  return String(name || '')
    .split(' ')
    .filter(Boolean)
    .map((part) => (part.length <= 2 ? part : part.substring(0, 3) + '***'))
    .join(' ');
}

function calcPartnerCommission(
  partner: any,
  originalValue: number,
  finalValue: number,
  scope?: string | null
): number {
  const rateVal = resolvePartnerCommissionValue(partner, scope);
  if (!partner?.commissionEnabled || rateVal <= 0) {
    return 0;
  }
  const base =
    partner.commissionBase === 'GROSS'
      ? originalValue
      : partner.commissionBase === 'NET' || partner.commissionBase === 'PAID'
        ? finalValue
        : rateVal;

  if (partner.commissionType === 'PERCENTAGE') {
    return Math.round(base * (rateVal / 100) * 100) / 100;
  }
  return Math.round(rateVal * 100) / 100;
}

// POST /api/coupons/sync-usages — Retrocompatível: sincroniza vendas de cupons e comissões faltantes a partir de LocalReservation
export async function POST() {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const caps = await ensureCouponColumns();
    const partnerOverrides = await readPartnerCommissionOverrides();

    // 1. Carregar reservas locais que mencionam couponData
    const candidateReservations = await prisma.$queryRaw<
      Array<{
        id: string;
        resNumber: string | null;
        amountInCents: any;
        status: string;
        customerData: any;
        createdAt: Date;
      }>
    >`
      SELECT "id", "resNumber", "amountInCents", "status", "customerData", "createdAt"
      FROM "LocalReservation"
      WHERE CAST("customerData" AS TEXT) ILIKE '%couponData%'
        AND "status" NOT IN ('CANCELLED', 'CANCELLED_GREENWAY')
      ORDER BY "createdAt" DESC
      LIMIT 300
    `;

    let syncedUsages = 0;
    let syncedCommissions = 0;

    for (const res of candidateReservations) {
      let parsed: any = null;
      try {
        parsed = typeof res.customerData === 'string' ? JSON.parse(res.customerData) : res.customerData;
      } catch {
        continue;
      }

      const couponData = parsed?.couponData;
      const code = String(couponData?.code || '').toUpperCase().trim();
      if (!code) continue;

      const coupon: any = await prisma.coupon.findUnique({
        where: { code },
        select: { ...COUPON_LEGACY_SELECT, partner: true },
      });
      if (!coupon) continue;

      const booking = parsed?.booking || {};
      const amountBRL = res.amountInCents ? Number(res.amountInCents) / 100 : 0;
      const discountBRL = Math.max(0, Number(couponData?.discountBRL) || 0);
      const baseRateBRL = Math.max(
        0,
        Number(couponData?.baseRateBRL) ||
          Number(booking?.coupon?.baseRateNetBRL) ||
          Number(booking?.car?.totalRateEstimateInBookingCurrency) ||
          amountBRL
      );
      const originalValue = Math.max(baseRateBRL, amountBRL + discountBRL, amountBRL);
      const finalValue = Math.max(0, Math.round((amountBRL > 0 ? amountBRL : originalValue - discountBRL) * 100) / 100);

      // Verificar se já existe CouponUsage para esta reserva
      const orClause: any[] = [{ reservationId: res.id }];
      if (res.resNumber) orClause.push({ resNumber: res.resNumber });
      const existingUsage: any = await prisma.couponUsage.findFirst({
        where: { OR: orClause },
        select: { ...COUPON_USAGE_LEGACY_SELECT, commissions: true },
      });

      const scope =
        couponData?.scope ||
        resolveStationScope(booking?.stationCountry, booking?.pickupStation);

      if (!existingUsage) {
        const partner = coupon.partner
          ? mergePartnerCommissionFields(coupon.partner, partnerOverrides)
          : null;
        const commAmt = calcPartnerCommission(partner, originalValue, finalValue, scope);
        const customerName = `${parsed?.nome || ''} ${parsed?.sobrenome || ''}`.trim();

        const usageData: any = {
          couponId: coupon.id,
          partnerId: partner?.id || null,
          reservationId: res.id,
          resNumber: res.resNumber || null,
          couponCodeSnapshot: coupon.code,
          discountTypeSnapshot: coupon.discountType,
          discountValueSnapshot: Number(couponData?.appliedPercent) || coupon.discountValue,
          originalValue,
          discountAmount: Math.min(discountBRL, originalValue),
          finalValue,
          customerEmail: parsed?.email ? String(parsed.email).toLowerCase() : null,
          customerNamePartial: customerName ? maskName(customerName) : null,
          commissionAmount: commAmt,
          status: coupon.discountType === 'FREE' ? 'COURTESY' : 'CONFIRMED',
          usedAt: res.createdAt,
        };

        if (caps.hasUsageDualColumns) {
          usageData.scopeSnapshot = scope;
          usageData.baseRateValue = baseRateBRL || originalValue;
          usageData.appliedPercent = Number(couponData?.appliedPercent) || null;
          usageData.premiumTariffApplied = Boolean(couponData?.isPremiumTariff);
        }

        await prisma.$transaction(async (tx) => {
          const usage = caps.hasUsageDualColumns
            ? await tx.couponUsage.create({
                data: usageData,
                select: { id: true },
              })
            : await insertCouponUsageLegacy(tx, usageData);

          await tx.coupon.update({
            where: { id: coupon.id },
            data: { currentUses: { increment: 1 } },
            select: { id: true },
          });

          syncedUsages++;

          if (partner?.commissionEnabled && commAmt > 0) {
            const releaseDelay = partner.commissionReleaseDelayDays || 7;
            const availableAt = new Date(res.createdAt);
            availableAt.setDate(availableAt.getDate() + releaseDelay);
            await tx.commission.create({
              data: {
                partnerId: partner.id,
                couponId: coupon.id,
                couponUsageId: usage.id,
                amount: commAmt,
                status: 'FORECAST',
                availableAt,
              },
            });
            syncedCommissions++;
          }
        });
      } else if (coupon.partner?.commissionEnabled) {
        // Caso o cupom tenha sido vinculado ao parceiro depois da venda, gera comissão faltante
        const partner = mergePartnerCommissionFields(coupon.partner, partnerOverrides);
        const hasCommission = (existingUsage.commissions || []).length > 0;
        if (!hasCommission) {
          const commAmt = calcPartnerCommission(
            partner,
            existingUsage.originalValue || originalValue,
            existingUsage.finalValue || finalValue,
            existingUsage.scopeSnapshot || scope
          );
          if (commAmt > 0) {
            const releaseDelay = partner.commissionReleaseDelayDays || 7;
            const availableAt = new Date(existingUsage.usedAt || res.createdAt);
            availableAt.setDate(availableAt.getDate() + releaseDelay);
            await prisma.$transaction(async (tx) => {
              await tx.couponUsage.update({
                where: { id: existingUsage.id },
                data: {
                  partnerId: partner.id,
                  commissionAmount: commAmt,
                },
                select: { id: true },
              });
              await tx.commission.create({
                data: {
                  partnerId: partner.id,
                  couponId: coupon.id,
                  couponUsageId: existingUsage.id,
                  amount: commAmt,
                  status: 'FORECAST',
                  availableAt,
                },
              });
            });
            syncedCommissions++;
          }
        }
      }
    }

    // 2. Também garante vínculo de comissão em CouponUsages já existentes cujo cupom tem parceiro com comissão mas ficou sem registro em Commission
    const orphanUsages = await prisma.couponUsage.findMany({
      where: {
        status: { notIn: ['CANCELLED', 'REFUNDED'] },
        commissions: { none: {} },
      },
      select: {
        ...COUPON_USAGE_LEGACY_SELECT,
        coupon: {
          select: { id: true, partner: true },
        },
      },
      take: 200,
    });

    for (const u of orphanUsages) {
      const rawPartner = u.coupon?.partner;
      if (!rawPartner?.commissionEnabled) continue;
      const partner = mergePartnerCommissionFields(rawPartner, partnerOverrides);
      const commAmt = calcPartnerCommission(partner, u.originalValue, u.finalValue, (u as any).scopeSnapshot);
      if (commAmt <= 0) continue;

      const releaseDelay = partner.commissionReleaseDelayDays || 7;
      const availableAt = new Date(u.usedAt);
      availableAt.setDate(availableAt.getDate() + releaseDelay);

      await prisma.$transaction(async (tx) => {
        await tx.couponUsage.update({
          where: { id: u.id },
          data: { partnerId: partner.id, commissionAmount: commAmt },
          select: { id: true },
        });
        await tx.commission.create({
          data: {
            partnerId: partner.id,
            couponId: u.couponId,
            couponUsageId: u.id,
            amount: commAmt,
            status: 'FORECAST',
            availableAt,
          },
        });
      });
      syncedCommissions++;
    }

    return NextResponse.json({
      ok: true,
      scanned: candidateReservations.length,
      syncedUsages,
      syncedCommissions,
    });
  } catch (err: any) {
    console.error('[POST /api/coupons/sync-usages] Erro:', err);
    return NextResponse.json(
      { error: err?.message || 'Erro ao sincronizar usos e comissões.' },
      { status: 500 }
    );
  }
}
