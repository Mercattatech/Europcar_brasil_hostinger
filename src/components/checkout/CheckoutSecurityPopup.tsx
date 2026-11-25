"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { CheckoutPopupCategory, CheckoutPopupItem } from "@/lib/checkoutPopups";

interface CheckoutPopupCardProps {
  item: CheckoutPopupItem;
  stepText?: string;
  onConfirm: () => void;
  previewMode?: boolean;
}

const THEME_CONFIG: Record<
  CheckoutPopupCategory,
  {
    headerBg: string;
    accentBorder: string;
    badgeBg: string;
    badgeText: string;
    boxBg: string;
    boxBorder: string;
    labelColor: string;
    footnoteBg: string;
    footnoteText: string;
    btnBg: string;
    icon: React.ReactNode;
  }
> = {
  security: {
    headerBg: "bg-[#0f172a]",
    accentBorder: "border-[#008d36]",
    badgeBg: "bg-[#008d36]/20 border border-[#008d36]/40",
    badgeText: "text-[#4ade80]",
    boxBg: "bg-slate-50",
    boxBorder: "border-slate-200",
    labelColor: "text-slate-500",
    footnoteBg: "bg-red-50 border-red-200",
    footnoteText: "text-red-800",
    btnBg: "bg-[#008d36] hover:bg-[#00752c]",
    icon: (
      <svg className="w-6 h-6 text-[#4ade80]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
      </svg>
    ),
  },
  reward: {
    headerBg: "bg-[#006828]",
    accentBorder: "border-[#FFD800]",
    badgeBg: "bg-[#FFD800] border border-[#FFD800]",
    badgeText: "text-gray-950",
    boxBg: "bg-emerald-50/60",
    boxBorder: "border-emerald-200",
    labelColor: "text-emerald-800",
    footnoteBg: "bg-amber-50 border-amber-200",
    footnoteText: "text-amber-900",
    btnBg: "bg-[#008d36] hover:bg-[#00752c]",
    icon: (
      <svg className="w-6 h-6 text-[#FFD800]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M12 8v13m0-13V6a2 2 0 112 2h-2zm0 0V5.5A2.5 2.5 0 109.5 8H12zm-7 4h14M5 12a2 2 0 110-4h14a2 2 0 110 4M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7" />
      </svg>
    ),
  },
  antifraud: {
    headerBg: "bg-[#1f2937]",
    accentBorder: "border-amber-400",
    badgeBg: "bg-amber-400/20 border border-amber-400/40",
    badgeText: "text-amber-300",
    boxBg: "bg-amber-50/50",
    boxBorder: "border-amber-200",
    labelColor: "text-amber-900",
    footnoteBg: "bg-gray-100 border-gray-200",
    footnoteText: "text-gray-800",
    btnBg: "bg-gray-900 hover:bg-black",
    icon: (
      <svg className="w-6 h-6 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
      </svg>
    ),
  },
  operational: {
    headerBg: "bg-[#008d36]",
    accentBorder: "border-[#FFD800]",
    badgeBg: "bg-white/15 border border-white/30",
    badgeText: "text-white",
    boxBg: "bg-gray-50",
    boxBorder: "border-gray-200",
    labelColor: "text-gray-500",
    footnoteBg: "bg-blue-50 border-blue-200",
    footnoteText: "text-blue-900",
    btnBg: "bg-[#008d36] hover:bg-[#00752c]",
    icon: (
      <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
      </svg>
    ),
  },
};

export function CheckoutPopupCard({
  item,
  stepText,
  onConfirm,
  previewMode = false,
}: CheckoutPopupCardProps) {
  const [checked, setChecked] = useState(false);
  const theme = THEME_CONFIG[item.category] || THEME_CONFIG.security;

  useEffect(() => {
    setChecked(false);
  }, [item.id, item.requireAcknowledge]);

  const canClose = previewMode || !item.requireAcknowledge || checked;

  return (
    <div className="bg-white rounded-2xl shadow-2xl border border-gray-200 w-full max-w-lg overflow-hidden text-left">
      {/* Cabeçalho com assinatura visual Europcar */}
      <div className={`${theme.headerBg} px-6 py-5 border-b-4 ${theme.accentBorder}`}>
        <div className="flex items-center justify-between gap-3 mb-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
              {theme.icon}
            </div>
            {item.badgeText && (
              <span className={`text-xs font-bold px-2.5 py-1 rounded-md ${theme.badgeBg} ${theme.badgeText}`}>
                {item.badgeText}
              </span>
            )}
          </div>
          {stepText && (
            <span className="text-xs font-semibold text-white/70">{stepText}</span>
          )}
        </div>
        <h2 className="text-white font-black text-lg sm:text-xl leading-snug">
          {item.title}
        </h2>
      </div>

      {/* Corpo estruturado */}
      <div className="p-6 space-y-4 max-h-[72vh] overflow-y-auto">
        {item.message && (
          <p className="text-gray-700 text-sm leading-relaxed whitespace-pre-line">
            {item.message}
          </p>
        )}

        {item.details && item.details.length > 0 && (
          <div className={`${theme.boxBg} border ${theme.boxBorder} rounded-xl divide-y divide-gray-200/70`}>
            {item.details.map((row, idx) => (
              <div
                key={idx}
                className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-4"
              >
                <span className={`text-xs font-semibold ${theme.labelColor} shrink-0`}>
                  {row.label}
                </span>
                <span className="text-sm font-bold text-gray-900 sm:text-right break-words">
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        )}

        {item.footnote && (
          <div className={`border rounded-xl px-4 py-3 text-xs leading-relaxed font-medium ${theme.footnoteBg} ${theme.footnoteText}`}>
            {item.footnote}
          </div>
        )}

        {item.requireAcknowledge && (
          <label className="flex items-start gap-3 p-3 rounded-xl bg-gray-50 border border-gray-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#008d36] rounded shrink-0"
            />
            <span className="text-xs font-semibold text-gray-800 leading-relaxed">
              {item.acknowledgeLabel || "Confirmo que conferi as informações acima."}
            </span>
          </label>
        )}

        <button
          type="button"
          disabled={!canClose}
          onClick={onConfirm}
          className={`w-full ${theme.btnBg} disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold py-3.5 px-5 rounded-xl text-sm transition-colors shadow-sm`}
        >
          {item.buttonText || "Entendi e continuar"}
        </button>
      </div>
    </div>
  );
}

interface CheckoutSecurityPopupProps {
  paymentMethod?: string;
  pixActive?: boolean;
}

/**
 * Renderiza automaticamente os alertas e popups programados na tela de pagamento (/checkout e /pix-retry)
 * e disponibiliza um selo fixo para o cliente reabrir a conferência de dados oficiais a qualquer momento.
 */
export default function CheckoutSecurityPopup({
  paymentMethod = "BALCAO",
  pixActive = false,
}: CheckoutSecurityPopupProps) {
  const [items, setItems] = useState<CheckoutPopupItem[]>([]);
  const [queue, setQueue] = useState<CheckoutPopupItem[]>([]);
  const [manualItem, setManualItem] = useState<CheckoutPopupItem | null>(null);

  useEffect(() => {
    fetch("/api/checkout/popups", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => {
        if (Array.isArray(d?.items)) {
          setItems(d.items);
        }
      })
      .catch(() => {});
  }, []);

  // Avalia quais popups devem abrir na entrada do checkout ou quando o cliente escolhe/gera PIX
  useEffect(() => {
    if (items.length === 0) return;
    const isPixMoment = paymentMethod === "PIX" || pixActive;

    const toShow = items.filter((item) => {
      const storageKey = `europcar_popup_seen_${item.id}_${item.updatedAt}_${isPixMoment && item.trigger !== "ON_OPEN" ? "pix" : "open"}`;
      try {
        if (sessionStorage.getItem(storageKey) === "1") return false;
      } catch {}

      if (item.trigger === "ON_OPEN") return true;
      if (item.trigger === "ON_PIX") return isPixMoment;
      if (item.trigger === "BOTH") return true;
      return false;
    });

    if (toShow.length > 0) {
      setQueue((prev) => {
        const existingIds = new Set(prev.map((p) => p.id));
        const merged = [...prev];
        for (const it of toShow) {
          if (!existingIds.has(it.id)) merged.push(it);
        }
        return merged;
      });
    }
  }, [items, paymentMethod, pixActive]);

  const securityQuickItem = useMemo(
    () => items.find((i) => i.category === "security" || i.category === "antifraud") || null,
    [items]
  );

  const currentModalItem = manualItem || queue[0] || null;

  const handleDismissCurrent = () => {
    if (manualItem) {
      setManualItem(null);
      return;
    }
    const current = queue[0];
    if (!current) return;
    const isPixMoment = paymentMethod === "PIX" || pixActive;
    const storageKey = `europcar_popup_seen_${current.id}_${current.updatedAt}_${isPixMoment && current.trigger !== "ON_OPEN" ? "pix" : "open"}`;
    try {
      sessionStorage.setItem(storageKey, "1");
    } catch {}
    setQueue((prev) => prev.slice(1));
  };

  return (
    <>
      {/* Botão flutuante discreto para reabrir conferência de dados oficiais a qualquer momento */}
      {securityQuickItem && !currentModalItem && (
        <div className="fixed bottom-4 right-4 z-40">
          <button
            type="button"
            onClick={() => setManualItem(securityQuickItem)}
            className="bg-[#0f172a] hover:bg-slate-800 text-white border border-[#008d36] shadow-lg rounded-full px-4 py-2.5 text-xs font-bold flex items-center gap-2 transition-colors"
          >
            <span className="w-2 h-2 rounded-full bg-[#4ade80]" />
            Conferir dados oficiais Europcar
          </button>
        </div>
      )}

      {currentModalItem && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <CheckoutPopupCard
            item={currentModalItem}
            stepText={!manualItem && queue.length > 1 ? `Aviso 1 de ${queue.length}` : undefined}
            onConfirm={handleDismissCurrent}
          />
        </div>
      )}
    </>
  );
}
