/**
 * Resolução unificada do modelo comercial e especificações do veículo para e-mails e voucher.
 *
 * Problema corrigido (Foto 2 — "MOD"):
 * Anteriormente `carCategoryName` ("STANDARD, 4 DOORS, AUTOMATIC, A/C") aparecia em
 * "Descrição / Exemplo" quando `carCategorySample` não vinha preenchido no objeto local.
 * Agora:
 *  1) Priorizamos SEMPRE o modelo comercial (`carCategorySample` do XML XRS / seleção do checkout / override do painel);
 *  2) Caso o XRS devolva apenas a descrição técnica genérica em inglês ("STANDARD, 4 DOORS, AUTOMATIC, A/C"),
 *     convertemos automaticamente o código ACRISS (ex.: SGAR, DDAR, EDMR, CDMR) em um exemplo real de modelo comercial
 *     da frota Europcar ("Alfa Romeo Giulia ou similar", "Mercedes-Benz Classe A ou similar", etc.).
 */

/**
 * Catálogo de modelos comerciais de referência da frota Europcar por código ACRISS.
 * Usado como fallback inteligente quando o XML da estação não informa `carCategorySample`
 * ou informa apenas a descrição técnica ("STANDARD, 4 DOORS, AUTOMATIC, A/C").
 */
export const ACRISS_COMMERCIAL_MODELS: Record<string, string> = {
  // Mini / Econômico
  MBMR: 'Fiat Panda ou similar',
  MBAR: 'Fiat 500 Automático ou similar',
  MDMR: 'Fiat Panda 4 portas ou similar',
  MDAR: 'Fiat 500 Automático ou similar',
  EBMR: 'Renault Clio / VW Polo ou similar',
  EDMR: 'Renault Clio / VW Polo ou similar',
  EDAR: 'Renault Clio / Peugeot 208 Automático ou similar',
  ECMR: 'Volkswagen Polo / Opel Corsa ou similar',
  ECAR: 'Volkswagen Polo Automático ou similar',
  EBMN: 'Fiat Mobi ou similar',
  EDMN: 'Renault Kwid / Hyundai HB20 ou similar',

  // Compacto / Compact Elite
  CDMR: 'Volkswagen Golf / Peugeot 308 ou similar',
  CDAR: 'Volkswagen Golf Automático ou similar',
  CCMR: 'Volkswagen Golf / Ford Focus ou similar',
  CCAR: 'Volkswagen Golf Automático ou similar',
  CWMR: 'Volkswagen Golf Variant (SW) ou similar',
  CWAR: 'Volkswagen Golf Variant Automático ou similar',
  CFMR: 'Volkswagen T-Cross / Peugeot 2008 ou similar',
  CFAR: 'Volkswagen T-Cross Automático ou similar',
  CGAR: 'Audi A3 / BMW Série 1 Automático ou similar',
  DDMR: 'Mercedes-Benz Classe A / BMW Série 1 ou similar',
  DDAR: 'Mercedes-Benz Classe A Automático ou similar',
  CXMR: 'Fiat Cronos / VW Virtus ou similar',

  // Intermediário
  IDMR: 'Skoda Octavia / Toyota Corolla ou similar',
  IDAR: 'Skoda Octavia / Toyota Corolla Automático ou similar',
  ICMR: 'Volkswagen Virtus / Nissan Versa ou similar',
  ICAR: 'Toyota Corolla Automático ou similar',
  IWMR: 'Skoda Octavia Combi (SW) ou similar',
  IWAR: 'Skoda Octavia Combi Automático ou similar',
  IFMR: 'Nissan Qashqai / Peugeot 3008 ou similar',
  IFAR: 'Nissan Qashqai / Jeep Compass Automático ou similar',
  IVMR: 'Renault Grand Scénic (7 lugares) ou similar',
  IVAR: 'Volkswagen Touran Automático (7 lugares) ou similar',

  // Standard (inclui SGAR da reserva 1209545383!)
  SDMR: 'Volkswagen Passat / Alfa Romeo Giulia ou similar',
  SDAR: 'Volkswagen Passat / Alfa Romeo Giulia Automático ou similar',
  SGAR: 'Alfa Romeo Giulia / Volkswagen Passat Automático ou similar',
  SGMR: 'Alfa Romeo Giulia / Volkswagen Passat ou similar',
  SCMR: 'Volkswagen Passat ou similar',
  SCAR: 'Volkswagen Passat Automático ou similar',
  SWMR: 'Volkswagen Passat Variant (SW) ou similar',
  SWAR: 'Volkswagen Passat Variant Automático ou similar',
  SFMR: 'Volkswagen Tiguan / Peugeot 5008 ou similar',
  SFAR: 'Volkswagen Tiguan / Jeep Commander Automático ou similar',
  SVMR: 'Volkswagen Touran / Peugeot 5008 (7 lugares) ou similar',
  SVAR: 'Volkswagen Touran / Peugeot 5008 Automático (7 lugares) ou similar',

  // Fullsize / Premium / Luxury
  FDMR: 'BMW Série 3 / Audi A4 ou similar',
  FDAR: 'BMW Série 3 / Audi A4 Automático ou similar',
  FWAR: 'BMW Série 3 Touring / Audi A4 Avant Automático ou similar',
  FFAR: 'BMW X3 / Volvo XC60 Automático ou similar',
  FVMR: 'Mercedes-Benz Vito / VW Multivan (8/9 lugares) ou similar',
  FVAR: 'Mercedes-Benz Vito / VW Multivan Automático ou similar',
  PDMR: 'Mercedes-Benz Classe C / BMW Série 5 ou similar',
  PDAR: 'Mercedes-Benz Classe C / Audi A6 Automático ou similar',
  PDAH: 'Mercedes-Benz Classe C Híbrido Automático ou similar',
  PFAR: 'BMW X5 / Mercedes-Benz GLE Automático ou similar',
  LDAR: 'Mercedes-Benz Classe E / BMW Série 7 Automático ou similar',
  LFAR: 'Range Rover Sport / Porsche Cayenne Automático ou similar',
  LVAR: 'Mercedes-Benz Classe V Automático (8/9 lugares) ou similar',
  MVAR: 'Volkswagen Caravelle / Renault Trafic (9 lugares) ou similar',
};

/**
 * Decodifica qualquer código ACRISS de 4 letras não listado explicitamente no mapa acima
 * em um nome comercial amigável em português (nunca em inglês técnico).
 */
export function decodeAcrissToCommercialFallback(acriss?: string | null): string {
  const code = String(acriss || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4}$/.test(code)) return '';
  if (ACRISS_COMMERCIAL_MODELS[code]) return ACRISS_COMMERCIAL_MODELS[code];

  const catMap: Record<string, string> = {
    M: 'Mini Urbano (Fiat 500',
    N: 'Mini Elite (Fiat 500',
    E: 'Econômico (VW Polo / Renault Clio',
    H: 'Econômico Elite (VW Polo',
    C: 'Compacto (VW Golf / Peugeot 308',
    D: 'Compacto Elite (Mercedes-Benz Classe A / Audi A3',
    I: 'Intermediário (Toyota Corolla / Skoda Octavia',
    J: 'Intermediário Elite (Audi A3 Sedan',
    S: 'Standard (Alfa Romeo Giulia / VW Passat',
    R: 'Standard Elite (Alfa Romeo Giulia / BMW Série 3',
    F: 'Fullsize Executivo (BMW Série 3 / Audi A4',
    G: 'Fullsize Elite (Audi A5 / BMW Série 4',
    P: 'Premium (Mercedes-Benz Classe C / Audi A6',
    U: 'Premium Elite (BMW Série 5 / Mercedes Classe E',
    L: 'Luxo (Mercedes-Benz Classe E / BMW Série 7',
    W: 'Luxo Elite (Mercedes-Benz Classe S',
    O: 'Grande Porte (Mercedes-Benz Vito',
    X: 'Especial (Frota Europcar',
  };

  const bodyMap: Record<string, string> = {
    F: ' SUV',
    G: ' Crossover',
    W: ' Station Wagon',
    V: ' Minivan 7/9 lugares',
    T: ' Conversível',
    P: ' Picape',
  };

  const trans = code[2] === 'A' || code[2] === 'B' || code[2] === 'D' ? ' Automático' : '';
  const base = catMap[code[0]];
  if (!base) return '';
  const body = bodyMap[code[1]] || '';
  return `${base}${body}${trans} ou similar)`;
}

/**
 * Detecta descrições técnicas genéricas de categoria ACRISS da Europcar/XRS
 * (ex.: "STANDARD, 4 DOORS, AUTOMATIC, A/C", "ECONOMY, 4/5 DOORS, MANUAL, AIR CONDITIONING").
 */
export function isGenericCategoryDescription(value?: string | null): boolean {
  if (!value) return false;
  const s = value.trim().toUpperCase();
  if (!s) return false;
  const hasTier = /\b(MINI|ECONOMY|COMPACT|INTERMEDIATE|STANDARD|FULLSIZE|FULL-SIZE|PREMIUM|LUXURY|SPECIAL|OVERSIZE|ESTATE|SUV|VAN|MINIVAN|PEOPLE CARRIER)\b/.test(s);
  const hasSpecs = /\b(\d+\/?\d*\s*DOORS?|AUTOMATIC|MANUAL|A\/C|AIR\s*COND|AC)\b/.test(s);
  return hasTier && hasSpecs;
}

export interface ResolveCarModelOptions {
  xrsCarSample?: string | null;
  overrideFriendlyName?: string | null;
  acrissCode?: string | null;
  fallback?: string;
}

/**
 * Formata o nome do modelo comercial garantindo capitalização limpa e sufixo "ou similar" quando apropriado.
 */
function formatCommercialModel(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  // Se vier tudo em maiúsculas do XML (ex: "MERCEDES-BENZ CLASSE A" ou "ALFA ROMEO GIULIA")
  const formatted =
    s === s.toUpperCase() && s.length > 4
      ? s
          .toLowerCase()
          .replace(/(?:^|[\s\-/])(\w)/g, (m) => m.toUpperCase())
          .replace(/\b(Vw|Bmw|Suv|Sw|Gti|Tdi|Tsi)\b/gi, (m) => m.toUpperCase())
      : s;
  if (/similar/i.test(formatted)) {
    return formatted.replace(/\b(or similar)\b/gi, 'ou similar');
  }
  return `${formatted} ou similar`;
}

/**
 * Resolve o nome/modelo comercial do carro para exibição em "Modelo / Exemplo" ({{CARRO}} / {{MODELO_CARRO}}).
 *
 * Ordem de prioridade:
 * 1. `car.carCategorySample` (ex.: "Alfa Romeo Giulia ou similar")
 * 2. `xrsCarSample` extraído do XML do XRS (`carCategorySample`)
 * 3. `booking.selectedCarName` (quando não for descrição técnica genérica)
 * 4. `car.model` / `car.name` (quando não for descrição técnica genérica)
 * 5. `overrideFriendlyName` (CarCategoryOverride no banco, quando não for descrição técnica genérica)
 * 6. Catálogo comercial por código ACRISS (`SGAR` → "Alfa Romeo Giulia / Volkswagen Passat Automático ou similar")
 * 7. Fallback final
 */
export function resolveCarModelName(
  car?: any,
  booking?: any,
  options: ResolveCarModelOptions = {},
): string {
  const clean = (v: any): string => (typeof v === 'string' ? v.trim() : '');
  const nonGeneric = (v: any): string => {
    const s = clean(v);
    return s && !isGenericCategoryDescription(s) ? s : '';
  };

  const sample = nonGeneric(car?.carCategorySample) || nonGeneric(car?.sample);
  if (sample) return formatCommercialModel(sample);

  const xrsSample = nonGeneric(options.xrsCarSample);
  if (xrsSample) return formatCommercialModel(xrsSample);

  const selected = nonGeneric(booking?.selectedCarName);
  if (selected) return formatCommercialModel(selected);

  const model = nonGeneric(car?.model) || nonGeneric(car?.vehicleModel) || nonGeneric(car?.name);
  if (model) return formatCommercialModel(model);

  const overrideName = nonGeneric(options.overrideFriendlyName);
  if (overrideName) return formatCommercialModel(overrideName);

  const acriss =
    clean(options.acrissCode) ||
    clean(car?.acrissCode) ||
    clean(car?.carCategoryCode) ||
    clean(booking?.carCategory);

  const catalogModel = decodeAcrissToCommercialFallback(acriss);
  if (catalogModel) return catalogModel;

  const fallbackNonGeneric = nonGeneric(options.fallback);
  if (fallbackNonGeneric) return fallbackNonGeneric;

  return (
    clean(car?.carCategorySample) ||
    clean(options.xrsCarSample) ||
    clean(booking?.selectedCarName) ||
    clean(car?.carCategoryName) ||
    clean(car?.name) ||
    acriss ||
    clean(options.fallback) ||
    ''
  );
}

const FUEL_CODE_PT: Record<string, string> = {
  DS: 'Diesel',
  D: 'Diesel',
  UL: 'Gasolina',
  G: 'Gasolina',
  PET: 'Gasolina',
  EL: '100% Elétrico',
  E: 'Elétrico',
  HY: 'Híbrido',
  H: 'Híbrido',
  FX: 'Flex',
};

/**
 * Monta um resumo legível em português das especificações do veículo vindas do XML do XRS
 * ({{ESPECIFICACOES_CARRO}}, ex.: "Automático • Ar-condicionado • 5 portas • 5 lugares • 3 malas • Diesel").
 */
export function buildCarSpecificationsText(car?: any, xrsRaw?: any): string {
  const rawAttrs = xrsRaw?.$ || xrsRaw || {};
  const acriss = String(
    rawAttrs.carCategory || car?.acrissCode || car?.carCategoryCode || ''
  )
    .trim()
    .toUpperCase();

  const parts: string[] = [];

  // Câmbio
  const autoAttr = String(rawAttrs.carCategoryAutomatic ?? car?.automatic ?? '').toUpperCase();
  if (autoAttr === 'Y' || autoAttr === 'TRUE' || (acriss.length === 4 && acriss[2] === 'A')) {
    parts.push('Câmbio Automático');
  } else if (autoAttr === 'N' || autoAttr === 'FALSE' || (acriss.length === 4 && acriss[2] === 'M')) {
    parts.push('Câmbio Manual');
  }

  // Ar-condicionado
  const acAttr = String(rawAttrs.carCategoryAirCond ?? car?.airConditioning ?? '').toUpperCase();
  if (acAttr === 'Y' || acAttr === 'TRUE' || (acriss.length === 4 && (acriss[3] === 'R' || acriss[3] === 'D' || acriss[3] === 'Q' || acriss[3] === 'H' || acriss[3] === 'E'))) {
    parts.push('Ar-condicionado');
  }

  // Portas
  const doors = rawAttrs.carCategoryDoors || car?.doors;
  if (doors) parts.push(`${doors} portas`);

  // Assentos
  const seats = rawAttrs.carCategorySeats || car?.seats || car?.passengers;
  if (seats) parts.push(`${seats} lugares`);

  // Bagagens
  const bags = rawAttrs.carCategoryBaggageQuantity || car?.baggage || car?.luggage;
  if (bags) parts.push(`${bags} mala${Number(bags) > 1 ? 's' : ''}`);

  // Combustível
  const fuelCode = String(rawAttrs.fuelTypeCode || car?.fuelType || '').toUpperCase();
  if (fuelCode && FUEL_CODE_PT[fuelCode]) {
    parts.push(FUEL_CODE_PT[fuelCode]);
  }

  // Potência
  const hp = rawAttrs.carCategoryPowerHP;
  if (hp) parts.push(`${hp} cv`);

  return parts.join(' • ');
}
