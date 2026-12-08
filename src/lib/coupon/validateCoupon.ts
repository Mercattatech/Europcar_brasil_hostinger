/**
 * validateCoupon() — Função central de validação de cupom.
 */

import prisma from '@/lib/prisma';
import {
  ensureCouponColumns,
  COUPON_LEGACY_SELECT,
  readCouponDualOverrides,
  mergeCouponDualFields,
} from './ensureCouponColumns';
import {
  calculateCouponDiscount,
  formatCouponSummaryLabel,
  hasDualScopeConfigured,
  resolveCouponPercent,
  resolveStationScope,
  type CouponRuleSnapshot,
  type CouponScope,
} from './couponPricing';

export interface ValidateCouponInput {
  code: string;
  customerEmail?: string;
  orderValue?: number;
  carCategory?: string;
  scope?: CouponScope;
  stationCountry?: string;
  pickupStation?: string;
  baseRateBRL?: number;
  baseRateLocal?: number;
  appliedMarkupPercent?: number;
  isPremiumTariff?: boolean;
}

export interface ValidateCouponResult {
  valid: boolean;
  eligible: boolean;
  ineligibleReason?: string;
  coupon?: any;
  partner?: any;
  scope?: CouponScope;
  originalValue: number;
  discountAmount: number;
  discountLocal: number;
  finalValue: number;
  discountLabel: string;
  benefitHeadline?: string;
  nationalDiscountPercent: number | null;
  internationalDiscountPercent: number | null;
  requirePremiumForInternational: boolean;
  applyOnlyToBaseRate: boolean;
  appliedPercent: number;
  effectiveMarkupAfter?: number;
  message: string;
  errorCode?: string;
}

export async function validateCoupon(input: ValidateCouponInput): Promise<ValidateCouponResult> {
  const {
    code,
    customerEmail,
    orderValue = 0,
    carCategory,
    stationCountry,
    pickupStation,
    baseRateBRL,
    baseRateLocal,
    appliedMarkupPercent,
    isPremiumTariff,
  } = input;

  const fail = (message: string, errorCode: string): ValidateCouponResult => ({
    valid: false,
    eligible: false,
    originalValue: orderValue,
    discountAmount: 0,
    discountLocal: 0,
    finalValue: orderValue,
    discountLabel: '',
    nationalDiscountPercent: null,
    internationalDiscountPercent: null,
    requirePremiumForInternational: true,
    applyOnlyToBaseRate: true,
    appliedPercent: 0,
    message,
    errorCode,
  });

  if (!code || code.trim().length === 0) {
    return fail('Código do cupom é obrigatório.', 'EMPTY_CODE');
  }

  const caps = await ensureCouponColumns();

  // 1. Cupom existe?
  const upperCode = code.toUpperCase().trim();
  const rawCoupon: any = caps.hasCouponDualColumns
    ? await prisma.coupon.findUnique({
        where: { code: upperCode },
        include: { partner: true },
      })
    : await prisma.coupon.findUnique({
        where: { code: upperCode },
        select: { ...COUPON_LEGACY_SELECT, partner: true },
      });

  if (!rawCoupon) {
    return fail('Cupom não encontrado.', 'NOT_FOUND');
  }

  const coupon: any = caps.hasCouponDualColumns
    ? rawCoupon
    : mergeCouponDualFields(rawCoupon, await readCouponDualOverrides());

  // 2. Está ativo?
  if (coupon.status !== 'ACTIVE') {
    const statusMessages: Record<string, string> = {
      DRAFT: 'Este cupom ainda não foi publicado.',
      SCHEDULED: 'Este cupom ainda não está disponível.',
      PAUSED: 'Este cupom está temporariamente pausado.',
      EXPIRED: 'Este cupom expirou.',
      BLOCKED: 'Este cupom foi bloqueado.',
      CLOSED: 'Este cupom foi encerrado.',
    };
    return fail(statusMessages[coupon.status] || 'Cupom indisponível.', 'INACTIVE');
  }

  const now = new Date();

  // 3. Já iniciou?
  if (coupon.startsAt && now < coupon.startsAt) {
    return fail('Este cupom ainda não está disponível.', 'NOT_STARTED');
  }

  // 4. Expirou?
  if (coupon.hasExpiration && coupon.expiresAt && now > coupon.expiresAt) {
    await prisma.coupon.update({
      where: { id: coupon.id },
      data: { status: 'EXPIRED' },
      select: { id: true },
    });
    return fail('Este cupom expirou.', 'EXPIRED');
  }

  // 5. Atingiu limite total?
  if (coupon.maxUses !== null && coupon.maxUses !== undefined && coupon.currentUses >= coupon.maxUses) {
    return fail('Este cupom atingiu o limite máximo de utilizações.', 'MAX_USES_REACHED');
  }

  // 6. Limite por cliente?
  if (customerEmail && coupon.maxUsesPerCustomer) {
    const customerUses = await prisma.couponUsage.count({
      where: {
        couponId: coupon.id,
        customerEmail: customerEmail.toLowerCase(),
        status: { notIn: ['CANCELLED', 'REFUNDED'] },
      },
    });
    if (customerUses >= coupon.maxUsesPerCustomer) {
      return fail('Você já utilizou este cupom o número máximo de vezes.', 'MAX_USES_PER_CUSTOMER');
    }
  }

  // 7. Limite diário?
  if (coupon.maxUsesPerDay) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const dailyUses = await prisma.couponUsage.count({
      where: {
        couponId: coupon.id,
        usedAt: { gte: startOfDay },
        status: { notIn: ['CANCELLED', 'REFUNDED'] },
      },
    });
    if (dailyUses >= coupon.maxUsesPerDay) {
      return fail('Este cupom atingiu o limite de uso para hoje.', 'MAX_DAILY_USES');
    }
  }

  // 8. Limite mensal?
  if (coupon.maxUsesPerMonth) {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);
    const monthlyUses = await prisma.couponUsage.count({
      where: {
        couponId: coupon.id,
        usedAt: { gte: startOfMonth },
        status: { notIn: ['CANCELLED', 'REFUNDED'] },
      },
    });
    if (monthlyUses >= coupon.maxUsesPerMonth) {
      return fail('Este cupom atingiu o limite de uso para este mês.', 'MAX_MONTHLY_USES');
    }
  }

  // 9. Valor mínimo?
  const checkOrderVal = baseRateBRL ?? orderValue;
  if (coupon.minimumOrderValue && checkOrderVal > 0 && checkOrderVal < coupon.minimumOrderValue) {
    return fail(
      `Valor mínimo do pedido para este cupom: R$ ${coupon.minimumOrderValue.toFixed(2).replace('.', ',')}`,
      'MIN_ORDER_VALUE'
    );
  }

  // 10. Categoria permitida?
  if (carCategory && coupon.allowedCategories) {
    try {
      const allowed: string[] = JSON.parse(coupon.allowedCategories);
      if (allowed.length > 0 && !allowed.includes(carCategory)) {
        return fail('Este cupom não é válido para a categoria selecionada.', 'CATEGORY_NOT_ALLOWED');
      }
    } catch { /* ignorar parse error */ }
  }
  if (carCategory && coupon.excludedCategories) {
    try {
      const excluded: string[] = JSON.parse(coupon.excludedCategories);
      if (excluded.includes(carCategory)) {
        return fail('Este cupom não é válido para a categoria selecionada.', 'CATEGORY_EXCLUDED');
      }
    } catch { /* ignorar parse error */ }
  }

  // 11. Requer aprovação?
  if (coupon.requiresApproval) {
    return fail('Este cupom requer autorização administrativa para uso.', 'REQUIRES_APPROVAL');
  }

  const rule: CouponRuleSnapshot = {
    code: coupon.code,
    name: coupon.name,
    discountType: coupon.discountType,
    discountValue: coupon.discountValue,
    nationalDiscountPercent: coupon.nationalDiscountPercent,
    internationalDiscountPercent: coupon.internationalDiscountPercent,
    maxDiscount: coupon.maxDiscount,
    requirePremiumForInternational: coupon.requirePremiumForInternational === true,
    applyOnlyToBaseRate: coupon.applyOnlyToBaseRate ?? true,
  };

  const resolvedScope: CouponScope | undefined =
    input.scope || (stationCountry || pickupStation ? resolveStationScope(stationCountry, pickupStation) : undefined);

  // Sem escopo informado (ex.: Home antes de selecionar destino) -> válido e exibe os dois benefícios configurados
  if (!resolvedScope) {
    const summaryLabel = formatCouponSummaryLabel(rule);
    return {
      valid: true,
      eligible: true,
      coupon,
      partner: coupon.partner || undefined,
      originalValue: checkOrderVal,
      discountAmount: 0,
      discountLocal: 0,
      finalValue: checkOrderVal,
      discountLabel: summaryLabel,
      benefitHeadline: `${summaryLabel} (locação do veículo).`,
      nationalDiscountPercent: coupon.nationalDiscountPercent ?? null,
      internationalDiscountPercent: coupon.internationalDiscountPercent ?? null,
      requirePremiumForInternational: rule.requirePremiumForInternational === true,
      applyOnlyToBaseRate: rule.applyOnlyToBaseRate !== false,
      appliedPercent: resolveCouponPercent(rule, 'INTERNATIONAL') || resolveCouponPercent(rule, 'NATIONAL'),
      message: `Cupom "${coupon.code}" ativado! Prossiga na pesquisa para ver os preços com desconto.`,
    };
  }

  const requestedPct = resolveCouponPercent(rule, resolvedScope);
  const isLegacyFixedOrFree =
    !hasDualScopeConfigured(rule) &&
    (coupon.discountType === 'FIXED_VALUE' || coupon.discountType === 'FREE');

  if (requestedPct <= 0 && !isLegacyFixedOrFree) {
    const msg =
      resolvedScope === 'NATIONAL'
        ? `O cupom "${coupon.code}" é válido apenas para reservas internacionais.`
        : `O cupom "${coupon.code}" é válido apenas para reservas nacionais no Brasil.`;
    return {
      ...fail(msg, 'SCOPE_NOT_SUPPORTED'),
      valid: false,
      eligible: false,
      ineligibleReason: 'SCOPE_NOT_SUPPORTED',
      scope: resolvedScope,
      nationalDiscountPercent: coupon.nationalDiscountPercent ?? null,
      internationalDiscountPercent: coupon.internationalDiscountPercent ?? null,
      requirePremiumForInternational: rule.requirePremiumForInternational === true,
      applyOnlyToBaseRate: rule.applyOnlyToBaseRate !== false,
    };
  }

  if (
    resolvedScope === 'INTERNATIONAL' &&
    rule.requirePremiumForInternational === true &&
    isPremiumTariff === false
  ) {
    return {
      ...fail(
        `O cupom "${coupon.code}" exige a contratação da Tarifa Premium (Franquia Zero) em reservas internacionais para aplicar ${requestedPct}% OFF.`,
        'PREMIUM_REQUIRED'
      ),
      valid: true,
      eligible: false,
      ineligibleReason: 'PREMIUM_REQUIRED',
      scope: resolvedScope,
      coupon,
      partner: coupon.partner || undefined,
      nationalDiscountPercent: coupon.nationalDiscountPercent ?? null,
      internationalDiscountPercent: coupon.internationalDiscountPercent ?? null,
      requirePremiumForInternational: true,
      applyOnlyToBaseRate: rule.applyOnlyToBaseRate !== false,
      discountLabel: `${requestedPct}% OFF (exige Tarifa Premium)`,
      benefitHeadline: `Adicione a Tarifa Premium (Franquia Zero) para ativar ${requestedPct}% OFF no pacote.`,
    };
  }

  // Pré-validação em página de seleção (sem valor base ainda)
  if (checkOrderVal <= 0) {
    const label =
      resolvedScope === 'INTERNATIONAL'
        ? `${requestedPct}% OFF no pacote (${rule.requirePremiumForInternational === true ? 'Tarifa Premium obrigatória' : 'Básico e Premium · Pré-pago'})`
        : `${requestedPct}% OFF nas diárias (Brasil)`;
    return {
      valid: true,
      eligible: true,
      coupon,
      partner: coupon.partner || undefined,
      scope: resolvedScope,
      originalValue: 0,
      discountAmount: 0,
      discountLocal: 0,
      finalValue: 0,
      discountLabel: label,
      benefitHeadline: label,
      nationalDiscountPercent: coupon.nationalDiscountPercent ?? null,
      internationalDiscountPercent: coupon.internationalDiscountPercent ?? null,
      requirePremiumForInternational: rule.requirePremiumForInternational === true,
      applyOnlyToBaseRate: rule.applyOnlyToBaseRate !== false,
      appliedPercent: requestedPct,
      message: `Cupom "${coupon.code}" válido: ${label}.`,
    };
  }

  const calc = calculateCouponDiscount({
    rule,
    scope: resolvedScope,
    baseRateBRL: checkOrderVal,
    baseRateLocal: baseRateLocal ?? 0,
    appliedMarkupPercent: appliedMarkupPercent ?? 0,
    isPremiumTariff: isPremiumTariff ?? (resolvedScope === 'NATIONAL'),
  });

  if (!calc.eligible) {
    return {
      ...fail(calc.benefitHeadline, calc.ineligibleReason || 'INELIGIBLE'),
      valid: true,
      eligible: false,
      ineligibleReason: calc.ineligibleReason,
      scope: resolvedScope,
      coupon,
      partner: coupon.partner || undefined,
      nationalDiscountPercent: coupon.nationalDiscountPercent ?? null,
      internationalDiscountPercent: coupon.internationalDiscountPercent ?? null,
      requirePremiumForInternational: rule.requirePremiumForInternational === true,
      applyOnlyToBaseRate: rule.applyOnlyToBaseRate !== false,
    };
  }

  const finalValue = Math.max(0, Math.round((checkOrderVal - calc.discountBRL) * 100) / 100);
  const discountLabel =
    resolvedScope === 'INTERNATIONAL'
      ? `${calc.appliedPercent}% OFF no pacote (-R$ ${calc.discountBRL.toFixed(2).replace('.', ',')})`
      : `${calc.appliedPercent}% OFF nas diárias (-R$ ${calc.discountBRL.toFixed(2).replace('.', ',')})`;

  return {
    valid: true,
    eligible: true,
    coupon,
    partner: coupon.partner || undefined,
    scope: resolvedScope,
    originalValue: checkOrderVal,
    discountAmount: calc.discountBRL,
    discountLocal: calc.discountLocal,
    finalValue,
    discountLabel,
    benefitHeadline: calc.benefitHeadline,
    nationalDiscountPercent: coupon.nationalDiscountPercent ?? null,
    internationalDiscountPercent: coupon.internationalDiscountPercent ?? null,
    requirePremiumForInternational: rule.requirePremiumForInternational !== false,
    applyOnlyToBaseRate: rule.applyOnlyToBaseRate !== false,
    appliedPercent: calc.appliedPercent,
    effectiveMarkupAfter: calc.effectiveMarkupAfter,
    message: `Cupom "${coupon.code}" aplicado! ${calc.benefitHeadline}`,
  };
}
