export const FORBIDDEN_ETO_CIDS = ['56935466', '56935495'] as const;

export interface PromotionRules {
  bannerEnabled: boolean;
  bannerText: string;
  ctaLabel: string;
  tariffScope: 'POA_ONLY';
  countries: string[];
  stations: string[];
  minDays: number | null;
  maxDays: number | null;
  pickupStartDate: string | null;
  pickupEndDate: string | null;
  termsText: string | null;
}

export interface PoaPromotionRecord {
  id: string;
  title: string;
  subtitle?: string | null;
  description?: string | null;
  discountValue?: number | null;
  imageUrl?: string | null;
  contractID?: string | null;
  startDate?: Date | string | null;
  endDate?: Date | string | null;
  isActive?: boolean;
  status?: string;
  rulesJson?: any;
  rules?: PromotionRules;
}

export interface PoaPromotionSearchContext {
  pickupStation: string;
  stationCountry?: string | null;
  pickupDate?: string | null;
  returnDate?: string | null;
  durationDays?: number;
  now?: Date;
}

export interface AppliedPoaPromoSummary {
  id: string;
  title: string;
  subtitle?: string | null;
  description?: string | null;
  contractID: string;
  advertisedDiscountPct: number | null;
  actualDiscountPct: number;
  regularBRL: number;
  regularLocal: number;
  promoBRL: number;
  promoLocal: number;
  savingsBRL: number;
  savingsLocal: number;
  termsText?: string | null;
}

export function round2(n: number): number {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

export function isForbiddenEtoCid(cid: string | null | undefined): boolean {
  const clean = String(cid || '').trim();
  return clean === '56935466' || clean === '56935495';
}

const COUNTRY_ALIAS_TO_ISO: Record<string, string> = {
  PT: 'PT',
  PORTUGAL: 'PT',
  BR: 'BR',
  BRASIL: 'BR',
  BRAZIL: 'BR',
  IT: 'IT',
  ITALIA: 'IT',
  ITALY: 'IT',
  ES: 'ES',
  ESPANHA: 'ES',
  SPAIN: 'ES',
  FR: 'FR',
  FRANCA: 'FR',
  FRANCE: 'FR',
  DE: 'DE',
  ALEMANHA: 'DE',
  GERMANY: 'DE',
  GB: 'GB',
  UK: 'GB',
  REINOUNIDO: 'GB',
  'REINO UNIDO': 'GB',
  UNITEDKINGDOM: 'GB',
  'UNITED KINGDOM': 'GB',
  US: 'US',
  USA: 'US',
  EUA: 'US',
  ESTADOSUNIDOS: 'US',
  'ESTADOS UNIDOS': 'US',
  UNITEDSTATES: 'US',
  'UNITED STATES': 'US',
  CH: 'CH',
  SUICA: 'CH',
  SWITZERLAND: 'CH',
  NL: 'NL',
  HOLANDA: 'NL',
  PAISESBAIXOS: 'NL',
  'PAISES BAIXOS': 'NL',
  NETHERLANDS: 'NL',
  BE: 'BE',
  BELGICA: 'BE',
  BELGIUM: 'BE',
  AT: 'AT',
  AUSTRIA: 'AT',
  IE: 'IE',
  IRLANDA: 'IE',
  IRELAND: 'IE',
  GR: 'GR',
  GRECIA: 'GR',
  GREECE: 'GR',
};

const STATION_PREFIX_TO_COUNTRY: Record<string, string> = {
  // Portugal
  LIS: 'PT', OPO: 'PT', FAO: 'PT', FNC: 'PT', PDL: 'PT', PXO: 'PT', HOR: 'PT', SMA: 'PT', TER: 'PT',
  // Itália
  FCO: 'IT', CIA: 'IT', MXP: 'IT', LIN: 'IT', BGY: 'IT', VCE: 'IT', TSF: 'IT', BLQ: 'IT', FLR: 'IT', PSA: 'IT', NAP: 'IT', PMO: 'IT', CTA: 'IT', VRN: 'IT', CAG: 'IT', ROM: 'IT', MIL: 'IT',
  // Espanha
  MAD: 'ES', BCN: 'ES', AGP: 'ES', PMI: 'ES', ALC: 'ES', VLC: 'ES', SVQ: 'ES', BIO: 'ES', IBZ: 'ES', TFS: 'ES', LPA: 'ES',
  // França
  CDG: 'FR', ORY: 'FR', NCE: 'FR', LYS: 'FR', MRS: 'FR', TLS: 'FR', BOD: 'FR', NTE: 'FR', PAR: 'FR',
  // Alemanha
  FRA: 'DE', MUC: 'DE', BER: 'DE', DUS: 'DE', HAM: 'DE', CGN: 'DE', STR: 'DE',
  // Reino Unido
  LHR: 'GB', LGW: 'GB', STN: 'GB', LTN: 'GB', MAN: 'GB', EDI: 'GB', BHX: 'GB', GLA: 'GB', LON: 'GB',
  // Brasil
  GRU: 'BR', GIG: 'BR', SDU: 'BR', CGH: 'BR', BSB: 'BR', CNF: 'BR', SSA: 'BR', REC: 'BR', FOR: 'BR', POA: 'BR', CWB: 'BR', FLN: 'BR', VCP: 'BR', NAT: 'BR', MCZ: 'BR', SAO: 'BR', RIO: 'BR',
  // Suíça
  GVA: 'CH', ZRH: 'CH', BSL: 'CH',
  // Holanda / Bélgica / Áustria / Irlanda / Grécia
  AMS: 'NL', RTM: 'NL',
  BRU: 'BE', CRL: 'BE',
  VIE: 'AT',
  DUB: 'IE',
  ATH: 'GR', SKG: 'GR', HER: 'GR',
  // Estados Unidos
  MIA: 'US', MCO: 'US', JFK: 'US', LAX: 'US', FLL: 'US', LAS: 'US', SFO: 'US', ORD: 'US', ATL: 'US', EWR: 'US', BOS: 'US',
};

export function normalizeCountryInput(raw: string | null | undefined): string {
  const clean = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  if (!clean) return '';
  return COUNTRY_ALIAS_TO_ISO[clean] || clean;
}

export function inferCountryFromStationCode(stationCode: string | null | undefined): string {
  const code = String(stationCode || '').trim().toUpperCase();
  if (!code) return '';
  if (code.startsWith('BR') && code.length >= 4) {
    // Prefixos BR* explícitos (ex: BRGRU) ou aeroporto brasileiro
  }
  const p3 = code.slice(0, 3);
  if (STATION_PREFIX_TO_COUNTRY[p3]) return STATION_PREFIX_TO_COUNTRY[p3];
  const p2 = code.slice(0, 2);
  if (p2 === 'BR') return 'BR';
  return '';
}

export function isPromotionWithinValidity(
  promo: { startDate?: Date | string | null; endDate?: Date | string | null },
  now: Date = new Date()
): boolean {
  if (promo.startDate) {
    const start = new Date(promo.startDate);
    if (!Number.isNaN(start.getTime()) && start > now) return false;
  }
  if (promo.endDate) {
    const end = new Date(promo.endDate);
    if (!Number.isNaN(end.getTime())) {
      const isUtcMidnight =
        end.getUTCHours() === 0 &&
        end.getUTCMinutes() === 0 &&
        end.getUTCSeconds() === 0 &&
        end.getUTCMilliseconds() === 0;
      const effectiveEndMs = isUtcMidnight
        ? end.getTime() + 27 * 60 * 60 * 1000 - 1
        : end.getTime();
      if (effectiveEndMs < now.getTime()) return false;
    }
  }
  return true;
}

function normalizeCodeList(raw: any): string[] {
  if (!raw) return [];
  const arr = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[\s,;]+/)
      : [];
  return Array.from(
    new Set(
      arr
        .map((x) => String(x || '').trim().toUpperCase())
        .filter(Boolean)
    )
  );
}

function normalizeCountryList(raw: any): string[] {
  if (!raw) return [];
  const arr = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[,;]+/)
      : [];
  return Array.from(
    new Set(
      arr
        .flatMap((item) => {
          const s = String(item || '').trim();
          // Se não houver vírgula, pode ter códigos separados por espaço (ex: "PT ES IT")
          if (/^[A-Za-z]{2}(\s+[A-Za-z]{2})+$/.test(s)) {
            return s.split(/\s+/).map((tok) => normalizeCountryInput(tok));
          }
          return [normalizeCountryInput(s)];
        })
        .filter(Boolean)
    )
  );
}

function normalizeDateIso(raw: any): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return null;
}

function positiveIntOrNull(raw: any): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function normalizePromotionRules(
  rawRules: any,
  fallback?: { discountValue?: number | null; title?: string | null }
): PromotionRules {
  let parsed: any = rawRules;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      parsed = {};
    }
  }
  if (!parsed || typeof parsed !== 'object') parsed = {};

  const discountVal = Number(fallback?.discountValue || 0);
  const defaultBanner =
    discountVal > 0
      ? `Desconto especial para a sua busca! Economize até ${discountVal}%*`
      : fallback?.title
        ? `Promoção especial disponível para a sua busca: ${fallback.title}`
        : 'Promoção especial disponível para a sua busca!';

  const minDays = positiveIntOrNull(parsed.minDays);
  let maxDays = positiveIntOrNull(parsed.maxDays);
  if (minDays !== null && maxDays !== null && maxDays < minDays) {
    maxDays = minDays;
  }

  return {
    bannerEnabled: typeof parsed.bannerEnabled === 'boolean' ? parsed.bannerEnabled : true,
    bannerText:
      typeof parsed.bannerText === 'string' && parsed.bannerText.trim()
        ? parsed.bannerText.trim()
        : defaultBanner,
    ctaLabel:
      typeof parsed.ctaLabel === 'string' && parsed.ctaLabel.trim()
        ? parsed.ctaLabel.trim()
        : 'Aplicar promoção',
    tariffScope: 'POA_ONLY',
    countries: normalizeCountryList(parsed.countries),
    stations: normalizeCodeList(parsed.stations),
    minDays,
    maxDays,
    pickupStartDate: normalizeDateIso(parsed.pickupStartDate),
    pickupEndDate: normalizeDateIso(parsed.pickupEndDate),
    termsText:
      typeof parsed.termsText === 'string' && parsed.termsText.trim()
        ? parsed.termsText.trim()
        : null,
  };
}

export function buildDefaultBannerText(promo: PoaPromotionRecord): string {
  const rules = promo.rules || normalizePromotionRules(promo.rulesJson, promo);
  if (rules.bannerText && rules.bannerText.trim()) return rules.bannerText.trim();
  const discountVal = Number(promo.discountValue || 0);
  if (discountVal > 0) {
    return `Desconto especial para a sua busca! Economize até ${discountVal}%*`;
  }
  return `Promoção especial disponível para a sua busca: ${promo.title}`;
}

export function resolveNormalizedPromotion(promo: PoaPromotionRecord): PoaPromotionRecord & { rules: PromotionRules } {
  const rules = promo.rules
    ? normalizePromotionRules(promo.rules, promo)
    : normalizePromotionRules(promo.rulesJson, promo);
  return {
    ...promo,
    contractID: promo.contractID ? String(promo.contractID).trim() : null,
    rules,
  };
}

export function isPromotionEligibleForSearch(
  rawPromo: PoaPromotionRecord,
  ctx: PoaPromotionSearchContext
): boolean {
  const promo = resolveNormalizedPromotion(rawPromo);
  if (promo.isActive === false) return false;
  if (promo.status && promo.status !== 'ACTIVE') return false;

  const cid = String(promo.contractID || '').trim();
  if (!cid || isForbiddenEtoCid(cid)) return false;

  if (!promo.rules.bannerEnabled) return false;

  const now = ctx.now ?? new Date();
  if (!isPromotionWithinValidity(promo, now)) return false;

  const stationCode = String(ctx.pickupStation || '').trim().toUpperCase();
  const explicitCountry = normalizeCountryInput(ctx.stationCountry);
  const countryCode = explicitCountry || inferCountryFromStationCode(stationCode);

  if (promo.rules.countries.length > 0) {
    if (!countryCode || !promo.rules.countries.includes(countryCode)) {
      return false;
    }
  }

  if (promo.rules.stations.length > 0) {
    const stationPrefix3 = stationCode.slice(0, 3);
    const stationMatches =
      Boolean(stationCode) &&
      promo.rules.stations.some(
        (ruleSt) => ruleSt === stationCode || (ruleSt.length === 3 && stationPrefix3 === ruleSt)
      );
    if (!stationMatches) {
      return false;
    }
  }

  const days = Number(ctx.durationDays || 0);
  if (promo.rules.minDays !== null && days > 0 && days < promo.rules.minDays) {
    return false;
  }
  if (promo.rules.maxDays !== null && days > 0 && days > promo.rules.maxDays) {
    return false;
  }

  const pickupIso = normalizeDateIso(ctx.pickupDate);
  if (promo.rules.pickupStartDate && pickupIso && pickupIso < promo.rules.pickupStartDate) {
    return false;
  }
  if (promo.rules.pickupEndDate && pickupIso && pickupIso > promo.rules.pickupEndDate) {
    return false;
  }

  return true;
}

export function pickBestMatchingPromotion(
  promotions: PoaPromotionRecord[],
  ctx: PoaPromotionSearchContext
): {
  best: (PoaPromotionRecord & { rules: PromotionRules }) | null;
  eligible: (PoaPromotionRecord & { rules: PromotionRules })[];
} {
  const eligible = (Array.isArray(promotions) ? promotions : [])
    .filter((p) => isPromotionEligibleForSearch(p, ctx))
    .map(resolveNormalizedPromotion)
    .sort((a, b) => Number(b.discountValue || 0) - Number(a.discountValue || 0));

  return {
    best: eligible[0] ?? null,
    eligible,
  };
}

export function parseXrsDiscountRate(raw: string | number | null | undefined): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const cleaned = String(raw).replace(/%/g, '').replace(',', '.').trim();
  const n = Number.parseFloat(cleaned);
  if (!Number.isFinite(n) || n <= 0 || n >= 100) return null;
  return round2(n);
}

export function computePoaPromoComparison(params: {
  regularBRL: number;
  regularLocal: number;
  promoBRL: number;
  promoLocal: number;
  xrsDiscountRate?: string | number | null;
}): {
  regularBRL: number;
  regularLocal: number;
  promoBRL: number;
  promoLocal: number;
  savingsBRL: number;
  savingsLocal: number;
  actualDiscountPct: number;
  xrsDiscountPct: number | null;
  hasDiscount: boolean;
} {
  const regularBRL = round2(Math.max(0, Number(params.regularBRL) || 0));
  const regularLocal = round2(Math.max(0, Number(params.regularLocal) || 0));
  const promoBRL = round2(Math.max(0, Number(params.promoBRL) || 0));
  const promoLocal = round2(Math.max(0, Number(params.promoLocal) || 0));
  const xrsDiscountPct = parseXrsDiscountRate(params.xrsDiscountRate);

  const rawSavingsBRL = regularBRL > 0 && promoBRL > 0 ? round2(Math.max(0, regularBRL - promoBRL)) : 0;
  const rawSavingsLocal = regularLocal > 0 && promoLocal > 0 ? round2(Math.max(0, regularLocal - promoLocal)) : 0;

  if (rawSavingsBRL <= 0.01 && rawSavingsLocal <= 0.01 && xrsDiscountPct !== null && (promoBRL > 0 || promoLocal > 0)) {
    const factor = 1 - xrsDiscountPct / 100;
    if (factor > 0) {
      const derivedRegBRL = promoBRL > 0 ? round2(promoBRL / factor) : regularBRL;
      const derivedRegLocal = promoLocal > 0 ? round2(promoLocal / factor) : regularLocal;
      const savingsBRL = promoBRL > 0 ? round2(Math.max(0, derivedRegBRL - promoBRL)) : 0;
      const savingsLocal = promoLocal > 0 ? round2(Math.max(0, derivedRegLocal - promoLocal)) : 0;
      return {
        regularBRL: derivedRegBRL,
        regularLocal: derivedRegLocal,
        promoBRL,
        promoLocal,
        savingsBRL,
        savingsLocal,
        actualDiscountPct: xrsDiscountPct,
        xrsDiscountPct,
        hasDiscount: savingsBRL > 0.01 || savingsLocal > 0.01,
      };
    }
  }

  const pct =
    regularBRL > 0 && rawSavingsBRL > 0.01
      ? round2((rawSavingsBRL / regularBRL) * 100)
      : regularLocal > 0 && rawSavingsLocal > 0.01
        ? round2((rawSavingsLocal / regularLocal) * 100)
        : 0;

  return {
    regularBRL,
    regularLocal,
    promoBRL,
    promoLocal,
    savingsBRL: rawSavingsBRL,
    savingsLocal: rawSavingsLocal,
    actualDiscountPct: pct,
    xrsDiscountPct,
    hasDiscount: rawSavingsBRL > 0.01 || rawSavingsLocal > 0.01,
  };
}
