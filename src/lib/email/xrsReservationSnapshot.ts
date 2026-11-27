/**
 * xrsReservationSnapshot
 *
 * O XML da reserva no XRS (search.searchbyid → `reservation`) é a fonte da verdade do
 * que o cliente realmente contratou:
 *   - Modelo e especificações do veículo (`carCategorySample`, portas, lugares, malas, câmbio, A/C)
 *   - Proteções (`insuranceList`: incluídas `type="I"`, contratadas `type="O"`, franquias `excessWithPOM`)
 *   - Acessórios e equipamentos (`equipmentList`)
 *   - Taxas e itens obrigatórios da estação (`type="M"`, ex.: SNOW CHAINS ITALY, ECOLOGIC, LAF, HSS)
 *   - Quilometragem incluída (`includedKm`, `includedKmType`, `extraKmPrice`)
 *   - Cotação (`quote` → moeda, câmbio, total).
 */
import { readBooking } from '@/lib/europcar/xrsClient';
import { INSURANCE_NAMES_PT } from '@/lib/europcar/protectionSummary';
import { translateChargeDesc } from '@/lib/europcar/paymentSplit';

// Nomes amigáveis — mapa movido para protectionSummary (usável também no painel/client)
export { INSURANCE_NAMES_PT };

/** Códigos de proteção "de verdade" (exclui taxas/sobretaxas que o XRS também lista). */
const PROTECTION_CODES = new Set([
  'TPL', 'LDW', 'CDW', 'THW', 'SCDW', 'SPCDW', 'STHW', 'SPTHW', 'MEDIUM', 'PREMIUM', 'PREMPRE',
  'PREMUP', 'PREMPLUS', 'RSA', 'APP', 'PAI', 'PEP', 'PEC', 'SLDW', 'WWI', 'SPAI', 'INTERIOR',
  'AWC', 'XCU', 'FP',
]);

/** Tradução amigável de equipamentos e itens obrigatórios frequentes no XML do XRS */
export const XML_EQUIPMENT_AND_FEE_NAMES_PT: Record<string, string> = {
  'SNOW-IT': 'Equipamento de inverno / Correntes para neve (Snow Chains Italy)',
  'SNOW CHAINS ITALY': 'Equipamento de inverno / Correntes para neve (Snow Chains Italy)',
  'SNOW CHAINS': 'Correntes para neve',
  'WINT': 'Equipamento / Pneus de inverno',
  'WINTER TIRES': 'Pneus de inverno',
  'WINTER TYRES': 'Pneus de inverno',
  'SKI': 'Suporte para esqui (Ski Rack)',
  'SKR': 'Suporte para esqui (Ski Rack)',
  'GPS': 'GPS / Sistema de Navegação',
  'NAV': 'GPS / Sistema de Navegação',
  'NVS': 'GPS / Sistema de Navegação',
  'ADD': 'Condutor Adicional',
  'ADR': 'Condutor Adicional',
  'CSB': 'Assento para Bebê (0 a 12 meses)',
  'CSI': 'Cadeirinha Infantil (1 a 3 anos)',
  'CST': 'Cadeirinha Infantil (4 a 7 anos)',
  'CBS': 'Assento de Elevação (Booster)',
  'BST': 'Assento de Elevação (Booster)',
  'WFI': 'Wi-Fi Móvel a Bordo',
  'WIFI': 'Wi-Fi Móvel a Bordo',
  'TOL': 'Dispositivo de Pedágio Eletrônico',
  'TOLL': 'Dispositivo de Pedágio Eletrônico',
  'VVR': 'Via Verde (Pedágio Eletrônico)',
  'CBF': 'Taxa de Travessia de Fronteira (Cross Border)',
  'ECOLOGIC': 'Contribuição Ambiental (Ecologic)',
  'CO2': 'Compensação de Carbono (CO2)',
  'LAF': 'Taxas e Licenças de Circulação (LAF)',
  'HSS': 'Sobretaxa de Alta Temporada (HSS)',
  'APF': 'Sobretaxa de Aeroporto / Estação',
  'APT': 'Sobretaxa de Aeroporto / Estação',
  'APS': 'Sobretaxa de Aeroporto / Estação',
  'ASF': 'Sobretaxa de Aeroporto / Estação',
  'YSC': 'Taxa de Condutor Jovem',
  'DVD': 'Veículo a Diesel Garantido',
  'DSL': 'Veículo a Diesel Garantido',
};

export function translateXmlItemName(code?: string, rawDescr?: string): string {
  const c = String(code || '').trim().toUpperCase();
  const d = String(rawDescr || '').trim();
  const dUpper = d.toUpperCase();

  if (c && INSURANCE_NAMES_PT[c]) return INSURANCE_NAMES_PT[c];
  if (c && XML_EQUIPMENT_AND_FEE_NAMES_PT[c]) return XML_EQUIPMENT_AND_FEE_NAMES_PT[c];
  if (dUpper && XML_EQUIPMENT_AND_FEE_NAMES_PT[dUpper]) return XML_EQUIPMENT_AND_FEE_NAMES_PT[dUpper];

  if (d) {
    const tr = translateChargeDesc(d);
    if (tr.mapped) return tr.label;
    if (/snow\s*chains\s*italy/i.test(d)) return 'Equipamento de inverno / Correntes para neve (Snow Chains Italy)';
    if (/snow\s*chains/i.test(d)) return 'Correntes para neve';
    if (/winter\s*(tires|tyres|equipment)/i.test(d)) return 'Equipamento / Pneus de inverno';
    if (/additional\s*driver/i.test(d)) return 'Condutor Adicional';
    if (/young\s*driver/i.test(d)) return 'Taxa de Condutor Jovem';
    if (/child\s*seat|baby\s*seat|infant\s*seat/i.test(d)) return 'Cadeirinha Infantil';
    if (/booster/i.test(d)) return 'Assento de Elevação (Booster)';
    if (/navigation|gps/i.test(d)) return 'GPS / Sistema de Navegação';
    if (/cross\s*border/i.test(d)) return 'Taxa de Travessia de Fronteira';
    if (/airport|railway\s*station/i.test(d)) return 'Sobretaxa de Aeroporto / Estação';
    if (/one[\s\-]*way/i.test(d)) return 'Taxa de Devolução em Outra Loja (One-Way)';
    if (/ecologic|environmental/i.test(d)) return 'Contribuição Ambiental (Ecologic)';
    return d;
  }
  return c;
}

const num = (v: any): number => {
  const n = parseFloat(String(v ?? '0'));
  return isNaN(n) ? 0 : n;
};
const toArray = (v: any): any[] => (Array.isArray(v) ? v : v ? [v] : []);

export interface XrsProtectionDetail {
  code: string;
  name: string;
  rawDescr?: string;
  /** 'I' = incluída na tarifa, 'O' = opcional contratada, 'M' = obrigatória */
  type: string;
  priceLocal: number;
  priceBRL: number;
  excessLocal: number | null;
  excessBRL: number | null;
}

export interface XrsMandatoryItem {
  code: string;
  name: string;
  rawDescr?: string;
  priceLocal: number;
  priceBRL: number;
}

export interface XrsMileageInfo {
  includedKm: number;
  includedKmUnit: string;
  /** 'D' = por dia, 'R' = por locação, '' = ilimitada */
  includedKmType: string;
  extraKmPrice: number;
  isUnlimited: boolean;
  formattedPT: string;
}

export interface XrsSnapshot {
  /** Modelo/exemplo do carro extraído do XML do XRS (quando informado) */
  carModel?: string;
  /** Especificações técnicas extraídas dos atributos de <reservation> no XML */
  carSpecs?: string;
  /** Informações de quilometragem extraídas de <quote> no XML */
  mileage?: XrsMileageInfo;
  insurances: { code: string; name: string; priceBRL: number; priceLocal?: number; type?: string }[];
  /** Lista detalhada de todas as proteções ativas do XML (com franquia e tipo) */
  protectionDetails?: XrsProtectionDetail[];
  /** Itens e taxas obrigatórias do XML (type="M", ex: ECOLOGIC, LAF, HSS, SNOW CHAINS ITALY) */
  mandatoryItems?: XrsMandatoryItem[];
  equipment: {
    code: string;
    name: string;
    rawDescr?: string;
    qty: number;
    priceBRL: number;
    totalBRL: number;
    priceLocal?: number;
    totalLocal?: number;
  }[];
  /**
   * Franquia (excess) que sobra ao contratar cada proteção — atributo `excessWithPOM` do XRS
   * (moeda local) e `bkExcessWithPOM` (moeda de pagamento). 0/0 = franquia zero.
   * Só entra o código cujo atributo veio no XML.
   */
  excess?: Record<string, { local: number; brl: number }>;
  /** % de IVA (chargeLine chrgTy=00028), quando informado */
  vatPercent?: number;
  quote?: {
    /** Moeda local da estação (ex.: EUR) */
    currency?: string;
    /** Moeda em que o cliente paga (normalmente BRL) */
    bookingCurrency?: string;
    /** Total na moeda local */
    totalLocal: number;
    /** Total na moeda de pagamento */
    totalBooking: number;
    /** 1 unidade da moeda local = X na moeda de pagamento (ex.: 1 EUR = 6,18 BRL) */
    exchangeRate: number;
    /** Valor a pagar no balcão informado pelo XRS (moeda local) */
    amountToPayOnArrival?: number;
    /** Valor a pagar no balcão informado pelo XRS (moeda de pagamento) */
    amountToPayOnArrivalBooking?: number;
  };
  /** Nó completo reservation do XRS (quando disponível) */
  raw?: any;
}

/**
 * Extrai proteções, acessórios, itens obrigatórios, quilometragem e cotação do nó `reservation` devolvido pelo XRS.
 * Tolerante a variações de formato (atributos em `$` ou direto no nó).
 */
export function extractSnapshotFromXrsReservation(raw: any): XrsSnapshot {
  const snapshot: XrsSnapshot = {
    insurances: [],
    protectionDetails: [],
    mandatoryItems: [],
    equipment: [],
    excess: {},
  };
  if (!raw) return snapshot;

  const rawAttrs = raw?.$ || raw || {};
  const vcAttrs = raw?.vehicleCategory?.$ || raw?.vehicleCategory || {};
  const xrsSample = String(
    rawAttrs.carCategorySample ||
      vcAttrs.carCategorySample ||
      vcAttrs.sample ||
      rawAttrs.carCategoryName ||
      vcAttrs.name ||
      '',
  ).trim();
  if (xrsSample) snapshot.carModel = xrsSample;

  // Item só entra se estiver "no total" (ou se o XRS não informar esse atributo).
  const isInTotal = (a: any) => {
    const inc = String(a.includedInTotal ?? '').toUpperCase();
    return inc === '' || inc === 'Y';
  };

  // ── Cotação e Quilometragem (moeda local × câmbio × km) ────────────────────
  const q = raw.quote?.$ || raw.quote;
  const quoteCurrency = q?.currency ? String(q.currency).toUpperCase() : 'EUR';
  if (q) {
    const totalLocal = num(q.totalRateEstimate);
    const totalBooking = num(q.totalRateEstimateInBookingCurrency);
    const exch = num(q.exchangeRate) || (totalLocal > 0 && totalBooking > 0 ? totalBooking / totalLocal : 0);
    const arrivalLocal = num(q.amountToPayOnArrival);
    const arrivalBooking = num(q.amountToPayOnArrivalInBookingCurrency);
    snapshot.quote = {
      currency: q.currency ? String(q.currency).toUpperCase() : undefined,
      bookingCurrency: (q.bookingCurrency || q.bookingCurrencyOfTotalRateEstimate)
        ? String(q.bookingCurrency || q.bookingCurrencyOfTotalRateEstimate).toUpperCase()
        : undefined,
      totalLocal,
      totalBooking,
      exchangeRate: exch,
      amountToPayOnArrival: arrivalLocal > 0 ? arrivalLocal : undefined,
      amountToPayOnArrivalBooking: arrivalBooking > 0 ? arrivalBooking : undefined,
    };

    // Quilometragem do XML (<quote includedKm="250" includedKmType="D" IncludedKmUnit="K" extraKmPrice="0.5">)
    const incKm = num(q.includedKm);
    const kmType = String(q.includedKmType || '').toUpperCase();
    const kmUnitRaw = String(q.IncludedKmUnit || q.includedKmUnit || 'K').toUpperCase();
    const kmUnit = kmUnitRaw === 'M' ? 'milhas' : 'km';
    const extraKm = num(q.extraKmPrice);
    const isUnl = incKm <= 0 || kmType === 'U' || String(q.unlimitedMileage || '').toUpperCase() === 'Y';

    let formattedPT = 'Ilimitada';
    if (!isUnl && incKm > 0) {
      const perText = kmType === 'D' ? 'por dia' : 'no período da locação';
      const extraText =
        extraKm > 0
          ? ` (${kmUnit} excedente: ${quoteCurrency} ${extraKm.toFixed(2).replace('.', ',')}/${kmUnit})`
          : '';
      formattedPT = `${incKm} ${kmUnit} ${perText}${extraText}`;
    }

    snapshot.mileage = {
      includedKm: incKm,
      includedKmUnit: kmUnit,
      includedKmType: kmType,
      extraKmPrice: extraKm,
      isUnlimited: isUnl,
      formattedPT,
    };
  }

  // ── Proteções e Taxas Obrigatórias ─────────────────────────────────────────
  const insNodes = [
    ...toArray(raw.insuranceList?.insurance),
    ...toArray(raw.quote?.insuranceList?.insurance),
  ];
  const chargeCodes = new Set<string>();
  for (const cl of toArray(raw.quote?.chargeList?.chargeLine ?? raw.chargeList?.chargeLine)) {
    const ca = cl?.$ || cl || {};
    const k = String(ca.auxK || '').trim().toUpperCase();
    if (k) chargeCodes.add(k);
    if (String(ca.chrgTy || '') === '00028' && !snapshot.vatPercent) {
      const pct = num(ca.chrgPct);
      if (pct > 0 && pct <= 100) snapshot.vatPercent = pct;
    }
  }
  const NOT_PROTECTION = /FEE|TAX|VAT|^LAF$|^APF|^APT|^APS|^ASF|^YSC|^HS|RELOC|ONEWAY|DELIVER|COLLECT|^ECOLOGIC$/;
  const seenIns = new Set<string>();
  const seenMandatory = new Set<string>();

  for (const node of insNodes) {
    const a = node?.$ || node || {};
    const code = String(a.code || '').trim().toUpperCase();
    // Franquia remanescente (guardada p/ qualquer código listado; o e-mail só usa as contratadas)
    if (code && a.excessWithPOM !== undefined && !snapshot.excess![code]) {
      snapshot.excess![code] = { local: num(a.excessWithPOM), brl: num(a.bkExcessWithPOM) };
    }
    if (!code) continue;
    const type = String(a.type || '').toUpperCase();
    const isKnownProtection = PROTECTION_CODES.has(code);
    const priceBRL = num(a.rentalPriceInBookingCurrencyAI) || num(a.priceInBookingCurrency);
    const priceLocal = num(a.rentalPriceAI) || num(a.price);
    const translatedName = translateXmlItemName(code, a.descr);

    // Se for item obrigatório / taxa da estação (type="M" ou LAF/HSS/ECOLOGIC/APF...)
    if (!isKnownProtection && (NOT_PROTECTION.test(code) || type === 'M')) {
      const isSelectedFee = type === 'M' || type === 'I' || chargeCodes.has(code) || String(a.includedInTotal || '').toUpperCase() === 'Y';
      if (isSelectedFee && !seenMandatory.has(code)) {
        seenMandatory.add(code);
        snapshot.mandatoryItems!.push({
          code,
          name: translatedName,
          rawDescr: String(a.descr || '').trim() || undefined,
          priceLocal,
          priceBRL,
        });
      }
      continue;
    }

    if (seenIns.has(code)) continue;
    // Contratada?
    const selected = type === 'I' || chargeCodes.has(code) || String(a.includedInTotal || '').toUpperCase() === 'Y';
    if (!selected) continue;
    // Código desconhecido só entra se foi de fato cobrado
    if (!isKnownProtection && !chargeCodes.has(code)) continue;
    if (!isInTotal(a)) continue;
    seenIns.add(code);

    const effPriceBRL = type === 'I' ? 0 : priceBRL;
    const effPriceLocal = type === 'I' ? 0 : priceLocal;
    const exc = snapshot.excess![code];

    snapshot.insurances.push({
      code,
      name: translatedName,
      priceBRL: effPriceBRL,
      priceLocal: effPriceLocal,
      type,
    });

    snapshot.protectionDetails!.push({
      code,
      name: translatedName,
      rawDescr: String(a.descr || '').trim() || undefined,
      type: type || 'I',
      priceLocal: effPriceLocal,
      priceBRL: effPriceBRL,
      excessLocal: exc ? exc.local : null,
      excessBRL: exc ? exc.brl : null,
    });
  }

  // ── Acessórios / equipamentos ──────────────────────────────
  const eqNodes = [
    ...toArray(raw.equipmentList?.equipment),
    ...toArray(raw.quote?.equipmentList?.equipment),
  ];
  const seenEq = new Set<string>();
  for (const node of eqNodes) {
    const a = node?.$ || node || {};
    const code = String(a.code || '').trim().toUpperCase();
    if (!code || seenEq.has(code)) continue;
    const status = String(a.statusCode || '').toUpperCase();
    if (status === 'U') continue; // indisponível
    const qty = a.qty === undefined || a.qty === '' ? 1 : parseInt(String(a.qty), 10);
    if (!qty || qty <= 0) continue;
    if (!isInTotal(a)) continue;
    seenEq.add(code);

    const rawDescr = String(a.descr || '').trim();
    const translatedName = translateXmlItemName(code, rawDescr);
    const priceLocal = num(a.price);
    const totalLocal = num(a.rentalPriceAI) || priceLocal;
    const priceBRL = num(a.priceInBookingCurrency);
    const totalBRL = num(a.rentalPriceInBookingCurrencyAI) || priceBRL;

    snapshot.equipment.push({
      code,
      name: translatedName,
      rawDescr: rawDescr || undefined,
      qty,
      priceBRL,
      totalBRL,
      priceLocal,
      totalLocal,
    });

    const eqType = String(a.type || '').toUpperCase();
    if ((eqType === 'M' || code === 'SNOW-IT') && !seenMandatory.has(code)) {
      seenMandatory.add(code);
      snapshot.mandatoryItems!.push({
        code,
        name: translatedName,
        rawDescr: rawDescr || undefined,
        priceLocal: totalLocal,
        priceBRL: totalBRL,
      });
    }
  }

  // Também verifica linhas de cobrança no balcão (como SNOW CHAINS ITALY) que vieram em <chargeList>
  for (const cl of toArray(raw.quote?.chargeList?.chargeLine ?? raw.chargeList?.chargeLine)) {
    const ca = cl?.$ || cl || {};
    const code = String(ca.auxK || ca.chrgTy || '').trim().toUpperCase();
    const desc = String(ca.chrgTyDesc || '').trim();
    if (/snow\s*chains|winter|ecologic/i.test(desc) && code && !seenMandatory.has(code)) {
      seenMandatory.add(code);
      snapshot.mandatoryItems!.push({
        code,
        name: translateXmlItemName(code, desc),
        rawDescr: desc || undefined,
        priceLocal: num(ca.price),
        priceBRL: num(ca.priceInBookingCurrency),
      });
    }
  }

  snapshot.raw = raw;
  return snapshot;
}

/**
 * Lê a reserva no XRS e devolve o snapshot. Retorna null se o XRS falhar —
 * o e-mail então usa só os dados locais (nunca bloqueia o envio).
 */
export async function fetchXrsSnapshot(resNumber?: string | null): Promise<XrsSnapshot | null> {
  if (!resNumber) return null;
  try {
    const res = await readBooking(resNumber);
    if (!res.found || !res.raw) return null;
    const snap = extractSnapshotFromXrsReservation(res.raw);
    // readBooking já normaliza a quote; usa como reforço
    if (!snap.quote && res.quote) {
      const totalLocal = num(res.quote.totalRateEstimate);
      const totalBooking = num(res.quote.totalRateEstimateInBookingCurrency);
      snap.quote = {
        currency: res.quote.currency?.toUpperCase(),
        bookingCurrency: res.quote.bookingCurrency?.toUpperCase(),
        totalLocal,
        totalBooking,
        exchangeRate: totalLocal > 0 && totalBooking > 0 ? totalBooking / totalLocal : 0,
      };
    }
    console.log(
      `[xrsSnapshot] ${resNumber} → proteções: [${snap.insurances.map((i) => i.code).join(',')}] ` +
      `acessórios: [${snap.equipment.map((e) => `${e.code}x${e.qty}`).join(',')}] ` +
      `moeda: ${snap.quote?.currency || '?'} câmbio: ${snap.quote?.exchangeRate || '?'}`,
    );
    return snap;
  } catch (err: any) {
    console.warn(`[xrsSnapshot] Falha ao ler ${resNumber} no XRS:`, err?.message);
    return null;
  }
}
