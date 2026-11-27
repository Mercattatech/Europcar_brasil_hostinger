/**
 * Resolução unificada do modelo do veículo para e-mails de reserva.
 *
 * Problema corrigido: anteriormente `carCategoryName` ("STANDARD, 4 DOORS, AUTOMATIC, A/C")
 * tinha prioridade sobre `carCategorySample` ("Alfa Romeo Giulia ou similar").
 * Aqui priorizamos SEMPRE o modelo comercial/exemplo do veículo e deixamos a descrição
 * técnica genérica apenas como último fallback.
 */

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
  fallback?: string;
}

/**
 * Resolve o nome/modelo comercial do carro para exibição em "Descrição / Exemplo" ({{CARRO}} / {{MODELO_CARRO}}).
 *
 * Ordem de prioridade:
 * 1. `car.carCategorySample` (ex.: "Alfa Romeo Giulia ou similar")
 * 2. `booking.selectedCarName` (quando não for descrição técnica genérica)
 * 3. `car.model` / `car.name` (quando não for descrição técnica genérica)
 * 4. `xrsCarSample` extraído do XML do XRS (quando não for descrição técnica genérica)
 * 5. `overrideFriendlyName` (CarCategoryOverride no banco, quando não for descrição técnica genérica)
 * 6. Fallback final: `car.carCategoryName || car.name || car.carCategoryCode || booking.carCategory`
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

  const sample = clean(car?.carCategorySample) || clean(car?.sample);
  if (sample && !isGenericCategoryDescription(sample)) return sample;

  const selected = nonGeneric(booking?.selectedCarName);
  if (selected) return selected;

  const model = nonGeneric(car?.model) || nonGeneric(car?.vehicleModel) || nonGeneric(car?.name);
  if (model) return model;

  const xrsSample = nonGeneric(options.xrsCarSample);
  if (xrsSample) return xrsSample;

  const overrideName = nonGeneric(options.overrideFriendlyName);
  if (overrideName) return overrideName;

  // Se havia um sample mesmo sendo técnico, ou outros fallbacks
  return (
    sample ||
    clean(booking?.selectedCarName) ||
    clean(car?.carCategoryName) ||
    clean(car?.name) ||
    clean(options.xrsCarSample) ||
    clean(options.overrideFriendlyName) ||
    clean(car?.carCategoryCode) ||
    clean(car?.acrissCode) ||
    clean(booking?.carCategory) ||
    clean(options.fallback) ||
    ''
  );
}
