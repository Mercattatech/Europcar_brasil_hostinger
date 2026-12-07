/**
 * Variáveis de e-mail da regra de pagamento on-line (conta empresarial) × balcão.
 *
 * Quando a reserva tem `paymentSplit` (calculado em src/lib/europcar/paymentSplit.ts),
 * estas variáveis substituem as do detalhamento antigo:
 *   VALOR_PAGO_ONLINE  — subtotal on-line "R$ 1.391,92 (€ 239,47)"
 *   LISTA_ONLINE       — itens do bloco on-line (VAZIO quando isPriceSecret="Y": a tarifa
 *                        da conta empresarial não aparece no e-mail do condutor)
 *   VALOR_BALCAO       — subtotal do balcão
 *   LISTA_BALCAO       — itens do balcão + aviso de cobrança na retirada
 *   LISTA_INCLUIDOS    — "Incluso" (proteções a 0,00 com franquia)
 *   TOTAL_RESERVA / VALOR_TOTAL — on-line + balcão
 */
import {
  formatBRL,
  formatMoney,
  formatBRLWithLocal,
  counterNotice,
  includedExcessText,
  type PaymentSplit,
  type SplitLine,
  type IncludedItem,
} from '@/lib/europcar/paymentSplit';

const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Split gravado na reserva (confirmado no bookReservation) ou, na falta, o da cotação. */
export function getStoredPaymentSplit(customerData: any): PaymentSplit | null {
  const s = customerData?.paymentSplit || customerData?.booking?.paymentSplit;
  return s && s.version === 1 ? (s as PaymentSplit) : null;
}

export function buildPaymentSplitEmailVars(
  split: PaymentSplit,
  opts: { quilometragem?: string } = {},
): Record<string, string> {
  const cur = split.localCurrency;
  const fmt = (brl: number, local: number) => formatBRLWithLocal(brl, local, cur);
  const lineTxt = (l: SplitLine) => `• ${esc(l.label)}`;
  const incTxt = (i: IncludedItem) => {
    const exc = includedExcessText(i, cur);
    return `✓ ${esc(i.label)}${exc ? ` (${exc})` : ''} — Incluso`;
  };

  const online = split.online;
  const counter = split.counter;

  const isVat = (l: SplitLine) => l.chrgTy === '00028' || /imposto|vat/i.test(l.label);

  const onlineItemsTxt: string[] = [];
  if (online) {
    onlineItemsTxt.push(...online.lines.filter((l) => !isVat(l)).map(lineTxt));
    onlineItemsTxt.push(...(online.included || []).map(incTxt));
    if (split.coupon && split.coupon.discountBRL > 0) {
      onlineItemsTxt.push(
        `<span style="color:#008d36;font-weight:bold;">🏷️ Cupom ${esc(split.coupon.code)} (${split.coupon.appliedPercent}% no Base Rate): -${esc(formatBRL(split.coupon.discountBRL))}</span>`
      );
    }
  }

  const counterItemsTxt: string[] = [];
  if (counter) {
    counterItemsTxt.push(...counter.lines.filter((l) => !isVat(l)).map(lineTxt));
    counterItemsTxt.push(...(counter.included || []).map(incTxt));
    counterItemsTxt.push(`<em>${esc(counterNotice(cur))}</em>`);
  }

  const includedLines: string[] = [];
  if (opts.quilometragem) includedLines.push(`• Quilometragem: ${esc(opts.quilometragem.toLowerCase())}`);
  for (const i of split.included || []) {
    const exc = includedExcessText(i, cur);
    includedLines.push(`• ${esc(i.label)}${exc ? ` (${exc})` : ''}`);
  }

  return {
    VALOR_PAGO_ONLINE: online ? fmt(online.subtotalBRL, online.subtotalLocal) : 'R$ 0,00 — nada foi cobrado online',
    LISTA_ONLINE: onlineItemsTxt.join('<br/>'),
    VALOR_BALCAO: counter
      ? fmt(counter.subtotalBRL, counter.subtotalLocal)
      : 'Nada a pagar — apenas a caução (bloqueio temporário no cartão)',
    LISTA_BALCAO: counterItemsTxt.join('<br/>'),
    LISTA_INCLUIDOS: includedLines.join('<br/>'),
    TOTAL_RESERVA: fmt(split.totalBRL, split.totalLocal),
    VALOR_TOTAL: fmt(split.totalBRL, split.totalLocal),
    VALOR_BRL: formatBRL(split.totalBRL),
    VALOR_LOCAL: cur && cur !== 'BRL' ? formatMoney(split.totalLocal, cur) : formatBRL(split.totalBRL),
    // Os itens já estão discriminados nos blocos on-line/balcão
    VALOR_VEICULO: '',
    VALOR_PROTECOES: '',
    VALOR_ACESSORIOS: '',
  };
}
