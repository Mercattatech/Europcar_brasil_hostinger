/**
 * reservationEmailVars
 *
 * Fonte ÚNICA das variáveis dos e-mails de reserva (RESERVA_SUCESSO,
 * RESERVA_SOB_SOLICITACAO, RESERVA_CONFIRMADA, RESERVA_ALTERADA, CANCELAMENTO)
 * e do Espelho de Reserva na área do cliente (/reservas).
 */
import { buildEmailCurrencyVars } from '@/lib/receiptLocales';
import { calculateRentalDays } from '@/lib/europcar/rentalDuration';
import { INSURANCE_NAMES_PT, translateXmlItemName, type XrsSnapshot } from '@/lib/email/xrsReservationSnapshot';
import { buildReservationDetailVars, calcCounterBRL } from '@/lib/email/reservationDetailVars';
import { buildPaymentSplitEmailVars, getStoredPaymentSplit } from '@/lib/email/paymentSplitEmailVars';
import { buildCashSummaryFromSplit, buildCashSummaryFromVars } from '@/lib/email/cashSummaryHtml';
import { buildCarSpecificationsText, resolveCarModelName } from '@/lib/email/carModelResolver';
import {
  renderCustomInfoBlockHtml,
  renderCustomLinksHtml,
  type EmailSummaryConfig,
} from '@/lib/email/emailSummaryConfig';
import { computePaymentSplit, formatMoney } from '@/lib/europcar/paymentSplit';
import { isZeroExcessBooking, ZERO_EXCESS_LABEL } from '@/lib/europcar/protectionSummary';
import { isEtoContract } from '@/lib/commissions/pricingSnapshot';

// Mesmos códigos de proteção usados em bookXRS.ts / reservas/route.ts
export const INSURANCE_CODES = [
  'TPL', 'LDW', 'CDW', 'THW', 'SCDW', 'SPCDW', 'STHW', 'SPTHW', 'MEDIUM', 'PREMIUM',
  'PREMPRE', 'PREMUP', 'RSA', 'APP', 'PAI', 'PEP', 'SLDW', 'WWI', 'SPAI', 'INTERIOR', 'PREMPLUS',
];

export interface ExtraLine {
  code: string;
  name: string;
  qty: number;
  priceBRL: number;
}

export interface EquipLine {
  code: string;
  name: string;
  icon?: string;
  qty: number;
  priceBRL: number;
  totalBRL: number;
}

const num = (v: any): number => {
  const n = parseFloat(String(v ?? '0'));
  return isNaN(n) ? 0 : n;
};

const fmtBRL = (v: number) => v.toFixed(2).replace('.', ',');

/**
 * Consolida proteções (franquias/coberturas) e acessórios contratados, sem duplicar,
 * olhando todas as origens possíveis dentro do customerData da reserva + XML XRS.
 */
export function resolveReservationExtras(
  customerData: any,
  overrides?: { xrsInsurances?: any[]; xrsEquipment?: any[] },
): { extras: ExtraLine[]; equipment: EquipLine[] } {
  const cd = customerData || {};
  const booking = cd.booking || {};

  const insMap = new Map<string, ExtraLine>();
  const eqMap = new Map<string, EquipLine>();

  const addIns = (ins: any, qty?: number) => {
    const code: string | undefined = typeof ins === 'string' ? ins : ins?.code;
    if (!code) return;
    const obj = typeof ins === 'object' && ins ? ins : {};
    const existing = insMap.get(code);
    if (existing) {
      if ((!existing.name || existing.name === code) && obj.name) existing.name = obj.name;
      if (!existing.priceBRL && num(obj.priceBRL) > 0) existing.priceBRL = num(obj.priceBRL);
      if (qty && qty > existing.qty) existing.qty = qty;
      return;
    }
    insMap.set(code, {
      code,
      name: translateXmlItemName(code, obj.name || code),
      qty: qty && qty > 0 ? qty : 1,
      priceBRL: num(obj.priceBRL),
    });
  };

  const addEq = (eq: any, qty?: number) => {
    const code: string | undefined = eq?.code;
    if (!code) return;
    const q = Math.max(num(eq.qty), qty || 0) || 1;
    if (q <= 0) return;
    const existing = eqMap.get(code);
    if (existing) {
      if ((!existing.name || existing.name === code) && eq.name) existing.name = translateXmlItemName(code, eq.name);
      if (!existing.priceBRL && num(eq.priceBRL) > 0) existing.priceBRL = num(eq.priceBRL);
      if (!existing.totalBRL && num(eq.totalBRL) > 0) existing.totalBRL = num(eq.totalBRL);
      if (q > existing.qty) existing.qty = q;
      return;
    }
    eqMap.set(code, {
      code,
      name: translateXmlItemName(code, eq.name || code),
      icon: eq.icon,
      qty: q,
      priceBRL: num(eq.priceBRL),
      totalBRL: num(eq.totalBRL),
    });
  };

  // 1) Listas explícitas (parâmetro) → topo do customerData → dentro do booking
  for (const list of [overrides?.xrsInsurances, cd.xrsInsurances, booking.xrsInsurances]) {
    if (Array.isArray(list)) list.forEach((i) => addIns(i));
  }
  for (const list of [overrides?.xrsEquipment, cd.xrsEquipment, booking.xrsEquipment]) {
    if (Array.isArray(list)) list.filter((e: any) => num(e?.qty) > 0 || e?.qty === undefined).forEach((e) => addEq(e));
  }

  // 2) Mapa booking.extras (código → qtd): completa o que não veio nas listas acima
  const extrasMap: Record<string, any> = booking.extras && typeof booking.extras === 'object' ? booking.extras : {};
  const quoteIns: any[] = Array.isArray(booking.quoteInsurances) ? booking.quoteInsurances : [];
  for (const [code, rawQty] of Object.entries(extrasMap)) {
    const qty = num(rawQty);
    if (qty <= 0) continue;
    if (insMap.has(code)) { addIns(code, qty); continue; }
    if (eqMap.has(code)) { addEq({ code }, qty); continue; }

    if (INSURANCE_CODES.includes(code)) {
      const qi = quoteIns.find((i: any) => i?.code === code);
      addIns({
        code,
        name: qi?.descr || code,
        priceBRL: num(qi?.rentalPriceInBookingCurrencyAI),
      }, qty);
    } else {
      addEq({ code, qty });
    }
  }

  // Nome amigável (PT) quando só temos o código
  const extras = [...insMap.values()].map((e) =>
    (!e.name || e.name === e.code) && INSURANCE_NAMES_PT[e.code] ? { ...e, name: INSURANCE_NAMES_PT[e.code] } : e,
  );

  return { extras, equipment: [...eqMap.values()] };
}

/** Converte as listas em HTML simples (<br/>) para os placeholders do template. */
export function buildExtrasListVars(
  customerData: any,
  overrides?: { xrsInsurances?: any[]; xrsEquipment?: any[] },
): { LISTA_PROTECOES: string; LISTA_EXTRAS: string; extras: ExtraLine[]; equipment: EquipLine[] } {
  const { extras, equipment } = resolveReservationExtras(customerData, overrides);

  // Franquia zero é um contrato (não um item de proteção): entra como primeira linha
  const hasZeroExcess = isZeroExcessBooking(customerData?.booking);
  const protLines = extras
    .filter((ex) => {
      if (!hasZeroExcess) return true;
      const c = String(ex.code || '').toUpperCase();
      return c !== 'ZERO_EXCESS' && c !== 'PREMIUM' && c !== 'PREMPLUS' && c !== 'PREMPRE' && c !== 'PREMUP';
    })
    .map((ex) => `• 🛡️ ${ex.name || ex.code}${ex.qty > 1 ? ` ×${ex.qty}` : ''}${ex.priceBRL > 0 ? ` — R$ ${fmtBRL(ex.priceBRL)}` : ''}`);
  if (hasZeroExcess) {
    protLines.unshift(`• 🛡️ ${ZERO_EXCESS_LABEL} (incluída no valor da reserva)`);
  }

  const LISTA_PROTECOES = protLines.length > 0
    ? protLines.join('<br/>')
    : 'Nenhuma proteção adicional selecionada';

  const LISTA_EXTRAS = equipment.length > 0
    ? equipment
        .map((eq) => `• ${eq.icon || '📦'} ${eq.name || eq.code} ×${eq.qty || 1}${eq.priceBRL > 0 ? ` — R$ ${fmtBRL(eq.priceBRL)} /dia` : ''}`)
        .join('<br/>')
    : 'Nenhum acessório selecionado';

  return { LISTA_PROTECOES, LISTA_EXTRAS, extras, equipment };
}

// ── Datas/horários ─────────────────────────────────────────────
const fmtDate = (d?: string) => (d && d.length >= 8 && /^\d{8}/.test(d) ? `${d.slice(6, 8)}/${d.slice(4, 6)}/${d.slice(0, 4)}` : d || '');

const fmtTime = (d?: string) => {
  if (!d) return '';
  const tIdx = d.indexOf('T');
  if (tIdx >= 0) {
    const t = d.slice(tIdx + 1);
    return t.length >= 4 ? `${t.slice(0, 2)}:${t.slice(2, 4)}` : t;
  }
  const digits = d.replace(/\D/g, '');
  if (/^\d{4}$/.test(digits) && digits === d) return `${digits.slice(0, 2)}:${digits.slice(2, 4)}`;
  return '';
};

const PAYMENT_LABEL: Record<string, string> = {
  BALCAO: 'Pagamento no Balcão',
  PIX: 'PIX',
  CREDIT: 'Cartão de Crédito',
  VOUCHER: 'Voucher ETO (Faturado)',
};

/**
 * Valor na moeda de destino (ex.: € 421,50) + valor pago em Real.
 */
export function buildDestinationCurrencyVars(
  totalBRL: number,
  booking: any,
  car: any,
  xrs?: XrsSnapshot | null,
) {
  const isForeign = (c?: string | null) => !!c && c.length === 3 && c.toUpperCase() !== 'BRL';
  const hint = [car?.currency, xrs?.quote?.currency].find(isForeign) || null;
  const xrsRatio = num(xrs?.quote?.totalLocal) > 0 && num(xrs?.quote?.totalBooking) > 0
    ? num(xrs?.quote?.totalBooking) / num(xrs?.quote?.totalLocal)
    : 0;
  const rate = xrsRatio || num(car?.exchangeRate) || num(xrs?.quote?.exchangeRate);
  const cv = buildEmailCurrencyVars(totalBRL, booking?.pickupStation, rate, hint ? hint.toUpperCase() : null);
  return { ...cv, MOEDA_ESTRANGEIRA: cv.MOEDA !== 'BRL' ? '1' : '' };
}

/**
 * Monta o dicionário COMPLETO de variáveis dos templates de reserva a partir do
 * customerData salvo na LocalReservation (ou do objeto equivalente em memória) + XML XRS.
 */
export function buildReservationEmailVars(params: {
  customerData: any;
  resNumber: string;
  amountInCents?: number | null;
  paymentMethod?: string;
  extraVars?: Record<string, string>;
  xrs?: XrsSnapshot | null;
  preferPaidAmount?: boolean;
  emailSummaryConfig?: EmailSummaryConfig | null;
  overrideFriendlyCarName?: string | null;
}) {
  const cd = params.customerData || {};
  const booking = cd.booking || {};
  const car = booking.car || {};
  const paymentMethod = params.paymentMethod || cd.paymentMethod || 'CREDIT';

  const lists = buildExtrasListVars(cd, params.xrs ? { xrsInsurances: params.xrs.insurances, xrsEquipment: params.xrs.equipment } : undefined);

  let days = 1;
  try {
    days = calculateRentalDays({
      pickupDate: booking.pickupDate,
      pickupTime: booking.pickupTime || '1000',
      returnDate: booking.returnDate,
      returnTime: booking.returnTime || '1000',
      station: booking.pickupStation,
      country: booking.stationCountry || booking.driverCountry || cd.pais,
      apiDuration: booking.duration || car.duration || params.xrs?.raw?.$?.duration,
    });
  } catch { /* mantém 1 */ }

  const vehicleBRLNet = num(car.totalRateEstimateInBookingCurrency || car.totalRateEstimate);
  const insBRL = lists.extras.reduce((s, e) => s + e.priceBRL, 0);
  const equipBRL = lists.equipment.reduce((s, e) => s + (e.totalBRL > 0 ? e.totalBRL : e.priceBRL * days) * (e.qty || 1), 0);
  const paidBRL = (params.amountInCents || 0) / 100;
  const rateForCounter = num(car?.exchangeRate) || num(params.xrs?.quote?.exchangeRate);

  const isBalcao = paymentMethod === 'BALCAO';
  const extrasTotalBRL = insBRL + equipBRL;

  const counterBRL = calcCounterBRL(booking, car, rateForCounter, equipBRL, params.xrs?.quote);
  const prepaidWithPaid = !isBalcao && paidBRL > 0;
  const fullPrepaidBRL = prepaidWithPaid ? paidBRL + counterBRL : 0;

  const xrsContractId = String(params.xrs?.raw?.$?.contractID || params.xrs?.raw?.contractID || '').trim();
  const isEto = isEtoContract(booking.contractID || car.contractID || xrsContractId);
  const etoMargin = Number(booking.etoMarginPercent || cd.etoMarginPercent || cd.pricingSnapshot?.markupPercent || 0);
  const isZeroExcess = isZeroExcessBooking(booking) || xrsContractId === '56935495';

  let vehicleBRL = vehicleBRLNet;
  let totalBRL = 0;

  if (prepaidWithPaid) {
    vehicleBRL = Math.max(0, paidBRL - insBRL);
    if (vehicleBRL === 0 && vehicleBRLNet > 0) vehicleBRL = vehicleBRLNet;
    totalBRL = params.preferPaidAmount ? paidBRL : fullPrepaidBRL;
  } else if (isBalcao) {
    if (extrasTotalBRL > 0 && vehicleBRLNet > extrasTotalBRL) {
      vehicleBRL = Math.max(0, vehicleBRLNet - extrasTotalBRL);
      totalBRL = vehicleBRLNet;
    } else {
      totalBRL = (vehicleBRL + extrasTotalBRL) || paidBRL;
    }
  } else {
    if (isEto && etoMargin > 0 && vehicleBRLNet > 0) {
      vehicleBRL = Math.round(vehicleBRLNet * (1 + etoMargin / 100) * 100) / 100;
    }
    totalBRL = (vehicleBRL + extrasTotalBRL) || paidBRL;
  }

  let cv = buildDestinationCurrencyVars(totalBRL, booking, car, params.xrs);

  let detail: Record<string, string> = {};
  try {
    detail = buildReservationDetailVars({
      booking,
      car,
      days,
      currency: cv.MOEDA,
      rate: rateForCounter,
      extras: lists.extras,
      equipment: lists.equipment,
      vehicleBRL,
      insBRL,
      equipBRL,
      paidBRL,
      paymentMethod,
      xrs: params.xrs,
      emailSummaryConfig: params.emailSummaryConfig,
      fmtPair: (brl: number) => buildDestinationCurrencyVars(brl, booking, car, params.xrs).VALOR_TOTAL,
    });
  } catch (err: any) {
    console.warn('[reservationEmailVars] Falha ao montar detalhamento:', err?.message);
  }

  // Regra de pagamento on-line (ba) × balcão
  let splitVars: Record<string, string> = {};
  let cashSummaryFromSplit = '';
  let valorPagoOnlineLocal = '';
  let valorBalcaoLocal = '';
  try {
    let split = getStoredPaymentSplit(cd);
    // Se temos o nó raw do XRS e o split salvo antigo estava sem itens inclusos on-line, recalcula do XML fresco
    if (params.xrs?.raw && (!split || ((split.online?.lines?.length ?? 0) === 0 && (split.online?.included?.length ?? 0) === 0))) {
      try {
        const freshSplit = computePaymentSplit(params.xrs.raw, {
          resNumber: params.resNumber,
          isZeroExcess,
          onlineMarkupPercent: isEto ? etoMargin : 0,
        });
        if (freshSplit) split = freshSplit;
      } catch (splitDeriveErr: any) {
        console.warn('[reservationEmailVars] Falha ao derivar split do nó raw XRS:', splitDeriveErr?.message);
      }
    }
    if (split) {
      if (isZeroExcess) split.isZeroExcess = true;
      const exRate = rateForCounter > 0 ? rateForCounter : 1;
      if (paidBRL > 0 && split.online) {
        if (Math.abs(split.online.subtotalBRL - paidBRL) > 0.05) {
          split.online.subtotalBRL = paidBRL;
          split.online.subtotalLocal = Math.round((paidBRL / exRate) * 100) / 100;
          split.totalBRL = Math.round((paidBRL + (split.counter?.subtotalBRL ?? 0)) * 100) / 100;
          split.totalLocal = Math.round(((split.online.subtotalLocal ?? 0) + (split.counter?.subtotalLocal ?? 0)) * 100) / 100;
        }
      } else if (isEto && etoMargin > 0 && (split.onlineMarkupPercent ?? 0) === 0 && split.online) {
        const factor = 1 + etoMargin / 100;
        split.online.subtotalBRL = Math.round(split.online.subtotalBRL * factor * 100) / 100;
        split.online.subtotalLocal = Math.round(split.online.subtotalLocal * factor * 100) / 100;
        split.totalBRL = Math.round((split.online.subtotalBRL + (split.counter?.subtotalBRL ?? 0)) * 100) / 100;
        split.totalLocal = Math.round(((split.online.subtotalLocal ?? 0) + (split.counter?.subtotalLocal ?? 0)) * 100) / 100;
      }

      if (split.online && split.localCurrency) {
        valorPagoOnlineLocal = formatMoney(split.online.subtotalLocal, split.localCurrency);
      }
      if (split.counter && split.localCurrency) {
        valorBalcaoLocal = formatMoney(split.counter.subtotalLocal, split.localCurrency);
      }

      splitVars = buildPaymentSplitEmailVars(split, { quilometragem: detail.QUILOMETRAGEM });
      cashSummaryFromSplit = buildCashSummaryFromSplit(split, {
        onlineTitle: paymentMethod === 'PIX' ? 'Pago on-line (PIX)' : 'Pago on-line',
        quilometragem: detail.QUILOMETRAGEM,
        textoDiarias: detail.TEXTO_DIARIAS,
        isZeroExcess,
        config: params.emailSummaryConfig?.cashSummary,
        extras: lists.extras,
        equipment: lists.equipment,
        xrs: params.xrs,
      });
      totalBRL = split.totalBRL;
    }
  } catch (err: any) {
    console.warn('[reservationEmailVars] Falha ao montar blocos on-line × balcão:', err?.message);
  }

  // Atualiza cv com o totalBRL definitivo (com markup comercial)
  cv = buildDestinationCurrencyVars(totalBRL, booking, car, params.xrs);

  const pickupStationCode = booking.pickupStation || params.xrs?.raw?.checkout?.$?.stationID || '';
  const pickupStationName = booking.pickupStationName || pickupStationCode;
  const pickupStationAddress = booking.pickupStationAddress || booking.pickupAddress || booking.stationAddress || '';
  const pickupStationPhone = booking.pickupStationPhone || '';

  const returnStationCode = booking.returnStation || booking.pickupStation || params.xrs?.raw?.checkin?.$?.stationID || '';
  const returnStationName = booking.returnStationName || (returnStationCode === pickupStationCode ? pickupStationName : returnStationCode);
  const returnStationAddress = booking.returnStationAddress || booking.returnAddress || (returnStationCode === pickupStationCode ? pickupStationAddress : '');
  const returnStationPhone = booking.returnStationPhone || (returnStationCode === pickupStationCode ? pickupStationPhone : '');

  const formatLine = (name: string, code: string, addr: string) => {
    if (!code) return '';
    const head = name && name !== code ? `${name} (${code})` : code;
    return addr ? `${head} — ${addr}` : head;
  };

  const acrissCode = String(
    car.acrissCode ||
      car.carCategoryCode ||
      booking.carCategory ||
      params.xrs?.raw?.$?.carCategory ||
      '',
  )
    .trim()
    .toUpperCase();

  const resolvedModel = resolveCarModelName(car, booking, {
    xrsCarSample: params.xrs?.carModel,
    overrideFriendlyName: params.overrideFriendlyCarName,
    acrissCode,
  });

  const carSpecsText = buildCarSpecificationsText(car, params.xrs?.raw);
  const firstName = String(cd.nome || cd.firstName || '').trim();
  const lastName = String(cd.sobrenome || cd.lastName || '').trim();
  const fullName = `${firstName} ${lastName}`.trim();

  const blocoInformativoHtml = params.emailSummaryConfig
    ? renderCustomInfoBlockHtml(params.emailSummaryConfig, true)
    : '';
  const linksUteisHtml = params.emailSummaryConfig
    ? renderCustomLinksHtml(params.emailSummaryConfig)
    : '';

  const vars: Record<string, string> = {
    NOME: firstName,
    PRIMEIRO_NOME: firstName,
    SOBRENOME: lastName,
    NOME_CLIENTE: fullName || firstName,
    EMAIL: cd.email || '',
    EMAIL_CLIENTE: cd.email || '',
    TELEFONE: cd.telefone || '',
    CPF: cd.cpf || cd.passport || '',
    PASSAPORTE: cd.passport || '',
    DOCUMENTO: cd.cpf || (cd.passport ? `Passaporte ${cd.passport}` : ''),
    NUMERO_RESERVA: params.resNumber || '',
    CODIGO_RESERVA: params.resNumber || '',
    STATUS_RESERVA: 'Confirmada',
    VALOR_TOTAL: cv.VALOR_TOTAL,
    VALOR_LOCAL: cv.VALOR_LOCAL,
    VALOR_BRL: cv.VALOR_BRL,
    MOEDA: cv.MOEDA,
    MOEDA_LOCAL: cv.MOEDA,
    MOEDA_ESTRANGEIRA: cv.MOEDA_ESTRANGEIRA,
    FORMA_PAGAMENTO: PAYMENT_LABEL[paymentMethod] || paymentMethod || '',
    CARRO: resolvedModel,
    MODELO_CARRO: resolvedModel,
    CATEGORIA_CARRO: acrissCode,
    ESPECIFICACOES_CARRO: carSpecsText,
    DATA_RETIRADA: fmtDate(booking.pickupDate),
    HORARIO_RETIRADA: fmtTime(booking.pickupDate) || fmtTime(booking.pickupTime),
    CODIGO_LOJA_RETIRADA: pickupStationCode,
    NOME_LOJA_RETIRADA: pickupStationName,
    ENDERECO_LOJA_RETIRADA: pickupStationAddress,
    TELEFONE_LOJA_RETIRADA: pickupStationPhone,
    LOCAL_RETIRADA: formatLine(pickupStationName, pickupStationCode, pickupStationAddress),
    DATA_DEVOLUCAO: fmtDate(booking.returnDate),
    HORARIO_DEVOLUCAO: fmtTime(booking.returnDate) || fmtTime(booking.returnTime),
    CODIGO_LOJA_DEVOLUCAO: returnStationCode,
    NOME_LOJA_DEVOLUCAO: returnStationName,
    ENDERECO_LOJA_DEVOLUCAO: returnStationAddress,
    TELEFONE_LOJA_DEVOLUCAO: returnStationPhone,
    LOCAL_DEVOLUCAO: formatLine(returnStationName, returnStationCode, returnStationAddress),
    LISTA_PROTECOES: lists.LISTA_PROTECOES,
    LISTA_EXTRAS: lists.LISTA_EXTRAS,
    VALOR_PAGO_ONLINE_LOCAL: valorPagoOnlineLocal || cv.VALOR_LOCAL,
    VALOR_BALCAO_LOCAL: valorBalcaoLocal || `${cv.MOEDA} 0,00`,
    BLOCO_INFORMATIVO: blocoInformativoHtml,
    LINKS_UTEIS: linksUteisHtml,
    ...detail,
    ...splitVars,
    ...(params.extraVars || {}),
  };

  if (!vars.RESUMO_CAIXA) {
    try {
      vars.RESUMO_CAIXA = cashSummaryFromSplit || buildCashSummaryFromVars(vars, params.emailSummaryConfig?.cashSummary);
    } catch (err: any) {
      console.warn('[reservationEmailVars] Falha ao montar o resumo de caixa:', err?.message);
      vars.RESUMO_CAIXA = '';
    }
  }

  // Benefício de cupom para reservas sem split (ex.: Brasil POA)
  const nonSplitCoupon = cd?.couponData;
  if (nonSplitCoupon?.code && Number(nonSplitCoupon.discountBRL) > 0 && !getStoredPaymentSplit(cd)?.coupon) {
    const discVal = `R$ ${Number(nonSplitCoupon.discountBRL).toFixed(2).replace('.', ',')}`;
    const pctText = nonSplitCoupon.appliedPercent ? `${nonSplitCoupon.appliedPercent}% no Base Rate` : 'Base Rate';
    const badgeLine = `🏷️ Cupom ${String(nonSplitCoupon.code).toUpperCase()} (${pctText}): -${discVal}`;
    vars.LISTA_INCLUIDOS = vars.LISTA_INCLUIDOS
      ? `${vars.LISTA_INCLUIDOS}<br/><span style="color:#008d36;font-weight:bold;">${badgeLine}</span>`
      : `<span style="color:#008d36;font-weight:bold;">${badgeLine}</span>`;
    if (vars.RESUMO_CAIXA) {
      vars.RESUMO_CAIXA = `<div style="background:#ecfdf5;border:1px solid #6ee7b7;border-radius:8px;padding:10px 14px;margin-bottom:10px;color:#065f46;font-size:13px;font-weight:bold;">🎉 Benefício ativo — ${badgeLine}</div>` + vars.RESUMO_CAIXA;
    }
  }

  return { vars, lists, totalBRL };
}
