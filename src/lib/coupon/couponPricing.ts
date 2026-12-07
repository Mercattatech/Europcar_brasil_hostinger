/**
 * couponPricing.ts — Motor puro e determinístico de elegibilidade e cálculo de cupons.
 *
 * Regras de negócio:
 * 1. Separação obrigatória de escopo:
 *    - NATIONAL (Brasil / POA): aplica % nacional diretamente sobre o Base Rate POA.
 *    - INTERNATIONAL (Exterior / ETO Pré-pago): exige Tarifa Premium (Franquia Zero) por padrão
 *      e abate o % internacional diretamente do markup aplicado sobre o Base Rate NET (trava em 0%).
 * 2. Incidência estrita no Base Rate: nunca aplica desconto em Franquia Zero, extras,
 *    proteções opcionais, taxa de aeroporto ou itens obrigatórios de balcão (ex: SNOW-IT).
 * 3. Retrocompatibilidade: cupons antigos sem nationalDiscountPercent/internationalDiscountPercent
 *    usam discountValue legado apenas se ambos os campos novos forem nulos/indefinidos.
 */

export type CouponScope = 'NATIONAL' | 'INTERNATIONAL';

export interface CouponRuleSnapshot {
  code: string;
  name?: string;
  discountType: string;
  discountValue?: number | null;
  nationalDiscountPercent?: number | null;
  internationalDiscountPercent?: number | null;
  maxDiscount?: number | null;
  requirePremiumForInternational?: boolean;
  applyOnlyToBaseRate?: boolean;
}

export interface CouponCalculationResult {
  eligible: boolean;
  ineligibleReason?:
    | 'SCOPE_NOT_SUPPORTED'
    | 'PREMIUM_REQUIRED'
    | 'ZERO_BASE_RATE'
    | 'NO_MARKUP_HEADROOM';
  scope: CouponScope;
  requestedPercent: number;
  appliedPercent: number;
  appliedMarkupBefore: number;
  effectiveMarkupAfter: number;
  baseRateBRL: number;
  baseRateLocal: number;
  discountBRL: number;
  discountLocal: number;
  benefitHeadline: string;
}

const BRAZIL_PREFIXES = [
  'BR', 'GRU', 'CGH', 'GIG', 'SDU', 'BSB', 'CNF', 'POA', 'SSA', 'REC', 'FOR',
  'CWB', 'FLN', 'VCP', 'NAT', 'MCZ', 'NVT', 'VIX', 'GYN', 'CGB', 'MAO', 'BEL',
  'IGU', 'AJU', 'JPA', 'SLZ', 'THE',
];

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export function resolveStationScope(stationCountry?: string, pickupStation?: string): CouponScope {
  const c = String(stationCountry || '').trim().toUpperCase();
  if (c === 'BR') return 'NATIONAL';
  if (c && c !== 'BR') return 'INTERNATIONAL';

  const st = String(pickupStation || '').trim().toUpperCase();
  if (!st) return 'NATIONAL';
  if (BRAZIL_PREFIXES.some((p) => st.startsWith(p))) return 'NATIONAL';
  return 'INTERNATIONAL';
}

export function hasDualScopeConfigured(rule: CouponRuleSnapshot): boolean {
  return rule.nationalDiscountPercent != null || rule.internationalDiscountPercent != null;
}

export function resolveCouponPercent(rule: CouponRuleSnapshot, scope: CouponScope): number {
  const dualConfigured = hasDualScopeConfigured(rule);
  if (dualConfigured) {
    const scoped =
      scope === 'NATIONAL' ? rule.nationalDiscountPercent : rule.internationalDiscountPercent;
    return Math.max(0, Number(scoped) || 0);
  }
  if (String(rule.discountType || '').toUpperCase() === 'PERCENTAGE') {
    return Math.max(0, Number(rule.discountValue) || 0);
  }
  return 0;
}

export function formatCouponSummaryLabel(rule: CouponRuleSnapshot): string {
  const dualConfigured = hasDualScopeConfigured(rule);
  if (!dualConfigured) {
    if (rule.discountType === 'FREE') return 'Cortesia (100% Base Rate)';
    if (rule.discountType === 'FIXED_VALUE') {
      return `R$ ${(Number(rule.discountValue) || 0).toFixed(2).replace('.', ',')} OFF (Base Rate)`;
    }
    return `${Number(rule.discountValue) || 0}% OFF (Base Rate)`;
  }

  const parts: string[] = [];
  const nat = Math.max(0, Number(rule.nationalDiscountPercent) || 0);
  const intl = Math.max(0, Number(rule.internationalDiscountPercent) || 0);
  if (nat > 0) parts.push(`🇧🇷 Brasil: ${nat}% OFF`);
  if (intl > 0) {
    parts.push(
      `🌍 Internacional: ${intl}% OFF${rule.requirePremiumForInternational !== false ? ' (Tarifa Premium)' : ''}`
    );
  }
  return parts.length > 0 ? parts.join(' • ') : 'Cupom promocional';
}

export function calculateCouponDiscount(params: {
  rule: CouponRuleSnapshot;
  scope: CouponScope;
  baseRateBRL: number;
  baseRateLocal?: number;
  appliedMarkupPercent?: number;
  isPremiumTariff?: boolean;
}): CouponCalculationResult {
  const { rule, scope } = params;
  const baseRateBRL = round2(Math.max(0, Number(params.baseRateBRL) || 0));
  const baseRateLocal = round2(Math.max(0, Number(params.baseRateLocal) || 0));
  const appliedMarkupBefore = round2(Math.max(0, Number(params.appliedMarkupPercent) || 0));
  const requestedPercent = resolveCouponPercent(rule, scope);
  const isLegacyFixedOrFree =
    !hasDualScopeConfigured(rule) &&
    (rule.discountType === 'FIXED_VALUE' || rule.discountType === 'FREE');

  const fail = (
    reason: CouponCalculationResult['ineligibleReason'],
    headline: string
  ): CouponCalculationResult => ({
    eligible: false,
    ineligibleReason: reason,
    scope,
    requestedPercent,
    appliedPercent: 0,
    appliedMarkupBefore,
    effectiveMarkupAfter: appliedMarkupBefore,
    baseRateBRL,
    baseRateLocal,
    discountBRL: 0,
    discountLocal: 0,
    benefitHeadline: headline,
  });

  if (requestedPercent <= 0 && !isLegacyFixedOrFree) {
    return fail(
      'SCOPE_NOT_SUPPORTED',
      scope === 'NATIONAL'
        ? `Cupom ${rule.code} válido apenas para reservas internacionais.`
        : `Cupom ${rule.code} válido apenas para reservas nacionais no Brasil.`
    );
  }

  if (
    scope === 'INTERNATIONAL' &&
    rule.requirePremiumForInternational !== false &&
    !params.isPremiumTariff
  ) {
    return fail(
      'PREMIUM_REQUIRED',
      `Cupom ${rule.code} exige a contratação da Tarifa Premium (Franquia Zero) para liberar ${requestedPercent}% OFF no aluguel.`
    );
  }

  if (baseRateBRL <= 0) {
    return fail('ZERO_BASE_RATE', `Cupom ${rule.code} aguardando cálculo de tarifa.`);
  }

  let appliedPercent = requestedPercent;
  let effectiveMarkupAfter = appliedMarkupBefore;
  let discountBRL = 0;
  let discountLocal = 0;

  if (isLegacyFixedOrFree) {
    if (rule.discountType === 'FREE') {
      discountBRL = baseRateBRL;
      discountLocal = baseRateLocal;
      appliedPercent = 100;
    } else {
      discountBRL = round2(Math.min(Math.max(0, Number(rule.discountValue) || 0), baseRateBRL));
      const ratio = baseRateBRL > 0 ? discountBRL / baseRateBRL : 0;
      discountLocal = round2(baseRateLocal * ratio);
      appliedPercent = baseRateBRL > 0 ? round2((discountBRL / baseRateBRL) * 100) : 0;
    }
    if (scope === 'INTERNATIONAL') {
      const maxMarkupBRL = round2(baseRateBRL * (appliedMarkupBefore / 100));
      if (discountBRL > maxMarkupBRL) {
        discountBRL = maxMarkupBRL;
        const ratio = baseRateBRL > 0 ? discountBRL / baseRateBRL : 0;
        discountLocal = round2(baseRateLocal * ratio);
      }
      effectiveMarkupAfter = round2(Math.max(0, appliedMarkupBefore - appliedPercent));
    }
  } else if (scope === 'INTERNATIONAL') {
    if (appliedMarkupBefore <= 0) {
      return fail(
        'NO_MARKUP_HEADROOM',
        `Esta tarifa já está com valor líquido mínimo e não possui margem adicional para abatimento do cupom ${rule.code}.`
      );
    }
    const deductedPoints = round2(Math.min(appliedMarkupBefore, requestedPercent));
    appliedPercent = deductedPoints;
    effectiveMarkupAfter = round2(Math.max(0, appliedMarkupBefore - deductedPoints));
    discountBRL = round2(baseRateBRL * (deductedPoints / 100));
    discountLocal = round2(baseRateLocal * (deductedPoints / 100));
  } else {
    // NATIONAL (Brasil POA)
    appliedPercent = requestedPercent;
    effectiveMarkupAfter = 0;
    discountBRL = round2(baseRateBRL * (requestedPercent / 100));
    discountLocal = round2(baseRateLocal * (requestedPercent / 100));
  }

  if (rule.maxDiscount && rule.maxDiscount > 0 && discountBRL > rule.maxDiscount) {
    const ratio = discountBRL > 0 ? rule.maxDiscount / discountBRL : 0;
    discountBRL = round2(rule.maxDiscount);
    discountLocal = round2(discountLocal * ratio);
  }

  discountBRL = Math.min(discountBRL, baseRateBRL);
  discountLocal = Math.min(discountLocal, baseRateLocal);

  const benefitHeadline =
    scope === 'INTERNATIONAL'
      ? `Cupom ${rule.code}: ${appliedPercent}% OFF no valor da locação (abatido do markup • Tarifa Premium)`
      : `Cupom ${rule.code}: ${appliedPercent}% OFF no valor da locação (Base Rate Brasil)`;

  return {
    eligible: true,
    scope,
    requestedPercent,
    appliedPercent,
    appliedMarkupBefore,
    effectiveMarkupAfter,
    baseRateBRL,
    baseRateLocal,
    discountBRL,
    discountLocal,
    benefitHeadline,
  };
}
