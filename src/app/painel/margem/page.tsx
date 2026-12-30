"use client";

import { useState, useEffect, useCallback } from "react";
import {
  CORPORATE_COUNTRIES,
  CORPORATE_SCOPE,
  type CorporateCountryCode,
  type MarginAdminApiResponse,
  type MarginScope,
} from "@/lib/europcar/marginConfig";

interface ScopeDraft {
  percent: number;
  zeroMargin: number;
}

function getScopeLabel(scope: MarginScope): string {
  if (scope === "GLOBAL") return "Mundo";
  if (scope === CORPORATE_SCOPE) return "Corporativos";
  const meta = CORPORATE_COUNTRIES.find((c) => c.code === scope);
  return meta ? meta.name : scope;
}

function getScopeEmoji(scope: MarginScope): string {
  if (scope === "GLOBAL") return "🌍";
  if (scope === CORPORATE_SCOPE) return "🏢";
  const meta = CORPORATE_COUNTRIES.find((c) => c.code === scope);
  return meta ? meta.emoji : "🌐";
}

export default function MargemPage() {
  const [topTab, setTopTab] = useState<"MUNDO" | "CORPORATIVOS">("MUNDO");
  const [activeScope, setActiveScope] = useState<MarginScope>("GLOBAL");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");

  const [apiData, setApiData] = useState<MarginAdminApiResponse | null>(null);
  const [drafts, setDrafts] = useState<Partial<Record<MarginScope, ScopeDraft>>>({});

  const showToast = (msg: string, ms = 3500) => {
    setToast(msg);
    setTimeout(() => setToast(""), ms);
  };

  const applyServerState = useCallback((d: MarginAdminApiResponse) => {
    setApiData(d);
    const nextDrafts: Partial<Record<MarginScope, ScopeDraft>> = {
      GLOBAL: {
        percent: d.global.percent,
        zeroMargin: d.global.zeroExcessPercent,
      },
      CORPORATE: {
        percent: d.corporate.percent,
        zeroMargin: d.corporate.zeroExcessPercent,
      },
    };
    for (const c of CORPORATE_COUNTRIES) {
      const entry = d.countries[c.code];
      if (entry) {
        nextDrafts[c.code] = {
          percent: entry.percent,
          zeroMargin: entry.zeroExcessPercent,
        };
      }
    }
    setDrafts(nextDrafts);
  }, []);

  useEffect(() => {
    fetch("/api/admin/margin", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (typeof d?.percent !== "number" || !d?.global || !d?.corporate || !d?.countries) {
          showToast("⚠️ Não foi possível ler a margem salva. Recarregue antes de salvar.", 6000);
          return;
        }
        applyServerState(d);
      })
      .catch(() => showToast("⚠️ Não foi possível ler a margem salva. Recarregue antes de salvar.", 6000))
      .finally(() => setLoading(false));
  }, [applyServerState]);

  const savedForScope = (scope: MarginScope) => {
    if (!apiData) {
      return {
        percent: 0,
        zeroMargin: 0,
        custom: false,
        customPercent: false,
        customZeroExcess: false,
        percentInheritedFrom: "GLOBAL" as MarginScope,
        zeroInheritedFrom: "GLOBAL" as MarginScope,
        inheritedFrom: "GLOBAL" as MarginScope,
      };
    }
    if (scope === "GLOBAL") {
      return {
        percent: apiData.global.percent,
        zeroMargin: apiData.global.zeroExcessPercent,
        custom: true,
        customPercent: true,
        customZeroExcess: true,
        percentInheritedFrom: "GLOBAL" as MarginScope,
        zeroInheritedFrom: "GLOBAL" as MarginScope,
        inheritedFrom: "GLOBAL" as MarginScope,
      };
    }
    if (scope === CORPORATE_SCOPE) {
      return {
        percent: apiData.corporate.percent,
        zeroMargin: apiData.corporate.zeroExcessPercent,
        custom: apiData.corporate.custom,
        customPercent: apiData.corporate.customPercent,
        customZeroExcess: apiData.corporate.customZeroExcess,
        percentInheritedFrom: apiData.corporate.percentInheritedFrom,
        zeroInheritedFrom: apiData.corporate.zeroInheritedFrom,
        inheritedFrom: apiData.corporate.inheritedFrom,
      };
    }
    const entry = apiData.countries[scope as CorporateCountryCode];
    return {
      percent: entry?.percent ?? apiData.corporate.percent,
      zeroMargin: entry?.zeroExcessPercent ?? apiData.corporate.zeroExcessPercent,
      custom: Boolean(entry?.custom),
      customPercent: Boolean(entry?.customPercent),
      customZeroExcess: Boolean(entry?.customZeroExcess),
      percentInheritedFrom: entry?.percentInheritedFrom ?? "GLOBAL",
      zeroInheritedFrom: entry?.zeroInheritedFrom ?? "GLOBAL",
      inheritedFrom: entry?.inheritedFrom ?? "GLOBAL",
    };
  };

  const currentSaved = savedForScope(activeScope);
  const currentDraft: ScopeDraft = drafts[activeScope] ?? {
    percent: currentSaved.percent,
    zeroMargin: currentSaved.zeroMargin,
  };

  const updateCurrentDraft = (updater: (prev: ScopeDraft) => ScopeDraft) => {
    setDrafts((prev) => {
      const base = prev[activeScope] ?? {
        percent: currentSaved.percent,
        zeroMargin: currentSaved.zeroMargin,
      };
      return { ...prev, [activeScope]: updater(base) };
    });
  };

  const handleSelectTopTab = (tab: "MUNDO" | "CORPORATIVOS") => {
    setTopTab(tab);
    if (tab === "MUNDO") {
      setActiveScope("GLOBAL");
    } else if (activeScope === "GLOBAL") {
      setActiveScope(CORPORATE_SCOPE);
    }
  };

  const handleSave = async (scope: "all" | "eto" | "zero" = "all") => {
    setSaving(true);
    try {
      const payload: Record<string, any> = { country: activeScope };
      if (scope === "all" || scope === "eto") payload.percent = currentDraft.percent;
      if (scope === "all" || scope === "zero") payload.zeroExcessPercent = currentDraft.zeroMargin;

      const res = await fetch("/api/admin/margin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.success && data.global && data.corporate && data.countries) {
        applyServerState(data);
        showToast(`✅ Margem de ${getScopeLabel(activeScope)} salva com sucesso!`);
      } else {
        showToast("❌ Erro ao salvar: " + (data.error || "verifique sua autorização"), 5000);
      }
    } catch (e: any) {
      showToast("❌ Erro: " + e.message, 5000);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (activeScope === "GLOBAL") return;
    const parentLabel = activeScope === CORPORATE_SCOPE ? "Mundo" : "Corporativos";
    const confirmed = window.confirm(
      `Voltar "${getScopeLabel(activeScope)}" para herdar automaticamente o padrão de ${parentLabel}?`
    );
    if (!confirmed) return;

    setSaving(true);
    try {
      const res = await fetch("/api/admin/margin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country: activeScope, reset: true }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.global && data.corporate && data.countries) {
        applyServerState(data);
        showToast(`✅ ${getScopeLabel(activeScope)} voltou para o padrão ${parentLabel}!`);
      } else {
        showToast("❌ Erro ao restaurar padrão: " + (data.error || "verifique sua autorização"), 5000);
      }
    } catch (e: any) {
      showToast("❌ Erro: " + e.message, 5000);
    } finally {
      setSaving(false);
    }
  };

  const hasTopChanges = currentDraft.percent !== currentSaved.percent;
  const hasZeroChanges = currentDraft.zeroMargin !== currentSaved.zeroMargin;

  const sliderZeroMax = Math.max(100, Math.ceil((currentDraft.zeroMargin || 0) / 50) * 50);
  const zeroFillPct =
    sliderZeroMax > 0 ? Math.min(100, Math.max(0, (currentDraft.zeroMargin / sliderZeroMax) * 100)) : 0;

  const customCountryCount = apiData
    ? CORPORATE_COUNTRIES.filter((c) => apiData.countries[c.code]?.custom).length
    : 0;

  const activeCountryMeta =
    activeScope !== "GLOBAL" && activeScope !== CORPORATE_SCOPE
      ? CORPORATE_COUNTRIES.find((c) => c.code === activeScope)
      : null;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="w-10 h-10 border-4 border-green-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  const parentScopeLabel = activeScope === CORPORATE_SCOPE ? "Mundo" : "Corporativos";

  return (
    <div className="max-w-5xl mx-auto pb-12">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed top-20 right-6 z-50 px-6 py-3 rounded-xl shadow-2xl font-bold text-sm ${
            toast.startsWith("✅") ? "bg-green-600 text-white" : "bg-red-600 text-white"
          }`}
        >
          {toast}
        </div>
      )}

      {/* Header */}
      <div className="mb-6">
        <h1 className="text-3xl font-black text-white flex items-center gap-3">
          💹 Controlador de Margem ETO
        </h1>
        <p className="text-gray-400 mt-2">
          Hierarquia de markup: <strong>País Corporativo</strong> → <strong>Padrão Corporativos</strong> → <strong>Mundo</strong>.
          Defina o markup geral do mundo ou personalize o grupo Corporativos e cada um dos 9 países corporativos.
        </p>
      </div>

      {/* Main Tabs: Mundo vs Corporativos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
        <button
          type="button"
          onClick={() => handleSelectTopTab("MUNDO")}
          className={`flex items-center justify-between gap-4 p-4 rounded-2xl border transition-all cursor-pointer text-left ${
            topTab === "MUNDO"
              ? "bg-[#e67e00] border-[#e67e00] text-white shadow-lg shadow-[#e67e00]/25"
              : "bg-gray-900/90 border-gray-800 text-gray-300 hover:text-white hover:border-gray-700"
          }`}
        >
          <div className="flex items-center gap-3">
            <span className="text-2xl">🌍</span>
            <div>
              <div className="font-black text-base">Mundo</div>
              <div className={`text-xs ${topTab === "MUNDO" ? "text-white/85" : "text-gray-400"}`}>
                Demais países fora do grupo corporativo
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-xl font-black">{apiData?.global.percent ?? 0}%</div>
            <div className={`text-[10px] font-semibold ${topTab === "MUNDO" ? "text-white/80" : "text-gray-500"}`}>
              Zero: {apiData?.global.zeroExcessPercent ?? 0}%
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleSelectTopTab("CORPORATIVOS")}
          className={`flex items-center justify-between gap-4 p-4 rounded-2xl border transition-all cursor-pointer text-left ${
            topTab === "CORPORATIVOS"
              ? "bg-[#e67e00] border-[#e67e00] text-white shadow-lg shadow-[#e67e00]/25"
              : "bg-gray-900/90 border-gray-800 text-gray-300 hover:text-white hover:border-gray-700"
          }`}
        >
          <div className="flex items-center gap-3">
            <span className="text-2xl">🏢</span>
            <div>
              <div className="font-black text-base">Corporativos</div>
              <div className={`text-xs ${topTab === "CORPORATIVOS" ? "text-white/85" : "text-gray-400"}`}>
                9 países · {customCountryCount} personalizado(s)
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-xl font-black">{apiData?.corporate.percent ?? 0}%</div>
            <div className={`text-[10px] font-semibold ${topTab === "CORPORATIVOS" ? "text-white/80" : "text-gray-500"}`}>
              {apiData?.corporate.custom ? "Padrão próprio" : "Herdando Mundo"}
            </div>
          </div>
        </button>
      </div>

      {/* Inside Corporativos: Padrão + 9 países */}
      {topTab === "CORPORATIVOS" && (
        <div className="bg-gray-900/70 border border-gray-800 rounded-2xl p-4 mb-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
              Dentro de Corporativos
            </span>
            <button
              type="button"
              onClick={() => setActiveScope(CORPORATE_SCOPE)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center gap-2 ${
                activeScope === CORPORATE_SCOPE
                  ? "bg-white text-gray-950 border-white shadow"
                  : "bg-gray-800/90 text-gray-200 border-gray-700 hover:border-gray-500"
              }`}
            >
              <span>🏢 Padrão Corporativos (todos os 9)</span>
              <span className={activeScope === CORPORATE_SCOPE ? "text-[#cc6f00]" : "text-[#e67e00]"}>
                {apiData?.corporate.percent ?? 0}%
              </span>
              {apiData?.corporate.custom && (
                <span className="w-2 h-2 rounded-full bg-emerald-400" title="Padrão corporativo próprio ativo" />
              )}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
            {CORPORATE_COUNTRIES.map((country) => {
              const entry = apiData?.countries[country.code];
              const isSelected = activeScope === country.code;
              const isCustom = Boolean(entry?.custom);
              return (
                <button
                  key={country.code}
                  type="button"
                  onClick={() => setActiveScope(country.code)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    isSelected
                      ? "bg-[#e67e00]/20 border-[#e67e00] text-white shadow-md shadow-[#e67e00]/15"
                      : "bg-gray-950/60 border-gray-800 text-gray-300 hover:border-gray-600 hover:text-white"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-base">{country.emoji}</span>
                    {isCustom ? (
                      <span
                        className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-600/30"
                        title="Markup individual ativo"
                      >
                        Próprio
                      </span>
                    ) : (
                      <span className="text-[9px] font-medium text-gray-500">Padrão</span>
                    )}
                  </div>
                  <div className="font-bold text-xs mt-1.5 truncate">{country.name}</div>
                  <div className="flex items-baseline justify-between mt-1">
                    <span className="text-sm font-black text-[#e67e00]">{entry?.percent ?? 0}%</span>
                    <span className="text-[10px] text-gray-500">0E: {entry?.zeroExcessPercent ?? 0}%</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Scope Banner + Reset Button */}
      <div className="bg-gray-900/60 border border-gray-800 rounded-xl px-4 py-3 mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs text-gray-300">
          <span className="text-lg">{getScopeEmoji(activeScope)}</span>
          {activeScope === "GLOBAL" ? (
            <span>
              <strong>Escopo Mundo:</strong> aplica-se a todos os países <strong>fora</strong> dos 9 corporativos (ex.: Estados Unidos, Suíça, África do Sul, etc.) e serve de fallback caso Corporativos não tenha valor próprio.
            </span>
          ) : activeScope === CORPORATE_SCOPE ? (
            <span>
              <strong>Escopo Padrão Corporativos:</strong> aplica-se aos 9 países corporativos (Portugal, Itália, Espanha, França, Inglaterra, Irlanda, Bélgica, Austrália e Alemanha) que <strong>não</strong> tiverem markup individual.
            </span>
          ) : (
            <span>
              <strong>Escopo {activeCountryMeta?.name} ({activeCountryMeta?.code}):</strong> aplica-se exclusivamente a estações de <strong>{activeCountryMeta?.name}</strong> (ex.: {activeCountryMeta?.examples}).
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {activeScope !== "GLOBAL" && (
            <span className="text-[11px] font-semibold text-gray-400">
              {currentSaved.custom
                ? "✓ Markup individual ativo"
                : `Herdando de ${getScopeLabel(currentSaved.inheritedFrom)}`}
            </span>
          )}
          {activeScope !== "GLOBAL" && currentSaved.custom && (
            <button
              type="button"
              onClick={handleReset}
              disabled={saving}
              className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-gray-800 hover:bg-red-950 text-gray-200 hover:text-red-300 border border-gray-700 hover:border-red-800/70 transition-colors cursor-pointer disabled:opacity-50"
            >
              ↩️ Voltar para padrão {parentScopeLabel}
            </button>
          )}
        </div>
      </div>

      {/* Card 1: Tarifa ETO (Carro) */}
      <div className="bg-gray-900 border border-gray-800 rounded-2xl p-7 mb-6 shadow-xl">
        <label className="block text-base font-bold text-white mb-4">
          Margem de lucro (%) — Tarifa ETO (Carro) · {getScopeEmoji(activeScope)} {getScopeLabel(activeScope)}
        </label>

        {/* Slider */}
        <div className="mb-6">
          <input
            type="range"
            min="0"
            max="50"
            step="0.5"
            value={Math.min(50, currentDraft.percent)}
            onChange={(e) => {
              const val = parseFloat(e.target.value) || 0;
              updateCurrentDraft((prev) => ({ ...prev, percent: val }));
            }}
            className="w-full h-3 rounded-full appearance-none cursor-pointer"
            style={{
              background: `linear-gradient(to right, #e67e00 0%, #e67e00 ${Math.min(100, currentDraft.percent * 2)}%, #374151 ${Math.min(100, currentDraft.percent * 2)}%, #374151 100%)`,
            }}
          />
          <div className="flex justify-between text-[11px] text-gray-500 font-bold mt-1.5">
            <span>0%</span>
            <span>10%</span>
            <span>20%</span>
            <span>30%</span>
            <span>40%</span>
            <span>50%</span>
          </div>
        </div>

        {/* Numeric input & Save */}
        <div className="flex items-center gap-4">
          <div className="relative">
            <input
              type="number"
              min="0"
              step="0.5"
              value={currentDraft.percent}
              onChange={(e) => {
                const val = Math.max(0, parseFloat(e.target.value) || 0);
                updateCurrentDraft((prev) => ({ ...prev, percent: val }));
              }}
              className="w-36 bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-2xl font-black text-white text-center outline-none focus:border-[#e67e00] transition-colors"
            />
            <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-500 font-bold">%</span>
          </div>
          <button
            onClick={() => handleSave("eto")}
            disabled={saving || !hasTopChanges}
            className={`px-8 py-3 rounded-xl font-bold text-sm transition-all ${
              hasTopChanges
                ? "bg-[#e67e00] hover:bg-[#cc6f00] text-white shadow-lg shadow-[#e67e00]/25 cursor-pointer"
                : "bg-gray-800 text-gray-600 cursor-not-allowed"
            }`}
          >
            {saving ? "Salvando..." : hasTopChanges ? "Salvar" : "Salvo ✓"}
          </button>
        </div>

        {/* Saved info */}
        <p className="text-xs text-gray-500 mt-4">
          Margem atual salva: <span className="text-[#e67e00] font-bold">{currentSaved.percent}%</span>
          {activeScope !== "GLOBAL" && !currentSaved.customPercent && (
            <span className="text-gray-400 ml-2">
              (Herdado de {getScopeLabel(currentSaved.percentInheritedFrom)})
            </span>
          )}
        </p>
      </div>

      {/* Card 2: Proteção Premium (Franquia Zero — CID 56935495) */}
      <div className="bg-gray-900 border border-gray-800 rounded-2xl p-7 mb-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-3">
            <span className="bg-blue-500/20 text-blue-400 text-xs font-bold px-2.5 py-1 rounded-md">CID 56935495</span>
            <h2 className="text-base font-black text-white">
              Markup da Proteção Premium (Franquia Zero) · {getScopeEmoji(activeScope)} {getScopeLabel(activeScope)}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => {
              if (currentDraft.zeroMargin === 0) {
                const fallback = currentSaved.zeroMargin > 0 ? currentSaved.zeroMargin : 25;
                updateCurrentDraft((prev) => ({ ...prev, zeroMargin: fallback }));
              } else {
                updateCurrentDraft((prev) => ({ ...prev, zeroMargin: 0 }));
              }
            }}
            className={`flex items-center gap-2.5 px-4 py-2 rounded-xl text-xs font-bold transition-all border cursor-pointer ${
              currentDraft.zeroMargin === 0
                ? "bg-emerald-500/20 border-emerald-500 text-emerald-300 shadow-md shadow-emerald-950"
                : "bg-gray-800 border-gray-700 text-gray-300 hover:text-white hover:border-gray-500"
            }`}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full transition-colors ${
                currentDraft.zeroMargin === 0 ? "bg-emerald-400 shadow-sm shadow-emerald-400" : "bg-gray-500"
              }`}
            />
            {currentDraft.zeroMargin === 0 ? "✓ Valor NET Ativo (0% de margem)" : "Deixar valor NET (custo XRS)"}
          </button>
        </div>

        <p className="text-xs text-gray-400 mb-4">
          O valor da franquia premium é obtido em tempo real da Europcar XRS. Você pode definir <strong>livremente a porcentagem de markup que desejar</strong> (ex.: 15%, 50%, 100%, 200%) ou ativar <strong>Deixar valor NET</strong> para repassar a franquia zero a preço de custo XRS.
        </p>

        {/* Atalhos rápidos de markup */}
        <div className="flex flex-wrap items-center gap-2 mb-6">
          <span className="text-[11px] text-gray-500 font-bold uppercase mr-1">Atalhos rápidos:</span>
          {[
            { label: "0% (NET)", val: 0 },
            { label: "15%", val: 15 },
            { label: "25%", val: 25 },
            { label: "50%", val: 50 },
            { label: "75%", val: 75 },
            { label: "100%", val: 100 },
            { label: "150%", val: 150 },
            { label: "200%", val: 200 },
          ].map((preset) => (
            <button
              key={preset.val}
              type="button"
              onClick={() => updateCurrentDraft((prev) => ({ ...prev, zeroMargin: preset.val }))}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border cursor-pointer ${
                currentDraft.zeroMargin === preset.val
                  ? "bg-[#e67e00] text-white border-[#e67e00] shadow-sm"
                  : "bg-gray-800/80 text-gray-400 border-gray-700 hover:text-white hover:border-gray-600"
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <label className="block text-sm font-bold text-gray-300 mb-4">
          Margem sobre a Proteção Premium (%)
        </label>

        <div className="mb-6">
          <input
            type="range"
            min="0"
            max={sliderZeroMax}
            step="0.5"
            value={currentDraft.zeroMargin}
            onChange={(e) => {
              const val = parseFloat(e.target.value) || 0;
              updateCurrentDraft((prev) => ({ ...prev, zeroMargin: val }));
            }}
            className="w-full h-3 rounded-full appearance-none cursor-pointer"
            style={{
              background: `linear-gradient(to right, #e67e00 0%, #e67e00 ${zeroFillPct}%, #374151 ${zeroFillPct}%, #374151 100%)`,
            }}
          />
          <div className="flex justify-between text-[11px] text-gray-500 font-bold mt-1.5">
            <span>0% (NET)</span>
            <span>{Math.round(sliderZeroMax * 0.25)}%</span>
            <span>{Math.round(sliderZeroMax * 0.5)}%</span>
            <span>{Math.round(sliderZeroMax * 0.75)}%</span>
            <span>{sliderZeroMax}%</span>
          </div>
        </div>

        {/* Numeric input & Save */}
        <div className="flex items-center gap-4">
          <div className="relative">
            <input
              type="number"
              min="0"
              step="0.5"
              value={currentDraft.zeroMargin}
              onChange={(e) => {
                const val = Math.max(0, parseFloat(e.target.value) || 0);
                updateCurrentDraft((prev) => ({ ...prev, zeroMargin: val }));
              }}
              placeholder="0"
              className="w-36 bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-2xl font-black text-white text-center outline-none focus:border-[#e67e00] transition-colors"
            />
            <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-500 font-bold">%</span>
          </div>
          <button
            onClick={() => handleSave("zero")}
            disabled={saving || !hasZeroChanges}
            className={`px-8 py-3 rounded-xl font-bold text-sm transition-all ${
              hasZeroChanges
                ? "bg-[#e67e00] hover:bg-[#cc6f00] text-white shadow-lg shadow-[#e67e00]/25 cursor-pointer"
                : "bg-gray-800 text-gray-600 cursor-not-allowed"
            }`}
          >
            {saving ? "Salvando..." : hasZeroChanges ? "Salvar" : "Salvo ✓"}
          </button>
        </div>

        {/* Saved info */}
        <p className="text-xs text-gray-500 mt-4">
          Margem atual salva: <span className="text-[#e67e00] font-bold">{currentSaved.zeroMargin}%</span>
          {currentSaved.zeroMargin === 0 && (
            <span className="text-emerald-400 font-semibold ml-2">(Tarifa NET — Preço de custo XRS)</span>
          )}
          {activeScope !== "GLOBAL" && !currentSaved.customZeroExcess && (
            <span className="text-gray-400 ml-2">
              (Herdado de {getScopeLabel(currentSaved.zeroInheritedFrom)})
            </span>
          )}
        </p>
      </div>

      {/* Info cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
          <div className="text-2xl mb-2">🏷️</div>
          <h3 className="font-bold text-white text-sm mb-1">Tarifa POA</h3>
          <p className="text-xs text-gray-400">Tarifa pública. Mesmo preço que o site oficial. Aceita PIX, Cartão e Balcão.</p>
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
          <div className="text-2xl mb-2">📊</div>
          <h3 className="font-bold text-white text-sm mb-1">Tarifa ETO</h3>
          <p className="text-xs text-gray-400">Tarifa corporativa com desconto. Margem aplicada seguindo a regra País → Corporativos → Mundo.</p>
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
          <div className="text-2xl mb-2">🛡️</div>
          <h3 className="font-bold text-white text-sm mb-1">Proteção Premium</h3>
          <p className="text-xs text-gray-400">Isenção total de franquia. Pode ser repassada a preço de custo (NET) ou com qualquer % de markup desejado.</p>
        </div>
      </div>
    </div>
  );
}
