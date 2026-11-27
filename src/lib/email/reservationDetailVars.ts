/**
 * reservationDetailVars
 *
 * Variáveis do detalhamento financeiro/contratual dos e-mails de reserva e do espelho do cliente:
 *   - Diárias, quilometragem ({{QUILOMETRAGEM}} / {{XML_QUILOMETRAGEM}}), o que está incluído
 *   - Todas as proteções contratadas e detalhadas do XML ({{XML_PROTECOES_CONTRATADAS}}, {{XML_PROTECOES_DETALHADAS}}, {{XML_PROTECOES_TEXTO}})
 *   - Todos os equipamentos/extras e taxas obrigatórias do XML ({{XML_EXTRAS_EQUIPAMENTOS}}, {{XML_ITENS_OBRIGATORIOS}}, {{XML_TAXAS_BALCAO}})
 *   - Franquias limpas e sem contradição ({{LISTA_FRANQUIA}}, {{XML_FRANQUIA_RESUMO}}, {{XML_FRANQUIA_COLISAO}}, {{XML_FRANQUIA_ROUBO}})
 *   - Valores online × balcão.
 */
import type { ExtraLine, EquipLine } from '@/lib/email/reservationEmailVars';
import { translateXmlItemName, type XrsSnapshot } from '@/lib/email/xrsReservationSnapshot';
import type { EmailSummaryConfig } from '@/lib/email/emailSummaryConfig';
import { isZeroExcessBooking, ZERO_EXCESS_LABEL } from '@/lib/europcar/protectionSummary';

const num = (v: any): number => {
  const n = parseFloat(String(v ?? '0'));
  return isNaN(n) ? 0 : n;
};

const AIRPORT_CODES = ['APF', 'APT', 'AIRPORTFEE', 'APS', 'ASF', 'APF2', 'APTF', 'STF'];

/** Cobrança paga no balcão (mesma regra do checkout: paidBy counter/business ou código de aeroporto). */
const isCounterCharge = (i: any): boolean => {
  if (i?.paidBy === 'counter' || i?.paidBy === 'business') return true;
  return !i?.paidBy && AIRPORT_CODES.includes(String(i?.code || '').toUpperCase());
};

const fmtBRL = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Valor em R$ de uma cobrança (priceInBookingCurrency → rentalPrice...AI → preço local × câmbio). */
const chargeBRL = (c: any, rate: number): number => {
  const brl = num(c?.priceInBookingCurrency) > 0 ? num(c.priceInBookingCurrency) : num(c?.rentalPriceInBookingCurrencyAI);
  if (brl > 0) return brl;
  const local = num(c?.price);
  return local > 0 ? local * (rate > 0 ? rate : 1) : 0;
};

/**
 * Total (R$) das cobranças pagas no balcão (ex.: sobretaxa de aeroporto, equipamentos) da reserva.
 * Fallback: amountToPayOnArrival da cotação.
 */
export function calcCounterBRL(
  booking: any,
  car: any,
  rate: number,
  equipBRL = 0,
  quoteSnapshot?: { amountToPayOnArrival?: number; amountToPayOnArrivalBooking?: number },
): number {
  const quoteIns: any[] = Array.isArray(booking?.quoteInsurances) ? booking.quoteInsurances : [];
  const insSum = quoteIns.filter(isCounterCharge).reduce((s, c) => s + chargeBRL(c, rate), 0);

  const snapBooking = num(quoteSnapshot?.amountToPayOnArrivalBooking);
  const snapLocal = num(quoteSnapshot?.amountToPayOnArrival);
  const arrivalBRL = num(car?.amountToPayOnArrivalInBookingCurrency) > 0
    ? num(car.amountToPayOnArrivalInBookingCurrency)
    : (snapBooking > 0
      ? snapBooking
      : (num(car?.amountToPayOnArrival) > 0 && rate > 0
        ? num(car.amountToPayOnArrival) * rate
        : (snapLocal > 0 && rate > 0
          ? snapLocal * rate
          : 0)));

  // Balcão = taxas/sobretaxas pagas na retirada + equipamentos (sempre cobrados na retirada)
  const sumWithEquip = insSum + equipBRL;
  return Math.max(sumWithEquip, arrivalBRL);
}

const fmtLocal = (amount: number, currency: string): string => {
  try {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency,
      minimumFractionDigits: currency === 'JPY' || currency === 'KRW' ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
};

export interface DetailVarsParams {
  booking: any;
  car: any;
  days: number;
  /** Moeda de destino (ex.: EUR); 'BRL' quando a reserva é em reais */
  currency: string;
  /** 1 unidade da moeda local = X BRL */
  rate: number;
  extras: ExtraLine[];
  equipment?: EquipLine[];
  vehicleBRL: number;
  insBRL: number;
  equipBRL: number;
  /** Valor realmente cobrado online (R$), quando conhecido */
  paidBRL: number;
  paymentMethod: string;
  xrs?: XrsSnapshot | null;
  emailSummaryConfig?: EmailSummaryConfig | null;
  /** Formata um valor em R$ como "€ 12,80 (≈ R$ 77,29)" (ou só "R$ ..." em reservas em reais) */
  fmtPair: (brl: number) => string;
}

export function buildReservationDetailVars(p: DetailVarsParams): Record<string, string> {
  const { booking, car, days, currency, rate, extras, xrs, emailSummaryConfig } = p;
  const foreign = currency !== 'BRL' && rate > 0;
  const quoteIns: any[] = Array.isArray(booking?.quoteInsurances) ? booking.quoteInsurances : [];

  /** Formata o valor de franquia: por padrão exibe apenas na moeda local oficial (Foto 4), ou com (≈ R$) se habilitado no painel. */
  const showFranchiseBrl = emailSummaryConfig?.sections?.franchiseShowBrlConversion ?? false;
  const fmtFranchiseAmount = (local: number, brl: number): string => {
    if (!foreign) return fmtBRL(brl || local);
    const loc = local > 0 ? local : brl / rate;
    if (!showFranchiseBrl) return fmtLocal(loc, currency);
    const reais = brl > 0 ? brl : local * rate;
    return `${fmtLocal(loc, currency)} (≈ ${fmtBRL(reais)})`;
  };

  /** "€ 570,00 (≈ R$ 3.441,58)" para itens financeiros gerais */
  const fmtBoth = (local: number, brl: number): string => {
    if (!foreign) return fmtBRL(brl || local);
    const loc = local > 0 ? local : brl / rate;
    const reais = brl > 0 ? brl : local * rate;
    return `${fmtLocal(loc, currency)} (≈ ${fmtBRL(reais)})`;
  };

  // ── Diárias ────────────────────────────────────────────────
  const d = Math.max(1, Math.round(p.days || 1));

  // ── Quilometragem (Local + XML) ────────────────────────────
  let QUILOMETRAGEM = '';
  if (xrs?.mileage?.formattedPT) {
    QUILOMETRAGEM = xrs.mileage.formattedPT;
  } else if (car?.mileageType === 'Livre') {
    QUILOMETRAGEM = 'Ilimitada';
  } else if (car?.mileageLimit) {
    const unit = car.mileageUnit || 'km';
    const per = car.mileageKmType === 'R' ? 'no período da locação' : 'por dia';
    QUILOMETRAGEM = `${car.mileageLimit} ${unit} ${per}` + (num(car.extraMileageCost) > 0 ? ' (km excedente cobrado conforme contrato)' : '');
  }

  // ── Tarifa ─────────────────────────────────────────────────
  let TARIFA = '';
  if (p.paymentMethod === 'BALCAO') TARIFA = 'Pagar no balcão';
  else if (booking?.tariffType === 'ETO') TARIFA = 'Pagar agora — cancelamento grátis';

  // ── Cobranças pagas no balcão (ex.: sobretaxa de aeroporto, equipamentos, snow chains) ─
  const counter = quoteIns.filter(isCounterCharge);
  const counterLines: string[] = [];
  for (const c of counter) {
    const brl = num(c.priceInBookingCurrency) > 0 ? num(c.priceInBookingCurrency) : num(c.rentalPriceInBookingCurrencyAI);
    const local = num(c.price);
    const pair = brl > 0 ? ` — ${p.fmtPair(brl)}` : (local > 0 && rate > 0 ? ` — ${p.fmtPair(local * rate)}` : '');
    const translated = translateXmlItemName(c.code, c.descr || c.code);
    counterLines.push(`• ${translated}${pair}`);
  }

  // Equipamentos são sempre pagos no balcão na retirada
  if (Array.isArray(p.equipment) && p.equipment.length > 0) {
    for (const eq of p.equipment) {
      const eqTotalBRL = eq.totalBRL > 0 ? eq.totalBRL : (eq.priceBRL > 0 ? eq.priceBRL * d * (eq.qty || 1) : 0);
      const pair = eqTotalBRL > 0 ? ` — ${p.fmtPair(eqTotalBRL)}` : '';
      const translated = translateXmlItemName(eq.code, eq.name || eq.code);
      counterLines.push(`• ${translated}${eq.qty > 1 ? ` ×${eq.qty}` : ''}${pair}`);
    }
  }

  const counterBRL = calcCounterBRL(booking, car, rate, p.equipBRL, xrs?.quote);
  const isPrepaid = p.paymentMethod !== 'BALCAO';
  const showSplit = isPrepaid && counterBRL > 0;

  // ── O que está incluído ────────────────────────────────────
  const selectedCodes = new Set(extras.map((e) => e.code));
  const seenInc = new Set<string>();
  const includedLines: string[] = [];
  const pushInc = (txt: string) => {
    const k = txt.toLowerCase();
    if (!txt || seenInc.has(k)) return;
    seenInc.add(k);
    includedLines.push(`• ${txt}`);
  };
  if (QUILOMETRAGEM) pushInc(`Quilometragem: ${QUILOMETRAGEM.toLowerCase()}`);
  for (const i of quoteIns) {
    if (isCounterCharge(i)) continue;
    const isIncluded = i.type === 'M' || i.type === 'I' || i.includedInTotal === 'Y';
    if (!isIncluded || selectedCodes.has(String(i.code || ''))) continue;
    pushInc(translateXmlItemName(i.code, i.descr || i.code));
  }
  if (xrs?.vatPercent && !includedLines.some((l) => /iva|imposto|vat/i.test(l))) {
    pushInc(`IVA ${xrs.vatPercent}%`);
  }
  if (includedLines.length > 0) pushInc('Taxas e impostos aplicáveis ao aluguel');

  // ── Detecção unificada de Franquia Zero (Local + XML) ──────
  const ZERO_EXCESS_PACKAGE_CODES = new Set(['ZERO_EXCESS', 'PREMIUM', 'PREMPRE', 'PREMPLUS', 'PREMUP']);
  const COVERED_BY_ZERO_EXCESS = new Set([
    'CDW', 'THW', 'LDW', 'SLDW', 'SCDW', 'SPCDW', 'STHW', 'SPTHW',
    'TW', 'TWC', 'THEFT', 'WWI', 'PAI', 'SPAI', 'RSA',
  ]);
  const normLabel = (s: string) =>
    String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  const xrsRawAttrs = xrs?.raw?.$ || xrs?.raw || {};
  const xrsContractId = String(xrsRawAttrs.contractID || '').trim();
  const hasZeroExcessExtra = extras.some((ex) => {
    const code = String(ex.code || '').toUpperCase();
    const name = String(ex.name || '');
    if (/franquia\s*zero/i.test(name)) return true;
    if (!ZERO_EXCESS_PACKAGE_CODES.has(code) && !/prote[cç][aã]o\s*premium/i.test(name)) return false;
    const x = xrs?.excess?.[code];
    const q = quoteIns.find((i) => String(i.code || '').toUpperCase() === code);
    const local = x ? x.local : num(q?.excessWithPOM);
    const brl = x ? x.brl : num(q?.bkExcessWithPOM);
    return local === 0 && brl === 0;
  });
  const zeroExcess =
    isZeroExcessBooking(booking) ||
    xrsContractId === '56935495' ||
    hasZeroExcessExtra;

  const hideBaseWhenZero = emailSummaryConfig?.sections?.franchiseHideBaseWhenZero ?? true;

  // ── Franquia das proteções contratadas (Foto 4 — sem duplicidade e sem contradição) ──
  const franquiaLines: string[] = [];
  const seenFranquiaCodes = new Set<string>();
  const seenFranquiaLabels = new Set<string>();
  if (zeroExcess) {
    // Sem repetir ": franquia zero" após "Proteção Premium — Franquia Zero" (Foto 4)
    franquiaLines.push(`• <strong>${ZERO_EXCESS_LABEL}</strong> (isento de franquia para danos por colisão e roubo cobertos)`);
    seenFranquiaCodes.add('ZERO_EXCESS');
    seenFranquiaCodes.add('PREMIUM');
    seenFranquiaLabels.add(normLabel(ZERO_EXCESS_LABEL));
    seenFranquiaLabels.add(normLabel('Proteção Premium'));
  }

  for (const ex of extras) {
    const code = String(ex.code || '').toUpperCase();
    const translatedName = translateXmlItemName(code, ex.name || ex.code);
    const labelKey = normLabel(translatedName);

    // Com Franquia Zero ativa, não duplicar "Proteção Premium" nem contradizer com franquias base (CDW/THW/LDW...)
    if (zeroExcess && hideBaseWhenZero) {
      if (
        ZERO_EXCESS_PACKAGE_CODES.has(code) ||
        COVERED_BY_ZERO_EXCESS.has(code) ||
        /prote[cç][aã]o\s*premium|franquia\s*zero|colis[aã]o|danos|roubo|furto/i.test(translatedName)
      ) {
        continue;
      }
    }
    if (!code && !labelKey) continue;
    if ((code && seenFranquiaCodes.has(code)) || (labelKey && seenFranquiaLabels.has(labelKey))) continue;

    const q = quoteIns.find((i) => String(i.code || '').toUpperCase() === code);
    const x = xrs?.excess?.[code];
    if (q?.type === 'I' && !x) continue;
    const local = x ? x.local : num(q?.excessWithPOM);
    const brl = x ? x.brl : num(q?.bkExcessWithPOM);
    if (!q && !x) continue;
    if (zeroExcess && local === 0 && brl === 0) continue;

    if (code) seenFranquiaCodes.add(code);
    if (labelKey) seenFranquiaLabels.add(labelKey);

    if (local === 0 && brl === 0) {
      franquiaLines.push(
        /franquia\s*zero/i.test(translatedName)
          ? `• <strong>${translatedName}</strong>`
          : `• ${translatedName}: <strong>franquia zero</strong>`,
      );
    } else {
      franquiaLines.push(
        `• ${translatedName}: franquia de <strong>${fmtFranchiseAmount(local, brl)}</strong>`,
      );
    }
  }

  const ded = num(car?.deductibleAmount);
  const hasBaseDeductibleLine =
    seenFranquiaCodes.has('CDW') || seenFranquiaCodes.has('LDW') || seenFranquiaCodes.has('THW');
  if (ded > 0 && !zeroExcess && !hasBaseDeductibleLine) {
    const cur = String(car?.deductibleCurrency || '').toUpperCase();
    franquiaLines.push(
      `• Cobertura básica incluída na tarifa: franquia de <strong>${cur && cur !== 'BRL' ? fmtLocal(ded, cur) : fmtBRL(ded)}</strong>`,
    );
  }

  // ── Novas Variáveis Exclusivas do XML (Proteções, Franquias, Extras e Taxas) ──
  // 1) {{XML_PROTECOES_CONTRATADAS}} e {{XML_PROTECOES_TEXTO}}
  const xmlProtectionNames: string[] = [];
  const seenXmlProt = new Set<string>();
  const addXmlProtName = (name: string) => {
    const k = normLabel(name);
    if (!k || seenXmlProt.has(k)) return;
    seenXmlProt.add(k);
    xmlProtectionNames.push(name);
  };
  if (zeroExcess) {
    addXmlProtName(ZERO_EXCESS_LABEL);
  }
  for (const ins of [...(xrs?.insurances || []), ...extras]) {
    const code = String(ins.code || '').toUpperCase();
    const name = translateXmlItemName(code, ins.name || ins.code);
    if (zeroExcess && hideBaseWhenZero && (ZERO_EXCESS_PACKAGE_CODES.has(code) || COVERED_BY_ZERO_EXCESS.has(code) || /prote[cç][aã]o\s*premium|franquia\s*zero/i.test(name))) {
      continue;
    }
    addXmlProtName(name);
  }
  const XML_PROTECOES_CONTRATADAS =
    xmlProtectionNames.length > 0
      ? xmlProtectionNames.map((n) => `• 🛡️ ${n}`).join('<br/>')
      : 'Cobertura básica da tarifa';
  const XML_PROTECOES_TEXTO =
    xmlProtectionNames.length > 0 ? xmlProtectionNames.join(', ') : 'Cobertura básica da tarifa';

  // 2) {{XML_PROTECOES_DETALHADAS}}
  const xmlDetailedProtLines: string[] = [];
  if (zeroExcess) {
    xmlDetailedProtLines.push(`• <strong>${ZERO_EXCESS_LABEL}</strong> — Incluso na reserva (Franquia Zero)`);
  }
  for (const det of xrs?.protectionDetails || []) {
    const code = String(det.code || '').toUpperCase();
    if (zeroExcess && hideBaseWhenZero && (ZERO_EXCESS_PACKAGE_CODES.has(code) || COVERED_BY_ZERO_EXCESS.has(code))) {
      continue;
    }
    const statusTxt = det.type === 'I' || det.priceBRL === 0 ? 'Incluso na tarifa' : fmtBoth(det.priceLocal, det.priceBRL);
    const excTxt =
      zeroExcess || det.excessLocal === 0
        ? 'Franquia Zero'
        : det.excessLocal && det.excessLocal > 0
        ? `Franquia: ${fmtFranchiseAmount(det.excessLocal, det.excessBRL || 0)}`
        : '';
    xmlDetailedProtLines.push(
      `• <strong>${det.name}</strong> (${code}) — ${statusTxt}${excTxt ? ` • ${excTxt}` : ''}`,
    );
  }
  const XML_PROTECOES_DETALHADAS =
    xmlDetailedProtLines.length > 0 ? xmlDetailedProtLines.join('<br/>') : XML_PROTECOES_CONTRATADAS;

  // 3) {{XML_EXTRAS_EQUIPAMENTOS}}
  const allEquip = [...(xrs?.equipment || []), ...(p.equipment || [])];
  const seenEqCodes = new Set<string>();
  const xmlEquipLines: string[] = [];
  for (const eq of allEquip) {
    const code = String(eq.code || '').toUpperCase();
    const name = translateXmlItemName(code, eq.name || eq.code);
    const key = code || normLabel(name);
    if (!key || seenEqCodes.has(key)) continue;
    seenEqCodes.add(key);
    const qty = eq.qty || 1;
    const eqTotalBRL = eq.totalBRL > 0 ? eq.totalBRL : (eq.priceBRL > 0 ? eq.priceBRL * d * qty : 0);
    const eqTotalLocal = num((eq as any).totalLocal) || (num((eq as any).priceLocal) * d * qty);
    const priceTxt =
      eqTotalLocal > 0 || eqTotalBRL > 0
        ? ` — ${fmtBoth(eqTotalLocal, eqTotalBRL)}`
        : '';
    xmlEquipLines.push(`• ${name}${qty > 1 ? ` ×${qty}` : ''}${priceTxt}`);
  }
  const XML_EXTRAS_EQUIPAMENTOS =
    xmlEquipLines.length > 0 ? xmlEquipLines.join('<br/>') : 'Nenhum equipamento adicional';

  // 4) {{XML_ITENS_OBRIGATORIOS}}
  const xmlMandatoryLines = (xrs?.mandatoryItems || []).map((m) => {
    const priceTxt =
      m.priceLocal > 0 || m.priceBRL > 0
        ? ` — ${fmtBoth(m.priceLocal, m.priceBRL)}`
        : ' — Incluso';
    return `• ${m.name} (${m.code})${priceTxt}`;
  });
  const XML_ITENS_OBRIGATORIOS =
    xmlMandatoryLines.length > 0 ? xmlMandatoryLines.join('<br/>') : 'Nenhuma sobretaxa obrigatória adicional';

  // 5) {{XML_FRANQUIA_COLISAO}} e {{XML_FRANQUIA_ROUBO}}
  const cdwExc = xrs?.excess?.CDW || xrs?.excess?.LDW;
  const thwExc = xrs?.excess?.THW;
  const XML_FRANQUIA_COLISAO = zeroExcess
    ? 'Franquia Zero (coberto pela Proteção Premium)'
    : cdwExc && (cdwExc.local > 0 || cdwExc.brl > 0)
    ? fmtFranchiseAmount(cdwExc.local, cdwExc.brl)
    : 'Conforme contrato da estação';
  const XML_FRANQUIA_ROUBO = zeroExcess
    ? 'Franquia Zero (coberto pela Proteção Premium)'
    : thwExc && (thwExc.local > 0 || thwExc.brl > 0)
    ? fmtFranchiseAmount(thwExc.local, thwExc.brl)
    : 'Conforme contrato da estação';

  // Total completo da reserva:
  let totalFull = 0;
  if (!isPrepaid) {
    totalFull = p.vehicleBRL + p.insBRL + p.equipBRL;
    if (totalFull <= 0) totalFull = counterBRL;
  } else {
    const onlinePart = p.paidBRL > 0 ? p.paidBRL : (p.vehicleBRL + p.insBRL);
    totalFull = onlinePart + counterBRL;
  }

  // ── Pago online × a pagar no balcão (SEMPRE informado) ──────
  const pm = p.paymentMethod;
  const PAGO_ONLINE_LABEL =
    pm === 'CREDIT' ? 'Pago no cartão de crédito'
    : pm === 'PIX' ? 'Pago via PIX'
    : pm === 'VOUCHER' ? 'Faturado via voucher'
    : 'Pago online';

  let VALOR_PAGO_ONLINE: string;
  let VALOR_BALCAO: string;
  if (!isPrepaid) {
    VALOR_PAGO_ONLINE = 'R$ 0,00 — nada foi cobrado online';
    VALOR_BALCAO = totalFull > 0 ? p.fmtPair(totalFull) : 'Valor total da reserva';
  } else {
    if (p.paidBRL > 0) VALOR_PAGO_ONLINE = fmtBRL(p.paidBRL);
    else if (pm === 'VOUCHER') VALOR_PAGO_ONLINE = 'Conforme voucher';
    else {
      const est = Math.max(0, totalFull - counterBRL);
      VALOR_PAGO_ONLINE = est > 0 ? `${fmtBRL(est)} (aguardando confirmação do pagamento)` : 'Aguardando confirmação do pagamento';
    }
    VALOR_BALCAO = counterBRL > 0
      ? p.fmtPair(counterBRL)
      : 'Nada a pagar — apenas a caução (bloqueio temporário no cartão)';
  }

  const balcaoLines: string[] = [];
  if (!isPrepaid) {
    balcaoLines.push(`• Aluguel do veículo (${d} diária${d > 1 ? 's' : ''}) + taxas`);
    for (const ex of extras) balcaoLines.push(`• ${translateXmlItemName(ex.code, ex.name || ex.code)}${ex.qty > 1 ? ` ×${ex.qty}` : ''}`);
    for (const eq of p.equipment || []) balcaoLines.push(`• ${translateXmlItemName(eq.code, eq.name || eq.code)}${eq.qty > 1 ? ` ×${eq.qty}` : ''}`);
  }

  const LISTA_FRANQUIA =
    franquiaLines.length > 0
      ? franquiaLines.join('<br/>')
      : 'O valor da franquia aplicável consta no Contrato de Locação emitido pela estação de retirada.';

  const LISTA_BALCAO = showSplit
    ? counterLines.join('<br/>')
    : (balcaoLines.length > 1 ? balcaoLines.join('<br/>') : '');

  return {
    QTD_DIARIAS: String(d),
    TEXTO_DIARIAS: `${d} diária${d > 1 ? 's' : ''}`,
    QUILOMETRAGEM,
    XML_QUILOMETRAGEM: QUILOMETRAGEM || 'Conforme contrato da estação',
    TARIFA,
    VALOR_VEICULO: p.vehicleBRL > 0 ? p.fmtPair(p.vehicleBRL) : '',
    VALOR_PROTECOES: p.insBRL > 0 ? p.fmtPair(p.insBRL) : '',
    VALOR_ACESSORIOS: p.equipBRL > 0 ? p.fmtPair(p.equipBRL) : '',
    TOTAL_RESERVA: totalFull > 0 ? p.fmtPair(totalFull) : '',
    CAMBIO: foreign ? `1 ${currency} = R$ ${rate.toFixed(4).replace('.', ',')}` : '',
    VALOR_PAGO_ONLINE,
    PAGO_ONLINE_LABEL,
    VALOR_BALCAO,
    LISTA_BALCAO,
    LISTA_INCLUIDOS: includedLines.join('<br/>'),
    LISTA_FRANQUIA,
    XML_FRANQUIA_RESUMO: LISTA_FRANQUIA,
    XML_FRANQUIA_COLISAO,
    XML_FRANQUIA_ROUBO,
    XML_PROTECOES_CONTRATADAS,
    XML_PROTECOES_TEXTO,
    XML_PROTECOES_DETALHADAS,
    XML_EXTRAS_EQUIPAMENTOS,
    XML_ITENS_OBRIGATORIOS,
    XML_TAXAS_BALCAO: LISTA_BALCAO || XML_EXTRAS_EQUIPAMENTOS,
  };
}
