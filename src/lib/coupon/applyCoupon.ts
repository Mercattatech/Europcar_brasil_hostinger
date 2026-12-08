/**
 * applyCoupon() — Função central de aplicação de cupom.
 *
 * Após validação, registra o uso do cupom, atualiza contadores
 * e gera comissão se aplicável.
 * Usa transação atômica para evitar race conditions.
 */

import prisma from '@/lib/prisma';
import {
  ensureCouponColumns,
  COUPON_LEGACY_SELECT,
  COUPON_USAGE_LEGACY_SELECT,
  readCouponDualOverrides,
  mergeCouponDualFields,
  readPartnerCommissionOverrides,
  mergePartnerCommissionFields,
  resolvePartnerCommissionValue,
  insertCouponUsageLegacy,
} from './ensureCouponColumns';
import { validateCoupon, ValidateCouponResult } from './validateCoupon';
import { resolveStationScope, type CouponScope } from './couponPricing';

export interface ApplyCouponInput {
  code: string;
  customerEmail: string;
  customerName?: string;
  reservationId?: string;
  resNumber?: string;
  orderValue: number;
  carCategory?: string;
  scope?: CouponScope;
  stationCountry?: string;
  pickupStation?: string;
  baseRateBRL?: number;
  appliedMarkupPercent?: number;
  isPremiumTariff?: boolean;
  discountAmountOverride?: number;
  skipRevalidation?: boolean;
}

export interface ApplyCouponResult extends ValidateCouponResult {
  usageId?: string;
  commissionId?: string;
}

/** Mascara nome para LGPD: "Matheus Conti" → "Mat*** C***" */
function maskName(name: string): string {
  return name.split(' ').map(part => {
    if (part.length <= 2) return part;
    return part.substring(0, 3) + '***';
  }).join(' ');
}

export async function applyCoupon(input: ApplyCouponInput): Promise<ApplyCouponResult> {
  const {
    code,
    customerEmail,
    customerName,
    reservationId,
    resNumber,
    orderValue,
    carCategory,
    scope,
    stationCountry,
    pickupStation,
    baseRateBRL,
    appliedMarkupPercent,
    isPremiumTariff,
    discountAmountOverride,
    skipRevalidation,
  } = input;

  const caps = await ensureCouponColumns();

  // 1. Validar primeiro
  let validation = await validateCoupon({
    code,
    customerEmail,
    orderValue,
    carCategory,
    scope,
    stationCountry,
    pickupStation,
    baseRateBRL,
    appliedMarkupPercent,
    isPremiumTariff,
  });

  if ((!validation.valid || !validation.eligible) && skipRevalidation) {
    // Caso o checkout já tenha validado e concluído pagamento/reserva, evita falhar na rechecagem pós-pagamento
    const upperCode = code.toUpperCase().trim();
    const rawCpn: any = caps.hasCouponDualColumns
      ? await prisma.coupon.findUnique({ where: { code: upperCode }, include: { partner: true } })
      : await prisma.coupon.findUnique({
          where: { code: upperCode },
          select: { ...COUPON_LEGACY_SELECT, partner: true },
        });
    if (rawCpn) {
      const mergedCpn: any = caps.hasCouponDualColumns
        ? rawCpn
        : mergeCouponDualFields(rawCpn, await readCouponDualOverrides());
      validation = {
        ...validation,
        valid: true,
        eligible: true,
        coupon: mergedCpn,
        partner: mergedCpn.partner || undefined,
      };
    }
  }

  if (!validation.valid || !validation.eligible) {
    return { ...validation };
  }

  const coupon = validation.coupon!;
  const rawPartner = validation.partner || coupon.partner || null;
  const partner = rawPartner
    ? mergePartnerCommissionFields(rawPartner, await readPartnerCommissionOverrides())
    : null;
  const effectiveScope: CouponScope =
    validation.scope || scope || resolveStationScope(stationCountry, pickupStation);
  const partnerCommValue = resolvePartnerCommissionValue(partner, effectiveScope);
  const effectiveDiscount =
    typeof discountAmountOverride === 'number' && discountAmountOverride >= 0
      ? Math.round(Math.min(discountAmountOverride, orderValue) * 100) / 100
      : validation.discountAmount;
  const effectiveFinalValue = Math.max(0, Math.round((orderValue - effectiveDiscount) * 100) / 100);

  // 2. Aplicar em transação atômica (evita race condition)
  try {
    const result = await prisma.$transaction(async (tx) => {
      const freshCoupon = await tx.coupon.findUnique({
        where: { id: coupon.id },
        select: { id: true, maxUses: true, currentUses: true },
      });
      if (!freshCoupon) throw new Error('Cupom não encontrado');
      if (freshCoupon.maxUses !== null && freshCoupon.maxUses !== undefined && freshCoupon.currentUses >= freshCoupon.maxUses) {
        throw new Error('LIMIT_REACHED');
      }

      await tx.coupon.update({
        where: { id: coupon.id },
        data: { currentUses: { increment: 1 } },
        select: { id: true },
      });

      // Calcular comissão conforme escopo (Brasil vs Internacional)
      let commissionAmount = 0;
      if (partner?.commissionEnabled && partnerCommValue > 0) {
        const base = partner.commissionBase === 'GROSS' ? orderValue
          : partner.commissionBase === 'NET' ? effectiveFinalValue
          : partner.commissionBase === 'PAID' ? effectiveFinalValue
          : partnerCommValue; // FIXED

        if (partner.commissionType === 'PERCENTAGE') {
          commissionAmount = Math.round(base * (partnerCommValue / 100) * 100) / 100;
        } else {
          commissionAmount = Math.round(partnerCommValue * 100) / 100;
        }
      }

      const usageData: any = {
        couponId: coupon.id,
        partnerId: partner?.id || null,
        reservationId: reservationId || null,
        resNumber: resNumber || null,
        couponCodeSnapshot: coupon.code,
        discountTypeSnapshot: coupon.discountType,
        discountValueSnapshot: validation.appliedPercent || coupon.discountValue,
        originalValue: orderValue,
        discountAmount: effectiveDiscount,
        finalValue: effectiveFinalValue,
        customerEmail: customerEmail?.toLowerCase() || null,
        customerNamePartial: customerName ? maskName(customerName) : null,
        commissionAmount,
        status: coupon.discountType === 'FREE' ? 'COURTESY' : 'CONFIRMED',
      };
      if (caps.hasUsageDualColumns) {
        usageData.scopeSnapshot = validation.scope || scope || null;
        usageData.baseRateValue = baseRateBRL ?? orderValue;
        usageData.appliedPercent = validation.appliedPercent || null;
        usageData.premiumTariffApplied = Boolean(isPremiumTariff);
      }

      // Criar CouponUsage com snapshot completo (fallback SQL legado se colunas novas ainda não existem)
      const usage = caps.hasUsageDualColumns
        ? await tx.couponUsage.create({
            data: usageData,
            select: { id: true },
          })
        : await insertCouponUsageLegacy(tx, usageData);

      // Criar comissão se aplicável
      let commissionRecord = null;
      if (partner?.commissionEnabled && commissionAmount > 0) {
        const releaseDelay = partner.commissionReleaseDelayDays || 7;
        const availableAt = new Date();
        availableAt.setDate(availableAt.getDate() + releaseDelay);

        commissionRecord = await tx.commission.create({
          data: {
            partnerId: partner.id,
            couponId: coupon.id,
            couponUsageId: usage.id,
            amount: commissionAmount,
            status: 'FORECAST',
            availableAt,
          },
        });
      }

      await tx.couponAuditLog.create({
        data: {
          couponId: coupon.id,
          action: 'USED',
          newData: {
            usageId: usage.id,
            customerEmail: customerEmail?.toLowerCase(),
            orderValue,
            baseRateValue: baseRateBRL ?? orderValue,
            scope: validation.scope || scope,
            appliedPercent: validation.appliedPercent,
            premiumTariffApplied: Boolean(isPremiumTariff),
            discountAmount: effectiveDiscount,
            finalValue: effectiveFinalValue,
            resNumber,
          },
        },
      });

      return { usage, commissionRecord };
    });

    return {
      ...validation,
      discountAmount: effectiveDiscount,
      finalValue: effectiveFinalValue,
      usageId: result.usage.id,
      commissionId: result.commissionRecord?.id,
    };
  } catch (err: any) {
    if (err.message === 'LIMIT_REACHED') {
      return {
        valid: false,
        eligible: false,
        originalValue: orderValue,
        discountAmount: 0,
        discountLocal: 0,
        finalValue: orderValue,
        discountLabel: '',
        nationalDiscountPercent: validation.nationalDiscountPercent,
        internationalDiscountPercent: validation.internationalDiscountPercent,
        requirePremiumForInternational: validation.requirePremiumForInternational,
        applyOnlyToBaseRate: validation.applyOnlyToBaseRate,
        appliedPercent: 0,
        message: 'Este cupom acabou de atingir o limite de utilizações.',
        errorCode: 'RACE_CONDITION_LIMIT',
      };
    }
    console.error('[applyCoupon] Erro:', err);
    return {
      valid: false,
      eligible: false,
      originalValue: orderValue,
      discountAmount: 0,
      discountLocal: 0,
      finalValue: orderValue,
      discountLabel: '',
      nationalDiscountPercent: validation.nationalDiscountPercent,
      internationalDiscountPercent: validation.internationalDiscountPercent,
      requirePremiumForInternational: validation.requirePremiumForInternational,
      applyOnlyToBaseRate: validation.applyOnlyToBaseRate,
      appliedPercent: 0,
      message: 'Erro ao aplicar cupom. Tente novamente.',
      errorCode: 'INTERNAL_ERROR',
    };
  }
}

/**
 * revokeUsage() — Estorno / cancelamento de uso de cupom.
 * Reverte o contador e cancela comissão associada.
 */
export async function revokeUsage(usageId: string): Promise<{ success: boolean; message: string }> {
  try {
    const usage = await prisma.couponUsage.findUnique({
      where: { id: usageId },
      select: { ...COUPON_USAGE_LEGACY_SELECT, commissions: true },
    });

    if (!usage) return { success: false, message: 'Utilização não encontrada.' };
    if (usage.status === 'CANCELLED' || usage.status === 'REFUNDED') {
      return { success: false, message: 'Esta utilização já foi cancelada/estornada.' };
    }

    await prisma.$transaction(async (tx) => {
      await tx.couponUsage.update({
        where: { id: usageId },
        data: { status: 'CANCELLED' },
        select: { id: true },
      });

      await tx.coupon.update({
        where: { id: usage.couponId },
        data: { currentUses: { decrement: 1 } },
        select: { id: true },
      });

      for (const comm of usage.commissions) {
        if (comm.status !== 'PAID') {
          await tx.commission.update({
            where: { id: comm.id },
            data: { status: 'CANCELLED' },
          });
        }
      }

      await tx.couponAuditLog.create({
        data: {
          couponId: usage.couponId,
          action: 'CANCELLED',
          newData: { usageId, resNumber: usage.resNumber },
        },
      });
    });

    return { success: true, message: 'Utilização estornada e comissão cancelada.' };
  } catch (err: any) {
    console.error('[revokeUsage] Erro:', err);
    return { success: false, message: 'Erro ao estornar utilização.' };
  }
}
