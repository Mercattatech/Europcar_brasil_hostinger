import { NextResponse } from 'next/server';
import { validateCoupon } from '@/lib/coupon/validateCoupon';
export const dynamic = 'force-dynamic';

// POST /api/coupons/validate — Validar cupom (público: Home, Passo 2/3 e Checkout)
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const numOrUndef = (v: any) => {
      if (v === undefined || v === null || v === '') return undefined;
      const n = parseFloat(String(v));
      return Number.isFinite(n) ? n : undefined;
    };

    const result = await validateCoupon({
      code: body.code,
      customerEmail: body.customerEmail,
      orderValue: numOrUndef(body.orderValue) ?? 0,
      carCategory: body.carCategory,
      scope: body.scope === 'NATIONAL' || body.scope === 'INTERNATIONAL' ? body.scope : undefined,
      stationCountry: body.stationCountry,
      pickupStation: body.pickupStation,
      baseRateBRL: numOrUndef(body.baseRateBRL),
      baseRateLocal: numOrUndef(body.baseRateLocal),
      appliedMarkupPercent: numOrUndef(body.appliedMarkupPercent),
      isPremiumTariff: typeof body.isPremiumTariff === 'boolean' ? body.isPremiumTariff : undefined,
    });

    // Não expor dados internos do cupom para o público
    return NextResponse.json({
      valid: result.valid,
      eligible: result.eligible,
      ineligibleReason: result.ineligibleReason,
      code: result.coupon?.code || String(body.code || '').toUpperCase().trim(),
      scope: result.scope,
      discountAmount: result.discountAmount,
      discountBRL: result.discountAmount,
      discountLocal: result.discountLocal,
      baseRateBRL: numOrUndef(body.baseRateBRL) ?? 0,
      appliedMarkupBefore: numOrUndef(body.appliedMarkupPercent) ?? 0,
      finalValue: result.finalValue,
      discountLabel: result.discountLabel,
      benefitHeadline: result.benefitHeadline,
      nationalDiscountPercent: result.nationalDiscountPercent,
      internationalDiscountPercent: result.internationalDiscountPercent,
      requirePremiumForInternational: result.requirePremiumForInternational,
      applyOnlyToBaseRate: result.applyOnlyToBaseRate,
      appliedPercent: result.appliedPercent,
      effectiveMarkupAfter: result.effectiveMarkupAfter,
      discountType: result.coupon?.discountType || 'PERCENTAGE',
      discountValue: result.coupon?.discountValue ?? null,
      maxDiscount: result.coupon?.maxDiscount ?? null,
      message: result.message,
      errorCode: result.errorCode,
    });
  } catch (err: any) {
    console.error('[POST /api/coupons/validate] Erro:', err);
    return NextResponse.json({ valid: false, eligible: false, message: 'Erro ao validar cupom.', errorCode: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
