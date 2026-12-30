/**
 * marginConfig.ts
 *
 * Configuração centralizada da hierarquia de Markup ETO:
 *   1. País Corporativo individual (PT, IT, ES, FR, GB, IE, BE, AU, DE)
 *   2. Padrão Corporativos (CORPORATE) — vale para os 9 países corporativos sem override
 *   3. Mundo (GLOBAL) — vale para todos os demais países (e fallback caso CORPORATE não esteja definido)
 *
 * Módulo puro (sem Prisma/browser), seguro para uso em Client Components, APIs, libs e testes.
 */

export const MARGIN_KEY = 'eto_margin_percent';
export const ZERO_MARGIN_KEY = 'eto_zero_excess_margin_percent';
export const CORPORATE_SCOPE = 'CORPORATE' as const;

export type CorporateCountryCode = 'PT' | 'IT' | 'ES' | 'FR' | 'GB' | 'IE' | 'BE' | 'AU' | 'DE';
export type MarginScope = 'GLOBAL' | typeof CORPORATE_SCOPE | CorporateCountryCode;

export interface CorporateCountryMeta {
  code: CorporateCountryCode;
  name: string;
  emoji: string;
  examples: string;
  stationPrefixes: string[];
}

export const CORPORATE_COUNTRIES: CorporateCountryMeta[] = [
  {
    code: 'PT',
    name: 'Portugal',
    emoji: '🇵🇹',
    examples: 'Lisboa, Porto, Faro, Funchal',
    stationPrefixes: ['LIS', 'OPO', 'FAO', 'FNC', 'PXO', 'PDL', 'HOR', 'SMA', 'TER', 'BJZ'],
  },
  {
    code: 'IT',
    name: 'Itália',
    emoji: '🇮🇹',
    examples: 'Roma, Milão, Florença, Veneza',
    stationPrefixes: ['FCO', 'CIA', 'MXP', 'LIN', 'BGY', 'VCE', 'TSF', 'BLQ', 'FLR', 'PSA', 'NAP', 'PMO', 'CTA', 'VRN', 'CAG', 'TRN', 'BRI', 'GOA', 'OLB'],
  },
  {
    code: 'ES',
    name: 'Espanha',
    emoji: '🇪🇸',
    examples: 'Madri, Barcelona, Málaga, Palma',
    stationPrefixes: ['MAD', 'BCN', 'AGP', 'PMI', 'ALC', 'VLC', 'SVQ', 'BIO', 'IBZ', 'TFS', 'TFN', 'LPA', 'SCQ', 'ACE', 'FUE'],
  },
  {
    code: 'FR',
    name: 'França',
    emoji: '🇫🇷',
    examples: 'Paris, Nice, Lyon, Marselha',
    stationPrefixes: ['CDG', 'ORY', 'NCE', 'LYS', 'MRS', 'TLS', 'BOD', 'NTE', 'BVA', 'BSL', 'SXB', 'LIL', 'MPL', 'AJA', 'BIA'],
  },
  {
    code: 'GB',
    name: 'Inglaterra',
    emoji: '🇬🇧',
    examples: 'Londres, Manchester, Edimburgo, Bristol',
    stationPrefixes: ['LHR', 'LGW', 'STN', 'LTN', 'LCY', 'MAN', 'EDI', 'BHX', 'BRS', 'GLA', 'BFS', 'NCL', 'EMA', 'LPL'],
  },
  {
    code: 'IE',
    name: 'Irlanda',
    emoji: '🇮🇪',
    examples: 'Dublin, Cork, Shannon, Knock',
    stationPrefixes: ['DUB', 'ORK', 'SNN', 'NOC', 'KIR'],
  },
  {
    code: 'BE',
    name: 'Bélgica',
    emoji: '🇧🇪',
    examples: 'Bruxelas, Charleroi, Antuérpia, Liège',
    stationPrefixes: ['BRU', 'CRL', 'ANR', 'LGG', 'OST'],
  },
  {
    code: 'AU',
    name: 'Austrália',
    emoji: '🇦🇺',
    examples: 'Sydney, Melbourne, Brisbane, Perth',
    stationPrefixes: ['SYD', 'MEL', 'BNE', 'PER', 'ADL', 'CBR', 'OOL', 'CNS', 'HBA', 'DRW'],
  },
  {
    code: 'DE',
    name: 'Alemanha',
    emoji: '🇩🇪',
    examples: 'Frankfurt, Munique, Berlim, Hamburgo',
    stationPrefixes: ['FRA', 'MUC', 'BER', 'HAM', 'DUS', 'STR', 'CGN', 'HAJ', 'NUE', 'LEJ', 'DRS', 'BRE'],
  },
];

export const CORPORATE_COUNTRY_CODES: CorporateCountryCode[] = CORPORATE_COUNTRIES.map((c) => c.code);
const CORPORATE_SET = new Set<string>(CORPORATE_COUNTRY_CODES);

export const ALL_VALID_MARGIN_SCOPES: MarginScope[] = [
  'GLOBAL',
  CORPORATE_SCOPE,
  ...CORPORATE_COUNTRY_CODES,
];

export const ALL_MARGIN_KEYS: string[] = [
  MARGIN_KEY,
  ZERO_MARGIN_KEY,
  `${MARGIN_KEY}_${CORPORATE_SCOPE}`,
  `${ZERO_MARGIN_KEY}_${CORPORATE_SCOPE}`,
  ...CORPORATE_COUNTRY_CODES.flatMap((c) => [`${MARGIN_KEY}_${c}`, `${ZERO_MARGIN_KEY}_${c}`]),
];

const COUNTRY_ALIASES: Record<string, CorporateCountryCode> = {
  PT: 'PT',
  PORTUGAL: 'PT',
  IT: 'IT',
  ITALIA: 'IT',
  'ITÁLIA': 'IT',
  ITALY: 'IT',
  ES: 'ES',
  ESPANHA: 'ES',
  SPAIN: 'ES',
  FR: 'FR',
  FRANCA: 'FR',
  'FRANÇA': 'FR',
  FRANCE: 'FR',
  GB: 'GB',
  UK: 'GB',
  INGLATERRA: 'GB',
  ENGLAND: 'GB',
  'REINO UNIDO': 'GB',
  'UNITED KINGDOM': 'GB',
  'GREAT BRITAIN': 'GB',
  IE: 'IE',
  IRLANDA: 'IE',
  IRELAND: 'IE',
  BE: 'BE',
  BELGICA: 'BE',
  'BÉLGICA': 'BE',
  BELGIUM: 'BE',
  AU: 'AU',
  AUSTRALIA: 'AU',
  'AUSTRÁLIA': 'AU',
  DE: 'DE',
  ALEMANHA: 'DE',
  GERMANY: 'DE',
  DEUTSCHLAND: 'DE',
};

const STATION_PREFIX_MAP = new Map<string, CorporateCountryCode>();
for (const c of CORPORATE_COUNTRIES) {
  for (const p of c.stationPrefixes) {
    STATION_PREFIX_MAP.set(p.toUpperCase(), c.code);
  }
}

export function normalizeMarginCountry(
  rawCountry?: string | null,
  stationCode?: string | null
): string {
  const cleaned = String(rawCountry || '')
    .toUpperCase()
    .trim()
    .replace(/\s+/g, ' ');

  if (cleaned) {
    if (COUNTRY_ALIASES[cleaned]) return COUNTRY_ALIASES[cleaned];
    if (cleaned.length === 2) return cleaned;
  }

  const st = String(stationCode || '').toUpperCase().trim();
  if (st.length >= 3) {
    const prefix3 = st.slice(0, 3);
    const mapped = STATION_PREFIX_MAP.get(prefix3);
    if (mapped) return mapped;
  }

  return cleaned;
}

export function isCorporateCountry(code?: string | null): code is CorporateCountryCode {
  if (!code) return false;
  const normalized = normalizeMarginCountry(code);
  return CORPORATE_SET.has(normalized);
}

export function normalizeMarginScope(rawScope?: string | null): MarginScope | null {
  const s = String(rawScope || '').toUpperCase().trim();
  if (!s || s === 'GLOBAL' || s === 'MUNDO' || s === 'WORLD') return 'GLOBAL';
  if (s === 'CORPORATE' || s === 'CORPORATIVO' || s === 'CORPORATIVOS') return CORPORATE_SCOPE;
  if (COUNTRY_ALIASES[s]) return COUNTRY_ALIASES[s];
  if (CORPORATE_SET.has(s)) return s as CorporateCountryCode;
  return null;
}

export function getMarginKeysForScope(scope: MarginScope): {
  marginKey: string;
  zeroMarginKey: string;
} {
  if (scope === 'GLOBAL') {
    return { marginKey: MARGIN_KEY, zeroMarginKey: ZERO_MARGIN_KEY };
  }
  return {
    marginKey: `${MARGIN_KEY}_${scope}`,
    zeroMarginKey: `${ZERO_MARGIN_KEY}_${scope}`,
  };
}

export function parseMarginBlocksToMap(
  blocks: Array<{ key: string; value_ptBR?: string | null }>
): Map<string, number> {
  const map = new Map<string, number>();
  for (const b of blocks || []) {
    if (!b?.key || b.value_ptBR === null || b.value_ptBR === undefined || b.value_ptBR === '') continue;
    const n = parseFloat(String(b.value_ptBR).trim().replace(',', '.'));
    if (Number.isFinite(n) && n >= 0) {
      map.set(b.key, n);
    }
  }
  return map;
}

function getValidNumber(map: Map<string, number>, key: string): number | null {
  if (!map.has(key)) return null;
  const v = map.get(key);
  if (v === undefined || v === null || !Number.isFinite(v) || v < 0) return null;
  return v;
}

export interface ResolvedMarginResult {
  percent: number;
  zeroExcessPercent: number;
  percentSourceScope: MarginScope;
  zeroSourceScope: MarginScope;
  resolvedScope: MarginScope;
  normalizedCountry: string;
  isCorporate: boolean;
}

export function resolveEffectiveMarginFromMap(
  blockMap: Map<string, number>,
  country?: string | null,
  stationCode?: string | null
): ResolvedMarginResult {
  const normalizedCountry = normalizeMarginCountry(country, stationCode);
  const isCorp = CORPORATE_SET.has(normalizedCountry);

  const globalPercent = getValidNumber(blockMap, MARGIN_KEY) ?? 0;
  const globalZeroPercent = getValidNumber(blockMap, ZERO_MARGIN_KEY) ?? globalPercent;

  if (!isCorp) {
    return {
      percent: globalPercent,
      zeroExcessPercent: globalZeroPercent,
      percentSourceScope: 'GLOBAL',
      zeroSourceScope: 'GLOBAL',
      resolvedScope: 'GLOBAL',
      normalizedCountry,
      isCorporate: false,
    };
  }

  const corpPercent = getValidNumber(blockMap, `${MARGIN_KEY}_${CORPORATE_SCOPE}`);
  const corpZeroPercent = getValidNumber(blockMap, `${ZERO_MARGIN_KEY}_${CORPORATE_SCOPE}`);

  const countryPercent = getValidNumber(blockMap, `${MARGIN_KEY}_${normalizedCountry}`);
  const countryZeroPercent = getValidNumber(blockMap, `${ZERO_MARGIN_KEY}_${normalizedCountry}`);

  const percent = countryPercent !== null ? countryPercent : corpPercent !== null ? corpPercent : globalPercent;
  const percentSourceScope: MarginScope =
    countryPercent !== null
      ? (normalizedCountry as CorporateCountryCode)
      : corpPercent !== null
      ? CORPORATE_SCOPE
      : 'GLOBAL';

  const zeroExcessPercent =
    countryZeroPercent !== null
      ? countryZeroPercent
      : corpZeroPercent !== null
      ? corpZeroPercent
      : globalZeroPercent;
  const zeroSourceScope: MarginScope =
    countryZeroPercent !== null
      ? (normalizedCountry as CorporateCountryCode)
      : corpZeroPercent !== null
      ? CORPORATE_SCOPE
      : 'GLOBAL';

  const resolvedScope: MarginScope =
    countryPercent !== null || countryZeroPercent !== null
      ? (normalizedCountry as CorporateCountryCode)
      : corpPercent !== null || corpZeroPercent !== null
      ? CORPORATE_SCOPE
      : 'GLOBAL';

  return {
    percent,
    zeroExcessPercent,
    percentSourceScope,
    zeroSourceScope,
    resolvedScope,
    normalizedCountry,
    isCorporate: true,
  };
}

export interface MarginScopeEntry {
  code: MarginScope;
  name: string;
  emoji: string;
  examples?: string;
  percent: number;
  zeroExcessPercent: number;
  custom: boolean;
  customPercent: boolean;
  customZeroExcess: boolean;
  savedPercent: number | null;
  savedZeroExcessPercent: number | null;
  inheritedFrom: MarginScope;
  percentInheritedFrom: MarginScope;
  zeroInheritedFrom: MarginScope;
}

export interface MarginAdminApiResponse {
  percent: number;
  zeroExcessPercent: number;
  resolvedScope: MarginScope;
  requestedCountry: string;
  isCorporate: boolean;
  global: {
    percent: number;
    zeroExcessPercent: number;
  };
  corporate: MarginScopeEntry;
  corporateCountries: CorporateCountryMeta[];
  countries: Record<CorporateCountryCode, MarginScopeEntry>;
}

export function buildMarginAdminResponse(
  blockMap: Map<string, number>,
  requestedCountry?: string | null,
  requestedStation?: string | null
): MarginAdminApiResponse {
  const globalPercent = getValidNumber(blockMap, MARGIN_KEY) ?? 0;
  const globalZeroPercent = getValidNumber(blockMap, ZERO_MARGIN_KEY) ?? globalPercent;

  const savedCorpPercent = getValidNumber(blockMap, `${MARGIN_KEY}_${CORPORATE_SCOPE}`);
  const savedCorpZero = getValidNumber(blockMap, `${ZERO_MARGIN_KEY}_${CORPORATE_SCOPE}`);

  const corpEffectivePercent = savedCorpPercent !== null ? savedCorpPercent : globalPercent;
  const corpEffectiveZero = savedCorpZero !== null ? savedCorpZero : globalZeroPercent;

  const corporate: MarginScopeEntry = {
    code: CORPORATE_SCOPE,
    name: 'Corporativos',
    emoji: '🏢',
    examples: 'Padrão para os 9 países corporativos',
    percent: corpEffectivePercent,
    zeroExcessPercent: corpEffectiveZero,
    custom: savedCorpPercent !== null || savedCorpZero !== null,
    customPercent: savedCorpPercent !== null,
    customZeroExcess: savedCorpZero !== null,
    savedPercent: savedCorpPercent,
    savedZeroExcessPercent: savedCorpZero,
    inheritedFrom: 'GLOBAL',
    percentInheritedFrom: savedCorpPercent !== null ? CORPORATE_SCOPE : 'GLOBAL',
    zeroInheritedFrom: savedCorpZero !== null ? CORPORATE_SCOPE : 'GLOBAL',
  };

  const countries = {} as Record<CorporateCountryCode, MarginScopeEntry>;
  for (const meta of CORPORATE_COUNTRIES) {
    const sp = getValidNumber(blockMap, `${MARGIN_KEY}_${meta.code}`);
    const sz = getValidNumber(blockMap, `${ZERO_MARGIN_KEY}_${meta.code}`);
    const percentInheritedFrom: MarginScope =
      sp !== null ? meta.code : savedCorpPercent !== null ? CORPORATE_SCOPE : 'GLOBAL';
    const zeroInheritedFrom: MarginScope =
      sz !== null ? meta.code : savedCorpZero !== null ? CORPORATE_SCOPE : 'GLOBAL';

    countries[meta.code] = {
      code: meta.code,
      name: meta.name,
      emoji: meta.emoji,
      examples: meta.examples,
      percent: sp !== null ? sp : corpEffectivePercent,
      zeroExcessPercent: sz !== null ? sz : corpEffectiveZero,
      custom: sp !== null || sz !== null,
      customPercent: sp !== null,
      customZeroExcess: sz !== null,
      savedPercent: sp,
      savedZeroExcessPercent: sz,
      inheritedFrom: savedCorpPercent !== null || savedCorpZero !== null ? CORPORATE_SCOPE : 'GLOBAL',
      percentInheritedFrom,
      zeroInheritedFrom,
    };
  }

  const effective = resolveEffectiveMarginFromMap(blockMap, requestedCountry, requestedStation);

  return {
    percent: effective.percent,
    zeroExcessPercent: effective.zeroExcessPercent,
    resolvedScope: effective.resolvedScope,
    requestedCountry: effective.normalizedCountry,
    isCorporate: effective.isCorporate,
    global: {
      percent: globalPercent,
      zeroExcessPercent: globalZeroPercent,
    },
    corporate,
    corporateCountries: CORPORATE_COUNTRIES,
    countries,
  };
}
