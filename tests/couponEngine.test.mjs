import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCouponDiscount,
  resolveStationScope,
  formatCouponSummaryLabel,
} from '../src/lib/coupon/couponPricing.ts';
import {
  mergeCouponDualFields,
  mergePartnerCommissionFields,
  resolvePartnerCommissionValue,
} from '../src/lib/coupon/ensureCouponColumns.ts';
import { computePaymentSplit } from '../src/lib/europcar/paymentSplit.ts';

function buildMxpt01Reservation({ isZeroExcess = true } = {}) {
  const onlineNetBRL = isZeroExcess ? 526.15 : 409.27;
  const onlineNetEur = isZeroExcess ? 83.91 : 65.27;
  const snowBRL = 183.60;
  const snowEur = 29.28;

  const lines = [
    {
      $: {
        chrgTy: '00001',
        auxK: '00001',
        chrgTyDesc: 'BASIC RENTAL',
        priceInBookingCurrency: '409.27',
        price: '65.27',
      },
      payer: { $: { ba: '73804373' } },
    },
    ...(isZeroExcess
      ? [
          {
            $: {
              chrgTy: 'ZERO_EXCESS',
              auxK: 'PREMUP',
              chrgTyDesc: 'PREMIUM PROTECTION ZERO EXCESS',
              priceInBookingCurrency: '116.88',
              price: '18.64',
            },
            payer: { $: { ba: '73804373' } },
          },
        ]
      : []),
    {
      $: {
        chrgTy: '00546',
        auxK: 'SNOW-IT',
        chrgTyDesc: 'SNOW CHAINS MANDATORY',
        priceInBookingCurrency: snowBRL.toFixed(2),
        price: snowEur.toFixed(2),
      },
      payer: { $: { dvrName: 'MATHEUS CONTI' } },
    },
  ];

  const totalRateBRL = (onlineNetBRL + snowBRL).toFixed(2);
  const totalRateEur = (onlineNetEur + snowEur).toFixed(2);

  return {
    $: { resNumber: 'TESTMXPT01', isPriceSecret: 'N' },
    quote: {
      $: {
        currency: 'EUR',
        bookingCurrency: 'BRL',
        totalRateEstimateInBookingCurrency: totalRateBRL,
        totalRateEstimateInRentingCurrency: totalRateEur,
      },
      chargeList: { chargeLine: lines },
      payerList: {
        payer: [
          {
            $: {
              ba: '73804373',
              dueToPayInBookingCurrency: onlineNetBRL.toFixed(2),
              dueToPayInRentingCurrency: onlineNetEur.toFixed(2),
            },
          },
          {
            $: {
              dvrName: 'MATHEUS CONTI',
              dueToPayInBookingCurrency: snowBRL.toFixed(2),
              dueToPayInRentingCurrency: snowEur.toFixed(2),
            },
          },
        ],
      },
      equipmentList: {
        equipment: [
          { $: { code: 'SNOW-IT', type: 'M', descr: 'Snow Chains' } },
        ],
      },
    },
  };
}

test('1. Internacional + Tarifa Premium + 60% markup + 10% cupom abate do markup no Base Rate', () => {
  const rule = {
    code: 'EUROPA10',
    discountType: 'PERCENTAGE',
    nationalDiscountPercent: 5,
    internationalDiscountPercent: 10,
    requirePremiumForInternational: true,
    applyOnlyToBaseRate: true,
  };

  assert.equal(resolveStationScope('IT', 'MXPT01'), 'INTERNATIONAL');

  const res = calculateCouponDiscount({
    rule,
    scope: 'INTERNATIONAL',
    baseRateBRL: 409.27,
    baseRateLocal: 65.27,
    appliedMarkupPercent: 60,
    isPremiumTariff: true,
  });

  assert.equal(res.eligible, true);
  assert.equal(res.scope, 'INTERNATIONAL');
  assert.equal(res.appliedPercent, 10);
  assert.equal(res.appliedMarkupBefore, 60);
  assert.equal(res.effectiveMarkupAfter, 50);
  assert.equal(res.discountBRL, 40.93);
  assert.equal(res.discountLocal, 6.53);
});

test('2. Cenário real XRS MXPT01 com computePaymentSplit (online cai 841,84 -> 800,91; SNOW-IT intacto)', () => {
  const reservation = buildMxpt01Reservation({ isZeroExcess: true });

  const couponEval = calculateCouponDiscount({
    rule: {
      code: 'EUROPA10',
      discountType: 'PERCENTAGE',
      nationalDiscountPercent: 5,
      internationalDiscountPercent: 10,
      requirePremiumForInternational: true,
    },
    scope: 'INTERNATIONAL',
    baseRateBRL: 409.27,
    baseRateLocal: 65.27,
    appliedMarkupPercent: 60,
    isPremiumTariff: true,
  });

  const withoutCoupon = computePaymentSplit(reservation, {
    onlineMarkupPercent: 60,
    isZeroExcess: true,
    logger: null,
  });

  const withCoupon = computePaymentSplit(reservation, {
    onlineMarkupPercent: 60,
    isZeroExcess: true,
    logger: null,
    coupon: {
      code: 'EUROPA10',
      scope: couponEval.scope,
      appliedPercent: couponEval.appliedPercent,
      discountBRL: couponEval.discountBRL,
      discountLocal: couponEval.discountLocal,
      baseRateNetBRL: 409.27,
      effectiveMarkupAfter: couponEval.effectiveMarkupAfter,
      isPremiumTariff: true,
    },
  });

  assert.ok(withoutCoupon?.online);
  assert.ok(withCoupon?.online);
  assert.ok(withCoupon?.counter);

  assert.equal(withoutCoupon.online.subtotalBRL, 841.84);
  assert.equal(withCoupon.online.subtotalBRL, 800.91);
  assert.equal(withCoupon.counter.subtotalBRL, 183.60);
  assert.equal(withCoupon.totalBRL, 984.51);
  assert.equal(withCoupon.coupon?.discountBRL, 40.93);
  assert.equal(withCoupon.coupon?.originalOnlineBRL, 841.84);
});

test('3. Internacional SEM Tarifa Premium fica inelegível (PREMIUM_REQUIRED)', () => {
  const res = calculateCouponDiscount({
    rule: {
      code: 'EUROPA10',
      discountType: 'PERCENTAGE',
      nationalDiscountPercent: 5,
      internationalDiscountPercent: 10,
      requirePremiumForInternational: true,
    },
    scope: 'INTERNATIONAL',
    baseRateBRL: 409.27,
    baseRateLocal: 65.27,
    appliedMarkupPercent: 60,
    isPremiumTariff: false,
  });

  assert.equal(res.eligible, false);
  assert.equal(res.ineligibleReason, 'PREMIUM_REQUIRED');
  assert.equal(res.discountBRL, 0);
  assert.equal(res.discountLocal, 0);
});

test('4. Proteção de piso do markup: 8% markup + 15% cupom limita em 8% (effectiveMarkupAfter = 0, nunca abaixo do NET)', () => {
  const reservation = buildMxpt01Reservation({ isZeroExcess: true });

  const couponEval = calculateCouponDiscount({
    rule: {
      code: 'SUPER15',
      discountType: 'PERCENTAGE',
      nationalDiscountPercent: 15,
      internationalDiscountPercent: 15,
      requirePremiumForInternational: true,
    },
    scope: 'INTERNATIONAL',
    baseRateBRL: 409.27,
    baseRateLocal: 65.27,
    appliedMarkupPercent: 8,
    isPremiumTariff: true,
  });

  assert.equal(couponEval.eligible, true);
  assert.equal(couponEval.appliedPercent, 8);
  assert.equal(couponEval.effectiveMarkupAfter, 0);

  const split = computePaymentSplit(reservation, {
    onlineMarkupPercent: 8,
    isZeroExcess: true,
    logger: null,
    coupon: {
      code: 'SUPER15',
      scope: 'INTERNATIONAL',
      appliedPercent: couponEval.appliedPercent,
      discountBRL: couponEval.discountBRL,
      discountLocal: couponEval.discountLocal,
    },
  });

  assert.ok(split?.online);
  assert.ok(split.online.subtotalBRL >= split.online.netSubtotalBRL);
  assert.ok(split.online.subtotalLocal >= split.online.netSubtotalLocal);
});

test('5. Nacional (Brasil GRU/BR) POA aplica percentual nacional apenas no Base Rate e não exige Premium', () => {
  assert.equal(resolveStationScope('BR', 'GRUT01'), 'NATIONAL');
  assert.equal(resolveStationScope('', 'GRUT01'), 'NATIONAL');

  const res = calculateCouponDiscount({
    rule: {
      code: 'BRASIL5',
      discountType: 'PERCENTAGE',
      nationalDiscountPercent: 5,
      internationalDiscountPercent: 12,
      requirePremiumForInternational: true,
    },
    scope: 'NATIONAL',
    baseRateBRL: 1000,
    baseRateLocal: 1000,
    appliedMarkupPercent: 0,
    isPremiumTariff: false,
  });

  assert.equal(res.eligible, true);
  assert.equal(res.scope, 'NATIONAL');
  assert.equal(res.appliedPercent, 5);
  assert.equal(res.discountBRL, 50);
});

test('6. Golden Rule e retrocompatibilidade: sem cupom computePaymentSplit não inclui split.coupon e cupons legados continuam funcionando', () => {
  const reservation = buildMxpt01Reservation({ isZeroExcess: true });
  const splitNoCoupon = computePaymentSplit(reservation, {
    onlineMarkupPercent: 60,
    isZeroExcess: true,
    logger: null,
  });

  assert.ok(splitNoCoupon);
  assert.equal(splitNoCoupon.coupon, undefined);
  assert.equal(splitNoCoupon.online?.subtotalBRL, 841.84);
  assert.equal(splitNoCoupon.totalBRL, 1025.44);

  const legacyRule = {
    code: 'LEGADO10',
    discountType: 'PERCENTAGE',
    discountValue: 10,
    nationalDiscountPercent: null,
    internationalDiscountPercent: null,
    requirePremiumForInternational: true,
  };
  assert.equal(formatCouponSummaryLabel(legacyRule), '10% OFF (Base Rate)');

  const legacyRes = calculateCouponDiscount({
    rule: legacyRule,
    scope: 'NATIONAL',
    baseRateBRL: 500,
    baseRateLocal: 500,
    appliedMarkupPercent: 0,
    isPremiumTariff: false,
  });
  assert.equal(legacyRes.eligible, true);
  assert.equal(legacyRes.appliedPercent, 10);
  assert.equal(legacyRes.discountBRL, 50);
});

test('7. Fallback de schema legado: mergeCouponDualFields aplica overrides por id ou código sem perder campos originais', () => {
  const legacyDbRow = {
    id: 'cpn_123',
    code: 'VERAO2026',
    name: 'Verão',
    discountType: 'PERCENTAGE',
    discountValue: 10,
  };

  const mergedById = mergeCouponDualFields(legacyDbRow, {
    cpn_123: {
      code: 'VERAO2026',
      nationalDiscountPercent: 7,
      internationalDiscountPercent: 12,
      requirePremiumForInternational: true,
      applyOnlyToBaseRate: true,
    },
  });

  assert.equal(mergedById.id, 'cpn_123');
  assert.equal(mergedById.nationalDiscountPercent, 7);
  assert.equal(mergedById.internationalDiscountPercent, 12);
  assert.equal(mergedById.requirePremiumForInternational, true);
  assert.equal(mergedById.applyOnlyToBaseRate, true);

  const mergedByCode = mergeCouponDualFields(
    { id: 'cpn_other', code: 'VERAO2026', discountType: 'PERCENTAGE', discountValue: 5 },
    {
      cpn_old: {
        code: 'VERAO2026',
        nationalDiscountPercent: 4,
        internationalDiscountPercent: 9,
        requirePremiumForInternational: false,
      },
    }
  );
  assert.equal(mergedByCode.nationalDiscountPercent, 4);
  assert.equal(mergedByCode.internationalDiscountPercent, 9);
  assert.equal(mergedByCode.requirePremiumForInternational, false);
});

test('8. Comissão dual do parceiro: Nacional vs Internacional com fallback legado', () => {
  const partner = mergePartnerCommissionFields(
    { id: 'prt_1', commissionEnabled: true, commissionType: 'PERCENTAGE', commissionValue: 5 },
    { prt_1: { nationalCommissionValue: 3, internationalCommissionValue: 8 } }
  );
  assert.equal(partner.nationalCommissionValue, 3);
  assert.equal(partner.internationalCommissionValue, 8);
  assert.equal(resolvePartnerCommissionValue(partner, 'NATIONAL'), 3);
  assert.equal(resolvePartnerCommissionValue(partner, 'INTERNATIONAL'), 8);

  const legacyPartner = mergePartnerCommissionFields(
    { id: 'prt_legacy', commissionEnabled: true, commissionType: 'PERCENTAGE', commissionValue: 6 },
    {}
  );
  assert.equal(resolvePartnerCommissionValue(legacyPartner, 'NATIONAL'), 6);
  assert.equal(resolvePartnerCommissionValue(legacyPartner, 'INTERNATIONAL'), 6);
});
