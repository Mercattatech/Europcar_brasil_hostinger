"use client";

import { useState, useEffect, useCallback } from "react";
import {
  CHECKOUT_POPUP_TEMPLATES,
  getPopupScheduleStatus,
  type CheckoutPopupCategory,
  type CheckoutPopupDetailRow,
  type CheckoutPopupItem,
  type CheckoutPopupTrigger,
} from "@/lib/checkoutPopups";
import { CheckoutPopupCard } from "@/components/checkout/CheckoutSecurityPopup";

function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function localInputToIso(localVal: string): string | null {
  if (!localVal || !localVal.trim()) return null;
  const d = new Date(localVal);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

function fmtScheduleDate(iso: string | null): string {
  if (!iso) return "Imediato / Sem limite";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const CATEGORY_LABELS: Record<CheckoutPopupCategory, { name: string; chip: string }> = {
  security: { name: "Segurança PIX", chip: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
  reward: { name: "Você Ganhou", chip: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
  antifraud: { name: "Antifraude", chip: "bg-orange-500/15 text-orange-300 border-orange-500/30" },
  operational: { name: "Checklist Retirada", chip: "bg-sky-500/15 text-sky-300 border-sky-500/30" },
};

const TRIGGER_LABELS: Record<CheckoutPopupTrigger, string> = {
  ON_OPEN: "Ao abrir a tela de pagamento",
  ON_PIX: "Ao selecionar / gerar PIX",
  BOTH: "Ao abrir pagamento + no PIX",
};

interface DraftPopupState {
  id?: string;
  templateKey?: string;
  category: CheckoutPopupCategory;
  trigger: CheckoutPopupTrigger;
  active: boolean;
  badgeText: string;
  title: string;
  message: string;
  details: CheckoutPopupDetailRow[];
  footnote: string;
  requireAcknowledge: boolean;
  acknowledgeLabel: string;
  buttonText: string;
  startLocal: string;
  endLocal: string;
}

const EMPTY_DRAFT: DraftPopupState = {
  category: "security",
  trigger: "ON_OPEN",
  active: true,
  badgeText: "Aviso de Segurança",
  title: "",
  message: "",
  details: [{ label: "", value: "" }],
  footnote: "",
  requireAcknowledge: false,
  acknowledgeLabel: "Li e conferi as informações acima.",
  buttonText: "Entendi e continuar",
  startLocal: "",
  endLocal: "",
};

export default function PainelConteudoSite() {
  // ─── Popups do Checkout ──────────────────────────────
  const [popups, setPopups] = useState<CheckoutPopupItem[]>([]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState<DraftPopupState>(EMPTY_DRAFT);
  const [popupSaving, setPopupSaving] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [previewModalItem, setPreviewModalItem] = useState<CheckoutPopupItem | null>(null);

  // ─── Banner Internacional ────────────────────────────
  const [bannerEnabled, setBannerEnabled] = useState(true);
  const [bannerTitle, setBannerTitle] = useState("💳 PAGUE COM CARTÃO DE CRÉDITO E APROVEITE!");
  const [bannerLine1, setBannerLine1] = useState("✅ Até 6x sem juros");
  const [bannerLine2, setBannerLine2] = useState("✅ Isento de IOF");
  const [bannerLine3, setBannerLine3] = useState("✅ Até 6% de desconto");
  const [bannerBgColor, setBannerBgColor] = useState("#008d36");

  // ─── Política de Privacidade ─────────────────────────
  const [privacyPdfUrl, setPrivacyPdfUrl] = useState("");
  const [privacyUploading, setPrivacyUploading] = useState(false);

  // ─── UI ──────────────────────────────────────────────
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  const flashMsg = (text: string) => {
    setMsg(text);
    setTimeout(() => setMsg(""), 5000);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [popupsRes, bannerRes, privacyRes] = await Promise.all([
        fetch("/api/admin/checkout-popups").then((r) => r.json()).catch(() => ({ items: [] })),
        fetch("/api/admin/config?key=BANNER_INTERNACIONAL").then((r) => r.json()).catch(() => ({})),
        fetch("/api/admin/config?key=PRIVACY_POLICY_URL").then((r) => r.json()).catch(() => ({})),
      ]);

      if (Array.isArray(popupsRes?.items)) {
        setPopups(popupsRes.items);
      }

      if (bannerRes.value) {
        try {
          const data = JSON.parse(bannerRes.value);
          setBannerEnabled(data.enabled !== false);
          if (data.title) setBannerTitle(data.title);
          if (data.line1) setBannerLine1(data.line1);
          if (data.line2) setBannerLine2(data.line2);
          if (data.line3) setBannerLine3(data.line3);
          if (data.bgColor) setBannerBgColor(data.bgColor);
        } catch {}
      }

      if (privacyRes.value) setPrivacyPdfUrl(privacyRes.value);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // ─── Ações de Popups do Checkout ─────────────────────

  const openNewFromScratch = () => {
    setDraft({
      ...EMPTY_DRAFT,
      details: [{ label: "Informação", value: "" }],
    });
    setEditorOpen(true);
  };

  const openFromTemplate = (tpl: (typeof CHECKOUT_POPUP_TEMPLATES)[number]) => {
    setDraft({
      id: undefined,
      templateKey: tpl.templateKey,
      category: tpl.category,
      trigger: tpl.trigger,
      active: true,
      badgeText: tpl.badgeText,
      title: tpl.title,
      message: tpl.message,
      details: tpl.details.map((d) => ({ ...d })),
      footnote: tpl.footnote || "",
      requireAcknowledge: tpl.requireAcknowledge,
      acknowledgeLabel: tpl.acknowledgeLabel || "Li e conferi as informações acima.",
      buttonText: tpl.buttonText,
      startLocal: "",
      endLocal: "",
    });
    setEditorOpen(true);
  };

  const openEditPopup = (item: CheckoutPopupItem) => {
    setDraft({
      id: item.id,
      templateKey: item.templateKey,
      category: item.category,
      trigger: item.trigger,
      active: item.active,
      badgeText: item.badgeText,
      title: item.title,
      message: item.message,
      details: item.details.length > 0 ? item.details.map((d) => ({ ...d })) : [],
      footnote: item.footnote || "",
      requireAcknowledge: item.requireAcknowledge,
      acknowledgeLabel: item.acknowledgeLabel || "Li e conferi as informações acima.",
      buttonText: item.buttonText,
      startLocal: isoToLocalInput(item.startAt),
      endLocal: isoToLocalInput(item.endAt),
    });
    setEditorOpen(true);
  };

  const handleSavePopup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim()) {
      flashMsg("❌ Informe um título para o popup.");
      return;
    }

    const startAt = localInputToIso(draft.startLocal);
    const endAt = localInputToIso(draft.endLocal);
    if (startAt && endAt && new Date(startAt) >= new Date(endAt)) {
      flashMsg("❌ A data/hora de término precisa ser posterior à data/hora de início.");
      return;
    }

    setPopupSaving(true);
    try {
      const method = draft.id ? "PUT" : "POST";
      const res = await fetch("/api/admin/checkout-popups", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: draft.id,
          templateKey: draft.templateKey,
          category: draft.category,
          trigger: draft.trigger,
          active: draft.active,
          badgeText: draft.badgeText,
          title: draft.title,
          message: draft.message,
          details: draft.details.filter((r) => r.label.trim() || r.value.trim()),
          footnote: draft.footnote,
          requireAcknowledge: draft.requireAcknowledge,
          acknowledgeLabel: draft.acknowledgeLabel,
          buttonText: draft.buttonText,
          startAt,
          endAt,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        flashMsg(`❌ ${data.error || "Não foi possível salvar o popup."}`);
        return;
      }
      if (Array.isArray(data.items)) setPopups(data.items);
      setEditorOpen(false);
      flashMsg(draft.id ? "✅ Popup atualizado com sucesso!" : "✅ Novo popup criado com sucesso!");
    } catch {
      flashMsg("❌ Erro de conexão ao salvar popup.");
    } finally {
      setPopupSaving(false);
    }
  };

  const handleTogglePopupActive = async (item: CheckoutPopupItem) => {
    try {
      const res = await fetch("/api/admin/checkout-popups", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...item, active: !item.active }),
      });
      const data = await res.json();
      if (!res.ok) {
        flashMsg(`❌ ${data.error || "Falha ao alterar status."}`);
        return;
      }
      if (Array.isArray(data.items)) setPopups(data.items);
      flashMsg(!item.active ? "✅ Popup ativado na tela de pagamento!" : "⏸️ Popup pausado.");
    } catch {
      flashMsg("❌ Erro de rede ao atualizar status.");
    }
  };

  const handleDeletePopup = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/checkout-popups?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        flashMsg(`❌ ${data.error || "Falha ao excluir popup."}`);
        return;
      }
      if (Array.isArray(data.items)) setPopups(data.items);
      setDeleteConfirmId(null);
      flashMsg("🗑️ Popup excluído com sucesso.");
    } catch {
      flashMsg("❌ Erro ao excluir popup.");
    }
  };

  // ─── Salvar Banner & Política ────────────────────────

  const saveAll = async () => {
    setSaving(true);
    setMsg("");
    try {
      const bannerData = JSON.stringify({
        enabled: bannerEnabled,
        title: bannerTitle,
        line1: bannerLine1,
        line2: bannerLine2,
        line3: bannerLine3,
        bgColor: bannerBgColor,
      });

      const [r1, r2] = await Promise.all([
        fetch("/api/admin/config", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: "BANNER_INTERNACIONAL", value: bannerData }),
        }),
        fetch("/api/admin/config", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: "PRIVACY_POLICY_URL", value: privacyPdfUrl }),
        }),
      ]);

      if (!r1.ok || !r2.ok) {
        const err = await (!r1.ok ? r1 : r2).json().catch(() => ({}));
        flashMsg(`❌ ${err.error || "Operação não concluída."}`);
      } else {
        flashMsg("✅ Banner e Política salvos com sucesso!");
      }
    } catch {
      flashMsg("❌ Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== "application/pdf") {
      flashMsg("❌ Apenas arquivos PDF são aceitos.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      flashMsg("❌ Arquivo muito grande (máximo 10MB).");
      return;
    }

    setPrivacyUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/admin/upload-pdf", { method: "POST", body: formData });
      const data = await res.json();
      if (data.url) {
        setPrivacyPdfUrl(data.url);
        flashMsg("✅ PDF enviado com sucesso! Clique em Salvar Banner & Política para gravar.");
      } else {
        flashMsg(`❌ ${data.error || "Erro ao enviar PDF."}`);
      }
    } catch {
      flashMsg("❌ Erro de rede ao enviar PDF.");
    } finally {
      setPrivacyUploading(false);
    }
  };

  const previewPopupObject: CheckoutPopupItem = {
    id: draft.id || "preview",
    category: draft.category,
    trigger: draft.trigger,
    active: draft.active,
    badgeText: draft.badgeText,
    title: draft.title || "Título do comunicado aparecerá aqui",
    message: draft.message,
    details: draft.details.filter((r) => r.label.trim() || r.value.trim()),
    footnote: draft.footnote || undefined,
    requireAcknowledge: draft.requireAcknowledge,
    acknowledgeLabel: draft.acknowledgeLabel,
    buttonText: draft.buttonText || "Entendi e continuar",
    startAt: localInputToIso(draft.startLocal),
    endAt: localInputToIso(draft.endLocal),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  return (
    <div className="space-y-8 pb-20">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">Conteúdo do Site & Alertas do Checkout</h1>
          <p className="text-gray-400 text-sm mt-1">
            Programe alertas de segurança na tela de pagamento, banners internacionais e documentos legais.
          </p>
        </div>
        <button
          onClick={saveAll}
          disabled={saving}
          className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold px-5 py-2.5 rounded-xl transition-colors text-sm shrink-0"
        >
          {saving ? "Salvando..." : "Salvar Banner & Política"}
        </button>
      </div>

      {msg && (
        <div
          className={`p-4 rounded-xl font-bold text-sm border ${
            msg.includes("✅")
              ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
              : msg.includes("⏸️") || msg.includes("🗑️")
              ? "bg-amber-500/15 border-amber-500/30 text-amber-300"
              : "bg-red-500/15 border-red-500/30 text-red-300"
          }`}
        >
          {msg}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-20">
          <div className="w-10 h-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <div className="space-y-8">
          {/* ═══════════════════════════════════════════════════════════════════════
              CENTRAL DE POPUPS & ALERTAS DE SEGURANÇA DO CHECKOUT
          ═══════════════════════════════════════════════════════════════════════ */}
          <section className="bg-gray-900 border border-gray-800 rounded-2xl p-6 space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-gray-800">
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                  <h2 className="text-lg font-black text-white">
                    Avisos de Popup na Tela de Pagamento (`/checkout`)
                  </h2>
                </div>
                <p className="text-xs text-gray-400 mt-1 max-w-2xl leading-relaxed">
                  Publique comunicados de segurança PIX, promoções ou orientações de retirada com agendamento automático de início e término. Todas as alterações exigem confirmação 2FA por e-mail.
                </p>
              </div>
              <button
                type="button"
                onClick={openNewFromScratch}
                className="bg-[#008d36] hover:bg-[#00752c] text-white font-bold px-4 py-2.5 rounded-xl text-sm transition-colors shrink-0"
              >
                + Criar novo popup
              </button>
            </div>

            {/* Galeria dos 4 Templates Prontos */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-gray-200">
                  Modelos prontos para usar (clique para personalizar e agendar)
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                {CHECKOUT_POPUP_TEMPLATES.map((tpl) => {
                  const catInfo = CATEGORY_LABELS[tpl.category];
                  return (
                    <div
                      key={tpl.templateKey}
                      className="bg-gray-950/70 border border-gray-800 hover:border-gray-700 rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors"
                    >
                      <div>
                        <span className={`inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-md border mb-2 ${catInfo.chip}`}>
                          {catInfo.name}
                        </span>
                        <h4 className="text-sm font-bold text-white leading-snug mb-1">
                          {tpl.title}
                        </h4>
                        <p className="text-xs text-gray-400 line-clamp-2 leading-relaxed">
                          {tpl.message}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openFromTemplate(tpl)}
                        className="w-full bg-gray-800 hover:bg-gray-700 text-white text-xs font-bold py-2 px-3 rounded-lg transition-colors"
                      >
                        Usar este modelo
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Editor Inline Lado a Lado com Preview Real */}
            {editorOpen && (
              <div className="bg-gray-950 border-2 border-emerald-600/50 rounded-2xl p-5 sm:p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-gray-800 pb-4">
                  <div>
                    <h3 className="text-base font-black text-white">
                      {draft.id ? "Editar Popup do Checkout" : "Novo Popup do Checkout"}
                    </h3>
                    <p className="text-xs text-gray-400">
                      Configure o texto, o período de exibição e confira a prévia real ao lado.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditorOpen(false)}
                    className="text-gray-400 hover:text-white text-xs font-bold px-3 py-1.5 rounded-lg bg-gray-800"
                  >
                    Fechar editor
                  </button>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                  {/* Formulário (7 colunas) */}
                  <form onSubmit={handleSavePopup} className="xl:col-span-7 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-gray-300 mb-1">
                          Estilo visual / Categoria
                        </label>
                        <select
                          value={draft.category}
                          onChange={(e) => setDraft({ ...draft, category: e.target.value as CheckoutPopupCategory })}
                          className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2.5 text-sm text-white focus:border-emerald-500 outline-none"
                        >
                          <option value="security">Segurança PIX (Cabeçalho escuro + verde Europcar)</option>
                          <option value="reward">Você Ganhou (Verde + destaque dourado)</option>
                          <option value="antifraud">Alerta Antifraude (Âmbar de atenção)</option>
                          <option value="operational">Checklist de Retirada (Informativo)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-gray-300 mb-1">
                          Quando exibir no pagamento
                        </label>
                        <select
                          value={draft.trigger}
                          onChange={(e) => setDraft({ ...draft, trigger: e.target.value as CheckoutPopupTrigger })}
                          className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2.5 text-sm text-white focus:border-emerald-500 outline-none"
                        >
                          <option value="ON_OPEN">Ao entrar na tela de pagamento</option>
                          <option value="ON_PIX">Apenas ao selecionar ou gerar PIX</option>
                          <option value="BOTH">Ao abrir a tela e ao gerar PIX</option>
                        </select>
                      </div>
                    </div>

                    {/* Programação de Início e Fim */}
                    <div className="bg-gray-900/90 border border-gray-800 rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-emerald-400">
                          Programação de data e horário (opcional)
                        </span>
                        {(draft.startLocal || draft.endLocal) && (
                          <button
                            type="button"
                            onClick={() => setDraft({ ...draft, startLocal: "", endLocal: "" })}
                            className="text-[11px] text-gray-400 hover:text-white underline"
                          >
                            Limpar datas (exibir continuamente)
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-gray-400 mb-1">
                            Data e hora de início
                          </label>
                          <input
                            type="datetime-local"
                            value={draft.startLocal}
                            onChange={(e) => setDraft({ ...draft, startLocal: e.target.value })}
                            className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-gray-400 mb-1">
                            Data e hora de fim
                          </label>
                          <input
                            type="datetime-local"
                            value={draft.endLocal}
                            onChange={(e) => setDraft({ ...draft, endLocal: e.target.value })}
                            className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                          />
                        </div>
                      </div>
                      <p className="text-[11px] text-gray-500">
                        Deixe em branco para publicar imediatamente ou sem data de encerramento enquanto estiver ativo.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-gray-300 mb-1">
                          Selo superior
                        </label>
                        <input
                          type="text"
                          value={draft.badgeText}
                          onChange={(e) => setDraft({ ...draft, badgeText: e.target.value })}
                          placeholder="Ex: Verificação Oficial PIX"
                          className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-gray-300 mb-1">
                          Título principal *
                        </label>
                        <input
                          type="text"
                          required
                          value={draft.title}
                          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                          placeholder="Ex: Confira os dados da Europcar antes de pagar seu PIX"
                          className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-300 mb-1">
                        Mensagem explicativa
                      </label>
                      <textarea
                        rows={3}
                        value={draft.message}
                        onChange={(e) => setDraft({ ...draft, message: e.target.value })}
                        placeholder="Texto principal que orienta o cliente..."
                        className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                      />
                    </div>

                    {/* Linhas de Conferência / Destaques */}
                    <div className="bg-gray-900/90 border border-gray-800 rounded-xl p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-gray-200">
                          Quadro de conferência / itens em destaque
                        </label>
                        {draft.details.length < 8 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                details: [...draft.details, { label: "", value: "" }],
                              })
                            }
                            className="text-xs font-bold text-emerald-400 hover:text-emerald-300"
                          >
                            + Adicionar linha
                          </button>
                        )}
                      </div>

                      {draft.details.map((row, idx) => (
                        <div key={idx} className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={row.label}
                            onChange={(e) => {
                              const next = [...draft.details];
                              next[idx] = { ...next[idx], label: e.target.value };
                              setDraft({ ...draft, details: next });
                            }}
                            placeholder="Rótulo (ex: CNPJ oficial)"
                            className="sm:w-5/12 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-xs text-white focus:border-emerald-500 outline-none"
                          />
                          <input
                            type="text"
                            value={row.value}
                            onChange={(e) => {
                              const next = [...draft.details];
                              next[idx] = { ...next[idx], value: e.target.value };
                              setDraft({ ...draft, details: next });
                            }}
                            placeholder="Valor (ex: 00.938.766/0001-11)"
                            className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-xs text-white focus:border-emerald-500 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                details: draft.details.filter((_, i) => i !== idx),
                              })
                            }
                            className="px-2.5 py-2 rounded-lg bg-red-950/50 hover:bg-red-900/60 text-red-300 text-xs font-bold shrink-0"
                            title="Remover linha"
                          >
                            Remover
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-gray-300 mb-1">
                          Observação de rodapé (opcional)
                        </label>
                        <input
                          type="text"
                          value={draft.footnote}
                          onChange={(e) => setDraft({ ...draft, footnote: e.target.value })}
                          placeholder="Aviso adicional em destaque..."
                          className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-gray-300 mb-1">
                          Texto do botão de confirmação
                        </label>
                        <input
                          type="text"
                          value={draft.buttonText}
                          onChange={(e) => setDraft({ ...draft, buttonText: e.target.value })}
                          placeholder="Entendi e continuar"
                          className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gray-900 border border-gray-800 rounded-xl p-3.5">
                      <label className="flex items-center gap-2.5 text-xs font-semibold text-gray-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.requireAcknowledge}
                          onChange={(e) => setDraft({ ...draft, requireAcknowledge: e.target.checked })}
                          className="w-4 h-4 accent-emerald-500 rounded"
                        />
                        Exigir que o cliente marque caixa de ciência antes de fechar
                      </label>

                      <label className="flex items-center gap-2.5 text-xs font-bold text-emerald-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.active}
                          onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
                          className="w-4 h-4 accent-emerald-500 rounded"
                        />
                        Deixar popup habilitado ao salvar
                      </label>
                    </div>

                    {draft.requireAcknowledge && (
                      <div>
                        <label className="block text-xs font-semibold text-gray-300 mb-1">
                          Frase da caixa de ciência
                        </label>
                        <input
                          type="text"
                          value={draft.acknowledgeLabel}
                          onChange={(e) => setDraft({ ...draft, acknowledgeLabel: e.target.value })}
                          className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                        />
                      </div>
                    )}

                    <div className="flex justify-end gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => setEditorOpen(false)}
                        className="px-4 py-2.5 rounded-xl bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm font-bold"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={popupSaving}
                        className="px-6 py-2.5 rounded-xl bg-[#008d36] hover:bg-[#00752c] text-white text-sm font-bold disabled:opacity-50"
                      >
                        {popupSaving ? "Salvando..." : draft.id ? "Salvar alterações do popup" : "Publicar / salvar popup"}
                      </button>
                    </div>
                  </form>

                  {/* Prévia Real do Checkout (5 colunas) */}
                  <div className="xl:col-span-5 space-y-2">
                    <p className="text-xs font-bold text-gray-400">
                      Pré-visualização exata na tela de pagamento:
                    </p>
                    <div className="bg-gray-800/60 border border-gray-700 rounded-2xl p-4 flex justify-center">
                      <CheckoutPopupCard
                        item={previewPopupObject}
                        onConfirm={() => {}}
                        previewMode
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Lista de Popups Salvos */}
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-gray-200">
                Popups cadastrados ({popups.length})
              </h3>

              {popups.length === 0 ? (
                <div className="bg-gray-950 border border-gray-800 rounded-xl p-8 text-center text-sm text-gray-400">
                  Nenhum popup cadastrado no momento. Selecione um dos 4 modelos acima ou clique em &ldquo;Criar novo popup&rdquo;.
                </div>
              ) : (
                <div className="space-y-3">
                  {popups.map((item) => {
                    const status = getPopupScheduleStatus(item);
                    const cat = CATEGORY_LABELS[item.category] || CATEGORY_LABELS.security;
                    const statusBadge =
                      status === "LIVE"
                        ? { text: "No ar agora", cls: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40" }
                        : status === "SCHEDULED"
                        ? { text: "Programado", cls: "bg-sky-500/20 text-sky-300 border-sky-500/40" }
                        : status === "EXPIRED"
                        ? { text: "Período encerrado", cls: "bg-gray-700/50 text-gray-400 border-gray-600" }
                        : { text: "Pausado", cls: "bg-amber-500/15 text-amber-300 border-amber-500/30" };

                    return (
                      <div
                        key={item.id}
                        className="bg-gray-950/80 border border-gray-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border ${statusBadge.cls}`}>
                              {statusBadge.text}
                            </span>
                            <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border ${cat.chip}`}>
                              {cat.name}
                            </span>
                            <span className="text-xs text-gray-400">
                              {TRIGGER_LABELS[item.trigger] || item.trigger}
                            </span>
                          </div>

                          <h4 className="text-sm font-bold text-white truncate">
                            {item.title}
                          </h4>

                          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-400">
                            <span>
                              <strong className="text-gray-300">Início:</strong> {fmtScheduleDate(item.startAt)}
                            </span>
                            <span>
                              <strong className="text-gray-300">Fim:</strong> {fmtScheduleDate(item.endAt)}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleTogglePopupActive(item)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                              item.active
                                ? "bg-amber-500/20 hover:bg-amber-500/30 text-amber-300"
                                : "bg-emerald-600 hover:bg-emerald-500 text-white"
                            }`}
                          >
                            {item.active ? "Pausar" : "Ativar no checkout"}
                          </button>

                          <button
                            type="button"
                            onClick={() => setPreviewModalItem(item)}
                            className="px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs font-bold transition-colors"
                          >
                            Ver popup
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditPopup(item)}
                            className="px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 text-xs font-bold transition-colors"
                          >
                            Editar / Agendar
                          </button>

                          {deleteConfirmId === item.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDeletePopup(item.id)}
                                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold"
                              >
                                Confirmar exclusão
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmId(null)}
                                className="px-2.5 py-1.5 rounded-lg bg-gray-800 text-gray-300 text-xs font-bold"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmId(item.id)}
                              className="px-3 py-1.5 rounded-lg bg-red-950/60 hover:bg-red-900/70 text-red-300 text-xs font-bold transition-colors"
                            >
                              Excluir
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* ═══ Banner Internacional ═══ */}
          <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-white">Banner Internacional</h2>
                <p className="text-xs text-gray-500 mt-1">
                  Exibido apenas em buscas internacionais (fora do Brasil) na página de veículos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBannerEnabled(!bannerEnabled)}
                className={`relative inline-flex h-7 w-14 items-center rounded-full transition-colors ${
                  bannerEnabled ? "bg-emerald-600" : "bg-gray-700"
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                    bannerEnabled ? "translate-x-8" : "translate-x-1"
                  }`}
                />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1">Título principal</label>
                <input
                  type="text"
                  value={bannerTitle}
                  onChange={(e) => setBannerTitle(e.target.value)}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-400 mb-1">Vantagem 1</label>
                  <input
                    type="text"
                    value={bannerLine1}
                    onChange={(e) => setBannerLine1(e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-400 mb-1">Vantagem 2</label>
                  <input
                    type="text"
                    value={bannerLine2}
                    onChange={(e) => setBannerLine2(e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-400 mb-1">Vantagem 3</label>
                  <input
                    type="text"
                    value={bannerLine3}
                    onChange={(e) => setBannerLine3(e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
              <div className="flex items-center gap-3">
                <label className="block text-xs font-medium text-gray-400">Cor de fundo</label>
                <input
                  type="color"
                  value={bannerBgColor}
                  onChange={(e) => setBannerBgColor(e.target.value)}
                  className="w-10 h-10 rounded-lg cursor-pointer border border-gray-700"
                />
                <span className="text-xs text-gray-500 font-mono">{bannerBgColor}</span>
              </div>

              <div className="mt-4">
                <p className="text-xs font-bold text-gray-500 mb-2">Pré-visualização do banner</p>
                <div
                  style={{ background: `linear-gradient(135deg, ${bannerBgColor}, ${bannerBgColor}dd)` }}
                  className="rounded-xl p-5 text-center shadow-lg"
                >
                  <p className="text-white font-black text-lg tracking-wide">{bannerTitle}</p>
                  <div className="flex flex-wrap justify-center gap-4 mt-3">
                    <span className="bg-white/20 backdrop-blur text-white text-sm font-bold px-4 py-1.5 rounded-full">
                      {bannerLine1}
                    </span>
                    <span className="bg-white/20 backdrop-blur text-white text-sm font-bold px-4 py-1.5 rounded-full">
                      {bannerLine2}
                    </span>
                    <span className="bg-white/20 backdrop-blur text-white text-sm font-bold px-4 py-1.5 rounded-full">
                      {bannerLine3}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ═══ Política de Privacidade ═══ */}
          <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6">
            <h2 className="text-lg font-bold text-white mb-1">Política de Privacidade (PDF)</h2>
            <p className="text-xs text-gray-500 mb-4">
              Faça upload do PDF da Política de Privacidade exibido no rodapé do site.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1">
                  URL do PDF (ou envie o arquivo abaixo)
                </label>
                <input
                  type="text"
                  value={privacyPdfUrl}
                  onChange={(e) => setPrivacyPdfUrl(e.target.value)}
                  placeholder="https://... ou /uploads/privacy.pdf"
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex items-center gap-4">
                <label className="bg-blue-600 hover:bg-blue-500 text-white font-bold px-4 py-2 rounded-lg text-sm cursor-pointer transition-colors flex items-center gap-2">
                  {privacyUploading ? "Enviando..." : "Enviar PDF"}
                  <input type="file" accept=".pdf" onChange={handlePdfUpload} className="hidden" />
                </label>
                {privacyPdfUrl && (
                  <a
                    href={privacyPdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-emerald-400 hover:text-emerald-300 underline"
                  >
                    Visualizar PDF atual
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de visualização rápida de um popup salvo */}
      {previewModalItem && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="space-y-3 max-w-lg w-full">
            <CheckoutPopupCard
              item={previewModalItem}
              onConfirm={() => setPreviewModalItem(null)}
              previewMode
            />
            <div className="text-center">
              <button
                type="button"
                onClick={() => setPreviewModalItem(null)}
                className="text-xs font-bold text-white/80 hover:text-white underline"
              >
                Fechar pré-visualização
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
