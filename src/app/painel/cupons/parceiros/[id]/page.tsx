"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useParams, useSearchParams } from "next/navigation";
import Link from "next/link";

const partnerTypes: Record<string, string> = {
  INFLUENCER: "Influenciador", COMPANY: "Empresa", INDIVIDUAL: "Pessoa Física",
  AFFILIATE: "Afiliado", EMPLOYEE: "Colaborador", CLIENT: "Cliente",
  AMBASSADOR: "Embaixador", REPRESENTATIVE: "Representante", OTHER: "Outro",
};
const fmtBRL = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;
const fmtDate = (d: string) => d ? new Date(d).toLocaleString("pt-BR") : "—";

function DetalheParceiroContent() {
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const id = params.id as string;
  const [partner, setPartner] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"overview" | "coupons" | "sales" | "commissions">("overview");
  const [editing, setEditing] = useState(searchParams.get("edit") === "1");
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [form, setForm] = useState<any>({});

  const hydrateForm = (d: any) => {
    setForm({
      name: d.name || "",
      tradeName: d.tradeName || "",
      type: d.type || "INFLUENCER",
      status: d.status || "ACTIVE",
      email: d.email || "",
      whatsapp: d.whatsapp || "",
      phone: d.phone || "",
      cpf: d.cpf || "",
      cnpj: d.cnpj || "",
      company: d.company || "",
      city: d.city || "",
      state: d.state || "",
      instagram: d.instagram || "",
      tiktok: d.tiktok || "",
      youtube: d.youtube || "",
      website: d.website || "",
      pixKey: d.pixKey || "",
      bankName: d.bankName || "",
      bankAgency: d.bankAgency || "",
      bankAccount: d.bankAccount || "",
      bankHolder: d.bankHolder || "",
      bankHolderDoc: d.bankHolderDoc || "",
      notes: d.notes || "",
      commissionEnabled: Boolean(d.commissionEnabled),
      commissionType: d.commissionType || "PERCENTAGE",
      commissionValue: d.commissionValue != null ? String(d.commissionValue) : "",
      nationalCommissionValue:
        d.nationalCommissionValue != null
          ? String(d.nationalCommissionValue)
          : (d.internationalCommissionValue == null && d.commissionValue != null ? String(d.commissionValue) : ""),
      internationalCommissionValue:
        d.internationalCommissionValue != null
          ? String(d.internationalCommissionValue)
          : (d.nationalCommissionValue == null && d.commissionValue != null ? String(d.commissionValue) : ""),
      commissionBase: d.commissionBase || "PAID",
      commissionReleaseDelayDays: d.commissionReleaseDelayDays != null ? String(d.commissionReleaseDelayDays) : "7",
    });
  };

  const loadPartner = async () => {
    setLoading(true);
    setError("");
    try {
      const r = await fetch(`/api/partners/${id}`, { cache: "no-store" });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        setError(d?.error || "Parceiro não encontrado.");
        setPartner(null);
        return;
      }
      const d = await r.json();
      setPartner(d);
      hydrateForm(d);
    } catch {
      setError("Erro de conexão ao carregar parceiro.");
      setPartner(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPartner();
  }, [id]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg("");
    try {
      const res = await fetch(`/api/partners/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setSaveMsg(`❌ ${d?.error || "Erro ao atualizar parceiro."}`);
      } else {
        setSaveMsg("✅ Parceiro atualizado com sucesso!");
        setEditing(false);
        await loadPartner();
      }
    } catch {
      setSaveMsg("❌ Erro de conexão ao salvar.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm(`Excluir definitivamente o parceiro/influenciador "${partner?.name}"? Os cupons dele serão desvinculados (não apagados).`)) return;
    try {
      const res = await fetch(`/api/partners/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        alert(d?.error || "Erro ao excluir parceiro.");
        return;
      }
      router.push("/painel/cupons/parceiros");
    } catch {
      alert("Erro de conexão ao excluir parceiro.");
    }
  };

  if (loading) return <div className="flex items-center justify-center h-96"><div className="w-10 h-10 border-4 border-green-500 border-t-transparent rounded-full animate-spin" /></div>;
  if (!partner) return <div className="text-center py-20 text-gray-500">{error || "Parceiro não encontrado."} <button onClick={() => router.back()} className="text-green-400 underline ml-2">Voltar</button></div>;

  const referralLink = `${typeof window !== 'undefined' ? window.location.origin : ''}/parceiro/${partner.referralToken}`;
  const inputCls = "w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-600";

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <button onClick={() => router.back()} className="text-sm text-gray-500 hover:text-white mb-1">← Voltar</button>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-black text-white">{partner.name}</h1>
            <span className={`px-3 py-1 rounded-full text-xs font-bold ${partner.status === "ACTIVE" ? "bg-green-600/20 text-green-400" : partner.status === "BLOCKED" ? "bg-red-600/20 text-red-400" : "bg-gray-600/20 text-gray-400"}`}>
              {partner.status === "ACTIVE" ? "Ativo" : partner.status === "BLOCKED" ? "Bloqueado" : "Inativo"}
            </span>
          </div>
          <p className="text-sm text-gray-400">{partnerTypes[partner.type] || partner.type} {partner.company ? `· ${partner.company}` : ""}</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => { setEditing(!editing); setSaveMsg(""); }}
            className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-xl text-sm transition-colors"
          >
            {editing ? "Cancelar Edição" : "✏️ Editar Parceiro / Comissão"}
          </button>
          <button
            type="button"
            onClick={handleDelete}
            className="bg-red-700 hover:bg-red-600 text-white font-bold px-4 py-2 rounded-xl text-sm transition-colors"
          >
            🗑️ Excluir
          </button>
        </div>
      </div>

      {saveMsg && (
        <div className={`rounded-xl px-4 py-3 text-sm font-medium border ${saveMsg.startsWith("✅") ? "bg-emerald-950/60 border-emerald-700/60 text-emerald-300" : "bg-red-950/60 border-red-700/60 text-red-300"}`}>
          {saveMsg}
        </div>
      )}

      {/* Formulário completo de Edição */}
      {editing && (
        <form onSubmit={handleSave} className="bg-gray-900 border border-gray-700 rounded-2xl p-6 space-y-5">
          <h2 className="text-lg font-black text-white">✏️ Editar Parceiro / Influenciador</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="text-xs font-bold text-gray-400 block mb-1">Nome Completo *</label>
              <input type="text" required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-bold text-gray-400 block mb-1">Tipo</label>
              <select value={form.type} onChange={e => setForm({ ...form, type: e.target.value })} className={inputCls}>
                {Object.entries(partnerTypes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-gray-400 block mb-1">Status</label>
              <select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })} className={inputCls}>
                <option value="ACTIVE">Ativo</option>
                <option value="INACTIVE">Inativo</option>
                <option value="BLOCKED">Bloqueado</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-gray-400 block mb-1">E-mail (usado no 2FA do Portal)</label>
              <input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} className={inputCls} placeholder="influenciador@email.com" />
            </div>
            <div>
              <label className="text-xs font-bold text-gray-400 block mb-1">WhatsApp</label>
              <input type="text" value={form.whatsapp} onChange={e => setForm({ ...form, whatsapp: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-bold text-gray-400 block mb-1">Instagram / Rede Social</label>
              <input type="text" value={form.instagram} onChange={e => setForm({ ...form, instagram: e.target.value })} className={inputCls} placeholder="@usuario" />
            </div>
            <div>
              <label className="text-xs font-bold text-gray-400 block mb-1">CPF</label>
              <input type="text" value={form.cpf} onChange={e => setForm({ ...form, cpf: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-bold text-gray-400 block mb-1">CNPJ</label>
              <input type="text" value={form.cnpj} onChange={e => setForm({ ...form, cnpj: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-bold text-gray-400 block mb-1">Empresa</label>
              <input type="text" value={form.company} onChange={e => setForm({ ...form, company: e.target.value })} className={inputCls} />
            </div>
          </div>

          <div className="border-t border-gray-800 pt-4 space-y-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.commissionEnabled}
                onChange={e => setForm({ ...form, commissionEnabled: e.target.checked })}
                className="w-4 h-4 accent-green-600"
              />
              <span className="text-sm font-bold text-white">Habilitar Comissionamento por Venda</span>
            </label>
            {form.commissionEnabled && (
              <div className="space-y-3 bg-gray-800/50 rounded-xl p-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-green-400 block mb-1">
                      🇧🇷 Comissão Nacional ({form.commissionType === "PERCENTAGE" ? "%" : "R$"})
                    </label>
                    <input type="number" step="0.01" min="0" value={form.nationalCommissionValue} onChange={e => setForm({ ...form, nationalCommissionValue: e.target.value })} className={inputCls} placeholder="Ex: 5" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-blue-400 block mb-1">
                      🌍 Comissão Internacional ({form.commissionType === "PERCENTAGE" ? "%" : "R$"})
                    </label>
                    <input type="number" step="0.01" min="0" value={form.internationalCommissionValue} onChange={e => setForm({ ...form, internationalCommissionValue: e.target.value })} className={inputCls} placeholder="Ex: 8" />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-bold text-gray-400 block mb-1">Tipo</label>
                    <select value={form.commissionType} onChange={e => setForm({ ...form, commissionType: e.target.value })} className={inputCls}>
                      <option value="PERCENTAGE">Percentual (%)</option>
                      <option value="FIXED">Valor Fixo (R$)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-400 block mb-1">Base de Cálculo</label>
                    <select value={form.commissionBase} onChange={e => setForm({ ...form, commissionBase: e.target.value })} className={inputCls}>
                      <option value="PAID">Valor Final Pago</option>
                      <option value="GROSS">Valor Bruto (Original)</option>
                      <option value="NET">Valor Líquido</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-400 block mb-1">Liberação (dias)</label>
                    <input type="number" min="0" value={form.commissionReleaseDelayDays} onChange={e => setForm({ ...form, commissionReleaseDelayDays: e.target.value })} className={inputCls} />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-gray-800 pt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-bold text-gray-400 block mb-1">Chave PIX</label>
              <input type="text" value={form.pixKey} onChange={e => setForm({ ...form, pixKey: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-bold text-gray-400 block mb-1">Banco</label>
              <input type="text" value={form.bankName} onChange={e => setForm({ ...form, bankName: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="text-xs font-bold text-gray-400 block mb-1">Agência / Conta</label>
              <div className="flex gap-2">
                <input type="text" value={form.bankAgency} onChange={e => setForm({ ...form, bankAgency: e.target.value })} className={inputCls} placeholder="Ag." />
                <input type="text" value={form.bankAccount} onChange={e => setForm({ ...form, bankAccount: e.target.value })} className={inputCls} placeholder="Conta" />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(false)} className="bg-gray-800 hover:bg-gray-700 text-gray-300 font-bold px-4 py-2 rounded-xl text-sm">Cancelar</button>
            <button type="submit" disabled={saving} className="bg-green-600 hover:bg-green-700 text-white font-bold px-6 py-2 rounded-xl text-sm disabled:opacity-50">
              {saving ? "Salvando..." : "Salvar Alterações"}
            </button>
          </div>
        </form>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: "Cupons", value: partner.stats?.totalCoupons || 0, color: "text-indigo-400" },
          { label: "Vendas", value: partner.stats?.totalSales || 0, color: "text-cyan-400" },
          { label: "Receita", value: fmtBRL(partner.stats?.revenue || 0), color: "text-green-400" },
          { label: "Comissão Total", value: fmtBRL(partner.stats?.commissionTotal || 0), color: "text-pink-400" },
          { label: "Comissão Pendente", value: fmtBRL(partner.stats?.commissionPending || 0), color: "text-amber-400" },
        ].map((k, i) => (
          <div key={i} className="bg-gray-900 border border-gray-800 rounded-xl p-4">
            <p className="text-[11px] text-gray-500 font-bold uppercase mb-1">{k.label}</p>
            <p className={`text-xl font-black ${k.color}`}>{k.value}</p>
          </div>
        ))}
      </div>

      {/* Contact & Link */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-2">
          <h3 className="text-sm font-bold text-gray-400 uppercase mb-3">Contato & Dados</h3>
          {[
            { l: "E-mail (2FA Portal)", v: partner.email },
            { l: "WhatsApp", v: partner.whatsapp },
            { l: "Telefone", v: partner.phone },
            { l: "CPF / CNPJ", v: partner.cpf || partner.cnpj },
            { l: "Cidade", v: partner.city ? `${partner.city}/${partner.state}` : null },
            { l: "Instagram", v: partner.instagram },
            { l: "Chave PIX", v: partner.pixKey },
          ].filter(i => i.v).map((item, i) => (
            <div key={i} className="flex justify-between py-1 border-b border-gray-800/50">
              <span className="text-sm text-gray-500">{item.l}</span>
              <span className="text-sm font-bold text-white">{item.v}</span>
            </div>
          ))}
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-gray-400 uppercase mb-2">Portal do Influenciador / Parceiro</h3>
          <p className="text-xs text-gray-400 leading-relaxed">
            O influenciador acessa suas vendas, cupons e comissões diretamente por este link exclusivo. Por segurança, o portal envia um <strong>código de 6 dígitos (2FA)</strong> para o e-mail cadastrado dele.
          </p>
          {!partner.email && (
            <div className="bg-amber-950/50 border border-amber-800/70 rounded-lg p-3 text-xs text-amber-300">
              ⚠️ Este parceiro está sem <strong>E-mail</strong> cadastrado. Edite acima e informe um e-mail para liberar o acesso ao portal via 2FA.
            </div>
          )}
          <div className="bg-gray-800 rounded-lg p-3">
            <p className="text-[11px] text-gray-500 uppercase font-bold mb-1">Link exclusivo do Portal</p>
            <p className="text-xs font-mono text-blue-400 break-all">{referralLink}</p>
            <div className="flex items-center gap-3 mt-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(referralLink);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 2000);
                }}
                className="text-xs text-green-400 font-bold hover:underline"
              >
                {copiedLink ? "✅ Link copiado!" : "📋 Copiar Link"}
              </button>
              <a
                href={referralLink}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-blue-400 font-bold hover:underline"
              >
                ↗ Abrir Portal
              </a>
              <button
                type="button"
                onClick={() =>
                  window.open(
                    `https://wa.me/?text=${encodeURIComponent(`Olá ${partner.name}! Aqui está o seu link exclusivo para acompanhar vendas e comissões na Europcar Brasil: ${referralLink} (acesse informando o código enviado para o seu e-mail cadastrado).`)}`,
                    "_blank"
                  )
                }
                className="text-xs text-emerald-400 font-bold hover:underline"
              >
                💬 Enviar via WhatsApp
              </button>
            </div>
          </div>
          {partner.commissionEnabled ? (
            <div className="bg-emerald-950/35 border border-emerald-800/60 rounded-xl p-3.5 text-sm text-gray-300 space-y-1.5">
              {(partner.nationalCommissionValue != null || partner.internationalCommissionValue != null) ? (
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-gray-900/80 rounded-lg p-2.5 border border-gray-800">
                    <span className="text-[11px] text-gray-400 block">🇧🇷 Comissão Nacional</span>
                    <span className="text-base font-black text-green-400">
                      {partner.commissionType === "PERCENTAGE"
                        ? `${partner.nationalCommissionValue ?? 0}%`
                        : fmtBRL(partner.nationalCommissionValue || 0)}
                    </span>
                  </div>
                  <div className="bg-gray-900/80 rounded-lg p-2.5 border border-gray-800">
                    <span className="text-[11px] text-gray-400 block">🌍 Comissão Internacional</span>
                    <span className="text-base font-black text-blue-400">
                      {partner.commissionType === "PERCENTAGE"
                        ? `${partner.internationalCommissionValue ?? 0}%`
                        : fmtBRL(partner.internationalCommissionValue || 0)}
                    </span>
                  </div>
                </div>
              ) : (
                <p>Comissão: <span className="text-white font-bold">{partner.commissionType === "PERCENTAGE" ? `${partner.commissionValue || 0}%` : fmtBRL(partner.commissionValue || 0)}</span></p>
              )}
              <p className="text-xs text-gray-400">Base: <span className="text-white">{partner.commissionBase}</span> · Liberação: <span className="text-white">{partner.commissionReleaseDelayDays || 7} dias</span></p>
            </div>
          ) : (
            <p className="text-xs text-amber-400">Comissionamento desativado. Clique em "Editar Parceiro / Comissão" para ativar.</p>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-gray-800">
        {([["overview", "📊 Visão Geral"], ["coupons", "🎟️ Cupons"], ["sales", "📋 Vendas"], ["commissions", "💸 Comissões"]] as const).map(([key, label]) => (
          <button key={key} onClick={() => setTab(key)} className={`px-4 py-2.5 text-sm font-bold ${tab === key ? "text-green-400 border-b-2 border-green-500" : "text-gray-500 hover:text-white"}`}>{label}</button>
        ))}
      </div>

      <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6">
        {tab === "coupons" && (
          <div className="space-y-3">
            {(partner.coupons || []).map((c: any) => (
              <Link key={c.id} href={`/painel/cupons/${c.id}`} className="flex items-center justify-between p-3 rounded-xl bg-gray-800/50 hover:bg-gray-800 transition-colors">
                <div>
                  <p className="text-sm font-mono font-bold text-green-400">{c.code}</p>
                  <p className="text-[11px] text-gray-500">{c.name}</p>
                </div>
                <span className="text-[11px] font-bold text-gray-400">{c.status}</span>
              </Link>
            ))}
            {(!partner.coupons || partner.coupons.length === 0) && <p className="text-gray-500 text-center py-8">Nenhum cupom vinculado.</p>}
          </div>
        )}

        {tab === "sales" && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] text-gray-500 uppercase border-b border-gray-800">
                  <th className="text-left py-2 px-2">Data</th>
                  <th className="text-left py-2 px-2">Cupom</th>
                  <th className="text-left py-2 px-2">Original</th>
                  <th className="text-left py-2 px-2">Desconto</th>
                  <th className="text-left py-2 px-2">Pago</th>
                  <th className="text-left py-2 px-2">Comissão</th>
                  <th className="text-left py-2 px-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {(partner.couponUsages || []).map((u: any) => (
                  <tr key={u.id} className="border-b border-gray-800/50">
                    <td className="py-2 px-2 text-gray-400">{fmtDate(u.usedAt)}</td>
                    <td className="py-2 px-2 text-green-400 font-mono">{u.couponCodeSnapshot}</td>
                    <td className="py-2 px-2">{fmtBRL(u.originalValue)}</td>
                    <td className="py-2 px-2 text-amber-400">-{fmtBRL(u.discountAmount)}</td>
                    <td className="py-2 px-2 text-green-400 font-bold">{fmtBRL(u.finalValue)}</td>
                    <td className="py-2 px-2 text-pink-400">{fmtBRL(u.commissionAmount || 0)}</td>
                    <td className="py-2 px-2 text-[11px] font-bold">{u.status}</td>
                  </tr>
                ))}
                {(!partner.couponUsages || partner.couponUsages.length === 0) && <tr><td colSpan={7} className="py-8 text-center text-gray-500">Nenhuma venda registrada.</td></tr>}
              </tbody>
            </table>
          </div>
        )}

        {tab === "commissions" && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] text-gray-500 uppercase border-b border-gray-800">
                  <th className="text-left py-2 px-2">Data</th>
                  <th className="text-left py-2 px-2">Valor</th>
                  <th className="text-left py-2 px-2">Status</th>
                  <th className="text-left py-2 px-2">Liberação</th>
                  <th className="text-left py-2 px-2">Pagamento</th>
                </tr>
              </thead>
              <tbody>
                {(partner.commissions || []).map((c: any) => (
                  <tr key={c.id} className="border-b border-gray-800/50">
                    <td className="py-2 px-2 text-gray-400">{fmtDate(c.createdAt)}</td>
                    <td className="py-2 px-2 text-green-400 font-bold">{fmtBRL(c.amount)}</td>
                    <td className="py-2 px-2">
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${c.status === "PAID" ? "bg-green-600/20 text-green-400" : c.status === "RELEASED" ? "bg-blue-600/20 text-blue-400" : c.status === "CANCELLED" ? "bg-red-600/20 text-red-400" : "bg-gray-600/20 text-gray-400"}`}>{c.status}</span>
                    </td>
                    <td className="py-2 px-2 text-gray-400">{fmtDate(c.availableAt)}</td>
                    <td className="py-2 px-2 text-gray-400">{fmtDate(c.paidAt)}</td>
                  </tr>
                ))}
                {(!partner.commissions || partner.commissions.length === 0) && <tr><td colSpan={5} className="py-8 text-center text-gray-500">Nenhuma comissão registrada.</td></tr>}
              </tbody>
            </table>
          </div>
        )}

        {tab === "overview" && (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            {[
              { l: "Total vendido", v: fmtBRL(partner.stats?.revenue || 0) },
              { l: "Descontos dados", v: fmtBRL(partner.stats?.discount || 0) },
              { l: "Ticket médio", v: fmtBRL(partner.stats?.ticketMedio || 0) },
              { l: "Comissão paga", v: fmtBRL(partner.stats?.commissionPaid || 0) },
              { l: "Comissão pendente", v: fmtBRL(partner.stats?.commissionPending || 0) },
              { l: "Membro desde", v: fmtDate(partner.createdAt) },
            ].map((item, i) => (
              <div key={i} className="bg-gray-800 rounded-xl p-4">
                <p className="text-[11px] text-gray-500 uppercase font-bold mb-1">{item.l}</p>
                <p className="text-lg font-black text-white">{item.v}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function DetalheParceiro() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center h-96"><div className="w-10 h-10 border-4 border-green-500 border-t-transparent rounded-full animate-spin" /></div>}>
      <DetalheParceiroContent />
    </Suspense>
  );
}
