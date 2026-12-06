"use client";

import { useState, useEffect } from "react";
import {
  captureBrowserAttribution,
  readBrowserConsent,
  saveBrowserConsent,
} from "@/lib/tracking/browser";

export default function CookieBanner() {
  const [visible, setVisible] = useState(false);
  const [showPreferences, setShowPreferences] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(true);
  const [marketingEnabled, setMarketingEnabled] = useState(true);

  useEffect(() => {
    try {
      const current = readBrowserConsent();
      if (!current.decided) {
        setVisible(true);
      } else {
        setAnalyticsEnabled(current.analytics);
        setMarketingEnabled(current.marketing);
      }
    } catch {
      setVisible(true);
    }

    const onOpenSettings = () => {
      const current = readBrowserConsent();
      setAnalyticsEnabled(current.decided ? current.analytics : true);
      setMarketingEnabled(current.decided ? current.marketing : true);
      setShowPreferences(true);
      setVisible(true);
    };
    window.addEventListener("europcar:open-cookie-settings", onOpenSettings);
    return () => window.removeEventListener("europcar:open-cookie-settings", onOpenSettings);
  }, []);

  const accept = () => {
    const saved = saveBrowserConsent({ analytics: true, marketing: true, source: "banner" });
    captureBrowserAttribution(saved);
    setShowPreferences(false);
    setVisible(false);
  };

  const reject = () => {
    saveBrowserConsent({ analytics: false, marketing: false, source: "banner" });
    setShowPreferences(false);
    setVisible(false);
  };

  const saveCustom = () => {
    const saved = saveBrowserConsent({
      analytics: analyticsEnabled,
      marketing: marketingEnabled,
      source: "preferences",
    });
    captureBrowserAttribution(saved);
    setShowPreferences(false);
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label="Consentimento de cookies"
      className="fixed bottom-0 left-0 right-0 z-[9999] p-4 md:p-6 animate-in slide-in-from-bottom duration-500"
    >
      <div className="max-w-5xl mx-auto bg-[#111] border border-gray-700 rounded-2xl shadow-2xl p-5 md:p-6">
        <div className="flex flex-col md:flex-row md:items-center gap-4">
          {/* Icon */}
          <div className="shrink-0 w-10 h-10 bg-[#008d36]/20 rounded-xl flex items-center justify-center">
            <svg className="w-5 h-5 text-[#008d36]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"
                d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>

          {/* Text */}
          <div className="flex-1 min-w-0">
            <p className="text-white font-bold text-sm mb-1">🍪 Utilizamos cookies</p>
            <p className="text-gray-400 text-xs leading-relaxed">
              Usamos cookies essenciais para o funcionamento do site e, com seu consentimento, cookies analíticos e de publicidade para mensuração e melhoria da experiência.
              Veja nossa{" "}
              <a href="/termos/cookies" className="text-[#008d36] hover:underline font-medium">
                Política de Cookies
              </a>{" "}
              e{" "}
              <a href="/termos/privacidade" className="text-[#008d36] hover:underline font-medium">
                Política de Privacidade
              </a>.
            </p>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              id="cookie-customize-btn"
              onClick={() => setShowPreferences((prev) => !prev)}
              className="text-xs text-gray-300 hover:text-white border border-gray-700 rounded-xl py-2 px-3 transition-colors"
            >
              {showPreferences ? "Fechar opções" : "Personalizar"}
            </button>
            <button
              type="button"
              id="cookie-reject-btn"
              onClick={reject}
              className="text-xs text-gray-500 hover:text-gray-300 underline underline-offset-2 transition-colors py-2 px-3"
            >
              Apenas essenciais
            </button>
            <button
              type="button"
              id="cookie-accept-btn"
              onClick={accept}
              className="bg-[#008d36] hover:bg-[#007a2e] text-white font-bold text-xs px-5 py-2.5 rounded-xl transition-colors whitespace-nowrap"
            >
              Aceitar todos
            </button>
          </div>
        </div>

        {showPreferences && (
          <div className="mt-4 pt-4 border-t border-gray-800 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="bg-black/40 border border-gray-800 rounded-xl p-3">
              <div className="flex items-center justify-between mb-1">
                <span className="text-white font-bold">Essenciais</span>
                <span className="text-[#008d36] font-semibold">Sempre ativo</span>
              </div>
              <p className="text-gray-400 text-[11px]">Necessários para reserva, sessão, segurança e pagamento.</p>
            </div>
            <label className="bg-black/40 border border-gray-800 rounded-xl p-3 cursor-pointer flex flex-col justify-between">
              <div className="flex items-center justify-between mb-1">
                <span className="text-white font-bold">Analíticos (GA4)</span>
                <input
                  type="checkbox"
                  checked={analyticsEnabled}
                  onChange={(e) => setAnalyticsEnabled(e.target.checked)}
                  className="accent-[#008d36] w-4 h-4"
                />
              </div>
              <p className="text-gray-400 text-[11px]">Mede desempenho do funil de locação e qualidade do site.</p>
            </label>
            <label className="bg-black/40 border border-gray-800 rounded-xl p-3 cursor-pointer flex flex-col justify-between">
              <div className="flex items-center justify-between mb-1">
                <span className="text-white font-bold">Publicidade (Meta & Ads)</span>
                <input
                  type="checkbox"
                  checked={marketingEnabled}
                  onChange={(e) => setMarketingEnabled(e.target.checked)}
                  className="accent-[#008d36] w-4 h-4"
                />
              </div>
              <p className="text-gray-400 text-[11px]">Atribuição de campanhas e remarketing sem dados de pagamento.</p>
            </label>
            <div className="sm:col-span-3 flex justify-end">
              <button
                type="button"
                id="cookie-save-preferences-btn"
                onClick={saveCustom}
                className="bg-gray-800 hover:bg-gray-700 text-white font-bold text-xs px-4 py-2 rounded-xl transition-colors"
              >
                Salvar preferências
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
