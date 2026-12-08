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

test('1. Internacional Pacote Premium (60% markup -> R$ 841,84) + 5% cupom = desconto exato R$ 42,09 (SNOW-IT intacto)', () => {
  const rule = {
    code: 'EUROPA5',
    discountType: 'PERCENTAGE',
    nationalDiscountPercent: 10,
    internationalDiscountPercent: 5,
    requirePremiumForInternational: false,
    applyOnlyToBaseRate: true,
  };

  assert.equal(resolveStationScope('IT', 'MXPT01'), 'INTERNATIONAL');

  // Pacote Premium NET = 526.15 BRL (83.91 EUR); com 60% markup = 841.84 BRL (134.26 EUR)
  const res = calculateCouponDiscount({
    rule,
    scope: 'INTERNATIONAL',
    baseRateBRL: 526.15,
    baseRateLocal: 83.91,
    appliedMarkupPercent: 60,
    isPremiumTariff: true,
  });

  assert.equal(res.eligible, true);
  assert.equal(res.scope, 'INTERNATIONAL');
  assert.equal(res.appliedPercent, 5);
  assert.equal(res.discountBRL, 42.09);
  assert.equal(res.discountLocal, 6.71);

  const reservation = buildMxpt01Reservation({ isZeroExcess: true });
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
      code: 'EUROPA5',
      scope: res.scope,
      appliedPercent: res.appliedPercent,
      discountBRL: res.discountBRL,
      discountLocal: res.discountLocal,
      baseRateNetBRL: 526.15,
      effectiveMarkupAfter: res.effectiveMarkupAfter,
      isPremiumTariff: true,
    },
  });

  assert.equal(withoutCoupon?.online?.subtotalBRL, 841.84);
  assert.equal(withCoupon?.online?.subtotalBRL, 799.75);
  assert.equal(withCoupon?.counter?.subtotalBRL, 183.60);
  assert.equal(withCoupon?.totalBRL, 983.35);
});

test('2. Internacional Pacote Básico (60% markup -> R$ 654,83) + 5% cupom = desconto exato R$ 32,74 (sem exigir Premium)', () => {
  const rule = {
    code: 'EUROPA5',
    discountType: 'PERCENTAGE',
    nationalDiscountPercent: 10,
    internationalDiscountPercent: 5,
    requirePremiumForInternational: false,
    applyOnlyToBaseRate: true,
  };

  // Pacote Básico NET = 409.27 BRL (65.27 EUR); com 60% markup = 654.83 BRL (104.43 EUR)
  const res = calculateCouponDiscount({
    rule,
    scope: 'INTERNATIONAL',
    baseRateBRL: 409.27,
    baseRateLocal: 65.27,
    appliedMarkupPercent: 60,
    isPremiumTariff: false,
  });

  assert.equal(res.eligible, true);
  assert.equal(res.appliedPercent, 5);
  assert.equal(res.discountBRL, 32.74);
  assert.equal(res.discountLocal, 5.22);

  const reservation = buildMxpt01Reservation({ isZeroExcess: false });
  const withCoupon = computePaymentSplit(reservation, {
    onlineMarkupPercent: 60,
    isZeroExcess: false,
    logger: null,
    coupon: {
      code: 'EUROPA5',
      scope: res.scope,
      appliedPercent: res.appliedPercent,
      discountBRL: res.discountBRL,
      discountLocal: res.discountLocal,
      baseRateNetBRL: 409.27,
      effectiveMarkupAfter: res.effectiveMarkupAfter,
      isPremiumTariff: false,
    },
  });

  assert.equal(withCoupon?.online?.subtotalBRL, 622.09);
  assert.equal(withCoupon?.counter?.subtotalBRL, 183.60);
  assert.equal(withCoupon?.totalBRL, 805.69);
});

test('3. Restrição opcional requirePremiumForInternational=true bloqueia pacote básico (PREMIUM_REQUIRED)', () => {
  const res = calculateCouponDiscount({
    rule: {
      code: 'EUROPA10',
      discountType: 'PERCENTAGE',
      nationalDiscountPercent: 10,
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

test('4. Proteção de piso do markup: 3% markup (venda R$ 541,93) + 10% cupom limita desconto em R$ 15,78 (nunca abaixo do NET R$ 526,15)', () => {
  const reservation = buildMxpt01Reservation({ isZeroExcess: true });

  const couponEval = calculateCouponDiscount({
    rule: {
      code: 'SUPER10',
      discountType: 'PERCENTAGE',
      nationalDiscountPercent: 10,
      internationalDiscountPercent: 10,
      requirePremiumForInternational: false,
    },
    scope: 'INTERNATIONAL',
    baseRateBRL: 526.15,
    baseRateLocal: 83.91,
    appliedMarkupPercent: 3,
    isPremiumTariff: true,
  });

  assert.equal(couponEval.eligible, true);
  assert.equal(couponEval.discountBRL, 15.78);
  assert.equal(couponEval.effectiveMarkupAfter, 0);

  const split = computePaymentSplit(reservation, {
    onlineMarkupPercent: 3,
    isZeroExcess: true,
    logger: null,
    coupon: {
      code: 'SUPER10',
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

test('5. Nacional (Brasil GRU/BR) POA aplica 10% diretamente nas diárias (R$ 1.000 -> desconto R$ 100)', () => {
  assert.equal(resolveStationScope('BR', 'GRUT01'), 'NATIONAL');
  assert.equal(resolveStationScope('', 'GRUT01'), 'NATIONAL');

  const res = calculateCouponDiscount({
    rule: {
      code: 'BRASIL10',
      discountType: 'PERCENTAGE',
      nationalDiscountPercent: 10,
      internationalDiscountPercent: 5,
      requirePremiumForInternational: false,
    },
    scope: 'NATIONAL',
    baseRateBRL: 1000,
    baseRateLocal: 1000,
    appliedMarkupPercent: 0,
    isPremiumTariff: false,
  });

  assert.equal(res.eligible, true);
  assert.equal(res.scope, 'NATIONAL');
  assert.equal(res.appliedPercent, 10);
  assert.equal(res.discountBRL, 100);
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
    requirePremiumForInternational: false,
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
      nationalDiscountPercent: 10,
      internationalDiscountPercent: 5,
      requirePremiumForInternational: false,
      applyOnlyToBaseRate: true,
    },
  });

  assert.equal(mergedById.id, 'cpn_123');
  assert.equal(mergedById.nationalDiscountPercent, 10);
  assert.equal(mergedById.internationalDiscountPercent, 5);
  assert.equal(mergedById.requirePremiumForInternational, false);
  assert.equal(mergedById.applyOnlyToBaseRate, true);

  const mergedByCode = mergeCouponDualFields(
    { id: 'cpn_other', code: 'VERAO2026', discountType: 'PERCENTAGE', discountValue: 5 },
    {
      cpn_old: {
        code: 'VERAO2026',
        nationalDiscountPercent: 4,
        internationalDiscountPercent: 9,
        requirePremiumForInternational: true,
      },
    }
  );
  assert.equal(mergedByCode.nationalDiscountPercent, 4);
  assert.equal(mergedByCode.internationalDiscountPercent, 9);
  assert.equal(mergedByCode.requirePremiumForInternational, true);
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
