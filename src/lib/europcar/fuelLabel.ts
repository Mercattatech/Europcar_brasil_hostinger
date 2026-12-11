export type FuelBadgeKind =
  | 'electric'
  | 'plugin_hybrid'
  | 'hybrid'
  | 'diesel'
  | 'gasoline'
  | 'flex'
  | 'lpg'
  | 'hydrogen';

export interface ResolvedFuelInfo {
  label: string;
  kind: FuelBadgeKind;
}

const ELECTRIC_CODES = new Set(['EL', 'E', 'C', 'B', 'ELE', 'ELEC', 'ELECTRIC', 'ELECTRICO', 'ELÉTRICO', 'EV', 'BEV']);
const PLUGIN_CODES = new Set(['PI', 'PH', 'PHEV', 'PLUGIN', 'PLUG-IN', 'PLUG-IN HYBRID']);
const HYBRID_CODES = new Set(['HY', 'HB', 'HE', 'H', 'HYB', 'HYBRID', 'HIBRIDO', 'HÍBRIDO', 'HEV']);
const DIESEL_CODES = new Set(['DS', 'D', 'Q', 'DIE', 'DIESEL']);
const LPG_CODES = new Set(['LG', 'LP', 'L', 'S', 'LPG', 'GPL', 'GLP', 'CN', 'CNG', 'GNV']);
const FLEX_CODES = new Set(['FL', 'FX', 'ET', 'U', 'X', 'ETHANOL', 'ETANOL', 'FLEX', 'F']);
const HYDROGEN_CODES = new Set(['H2', 'A', 'HYDROGEN', 'HIDROGENIO', 'HIDROGÊNIO']);
const GASOLINE_CODES = new Set(['UL', 'P', 'V', 'Z', 'G', 'ULP', 'UNL', 'PET', 'PETROL', 'GASOLINE', 'GASOLINA', 'UNLEADED']);

/**
 * Resolve o combustível/motorização real a partir dos atributos vindos do XML da XRS
 * (`fuelTypeCode`, `carCategoryCode` ACRISS, `carCategoryType` e `carCategorySample`).
 * Nunca inventa "Gasolina" quando os atributos não identificam o combustível.
 */
export function resolveXrsFuelInfo(input: {
  fuelTypeCode?: string | null;
  acrissCode?: string | null;
  carCategoryType?: string | null;
  carCategorySample?: string | null;
}): ResolvedFuelInfo | null {
  const fuel = String(input.fuelTypeCode ?? '').trim().toUpperCase();
  const acriss = String(input.acrissCode ?? '').trim().toUpperCase();
  const acriss4 = acriss.length === 4 ? acriss[3] : '';
  const catType = String(input.carCategoryType ?? '').trim().toUpperCase();
  const sample = String(input.carCategorySample ?? '').trim().toUpperCase();

  if (ELECTRIC_CODES.has(fuel) || catType === 'ELECTRIC' || acriss4 === 'E' || acriss4 === 'C') {
    return { label: 'Elétrico', kind: 'electric' };
  }

  if (PLUGIN_CODES.has(fuel) || acriss4 === 'I' || /\b(PHEV|PLUG[\s-]?IN)\b/.test(sample)) {
    return { label: 'Híbrido Plug-in', kind: 'plugin_hybrid' };
  }

  if (HYBRID_CODES.has(fuel) || catType === 'HYBRID' || acriss4 === 'H' || /\bHYBRID\b/.test(sample)) {
    if (DIESEL_CODES.has(fuel)) {
      return { label: 'Híbrido Diesel', kind: 'hybrid' };
    }
    return { label: 'Híbrido', kind: 'hybrid' };
  }

  if (DIESEL_CODES.has(fuel) || acriss4 === 'D' || acriss4 === 'Q') {
    return { label: 'Diesel', kind: 'diesel' };
  }

  if (LPG_CODES.has(fuel)) {
    return { label: 'GLP', kind: 'lpg' };
  }

  if (FLEX_CODES.has(fuel)) {
    return { label: 'Flex', kind: 'flex' };
  }

  if (HYDROGEN_CODES.has(fuel)) {
    return { label: 'Hidrogênio', kind: 'hydrogen' };
  }

  if (GASOLINE_CODES.has(fuel)) {
    return { label: 'Gasolina', kind: 'gasoline' };
  }

  return null;
}
