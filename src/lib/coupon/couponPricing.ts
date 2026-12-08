/**
 * couponPricing.ts — Motor puro e determinístico de elegibilidade e cálculo de cupons.
 *
 * Regras de negócio:
 * 1. Separação obrigatória de escopo:
 *    - NATIONAL (Brasil / POA): aplica % nacional diretamente sobre o valor das diárias / Base Rate POA.
 *    - INTERNATIONAL (Exterior / ETO Pré-pago): aplica % internacional diretamente sobre o valor
 *      de venda do pacote selecionado (Básico OU Premium), nunca em extras opcionais ou itens
 *      pagos no balcão (ex: SNOW-IT), mantendo trava de segurança para nunca vender abaixo do custo NET XRS.
 * 2. Incidência estrita no pacote/diárias: extras e proteções opcionais nunca recebem desconto.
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
  if (nat > 0) parts.push(`🇧🇷 Brasil: ${nat}% OFF nas diárias`);
  if (intl > 0) {
    parts.push(
      `🌍 Internacional: ${intl}% OFF no pacote${rule.requirePremiumForInternational === true ? ' (Tarifa Premium)' : ' (Básico e Premium)'}`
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
    rule.requirePremiumForInternational === true &&
    !params.isPremiumTariff
  ) {
    return fail(
      'PREMIUM_REQUIRED',
      `Cupom ${rule.code} exige a contratação da Tarifa Premium (Franquia Zero) para liberar ${requestedPercent}% OFF.`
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
    const packageSaleBRL =
      scope === 'INTERNATIONAL' && appliedMarkupBefore > 0
        ? round2(baseRateBRL * (1 + appliedMarkupBefore / 100))
        : baseRateBRL;
    const packageSaleLocal =
      scope === 'INTERNATIONAL' && appliedMarkupBefore > 0
        ? round2(baseRateLocal * (1 + appliedMarkupBefore / 100))
        : baseRateLocal;
    if (rule.discountType === 'FREE') {
      discountBRL = packageSaleBRL;
      discountLocal = packageSaleLocal;
      appliedPercent = 100;
    } else {
      discountBRL = round2(Math.min(Math.max(0, Number(rule.discountValue) || 0), packageSaleBRL));
      const ratio = packageSaleBRL > 0 ? discountBRL / packageSaleBRL : 0;
      discountLocal = round2(packageSaleLocal * ratio);
      appliedPercent = packageSaleBRL > 0 ? round2((discountBRL / packageSaleBRL) * 100) : 0;
    }
    if (scope === 'INTERNATIONAL') {
      const maxHeadroomBRL = Math.max(0, round2(packageSaleBRL - baseRateBRL));
      if (discountBRL > maxHeadroomBRL) {
        discountBRL = maxHeadroomBRL;
        const ratio = packageSaleBRL > 0 ? discountBRL / packageSaleBRL : 0;
        discountLocal = round2(packageSaleLocal * ratio);
        appliedPercent = packageSaleBRL > 0 ? round2((discountBRL / packageSaleBRL) * 100) : 0;
      }
      effectiveMarkupAfter =
        baseRateBRL > 0
          ? round2(Math.max(0, ((packageSaleBRL - discountBRL) / baseRateBRL - 1) * 100))
          : 0;
    }
  } else if (scope === 'INTERNATIONAL') {
    if (appliedMarkupBefore <= 0) {
      return fail(
        'NO_MARKUP_HEADROOM',
        `Esta tarifa já está com valor líquido mínimo e não possui margem adicional para abatimento do cupom ${rule.code}.`
      );
    }
    // Aplica % direto sobre o valor de venda do pacote selecionado (Básico ou Premium),
    // respeitando a trava de piso para nunca vender abaixo do custo líquido XRS (NET).
    const packageSaleBRL = round2(baseRateBRL * (1 + appliedMarkupBefore / 100));
    const packageSaleLocal = round2(baseRateLocal * (1 + appliedMarkupBefore / 100));
    const maxHeadroomBRL = Math.max(0, round2(packageSaleBRL - baseRateBRL));
    const maxHeadroomLocal = Math.max(0, round2(packageSaleLocal - baseRateLocal));

    const rawDiscountBRL = round2(packageSaleBRL * (requestedPercent / 100));
    const rawDiscountLocal = round2(packageSaleLocal * (requestedPercent / 100));

    discountBRL = round2(Math.min(rawDiscountBRL, maxHeadroomBRL));
    discountLocal = round2(Math.min(rawDiscountLocal, maxHeadroomLocal));

    appliedPercent = packageSaleBRL > 0 ? round2((discountBRL / packageSaleBRL) * 100) : 0;
    effectiveMarkupAfter =
      baseRateBRL > 0
        ? round2(Math.max(0, ((packageSaleBRL - discountBRL) / baseRateBRL - 1) * 100))
        : 0;
  } else {
    // NATIONAL (Brasil POA): % aplicado sobre o valor das diárias (Base Rate POA)
    appliedPercent = requestedPercent;
    effectiveMarkupAfter = 0;
    discountBRL = round2(baseRateBRL * (requestedPercent / 100));
    discountLocal = round2(baseRateLocal * (requestedPercent / 100));
  }

  const maxCapBaseBRL =
    scope === 'INTERNATIONAL' && appliedMarkupBefore > 0
      ? round2(baseRateBRL * (1 + appliedMarkupBefore / 100))
      : baseRateBRL;
  const maxCapBaseLocal =
    scope === 'INTERNATIONAL' && appliedMarkupBefore > 0
      ? round2(baseRateLocal * (1 + appliedMarkupBefore / 100))
      : baseRateLocal;

  if (rule.maxDiscount && rule.maxDiscount > 0 && discountBRL > rule.maxDiscount) {
    const ratio = discountBRL > 0 ? rule.maxDiscount / discountBRL : 0;
    discountBRL = round2(rule.maxDiscount);
    discountLocal = round2(discountLocal * ratio);
    if (scope === 'INTERNATIONAL' && maxCapBaseBRL > 0) {
      appliedPercent = round2((discountBRL / maxCapBaseBRL) * 100);
      effectiveMarkupAfter =
        baseRateBRL > 0
          ? round2(Math.max(0, ((maxCapBaseBRL - discountBRL) / baseRateBRL - 1) * 100))
          : 0;
    }
  }

  discountBRL = Math.min(discountBRL, maxCapBaseBRL);
  discountLocal = Math.min(discountLocal, maxCapBaseLocal);

  const benefitHeadline =
    scope === 'INTERNATIONAL'
      ? `Cupom ${rule.code}: ${appliedPercent}% OFF no pacote ${params.isPremiumTariff ? 'Premium (Franquia Zero)' : 'Básico'} pré-pago`
      : `Cupom ${rule.code}: ${appliedPercent}% OFF nas diárias (Brasil)`;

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
