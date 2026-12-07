/**
 * paymentSplit — Regra de pagamento: on-line (conta empresarial) × balcão
 *
 * A decisão é feita POR LINHA DE COBRANÇA, olhando o <payer> de cada <chargeLine>:
 *   - <payer ba="..."> com `ba` não vazio → PAGO ON-LINE (conta empresarial)
 *   - <payer> sem `ba` (normalmente dvrName) → PAGO NO BALCÃO (condutor, na retirada)
 *
 * Regras:
 *   - Nenhum código de conta é fixado aqui: qualquer `ba` não vazio conta.
 *   - `isPrepaid` NÃO é usado na decisão.
 *   - Linhas de IVA (00028) seguem o próprio payer — sem rateio.
 *   - Totais de cada lado vêm do <payerList> (dueToPayInBookingCurrency / dueToPayInRentingCurrency).
 *   - Detalhamento vem das <chargeLine> agrupadas pela regra acima.
 *   - Validação: soma das linhas de cada lado × payerList daquele lado (tolerância 0,01).
 *     Divergência → vale o payerList + log de alerta com o resNumber.
 *   - Soma dos dois lados × totalRateEstimateInBookingCurrency / InRentingCurrency.
 *   - Linhas 0,00 não entram nos blocos; proteções a 0,00 vão para "Incluso" com a franquia
 *     (excessWithPOM / bkExcessWithPOM do <insuranceList> type="I").
 *
 * Módulo PURO (sem imports): roda no browser (Step 3 / checkout), no servidor
 * (bookReservation / e-mail) e nos testes (`node --test`).
 *
 * Entrada: o nó `reservation` já parseado pelo xml2js ({ explicitArray: false }),
 * em que os atributos ficam em `$`. Objetos com atributos "achatados" também são aceitos.
 */

// ─── Tipos ──────────────────────────────────────────────────────────────────

export type PaymentSide = 'online' | 'counter';

export interface SplitLine {
  /** chrgTy do XRS (ex.: 00001, 00024, 00028) */
  chrgTy: string;
  /** auxK do XRS (ex.: CDW, THW, código da conta) */
  auxK: string;
  /** chrgTyDesc original do XRS */
  originalDesc: string;
  /** Descrição em PT-BR (ou a original, se não mapeada) */
  label: string;
  /** true quando a descrição foi traduzida pelo mapa */
  mapped: boolean;
  side: PaymentSide;
  /** Valor em BRL (priceInBookingCurrency) — já com markup no bloco on-line, se houver */
  priceBRL: number;
  /** Valor na moeda da locação (price) — já com markup no bloco on-line, se houver */
  priceLocal: number;
}

export interface IncludedItem {
  code: string;
  chrgTy: string;
  label: string;
  side: PaymentSide;
  /** Franquia na moeda da locação (excessWithPOM) — null quando não há franquia */
  excessLocal: number | null;
  /** Franquia em BRL (bkExcessWithPOM) — null quando não há franquia */
  excessBRL: number | null;
}

export interface SplitBlock {
  side: PaymentSide;
  /** Linhas cobradas com valor > 0 */
  lines: SplitLine[];
  /** Itens inclusos (0,00) que pertencem a este lado (com BA no on-line, sem BA no balcão) */
  included: IncludedItem[];
  /** Subtotal exibido/cobrado (payerList, ou soma das linhas se payerList ausente) — com markup no on-line */
  subtotalBRL: number;
  subtotalLocal: number;
  /** Subtotal SEM markup (valor do XRS) */
  netSubtotalBRL: number;
  netSubtotalLocal: number;
  /** Soma das chargeLines do lado (sem markup) */
  linesSumBRL: number;
  linesSumLocal: number;
  /** Valor do payerList para este lado (null se ausente) */
  payerListBRL: number | null;
  payerListLocal: number | null;
  /** true quando a soma das linhas diverge do payerList (> 0,01) */
  mismatch: boolean;
}

export interface CouponSplitSummary {
  code: string;
  scope?: string;
  appliedPercent: number;
  discountBRL: number;
  discountLocal: number;
  originalOnlineBRL: number;
  originalOnlineLocal: number;
  originalTotalBRL: number;
  originalTotalLocal: number;
  baseRateNetBRL?: number;
  effectiveMarkupAfter?: number;
  discountLabel?: string;
  isPremiumTariff?: boolean;
}

export interface PaymentSplit {
  version: 1;
  resNumber: string | null;
  /** Moeda da locação (ex.: EUR) */
  localCurrency: string;
  /** Moeda da reserva (ex.: BRL) */
  bookingCurrency: string;
  isPriceSecret: boolean;
  /** Se a reserva possui Proteção Premium / Franquia Zero */
  isZeroExcess?: boolean;
  /** Markup aplicado ao bloco on-line (percentual, ex.: 10 = 10%) */
  onlineMarkupPercent: number;
  online: SplitBlock | null;
  counter: SplitBlock | null;
  included: IncludedItem[];
  /** Total (on-line com markup + balcão, já líquido de cupom se houver) */
  totalBRL: number;
  totalLocal: number;
  /** Total do XRS (sem markup) */
  netTotalBRL: number;
  netTotalLocal: number;
  totalRateEstimateBRL: number | null;
  totalRateEstimateLocal: number | null;
  /** true quando a soma dos dois lados (sem markup) bate com o totalRateEstimate */
  totalMatches: boolean;
  /** Resumo do cupom aplicado exclusivamente sobre o Base Rate do bloco on-line */
  coupon?: CouponSplitSummary | null;
  /** Mensagens de alerta (divergências / payerList ausente) */
  alerts: string[];
  /** Descrições do XRS sem tradução no mapa */
  unmappedDescriptions: string[];
}

export interface PaymentSplitOptions {
  /** Markup percentual aplicado SOMENTE ao bloco on-line (ex.: margem ETO do painel). Default 0. */
  onlineMarkupPercent?: number;
  /** resNumber para os logs quando o nó não tem (ex.: cotação). */
  resNumber?: string | null;
  /** Se a reserva possui Proteção Premium / Franquia Zero */
  isZeroExcess?: boolean;
  /** Códigos de extras opcionais adicionados (equipamentos, proteções extras) que NÃO devem receber markup */
  extraCodes?: Set<string> | string[];
  /** Valor total em BRL dos extras adicionados conhecidos */
  knownExtrasBRL?: number;
  /** Valor total em moeda local dos extras adicionados conhecidos */
  knownExtrasLocal?: number;
  /** Cupom aplicado sobre o Base Rate (reduz exclusivamente o subtotal on-line sem nunca ficar abaixo do custo líquido XRS) */
  coupon?: {
    code: string;
    scope?: string;
    appliedPercent: number;
    discountBRL: number;
    discountLocal?: number;
    baseRateNetBRL?: number;
    effectiveMarkupAfter?: number;
    discountLabel?: string;
    isPremiumTariff?: boolean;
  } | null;
  /** Logger (default: console). Use `null` para silenciar. */
  logger?: Pick<Console, 'warn'> | null;
}

// ─── Constantes ─────────────────────────────────────────────────────────────

export const AMOUNT_TOLERANCE = 0.01;

/** Mapa chrgTyDesc (maiúsculas) → PT-BR */
export const CHARGE_DESC_PT: Record<string, string> = {
  'BASIC RENTAL': 'Diárias',
  'VAT': 'Impostos (IVA)',
  'AIRPORT SURCHARGE': 'Taxa de aeroporto',
  'RAILWAY STATION SURCHARGE': 'Taxa de estação ferroviária',
  'ONE-WAY CHARGE': 'Taxa de devolução em outra loja',
  'ACCIDENT & DAMAGE PROTECTION': 'Proteção contra danos',
  'COLLISION DAMAGE WAIVER': 'Proteção contra danos por colisão (CDW)',
  'SUPER COLLISION DAMAGE WAIVER': 'Super proteção contra danos (SCDW)',
  'THEFT PROTECTION': 'Proteção contra roubo',
  'THEFT WAIVER': 'Proteção contra roubo (THW)',
  'SUPER THEFT WAIVER CHARGE': 'Super proteção contra roubo (STHW)',
  'LICENSES & FEES': 'Taxas e licenças',
  'HIGH SEASON SURCHARGE': 'Sobretaxa de alta temporada',
  'ENVIRONMENTAL CONTRIBUTION': 'Contribuição ambiental',
  'ECOLOGICAL FEE': 'Contribuição ambiental (Ecologic)',
  'ECOLOGIC': 'Contribuição ambiental (Ecologic)',
  'SNOW CHAINS ITALY': 'Equipamento de inverno / Correntes para neve (Snow Chains Italy)',
  'SNOW CHAINS': 'Correntes para neve',
  'WINTER TIRES': 'Equipamento / Pneus de inverno',
  'WINTER TYRES': 'Equipamento / Pneus de inverno',
  'WINTER EQUIPMENT': 'Equipamento de inverno',
  'ADDITIONAL DRIVER': 'Condutor adicional',
  'YOUNG DRIVER': 'Taxa de condutor jovem',
  'YOUNG DRIVER SURCHARGE': 'Taxa de condutor jovem',
  'NAVIGATION SYSTEM': 'GPS / Sistema de navegação',
  'GPS': 'GPS / Sistema de navegação',
  'CHILD SEAT': 'Cadeirinha infantil',
  'BABY SEAT': 'Assento para bebê',
  'BOOSTER SEAT': 'Assento de elevação (Booster)',
  'CROSS BORDER': 'Taxa de travessia de fronteira',
  'CROSS BORDER FEE': 'Taxa de travessia de fronteira',
  'ROADSIDE ASSISTANCE': 'Assistência na estrada 24h',
  'PERSONAL ACCIDENT INSURANCE': 'Proteção para acidentes pessoais (PAI)',
  'WINDSCREEN / GLASS / LIGHTS / TYRE': 'Proteção de vidros, faróis e pneus',
  'PREMIUM PROTECTION': 'Proteção Premium — Franquia Zero',
  'PREMIUM PROTECTION PACKAGE': 'Proteção Premium — Franquia Zero',
  'MEDIUM PROTECTION': 'Proteção Média',
  'MEDIUM PROTECTION PACKAGE': 'Proteção Média',
};

/** chrgTy que nunca vão para a lista "Incluso" mesmo a 0,00 (IVA, diárias, km livre) */
const NEVER_INCLUDED_CHRGTY = new Set(['00001', '00028', '00048']);

const CURRENCY_SYMBOL: Record<string, string> = {
  BRL: 'R$',
  EUR: '€',
  USD: 'US$',
  GBP: '£',
};

// ─── Helpers ────────────────────────────────────────────────────────────────

function attrsOf(node: any): Record<string, any> {
  if (!node || typeof node !== 'object') return {};
  return node.$ && typeof node.$ === 'object' ? node.$ : node;
}

function asArray<T>(v: T | T[] | undefined | null): T[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

function num(v: any): number {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

function numOrNull(v: any): number | null {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** `ba` preenchido (qualquer valor não vazio) → conta empresarial */
export function hasBusinessAccount(payerAttrs: Record<string, any> | null | undefined): boolean {
  const ba = payerAttrs?.ba;
  return typeof ba === 'string' ? ba.trim() !== '' : ba !== undefined && ba !== null && String(ba).trim() !== '';
}

/** Traduz chrgTyDesc para PT-BR. Não mapeado → texto original. */
export function translateChargeDesc(desc: string): { label: string; mapped: boolean } {
  const key = (desc || '').trim().toUpperCase();
  const pt = CHARGE_DESC_PT[key];
  if (pt) return { label: pt, mapped: true };
  return { label: (desc || '').trim(), mapped: false };
}

function formatNumberPtBR(value: number): string {
  const v = round2(Math.abs(value));
  const [int, dec] = v.toFixed(2).split('.');
  const intFmt = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${value < 0 ? '-' : ''}${intFmt},${dec}`;
}

/** R$ 1.391,92 */
export function formatBRL(value: number): string {
  return `R$ ${formatNumberPtBR(value)}`;
}

/** € 239,47 (ou "<SÍMBOLO/CÓDIGO> 0,00" para outras moedas) */
export function formatMoney(value: number, currency: string): string {
  const cur = (currency || '').toUpperCase();
  const symbol = CURRENCY_SYMBOL[cur] || cur || '';
  return `${symbol} ${formatNumberPtBR(value)}`.trim();
}

/** "R$ 1.391,92 (€ 239,47)" — BRL em destaque, moeda local entre parênteses */
export function formatBRLWithLocal(brl: number, local: number, localCurrency: string): string {
  const cur = (localCurrency || '').toUpperCase();
  if (!cur || cur === 'BRL') return formatBRL(brl);
  return `${formatBRL(brl)} (${formatMoney(local, cur)})`;
}

const EQUIPMENT_CHRGTY = new Set(['00018', '00020', '00021', '00022', '00023', '00076']);
const OPTIONAL_EXTRA_CODES = new Set([
  'ADD', 'ADR', 'CSB', 'CSI', 'CST', 'CBS', 'BST', 'NVS', 'NAV', 'GPS',
  'TOL', 'TOLL', 'VVR', 'ETL', 'CBF', 'LRC', 'SKR', 'SKB', 'SKV', 'WFI',
  'WIFI', 'CO2', 'SCH', 'ED1', 'IER', 'DVD', 'DSL', 'STR', 'WWI', 'WIN',
  'RSA', 'RSE', 'LRSA', 'PAI', 'SPAI', 'SPPAI', 'MEDIUM', 'PREMIUM',
  'PREMPRE', 'PREMPLUS', 'PREMUP', 'PROPLUS', 'INTERIOR', 'INTCLEAN',
  'APP', 'AWC', 'PEP', 'FAW', 'FCO', 'GOZEN', 'RIM', 'SCDW', 'SPCDW',
  'STHW', 'SPTHW'
]);

export function isSnowChainsCharge(
  input: { chrgTy?: string; auxK?: string; code?: string; originalDesc?: string; descr?: string; name?: string } | null | undefined,
): boolean {
  if (!input) return false;
  const chrgTy = String(input.chrgTy || '').trim().toUpperCase();
  const aux = String(input.auxK || input.code || '').trim().toUpperCase();
  const desc = String(input.originalDesc || input.descr || input.name || '').trim();
  if (chrgTy === '00700') return true;
  if (aux === 'SNOW-IT' || aux === 'WINT' || aux === 'SNO' || aux === 'SNC' || aux === 'CHN' || aux.includes('SNOW')) {
    return true;
  }
  if (/snow\s*-?\s*chains?/i.test(desc) || /correntes?\s*(de|para)\s*neve/i.test(desc) || /catene\s*(da|per)\s*neve/i.test(desc)) {
    return true;
  }
  return false;
}

export function extractMandatorySnowChainsFromInsurances(
  includedInsurances: any[] | null | undefined,
): { code: string; descr: string; priceBRL: number; priceLocal: number } | null {
  if (!Array.isArray(includedInsurances)) return null;
  for (const ins of includedInsurances) {
    const a = ins?.$ || ins;
    if (!a || String(a.type || '').trim().toUpperCase() !== 'M') continue;
    if (!isSnowChainsCharge(a)) continue;
    const priceBRL = round2(parseFloat(String(a.rentalPriceInBookingCurrencyAI || a.priceInBookingCurrency || '0')) || 0);
    const priceLocal = round2(parseFloat(String(a.rentalPriceAI || a.price || '0')) || 0);
    if (priceBRL <= 0 && priceLocal <= 0) continue;
    return {
      code: String(a.code || 'SNOW-IT').trim().toUpperCase(),
      descr: String(a.descr || 'Snow chains Italy').trim(),
      priceBRL,
      priceLocal,
    };
  }
  return null;
}

export function computeEtoTotalWithMargin(
  rawLocal: number,
  rawBRL: number,
  marginPercent: number,
  snowLocal = 0,
  snowBRL = 0,
): { totalLocal: number; totalBRL: number } {
  const factor = 1 + (marginPercent || 0) / 100;
  const taxableLocal = Math.max(0, (rawLocal || 0) - (snowLocal || 0));
  const taxableBRL = Math.max(0, (rawBRL || 0) - (snowBRL || 0));
  return {
    totalLocal: round2(taxableLocal * factor + (snowLocal || 0)),
    totalBRL: round2(taxableBRL * factor + (snowBRL || 0)),
  };
}

/**
 * Identifica se uma linha de cobrança do XRS é um EXTRA ADICIONADO opcional
 * (equipamentos como cadeira de bebê, GPS, condutor adicional, ou proteções opcionais adicionadas).
 * Extras adicionados NUNCA devem receber markup comercial.
 */
export function isExtraChargeLine(line: SplitLine, isZeroExcess = false): boolean {
  const chrgTy = String(line.chrgTy || '');
  const auxK = String(line.auxK || '').toUpperCase();
  const desc = String(line.originalDesc || '').toLowerCase();

  // Itens padrão do pacote básico do veículo NUNCA são extras:
  // Diárias (00001), IVA (00028), Aeroporto (00024), One-way (00030), LAF (00090), HSS (00546),
  // Snow chains na Itália (00700 / SNOW-IT), Ecological fee (00621 / ECOLOGIC), Jovem condutor (00070), Km livre (00048)
  if (
    chrgTy === '00001' || chrgTy === '00028' || chrgTy === '00024' ||
    chrgTy === '00030' || chrgTy === '00090' || chrgTy === '00546' ||
    chrgTy === '00700' || auxK === 'SNOW-IT' || chrgTy === '00621' ||
    auxK === 'ECOLOGIC' || chrgTy === '00070' || chrgTy === '00048' ||
    chrgTy === '00006' || chrgTy === '00008'
  ) {
    return false;
  }

  // Se a tarifa for Franquia Zero (contractID 56935495), a Franquia Zero é a tarifa básica do carro
  if (isZeroExcess && (auxK === 'ZERO_EXCESS' || chrgTy === 'ZERO_EXCESS' || /franquia\s*zero|premium\s*protection/i.test(desc))) {
    return false;
  }

  // Equipamentos opcionais ou adicionais conhecidos (inclui 00076 condutor adicional, GPS, cadeiras, etc.)
  if (EQUIPMENT_CHRGTY.has(chrgTy) || OPTIONAL_EXTRA_CODES.has(auxK)) {
    if (isZeroExcess && (auxK === 'SCDW' || auxK === 'SPCDW' || auxK === 'STHW' || auxK === 'SPTHW')) {
      return false; // Parte do pacote Franquia Zero
    }
    return true;
  }

  if (/additional\s*driver|condutor\s*adicional|segundo\s*motorista|extra\s*driver|child|baby|booster|cadeira|assento|gps|navigation|navegador|rack|skirack|wi-fi|wifi|toll|ped[aá]gio|via\s*verde|transfronteiri[çc]a|cross\s*border|co2|carbon/i.test(desc)) {
    return true;
  }

  return false;
}

/**
 * Aplica markup às linhas e ao subtotal, garantindo que a soma das linhas
 * exibidas seja exatamente o subtotal exibido (resíduo de arredondamento
 * vai para a maior linha base). Linhas marcadas como extras NUNCA recebem markup.
 */
function applyMarkup(
  lines: SplitLine[],
  target: number,
  key: 'priceBRL' | 'priceLocal',
  factor: number,
  isExtraPredicate?: (line: SplitLine) => boolean
): number {
  const targetRounded = round2(target);
  if (lines.length === 0) return targetRounded;

  const baseLines = isExtraPredicate ? lines.filter((l) => !isExtraPredicate(l)) : lines;
  const extraLines = isExtraPredicate ? lines.filter((l) => isExtraPredicate(l)) : [];
  const extraSum = extraLines.reduce((s, l) => s + l[key], 0);
  const targetBase = round2(targetRounded - extraSum);

  if (baseLines.length === 0) return targetRounded;

  let sum = 0;
  let maxIdx = 0;
  baseLines.forEach((l, i) => {
    l[key] = round2(l[key] * factor);
    sum += l[key];
    if (Math.abs(l[key]) > Math.abs(baseLines[maxIdx][key])) maxIdx = i;
  });
  const residual = round2(targetBase - sum);
  if (residual !== 0) baseLines[maxIdx][key] = round2(baseLines[maxIdx][key] + residual);
  return targetRounded;
}

// ─── Função principal ───────────────────────────────────────────────────────

/**
 * Calcula a divisão on-line × balcão a partir do nó `reservation` do XRS.
 * Retorna null quando não há <quote>/<chargeList> para analisar.
 */
export function computePaymentSplit(reservationNode: any, options: PaymentSplitOptions = {}): PaymentSplit | null {
  const logger = options.logger === undefined ? console : options.logger;
  const markupPct = Number.isFinite(options.onlineMarkupPercent as number) ? Number(options.onlineMarkupPercent) : 0;

  const resAttrs = attrsOf(reservationNode);
  const resNumber: string | null = (resAttrs.resNumber && String(resAttrs.resNumber)) || options.resNumber || null;
  const resTag = resNumber ? `resNumber=${resNumber}` : 'resNumber=(cotação)';

  const quote = reservationNode?.quote;
  if (!quote) return null;
  const q = attrsOf(quote);

  const rawLines = asArray(quote?.chargeList?.chargeLine);
  if (rawLines.length === 0) return null;

  const localCurrency = String(q.rentingCurrencyOfTotalRateEstimate || q.currency || '').toUpperCase();
  const bookingCurrency = String(q.bookingCurrencyOfTotalRateEstimate || 'BRL').toUpperCase();
  const isPriceSecret = String(q.isPriceSecret || '').toUpperCase() === 'Y';

  const alerts: string[] = [];
  const unmapped = new Set<string>();
  const warn = (msg: string) => {
    alerts.push(msg);
    logger?.warn(`[paymentSplit] ⚠️ ${resTag} — ${msg}`);
  };

  // ── Franquias do insuranceList type="I" (por código) ──
  const excessByCode = new Map<string, { local: number; brl: number }>();
  for (const ins of asArray(quote?.insuranceList?.insurance)) {
    const a = attrsOf(ins);
    if (String(a.type || '').toUpperCase() !== 'I') continue;
    const code = String(a.code || '').toUpperCase();
    if (!code) continue;
    excessByCode.set(code, { local: num(a.excessWithPOM), brl: num(a.bkExcessWithPOM) });
  }

  // ── Linhas de cobrança ──
  const onlineLines: SplitLine[] = [];
  const counterLines: SplitLine[] = [];
  const onlineIncluded: IncludedItem[] = [];
  const counterIncluded: IncludedItem[] = [];
  const included: IncludedItem[] = [];
  const includedKeys = new Set<string>();
  let onlineSumBRL = 0, onlineSumLocal = 0, counterSumBRL = 0, counterSumLocal = 0;
  let hasOnline = false, hasCounter = false;
  let counterVatPct = 0;

  for (const raw of rawLines) {
    const a = attrsOf(raw);
    const payerAttrs = attrsOf(raw?.payer);
    const side: PaymentSide = hasBusinessAccount(payerAttrs) ? 'online' : 'counter';
    const chrgTy = String(a.chrgTy || '');
    if (side === 'counter' && chrgTy === '00028') {
      const pct = num(a.chrgPct);
      if (pct > 0 && pct <= 100) counterVatPct = pct;
    }
    const auxK = String(a.auxK || '').toUpperCase();
    const originalDesc = String(a.chrgTyDesc || '').trim();
    const { label, mapped } = translateChargeDesc(originalDesc);
    if (!mapped && originalDesc && !unmapped.has(originalDesc)) {
      unmapped.add(originalDesc);
      logger?.warn(`[paymentSplit] ℹ️ ${resTag} — chrgTyDesc sem tradução: "${originalDesc}" (chrgTy=${chrgTy})`);
    }

    const priceBRL = num(a.priceInBookingCurrency);
    const priceLocal = num(a.price);

    if (side === 'online') { onlineSumBRL += priceBRL; onlineSumLocal += priceLocal; }
    else { counterSumBRL += priceBRL; counterSumLocal += priceLocal; }

    const isZero = Math.abs(priceBRL) < 0.005 && Math.abs(priceLocal) < 0.005;
    if (isZero) {
      // Proteções/taxas incluídas a 0,00 → distribuídas no bloco on-line (com BA) ou balcão (sem BA)
      const isBasicRental = chrgTy === '00001' || originalDesc.toUpperCase().startsWith('BASIC RENTAL');
      if (!NEVER_INCLUDED_CHRGTY.has(chrgTy) && !isBasicRental && label) {
        const key = `${side}:${label.toUpperCase()}`;
        if (!includedKeys.has(key)) {
          includedKeys.add(key);
          const exc = auxK ? excessByCode.get(auxK) : undefined;
          const item: IncludedItem = {
            code: auxK || chrgTy,
            chrgTy,
            label,
            side,
            excessLocal: exc && exc.local > 0 ? exc.local : null,
            excessBRL: exc && exc.brl > 0 ? exc.brl : null,
          };
          if (side === 'online') onlineIncluded.push(item);
          else counterIncluded.push(item);
          included.push(item);
        }
      }
      continue;
    }

    const line: SplitLine = { chrgTy, auxK, originalDesc, label, mapped, side, priceBRL, priceLocal };
    if (side === 'online') { onlineLines.push(line); hasOnline = true; }
    else { counterLines.push(line); hasCounter = true; }
  }

  // ── payerList ──
  const payers = asArray(quote?.payerList?.payer);
  let plOnlineBRL: number | null = null, plOnlineLocal: number | null = null;
  let plCounterBRL: number | null = null, plCounterLocal: number | null = null;
  for (const p of payers) {
    const a = attrsOf(p);
    const brl = num(a.dueToPayInBookingCurrency);
    const local = num(a.dueToPayInRentingCurrency ?? a.dueToPay);
    if (hasBusinessAccount(a)) {
      plOnlineBRL = (plOnlineBRL ?? 0) + brl;
      plOnlineLocal = (plOnlineLocal ?? 0) + local;
    } else {
      plCounterBRL = (plCounterBRL ?? 0) + brl;
      plCounterLocal = (plCounterLocal ?? 0) + local;
    }
  }
  if (payers.length === 0) warn('payerList ausente na resposta do XRS — usando a soma das chargeLines.');

  const buildBlock = (
    side: PaymentSide,
    lines: SplitLine[],
    blockIncluded: IncludedItem[],
    sumBRL: number,
    sumLocal: number,
    plBRL: number | null,
    plLocal: number | null,
  ): SplitBlock => {
    const linesSumBRL = round2(sumBRL);
    const linesSumLocal = round2(sumLocal);
    const sideName = side === 'online' ? 'on-line (ba)' : 'balcão (dvrName)';
    let mismatch = false;
    if (plBRL !== null && Math.abs(linesSumBRL - plBRL) > AMOUNT_TOLERANCE + 1e-9) {
      mismatch = true;
      warn(`soma das chargeLines do lado ${sideName} (${formatBRL(linesSumBRL)}) diverge do payerList (${formatBRL(plBRL)}). Exibindo o valor do payerList.`);
    }
    if (plLocal !== null && Math.abs(linesSumLocal - plLocal) > AMOUNT_TOLERANCE + 1e-9) {
      mismatch = true;
      warn(`soma das chargeLines do lado ${sideName} (${formatMoney(linesSumLocal, localCurrency)}) diverge do payerList (${formatMoney(plLocal, localCurrency)}). Exibindo o valor do payerList.`);
    }
    const netSubtotalBRL = round2(plBRL ?? linesSumBRL);
    const netSubtotalLocal = round2(plLocal ?? linesSumLocal);
    return {
      side,
      lines,
      included: blockIncluded,
      subtotalBRL: netSubtotalBRL,
      subtotalLocal: netSubtotalLocal,
      netSubtotalBRL,
      netSubtotalLocal,
      linesSumBRL,
      linesSumLocal,
      payerListBRL: plBRL === null ? null : round2(plBRL),
      payerListLocal: plLocal === null ? null : round2(plLocal),
      mismatch,
    };
  };

  // ── Proteção Premium (Franquia Zero): oculta as proteções básicas (CDW/THW) e adiciona Franquia Zero ──
  const isZeroExcess = Boolean(
    options.isZeroExcess ?? (
      attrsOf(reservationNode).zeroExcess === 'true' ||
      attrsOf(reservationNode).zeroExcess === true ||
      attrsOf(reservationNode).contractID === '56935495' ||
      attrsOf(reservationNode?.quote).contractID === '56935495' ||
      attrsOf(reservationNode?.rate).contractID === '56935495'
    )
  );

  if (isZeroExcess) {
    const isOtherProtection = (item: IncludedItem) => {
      if (item.code === 'ZERO_EXCESS') return false;
      const c = (item.code || '').toUpperCase();
      if (
        c === 'CDW' || c === 'THW' || c === 'LDW' || c === 'SLDW' ||
        c === 'SPCDW' || c === 'SCDW' || c === 'WWI' || c === 'PAI' ||
        c === 'SPPAI' || c === 'STHW' || c === 'SPTHW' || c === 'TW' ||
        c === 'TWC' || c === 'THEFT' || c === 'RSA' || c === 'WIND' || c === 'TIRE'
      ) {
        return true;
      }
      const lbl = item.label || '';
      if (/theft/i.test(lbl)) return true; // Pegar SUPER THEFT WAIVER CHARGE, Theft Waiver, etc.
      if (/waiver/i.test(lbl)) return true;
      if (/roubo|furto/i.test(lbl)) return true;
      if (/protection\s*package/i.test(lbl)) return true;
      if (/pacote\s*de\s*prote[cç][aã]o/i.test(lbl)) return true;
      if (/premium\s*protection/i.test(lbl) && !/franquia\s*zero/i.test(lbl)) return true;
      if (/prote[cç][aã]o\s*contra\s*(roubo|danos|furto)/i.test(lbl)) return true;
      if (/accident\s*&\s*damage/i.test(lbl)) return true;
      if (/damage\s*(waiver|protection|charge)?/i.test(lbl)) return true;
      if (/collision\s*(damage|waiver)?/i.test(lbl)) return true;
      if (/vidro|pneu|windscreen|tyre|tire/i.test(lbl)) return true;
      if (/acidente\s*pessoal|personal\s*accident/i.test(lbl)) return true;
      if (/roadside\s*assistance|assist[eê]ncia\s*(24h|em\s*viagem|na\s*estrada)/i.test(lbl)) return true;
      return false;
    };

    const filterInc = (list: IncludedItem[]) => list.filter((i) => !isOtherProtection(i));

    const newOnlineInc = filterInc(onlineIncluded);
    const premiumItem: IncludedItem = {
      code: 'ZERO_EXCESS',
      chrgTy: 'ZERO_EXCESS',
      label: 'Proteção Premium — Franquia Zero',
      side: 'online',
      excessLocal: null,
      excessBRL: null,
    };
    newOnlineInc.unshift(premiumItem);
    onlineIncluded.length = 0;
    onlineIncluded.push(...newOnlineInc);

    const newCounterInc = filterInc(counterIncluded);
    counterIncluded.length = 0;
    counterIncluded.push(...newCounterInc);

    const newInc = filterInc(included);
    newInc.unshift(premiumItem);
    included.length = 0;
    included.push(...newInc);
  }

  // Bloco existe se houver linha com valor OU valor no payerList daquele lado OU itens inclusos
  const showOnline = hasOnline || (plOnlineBRL ?? 0) > AMOUNT_TOLERANCE || onlineIncluded.length > 0;
  const showCounter = hasCounter || (plCounterBRL ?? 0) > AMOUNT_TOLERANCE || counterIncluded.length > 0;

  const online = showOnline ? buildBlock('online', onlineLines, onlineIncluded, onlineSumBRL, onlineSumLocal, plOnlineBRL, plOnlineLocal) : null;
  const counter = showCounter ? buildBlock('counter', counterLines, counterIncluded, counterSumBRL, counterSumLocal, plCounterBRL, plCounterLocal) : null;

  // ── Conferência com o totalRateEstimate (valores do XRS, sem markup) ──
  const netTotalBRL = round2((online?.netSubtotalBRL ?? 0) + (counter?.netSubtotalBRL ?? 0));
  const netTotalLocal = round2((online?.netSubtotalLocal ?? 0) + (counter?.netSubtotalLocal ?? 0));
  const totalRateEstimateBRL = numOrNull(q.totalRateEstimateInBookingCurrency);
  const totalRateEstimateLocal = numOrNull(q.totalRateEstimateInRentingCurrency ?? q.totalRateEstimate);
  let totalMatches = true;
  if (totalRateEstimateBRL !== null && Math.abs(netTotalBRL - totalRateEstimateBRL) > AMOUNT_TOLERANCE + 1e-9) {
    totalMatches = false;
    warn(`on-line + balcão (${formatBRL(netTotalBRL)}) diverge do totalRateEstimateInBookingCurrency (${formatBRL(totalRateEstimateBRL)}).`);
  }
  if (totalRateEstimateLocal !== null && Math.abs(netTotalLocal - totalRateEstimateLocal) > AMOUNT_TOLERANCE + 1e-9) {
    totalMatches = false;
    warn(`on-line + balcão (${formatMoney(netTotalLocal, localCurrency)}) diverge do totalRateEstimateInRentingCurrency (${formatMoney(totalRateEstimateLocal, localCurrency)}).`);
  }

  // ── Markup no bloco on-line (ex.: margem ETO) ──
  // No modelo Europcar Tour Operator (B2B):
  // O markup comercial (ex: 25%) incide ESTRITAMENTE sobre o pacote base do veículo (diárias + taxas obrigatórias).
  // Extras adicionados (equipamentos, proteções opcionais) NUNCA recebem markup comercial (margem 0%).
  // O valor no balcão é fixo/exato em moeda local (definido pela Europcar local, ex: taxas e extras locais).
  // O que é pago ao Tour Operator (on-line) é a soma: (Base com Margem - Balcão Base) + Extras On-line (sem markup).
  const extraCodesSet = options.extraCodes instanceof Set
    ? options.extraCodes
    : Array.isArray(options.extraCodes)
    ? new Set(options.extraCodes.map((c) => String(c).toUpperCase()))
    : null;

  // ── Mapeamento de itens Mandatórios / Inclusos (type="M" ou type="I") ──
  // Conforme regra de negócio da Europcar:
  // - Itens MANDATÓRIOS (type="M", type="I", taxas de aeroporto, snow chains na Itália no inverno, etc.): APLICAM MARKUP.
  // - Itens NÃO-MANDATÓRIOS / Opcionais (type="O", condutor adicional, cadeira de bebê, GPS, WWI, etc.): NÃO APLICAM MARKUP.
  const mandatoryCodes = new Set<string>([
    'SNOW-IT', 'WINT', '00700', 'LAF', '00090', '00024', '00546', '00621', 'ECOLOGIC', '00030', '00048', '00070'
  ]);
  for (const eq of asArray(quote?.equipmentList?.equipment)) {
    const a = attrsOf(eq);
    const code = String(a.code || '').toUpperCase();
    const type = String(a.type || '').toUpperCase();
    if (type === 'M' || type === 'I') mandatoryCodes.add(code);
  }
  for (const ins of asArray(quote?.insuranceList?.insurance)) {
    const a = attrsOf(ins);
    const code = String(a.code || '').toUpperCase();
    const type = String(a.type || '').toUpperCase();
    if (type === 'M' || type === 'I') mandatoryCodes.add(code);
  }

  const isExtraLine = (line: SplitLine): boolean => {
    const aux = (line.auxK || '').toUpperCase();
    const ty = (line.chrgTy || '').toUpperCase();

    // Se o item for MANDATÓRIO (type="M", type="I" ou taxa obrigatória de locação), APLICA MARKUP (não é extra opcional)
    if (mandatoryCodes.has(aux) || mandatoryCodes.has(ty)) return false;

    if (extraCodesSet) {
      if (extraCodesSet.has(aux) || extraCodesSet.has(ty)) return true;
    }
    return isExtraChargeLine(line, isZeroExcess);
  };

  const onlineExtraLines = (online?.lines || []).filter(isExtraLine);
  const counterExtraLines = (counter?.lines || []).filter(isExtraLine);

  let onlineExtraNetBRL = round2(onlineExtraLines.reduce((s, l) => s + l.priceBRL, 0));
  let onlineExtraNetLocal = round2(onlineExtraLines.reduce((s, l) => s + l.priceLocal, 0));
  let counterExtraNetBRL = round2(counterExtraLines.reduce((s, l) => s + l.priceBRL, 0));
  let counterExtraNetLocal = round2(counterExtraLines.reduce((s, l) => s + l.priceLocal, 0));

  let totalExtraNetBRL = round2(onlineExtraNetBRL + counterExtraNetBRL);
  let totalExtraNetLocal = round2(onlineExtraNetLocal + counterExtraNetLocal);

  // Se foram informados knownExtras (valores all-inclusive com taxas dos extras),
  // ajusta para garantir que a soma total dos extras seja no mínimo o valor conhecido
  if (options.knownExtrasBRL && options.knownExtrasBRL > totalExtraNetBRL) {
    const diffBRL = round2(options.knownExtrasBRL - totalExtraNetBRL);
    if (counterExtraLines.length > 0 || (counter?.lines?.length ?? 0) > 0) {
      counterExtraNetBRL = round2(counterExtraNetBRL + diffBRL);
    } else {
      onlineExtraNetBRL = round2(onlineExtraNetBRL + diffBRL);
    }
    totalExtraNetBRL = options.knownExtrasBRL;
  }

  if (options.knownExtrasLocal && options.knownExtrasLocal > totalExtraNetLocal) {
    const diffLocal = round2(options.knownExtrasLocal - totalExtraNetLocal);
    if (counterExtraLines.length > 0 || (counter?.lines?.length ?? 0) > 0) {
      counterExtraNetLocal = round2(counterExtraNetLocal + diffLocal);
    } else {
      onlineExtraNetLocal = round2(onlineExtraNetLocal + diffLocal);
    }
    totalExtraNetLocal = options.knownExtrasLocal;
  }

  // Itens obrigatórios locais de inverno no balcão (ex: SNOW-IT / WINT) são repassados sem margem comercial (0%)
  const counterSnowLines = (counter?.lines || []).filter((l) => isSnowChainsCharge(l));
  let snowNoMarkupBRL = 0;
  let snowNoMarkupLocal = 0;
  if (counter && counterSnowLines.length > 0) {
    const snowPreVatBRL = round2(counterSnowLines.reduce((s, l) => s + l.priceBRL, 0));
    const snowPreVatLocal = round2(counterSnowLines.reduce((s, l) => s + l.priceLocal, 0));
    const counterVatLines = counter.lines.filter((l) => l.chrgTy === '00028');
    const counterVatBRL = round2(counterVatLines.reduce((s, l) => s + l.priceBRL, 0));
    const counterVatLocal = round2(counterVatLines.reduce((s, l) => s + l.priceLocal, 0));
    const counterBaseNonVatLines = counter.lines.filter((l) => l.chrgTy !== '00028' && !isExtraLine(l));

    if (counterBaseNonVatLines.length === counterSnowLines.length) {
      snowNoMarkupBRL = round2(Math.min(counter.netSubtotalBRL, snowPreVatBRL + counterVatBRL));
      snowNoMarkupLocal = round2(Math.min(counter.netSubtotalLocal, snowPreVatLocal + counterVatLocal));
    } else if (counterVatPct > 0) {
      snowNoMarkupBRL = round2(Math.min(counter.netSubtotalBRL, snowPreVatBRL + counterVatBRL, snowPreVatBRL * (1 + counterVatPct / 100)));
      snowNoMarkupLocal = round2(Math.min(counter.netSubtotalLocal, snowPreVatLocal + counterVatLocal, snowPreVatLocal * (1 + counterVatPct / 100)));
    } else {
      const baseNonVatBRL = counterBaseNonVatLines.reduce((s, l) => s + l.priceBRL, 0);
      const baseNonVatLocal = counterBaseNonVatLines.reduce((s, l) => s + l.priceLocal, 0);
      const snowVatBRL = baseNonVatBRL > 0 ? round2(counterVatBRL * (snowPreVatBRL / baseNonVatBRL)) : 0;
      const snowVatLocal = baseNonVatLocal > 0 ? round2(counterVatLocal * (snowPreVatLocal / baseNonVatLocal)) : 0;
      snowNoMarkupBRL = round2(Math.min(counter.netSubtotalBRL, snowPreVatBRL + snowVatBRL));
      snowNoMarkupLocal = round2(Math.min(counter.netSubtotalLocal, snowPreVatLocal + snowVatLocal));
    }
  }

  // Custo líquido do pacote base do veículo (sem extras adicionados e sem snow chains repassado sem margem)
  const baseNetBRL = Math.max(0, round2((totalRateEstimateBRL ?? netTotalBRL) - totalExtraNetBRL - snowNoMarkupBRL));
  const baseNetLocal = Math.max(0, round2((totalRateEstimateLocal ?? netTotalLocal) - totalExtraNetLocal - snowNoMarkupLocal));

  // Balcão base (taxas obrigatórias locais do carro, sem snow chains repassado sem margem)
  const baseCounterBRL = Math.max(0, round2((counter?.netSubtotalBRL ?? 0) - counterExtraNetBRL - snowNoMarkupBRL));
  const baseCounterLocal = Math.max(0, round2((counter?.netSubtotalLocal ?? 0) - counterExtraNetLocal - snowNoMarkupLocal));

  // On-line base líquido
  const baseOnlineNetBRL = Math.max(0, round2((online?.netSubtotalBRL ?? 0) - onlineExtraNetBRL));
  const baseOnlineNetLocal = Math.max(0, round2((online?.netSubtotalLocal ?? 0) - onlineExtraNetLocal));

  if (online && markupPct !== 0) {
    const factor = 1 + markupPct / 100;

    // Markup incide SOMENTE sobre o pacote base do veículo
    const targetBaseTotalBRL = round2(baseNetBRL * factor);
    const targetBaseTotalLocal = round2(baseNetLocal * factor);

    // O on-line base é a diferença do pacote base com margem menos o balcão base
    const targetBaseOnlineBRL = Math.max(0, round2(targetBaseTotalBRL - baseCounterBRL));
    const targetBaseOnlineLocal = Math.max(0, round2(targetBaseTotalLocal - baseCounterLocal));

    // Extras adicionados entram no on-line a 0% de margem (valor líquido/facial exato)
    const targetOnlineBRL = round2(targetBaseOnlineBRL + onlineExtraNetBRL);
    const targetOnlineLocal = round2(targetBaseOnlineLocal + onlineExtraNetLocal);

    const effectiveFactorBRL = baseOnlineNetBRL > 0 ? (targetBaseOnlineBRL / baseOnlineNetBRL) : factor;
    const effectiveFactorLocal = baseOnlineNetLocal > 0 ? (targetBaseOnlineLocal / baseOnlineNetLocal) : factor;

    online.subtotalBRL = applyMarkup(online.lines, targetOnlineBRL, 'priceBRL', effectiveFactorBRL, isExtraLine);
    online.subtotalLocal = applyMarkup(online.lines, targetOnlineLocal, 'priceLocal', effectiveFactorLocal, isExtraLine);
  }

  let appliedCouponSummary: CouponSplitSummary | null = null;
  if (online && options.coupon && Number(options.coupon.discountBRL) > 0) {
    const originalOnlineBRL = online.subtotalBRL;
    const originalOnlineLocal = online.subtotalLocal;
    const originalTotalBRL = round2(originalOnlineBRL + (counter?.subtotalBRL ?? 0));
    const originalTotalLocal = round2(originalOnlineLocal + (counter?.subtotalLocal ?? 0));

    // Garante que o desconto do cupom deduzido do markup nunca deixe o valor on-line abaixo do custo líquido XRS
    const maxDeductibleBRL = Math.max(0, round2(originalOnlineBRL - online.netSubtotalBRL));
    const actualDiscountBRL = round2(Math.min(maxDeductibleBRL, Math.max(0, Number(options.coupon.discountBRL))));

    const maxDeductibleLocal = Math.max(0, round2(originalOnlineLocal - online.netSubtotalLocal));
    const rawLocalDiscount =
      options.coupon.discountLocal && Number(options.coupon.discountLocal) > 0
        ? Number(options.coupon.discountLocal)
        : originalOnlineBRL > 0
          ? round2(originalOnlineLocal * (actualDiscountBRL / originalOnlineBRL))
          : 0;
    const actualDiscountLocal = round2(Math.min(maxDeductibleLocal, Math.max(0, rawLocalDiscount)));

    if (actualDiscountBRL > 0) {
      online.subtotalBRL = round2(Math.max(online.netSubtotalBRL, originalOnlineBRL - actualDiscountBRL));
      online.subtotalLocal = round2(Math.max(online.netSubtotalLocal, originalOnlineLocal - actualDiscountLocal));

      appliedCouponSummary = {
        code: String(options.coupon.code).toUpperCase(),
        scope: options.coupon.scope || 'INTERNATIONAL',
        appliedPercent: Number(options.coupon.appliedPercent) || 0,
        discountBRL: actualDiscountBRL,
        discountLocal: actualDiscountLocal,
        originalOnlineBRL,
        originalOnlineLocal,
        originalTotalBRL,
        originalTotalLocal,
        baseRateNetBRL: options.coupon.baseRateNetBRL,
        effectiveMarkupAfter: options.coupon.effectiveMarkupAfter,
        discountLabel: options.coupon.discountLabel,
        isPremiumTariff: options.coupon.isPremiumTariff,
      };
    }
  }

  const totalBRL = round2((online?.subtotalBRL ?? 0) + (counter?.subtotalBRL ?? 0));
  const totalLocal = round2((online?.subtotalLocal ?? 0) + (counter?.subtotalLocal ?? 0));

  return {
    version: 1,
    resNumber,
    localCurrency,
    bookingCurrency,
    isPriceSecret,
    isZeroExcess,
    onlineMarkupPercent: markupPct,
    online,
    counter,
    included,
    totalBRL,
    totalLocal,
    netTotalBRL,
    netTotalLocal,
    totalRateEstimateBRL,
    totalRateEstimateLocal,
    totalMatches,
    ...(appliedCouponSummary ? { coupon: appliedCouponSummary } : {}),
    alerts,
    unmappedDescriptions: [...unmapped],
  };
}

/** Aviso padrão do bloco "A pagar no balcão" */
export function counterNotice(localCurrency: string): string {
  const cur = (localCurrency || '').toUpperCase() || 'moeda local';
  return `Este valor será cobrado na retirada do veículo, em ${cur}, no cartão do condutor.`;
}

const CURRENCY_NAME_PT: Record<string, string> = {
  CHF: 'francos suíços (CHF)', EUR: 'euros (EUR)', USD: 'dólares americanos (USD)', GBP: 'libras esterlinas (GBP)',
  CAD: 'dólares canadenses (CAD)', AUD: 'dólares australianos (AUD)', BRL: 'reais (BRL)', AED: 'dirhams (AED)',
  CLP: 'pesos chilenos (CLP)', UYU: 'pesos uruguaios (UYU)', ARS: 'pesos argentinos (ARS)', ZAR: 'rands sul-africanos (ZAR)',
  NZD: 'dólares neozelandeses (NZD)', NOK: 'coroas norueguesas (NOK)', SEK: 'coroas suecas (SEK)', DKK: 'coroas dinamarquesas (DKK)',
};

/** Frase do bloco "Valor total" (igual ao resumo de caixa do checkout) */
export function counterCurrencyNotice(localCurrency: string): string {
  const cur = (localCurrency || '').toUpperCase();
  const name = CURRENCY_NAME_PT[cur] || cur || 'moeda local';
  return `O pagamento da retirada será realizado em ${name}, no balcão da Europcar.`;
}

/** Texto da franquia de um item "Incluso" (ex.: "franquia € 1.900,00") */
export function includedExcessText(item: IncludedItem, localCurrency: string): string {
  if (item.excessLocal !== null) {
    return `franquia ${formatMoney(item.excessLocal, localCurrency)}`;
  }
  if (item.excessBRL !== null) {
    return `franquia ${formatBRL(item.excessBRL)}`;
  }
  return '';
}
