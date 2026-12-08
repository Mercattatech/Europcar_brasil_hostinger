"use client";

/**
 * Blocos "Pago on-line" × "A pagar no balcão" + "Incluso".
 * Regra em src/lib/europcar/paymentSplit.ts (payer com `ba` = on-line; sem `ba` = balcão).
 * Usado no checkout (resumo e PIX) e na tela de confirmação (/obrigado).
 */
import { useState, useEffect } from "react";
import {
  formatBRL,
  formatMoney,
  counterNotice,
  counterCurrencyNotice,
  includedExcessText,
  type PaymentSplit,
  type SplitLine,
} from "@/lib/europcar/paymentSplit";
import {
  type CheckoutSummaryConfig,
  DEFAULT_CHECKOUT_SUMMARY_CONFIG,
  isOnlineItemVisible,
} from "@/lib/checkout/summaryConfig";

interface Props {
  split: PaymentSplit;
  /** Nome PT-BR por código (auxK) para itens que o mapa não traduz (ex.: opcionais escolhidos no site) */
  nameOverrides?: Record<string, string>;
  /** Título do bloco on-line (default "Pago on-line") */
  onlineTitle?: string;
  /** Esconde o detalhamento do bloco on-line (ex.: isPriceSecret em telas do condutor) */
  hideOnlineDetail?: boolean;
  /** Parcelamento do cartão (mostra "Nx de R$ ...") */
  installments?: number;
  compact?: boolean;
  /** Indica se a reserva possui Proteção Premium (Franquia Zero) */
  isZeroExcess?: boolean;
  /** Configuração personalizada do resumo (editável no /painel/resumo-checkout) */
  summaryConfig?: CheckoutSummaryConfig;
}

export default function PaymentSplitBlocks({
  split,
  nameOverrides = {},
  onlineTitle = "Pago on-line",
  hideOnlineDetail = false,
  installments = 1,
  compact = false,
  isZeroExcess,
  summaryConfig: externalConfig,
}: Props) {
  const [internalConfig, setInternalConfig] = useState<CheckoutSummaryConfig>(DEFAULT_CHECKOUT_SUMMARY_CONFIG);

  useEffect(() => {
    if (externalConfig) return;
    let isMounted = true;
    fetch("/api/checkout/summary-config")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (isMounted && data) setInternalConfig(data);
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [externalConfig]);

  const cfg = externalConfig || internalConfig;
  const zeroExcess = isZeroExcess ?? split.isZeroExcess ?? false;
  const cur = split.localCurrency;
  const labelOf = (l: SplitLine) => (!l.mapped && l.auxK && nameOverrides[l.auxK]) || l.label;
  const textSize = compact ? "text-[11px]" : "text-xs";
  const showLocal = !!cur && cur !== "BRL";

  const isOtherProtection = (item: { code?: string; label: string }) => {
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
    if (/theft/i.test(lbl)) return true;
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

  const BlockContent = ({ block, side }: { block: NonNullable<PaymentSplit['online']>; side: 'online' | 'counter' }) => {
    const isOnline = side === 'online';
    const isVat = (l: SplitLine) => l.chrgTy === "00028" || /imposto|vat/i.test(l.label);
    
    // Filtro por configuração administrativa (se for balcão, checa cfg.counter.showItemsList)
    const visibleLines = block.lines.filter((l) => {
      if (isVat(l)) return false;
      return isOnline ? isOnlineItemVisible(labelOf(l), zeroExcess, cfg, l.chrgTy) : cfg.counter.showItemsList;
    });

    let includedList = block.included || [];
    if (isOnline) {
      if (zeroExcess) {
        includedList = includedList.filter((i) => !isOtherProtection(i) && isOnlineItemVisible(i.label, zeroExcess, cfg, i.code));
        if (cfg.online.showZeroExcess && !includedList.some((i) => i.code === 'ZERO_EXCESS')) {
          includedList = [
            {
              code: 'ZERO_EXCESS',
              chrgTy: 'ZERO_EXCESS',
              label: 'Proteção Premium — Franquia Zero',
              side: 'online',
              excessLocal: null,
              excessBRL: null,
            },
            ...includedList,
          ];
        }
      } else {
        includedList = includedList.filter((i) => isOnlineItemVisible(i.label, zeroExcess, cfg, i.code));
      }
    } else {
      if (!cfg.counter.showItemsList) {
        includedList = [];
      } else if (zeroExcess) {
        includedList = includedList.filter((i) => !isOtherProtection(i));
      }
    }

    const hasLines = visibleLines.length > 0;
    const hasIncluded = includedList.length > 0;
    if (!hasLines && !hasIncluded) return null;

    return (
      <div className={`mt-3 pt-2.5 border-t border-gray-100 space-y-1.5 ${textSize} text-gray-700`}>
        {visibleLines.map((l, idx) => (
          <div key={`${l.side}-${l.chrgTy}-${l.auxK}-${idx}`} className="flex items-start gap-1.5 min-w-0">
            <span className="text-gray-400 font-bold">-</span>
            <span>{labelOf(l)}</span>
          </div>
        ))}
        {includedList.map((i, idx) => {
          const exc = includedExcessText(i, cur);
          return (
            <div key={`${side}-inc-${i.code}-${idx}`} className="flex justify-between items-start gap-2">
              <div className="flex items-start gap-1.5 min-w-0">
                <span className={isOnline ? "text-[#008d36] font-bold" : "text-amber-700 font-bold"}>✓</span>
                <span className={isOnline ? "text-gray-800" : "text-gray-800"}>
                  {i.label}
                  {exc && <span className="text-gray-500 font-normal"> ({exc})</span>}
                </span>
              </div>
              <span className={isOnline ? "text-[#008d36] font-bold text-right shrink-0" : "text-amber-800 font-bold text-right shrink-0"}>
                Incluso
              </span>
            </div>
          );
        })}
      </div>
    );
  };

  const effectiveOnlineTitle = cfg.online.title || onlineTitle || "Pagar on-line";
  const effectiveCounterTitle = cfg.counter.title || "A pagar no balcão";
  const effectiveTotalTitle = cfg.total.title || "Valor total";
  const activeCoupon = split.coupon && split.coupon.discountBRL > 0 ? split.coupon : null;

  return (
    <div className="space-y-3.5" data-testid="payment-split-blocks">
      {activeCoupon && (
        <div
          className="bg-emerald-50 border border-emerald-300 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-2xs"
          data-testid="split-coupon-banner"
        >
          <div className="min-w-0">
            <p className="text-xs font-black text-emerald-900">
              🎉 Benefício ativo — Cupom {activeCoupon.code}
            </p>
            <p className="text-[11px] text-emerald-800 font-medium leading-snug">
              {activeCoupon.scope === 'NATIONAL'
                ? `Desconto de ${activeCoupon.appliedPercent}% aplicado nas diárias (Brasil).`
                : `Desconto de ${activeCoupon.appliedPercent}% aplicado no pacote ${activeCoupon.isPremiumTariff ? 'Premium' : 'Básico'} pré-pago.`}
            </p>
          </div>
          <span className="text-xs font-black text-[#008d36] bg-white border border-emerald-200 rounded-lg px-2 py-1 shrink-0 whitespace-nowrap">
            -{formatBRL(activeCoupon.discountBRL)}
          </span>
        </div>
      )}
      {cfg.online.enabled && !split.online && (
        <div className="bg-white border-2 border-emerald-500/30 rounded-xl p-4 shadow-2xs" id="split-online-block">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 pt-0.5">
              <span className="text-base">💳</span>
              <span className="text-xs font-black uppercase tracking-wider text-emerald-950">{effectiveOnlineTitle}</span>
            </div>
            {cfg.online.showSubtotalBRL && (
              <span className="text-base sm:text-lg font-black text-gray-900 whitespace-nowrap">{formatBRL(0)}</span>
            )}
          </div>
          <p className={`mt-3 pt-2.5 border-t border-gray-100 ${textSize} text-gray-600`}>
            Nenhum valor a pagar on-line: todas as cobranças desta reserva são pagas no balcão.
          </p>
        </div>
      )}

      {cfg.online.enabled && split.online && (
        <div className="bg-white border-2 border-emerald-500/30 rounded-xl p-4 shadow-2xs" id="split-online-block">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 pt-0.5">
              <span className="text-base">💳</span>
              <span className="text-xs font-black uppercase tracking-wider text-emerald-950">{effectiveOnlineTitle}</span>
            </div>
            <div className="text-right">
              {activeCoupon && activeCoupon.originalOnlineBRL > split.online.subtotalBRL && cfg.online.showSubtotalBRL && (
                <span className="text-[11px] font-semibold text-gray-400 line-through whitespace-nowrap block">
                  De {formatBRL(activeCoupon.originalOnlineBRL)}
                </span>
              )}
              {cfg.online.showSubtotalBRL && (
                <span className="text-base sm:text-lg font-black text-gray-900 whitespace-nowrap block">
                  {formatBRL(split.online.subtotalBRL)}
                </span>
              )}
              {cfg.online.showSubtotalLocal && showLocal && (
                <span className="text-xs font-semibold text-gray-500 whitespace-nowrap block mt-0.5">
                  ({formatMoney(split.online.subtotalLocal, cur)})
                </span>
              )}
            </div>
          </div>
          {!hideOnlineDetail && <BlockContent block={split.online} side="online" />}
          {!hideOnlineDetail && activeCoupon && (
            <div className={`mt-2 pt-2 border-t border-emerald-100 flex items-center justify-between gap-2 ${textSize} text-[#008d36] font-bold`}>
              <span className="truncate">
                🏷️ Cupom {activeCoupon.code} ({activeCoupon.appliedPercent}% {activeCoupon.scope === 'NATIONAL' ? 'nas diárias' : 'no pacote'})
              </span>
              <span className="shrink-0 whitespace-nowrap">-{formatBRL(activeCoupon.discountBRL)}</span>
            </div>
          )}
          {cfg.online.showInstallmentsNotice && installments > 1 && (
            <div className="mt-2 bg-emerald-50 border border-emerald-200/70 rounded-lg px-2.5 py-1 flex items-center justify-between text-[11px]">
              <span className="text-emerald-800 font-medium">Parcelamento:</span>
              <span className="font-black text-[#008d36]">
                {installments}x de {formatBRL(split.online.subtotalBRL / installments)}{" "}
                <span className="font-normal text-[10px] text-emerald-700">sem juros</span>
              </span>
            </div>
          )}
        </div>
      )}

      {cfg.counter.enabled && split.counter && (
        <div className="bg-white border-2 border-amber-300/80 rounded-xl p-4 shadow-2xs" id="split-counter-block">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 pt-0.5">
              <span className="text-base">🏪</span>
              <span className="text-xs font-black uppercase tracking-wider text-amber-950">{effectiveCounterTitle}</span>
            </div>
            <div className="text-right">
              {cfg.counter.showSubtotalBRL && (
                <span className="text-base sm:text-lg font-black text-gray-900 whitespace-nowrap block">
                  {formatBRL(split.counter.subtotalBRL)}
                </span>
              )}
              {cfg.counter.showSubtotalLocal && showLocal && (
                <span className="text-xs font-semibold text-gray-500 whitespace-nowrap block mt-0.5">
                  ({formatMoney(split.counter.subtotalLocal, cur)})
                </span>
              )}
            </div>
          </div>
          <BlockContent block={split.counter} side="counter" />
          {cfg.counter.showNotice && (
            <p className={`mt-3 pt-2.5 border-t border-amber-200/80 ${textSize} text-amber-950 leading-snug`}>
              {counterNotice(cur)}
            </p>
          )}
        </div>
      )}

      {cfg.total.enabled && (
        <div className="bg-amber-50/90 border-2 border-amber-300 rounded-xl p-4 shadow-xs" id="split-total-block">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 pt-0.5">
              <span className="text-base">🟢</span>
              <span className="text-xs font-black uppercase tracking-wider text-amber-950">{effectiveTotalTitle}</span>
            </div>
            <div className="text-right">
              {activeCoupon && activeCoupon.originalTotalBRL > split.totalBRL && cfg.total.showBRL && (
                <span className="text-[11px] font-semibold text-amber-800/70 line-through whitespace-nowrap block">
                  De {formatBRL(activeCoupon.originalTotalBRL)}
                </span>
              )}
              {cfg.total.showBRL && (
                <span className="text-lg sm:text-xl font-black text-amber-950 whitespace-nowrap block">{formatBRL(split.totalBRL)}</span>
              )}
              {cfg.total.showLocal && showLocal && (
                <span className="text-xs font-semibold text-amber-800 whitespace-nowrap block mt-0.5">
                  ({formatMoney(split.totalLocal, cur)})
                </span>
              )}
              {activeCoupon && (
                <span className="text-[10px] font-bold text-[#008d36] whitespace-nowrap block mt-0.5">
                  Você economizou {formatBRL(activeCoupon.discountBRL)}
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
