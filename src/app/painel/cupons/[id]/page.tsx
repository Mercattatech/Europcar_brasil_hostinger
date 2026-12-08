"use client";

import { useState, useEffect } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";

const statusBadge: Record<string, { bg: string; text: string; label: string }> = {
  ACTIVE: { bg: "bg-green-600/20", text: "text-green-400", label: "Ativo" },
  DRAFT: { bg: "bg-gray-600/20", text: "text-gray-400", label: "Rascunho" },
  SCHEDULED: { bg: "bg-blue-600/20", text: "text-blue-400", label: "Agendado" },
  PAUSED: { bg: "bg-amber-600/20", text: "text-amber-400", label: "Pausado" },
  EXPIRED: { bg: "bg-red-600/20", text: "text-red-400", label: "Expirado" },
  BLOCKED: { bg: "bg-red-800/20", text: "text-red-500", label: "Bloqueado" },
  CLOSED: { bg: "bg-gray-800/20", text: "text-gray-500", label: "Encerrado" },
};

const fmtBRL = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;
const fmtDate = (d: string) => d ? new Date(d).toLocaleString("pt-BR") : "—";

const auditActions: Record<string, string> = {
  CREATED: "Criado", UPDATED: "Editado", ACTIVATED: "Ativado", PAUSED: "Pausado",
  CLOSED: "Encerrado", BLOCKED: "Bloqueado", DUPLICATED: "Duplicado", USED: "Utilizado", CANCELLED: "Cancelado",
};

export default function DetalheCupom() {
  const router = useRouter();
  const params = useParams();
  const id = params.id as string;
  const [coupon, setCoupon] = useState<any>(null);
  const [partners, setPartners] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"stats" | "usages" | "history">("stats");
  const [editName, setEditName] = useState("");
  const [editCampaign, setEditCampaign] = useState("");
  const [editPartnerId, setEditPartnerId] = useState("");
  const [editNat, setEditNat] = useState("");
  const [editIntl, setEditIntl] = useState("");
  const [editMax, setEditMax] = useState("");
  const [editReqPremium, setEditReqPremium] = useState(true);
  const [savingRules, setSavingRules] = useState(false);
  const [rulesMsg, setRulesMsg] = useState("");

  const fetchCoupon = async () => {
    setLoading(true);
    try {
      const [res, pRes] = await Promise.all([
        fetch(`/api/coupons/${id}`, { cache: "no-store" }),
        fetch("/api/partners", { cache: "no-store" }).catch(() => null),
      ]);
      if (res.ok) {
        const d = await res.json();
        setCoupon(d);
        setEditName(d.name || "");
        setEditCampaign(d.campaign || "");
        setEditPartnerId(d.partnerId || "");
        setEditNat(d.nationalDiscountPercent != null ? String(d.nationalDiscountPercent) : "");
        setEditIntl(d.internationalDiscountPercent != null ? String(d.internationalDiscountPercent) : "");
        setEditMax(d.maxDiscount != null ? String(d.maxDiscount) : "");
        setEditReqPremium(d.requirePremiumForInternational === true);
      }
      if (pRes && pRes.ok) {
        const pList = await pRes.json();
        if (Array.isArray(pList)) setPartners(pList);
      }
    } catch {
      setCoupon(null);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRules(true);
    setRulesMsg("");
    try {
      const res = await fetch(`/api/coupons/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim() || coupon?.code,
          campaign: editCampaign.trim() || null,
          partnerId: editPartnerId || null,
          nationalDiscountPercent: editNat === "" ? null : parseFloat(editNat),
          internationalDiscountPercent: editIntl === "" ? null : parseFloat(editIntl),
          maxDiscount: editMax === "" ? null : parseFloat(editMax),
          requirePremiumForInternational: editReqPremium,
        }),
      });
      if (res.ok) {
        setRulesMsg("✅ Cupom e vínculos atualizados com sucesso!");
        await fetchCoupon();
      } else {
        const d = await res.json().catch(() => ({}));
        setRulesMsg(`❌ ${d?.error || "Erro ao atualizar regras."}`);
      }
    } catch {
      setRulesMsg("❌ Erro de conexão ao salvar.");
    }
    setSavingRules(false);
  };

  useEffect(() => { fetchCoupon(); }, [id]);

  const handleAction = async (action: string) => {
    const statusMap: Record<string, string> = { activate: "ACTIVE", pause: "PAUSED", close: "CLOSED" };
    if (action === "permanent_delete") {
      if (!confirm("Excluir definitivamente este cupom? Todo o histórico e utilizações vinculados serão removidos.")) return;
      const res = await fetch(`/api/coupons/${id}?permanent=true`, { method: "DELETE" });
      if (res.ok) {
        router.push("/painel/cupons/lista");
      } else {
        const d = await res.json().catch(() => ({}));
        alert(d?.error || "Erro ao excluir cupom.");
      }
      return;
    }
    if (action === "close" && !confirm("Encerrar este cupom?")) return;
    await fetch(`/api/coupons/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: statusMap[action] }),
    });
    fetchCoupon();
  };

  if (loading) return <div className="flex items-center justify-center h-96"><div className="w-10 h-10 border-4 border-green-500 border-t-transparent rounded-full animate-spin" /></div>;
  if (!coupon) return <div className="text-center py-20 text-gray-500">Cupom não encontrado. <button onClick={() => router.back()} className="text-green-400">Voltar</button></div>;

  const badge = statusBadge[coupon.status] || statusBadge.CLOSED;
  const hasDual = coupon.nationalDiscountPercent != null || coupon.internationalDiscountPercent != null;
  const dl = coupon.discountType === "PERCENTAGE"
    ? (hasDual
        ? `🇧🇷 ${coupon.nationalDiscountPercent ?? 0}% | 🌍 ${coupon.internationalDiscountPercent ?? 0}%`
        : `${coupon.discountValue ?? 0}%`)
    : coupon.discountType === "FIXED_VALUE" ? fmtBRL(coupon.discountValue || 0) : "100% Grátis";
  const link = `${typeof window !== 'undefined' ? window.location.origin : ''}/?ref=${coupon.code}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <button onClick={() => router.back()} className="text-sm text-gray-500 hover:text-white mb-1">← Voltar</button>
          <h1 className="text-2xl font-black text-white flex items-center gap-3">
            <span className="font-mono text-green-400">{coupon.code}</span>
            <span className={`${badge.bg} ${badge.text} px-3 py-1 rounded-full text-xs font-bold`}>{badge.label}</span>
          </h1>
          <p className="text-sm text-gray-400">{coupon.name}</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {coupon.status === "DRAFT" && <button onClick={() => handleAction("activate")} className="bg-green-600 hover:bg-green-700 text-white font-bold px-4 py-2 rounded-xl text-sm">✅ Ativar</button>}
          {coupon.status === "ACTIVE" && <button onClick={() => handleAction("pause")} className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-4 py-2 rounded-xl text-sm">⏸️ Pausar</button>}
          {coupon.status === "PAUSED" && <button onClick={() => handleAction("activate")} className="bg-green-600 hover:bg-green-700 text-white font-bold px-4 py-2 rounded-xl text-sm">▶ Reativar</button>}
          {coupon.status !== "CLOSED" && <button onClick={() => handleAction("close")} className="bg-orange-700 hover:bg-orange-600 text-white font-bold px-4 py-2 rounded-xl text-sm">🛑 Encerrar</button>}
          <button onClick={() => handleAction("permanent_delete")} className="bg-red-700 hover:bg-red-600 text-white font-bold px-4 py-2 rounded-xl text-sm">🗑️ Excluir Cupom</button>
        </div>
      </div>

      {/* Resumo */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: "Desconto", value: dl, color: "text-amber-400" },
          { label: "Utilizações", value: `${coupon.currentUses}${coupon.maxUses ? '/' + coupon.maxUses : ''}`, color: "text-cyan-400" },
          { label: "Receita", value: fmtBRL(coupon.stats?.revenue || 0), color: "text-green-400" },
          { label: "Descontos", value: fmtBRL(coupon.stats?.discount || 0), color: "text-orange-400" },
          { label: "Comissão", value: fmtBRL(coupon.stats?.commission || 0), color: "text-pink-400" },
        ].map((k, i) => (
          <div key={i} className="bg-gray-900 border border-gray-800 rounded-xl p-4">
            <p className="text-[11px] text-gray-500 font-bold uppercase mb-1">{k.label}</p>
            <p className={`text-xl font-black ${k.color}`}>{k.value}</p>
          </div>
        ))}
      </div>

      {/* Info cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-gray-400 uppercase">Detalhes & Regras</h3>
          {[
            { l: "Tipo", v: coupon.couponType },
            { l: "Desconto Brasil (POA)", v: coupon.nationalDiscountPercent != null ? `${coupon.nationalDiscountPercent}% nas diárias` : "Inativo (0%)" },
            { l: "Desconto Internacional", v: coupon.internationalDiscountPercent != null ? `${coupon.internationalDiscountPercent}% no pacote (${coupon.requirePremiumForInternational === true ? "Tarifa Premium" : "Básico e Premium"})` : "Inativo (0%)" },
            { l: "Tarifa Premium (Ext.)", v: coupon.requirePremiumForInternational === true ? "Obrigatória" : "Não obrigatória (Básico e Premium elegíveis)" },
            { l: "Parceiro", v: coupon.partner?.name || "Nenhum" },
            { l: "Campanha", v: coupon.campaign || "—" },
            { l: "Acumula", v: coupon.stackable ? "Sim" : "Não" },
            { l: "Val. mínimo", v: coupon.minimumOrderValue ? fmtBRL(coupon.minimumOrderValue) : "—" },
            { l: "Desc. máximo", v: coupon.maxDiscount ? fmtBRL(coupon.maxDiscount) : "—" },
            { l: "Ticket Médio", v: fmtBRL(coupon.stats?.ticketMedio || 0) },
          ].map((item, i) => (
            <div key={i} className="flex justify-between py-1 border-b border-gray-800/50">
              <span className="text-sm text-gray-500">{item.l}</span>
              <span className="text-sm font-bold text-white">{item.v}</span>
            </div>
          ))}
          <form onSubmit={handleSaveRules} className="mt-4 pt-4 border-t border-gray-800 space-y-3">
            <h4 className="text-xs font-bold text-green-400 uppercase">Editar Cupom, Parceiro & Percentuais</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-gray-400 block mb-1">Nome interno</label>
                <input type="text" value={editName} onChange={e => setEditName(e.target.value)}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-600" />
              </div>
              <div>
                <label className="text-[11px] text-gray-400 block mb-1">Campanha</label>
                <input type="text" value={editCampaign} onChange={e => setEditCampaign(e.target.value)}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-600" placeholder="Opcional" />
              </div>
            </div>
            <div>
              <label className="text-[11px] text-gray-400 block mb-1">Parceiro / Influenciador vinculado (para gerar comissão)</label>
              <select value={editPartnerId} onChange={e => setEditPartnerId(e.target.value)}
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-600">
                <option value="">Sem parceiro vinculado (não gera comissão)</option>
                {partners.map((p: any) => {
                  const hasDualComm = p.nationalCommissionValue != null || p.internationalCommissionValue != null;
                  const commText = !p.commissionEnabled
                    ? " · comissão inativa"
                    : hasDualComm
                      ? ` · 🇧🇷 ${p.commissionType === "PERCENTAGE" ? `${p.nationalCommissionValue ?? 0}%` : fmtBRL(p.nationalCommissionValue || 0)} | 🌍 ${p.commissionType === "PERCENTAGE" ? `${p.internationalCommissionValue ?? 0}%` : fmtBRL(p.internationalCommissionValue || 0)}`
                      : ` · ${p.commissionType === "PERCENTAGE" ? `${p.commissionValue}%` : fmtBRL(p.commissionValue || 0)}`;
                  return (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.type}){commText}
                    </option>
                  );
                })}
              </select>
            </div>
            {coupon.partner ? (
              <div className={`rounded-lg p-3 text-xs border ${coupon.partner.commissionEnabled ? "bg-emerald-950/40 border-emerald-800/60 text-emerald-300" : "bg-amber-950/40 border-amber-800/60 text-amber-300"}`}>
                {coupon.partner.commissionEnabled ? (
                  <span>
                    💸 Comissão ativa em <strong>{coupon.partner.name}</strong>:{" "}
                    {(coupon.partner.nationalCommissionValue != null || coupon.partner.internationalCommissionValue != null) ? (
                      <strong>
                        🇧🇷 {coupon.partner.commissionType === "PERCENTAGE" ? `${coupon.partner.nationalCommissionValue ?? 0}%` : fmtBRL(coupon.partner.nationalCommissionValue || 0)}
                        {" · "}
                        🌍 {coupon.partner.commissionType === "PERCENTAGE" ? `${coupon.partner.internationalCommissionValue ?? 0}%` : fmtBRL(coupon.partner.internationalCommissionValue || 0)}
                      </strong>
                    ) : (
                      <strong>{coupon.partner.commissionType === "PERCENTAGE" ? `${coupon.partner.commissionValue}%` : fmtBRL(coupon.partner.commissionValue || 0)}</strong>
                    )}{" "}
                    ({coupon.partner.commissionBase}).{" "}
                    <Link href={`/painel/cupons/parceiros/${coupon.partner.id}?edit=1`} className="underline font-bold ml-1">Ajustar comissão →</Link>
                  </span>
                ) : (
                  <span>
                    ⚠️ O parceiro <strong>{coupon.partner.name}</strong> está com comissão desativada.{" "}
                    <Link href={`/painel/cupons/parceiros/${coupon.partner.id}?edit=1`} className="underline font-bold ml-1">Ativar comissão no parceiro →</Link>
                  </span>
                )}
              </div>
            ) : (
              <div className="rounded-lg p-3 text-xs bg-amber-950/40 border border-amber-800/60 text-amber-300">
                ℹ️ Atenção: <strong>% Nacional / % Internacional</strong> acima é o <strong>desconto para o cliente</strong>. A comissão do influenciador é configurada no cadastro do Parceiro e vinculada acima.
              </div>
            )}
            {coupon.discountType === "PERCENTAGE" && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-gray-400 block mb-1">🇧🇷 Desconto Brasil POA (%)</label>
                    <input type="number" step="0.01" min="0" max="100" value={editNat} onChange={e => setEditNat(e.target.value)}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white font-mono outline-none focus:border-green-600" placeholder="0" />
                  </div>
                  <div>
                    <label className="text-[11px] text-gray-400 block mb-1">🌍 Desconto Internacional (%)</label>
                    <input type="number" step="0.01" min="0" max="100" value={editIntl} onChange={e => setEditIntl(e.target.value)}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white font-mono outline-none focus:border-green-600" placeholder="0" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 items-center">
                  <div>
                    <label className="text-[11px] text-gray-400 block mb-1">Teto máx. (R$)</label>
                    <input type="number" step="0.01" min="0" value={editMax} onChange={e => setEditMax(e.target.value)}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white font-mono outline-none focus:border-green-600" placeholder="Sem teto" />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-gray-300 pt-4 cursor-pointer">
                    <input type="checkbox" checked={editReqPremium} onChange={e => setEditReqPremium(e.target.checked)} className="w-4 h-4 accent-green-600" />
                    <span>Restringir apenas à Tarifa Premium (Ext.)</span>
                  </label>
                </div>
              </>
            )}
            <div className="flex items-center justify-between gap-2 pt-1">
              <button type="submit" disabled={savingRules} className="bg-green-600 hover:bg-green-700 text-white font-bold px-4 py-2 rounded-lg text-xs disabled:opacity-50">
                {savingRules ? "Salvando..." : "Salvar Alterações"}
              </button>
              {rulesMsg && <span className="text-xs text-emerald-400">{rulesMsg}</span>}
            </div>
          </form>
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-gray-400 uppercase">Período & Link</h3>
          {[
            { l: "Início", v: fmtDate(coupon.startsAt) },
            { l: "Expiração", v: coupon.hasExpiration ? fmtDate(coupon.expiresAt) : "Sem validade" },
            { l: "Criado em", v: fmtDate(coupon.createdAt) },
          ].map((item, i) => (
            <div key={i} className="flex justify-between py-1 border-b border-gray-800/50">
              <span className="text-sm text-gray-500">{item.l}</span>
              <span className="text-sm font-bold text-white">{item.v}</span>
            </div>
          ))}
          <div className="bg-gray-800 rounded-lg p-3 mt-2">
            <p className="text-[11px] text-gray-500 uppercase font-bold mb-1">Link de indicação</p>
            <p className="text-xs font-mono text-blue-400 break-all">{link}</p>
            <div className="flex items-center gap-3 mt-3">
              <button onClick={() => navigator.clipboard.writeText(link)} className="text-xs text-green-400 font-bold hover:underline">📋 Copiar link</button>
              <button onClick={() => window.open(`https://wa.me/?text=Use%20o%20cupom%20${coupon.code}%20no%20site%20${encodeURIComponent(link)}`, '_blank')} className="text-xs text-green-400 font-bold hover:underline">💬 WhatsApp</button>
            </div>
          </div>
          <div className="bg-gray-800 rounded-lg p-3 mt-2 text-center">
            <p className="text-[11px] text-gray-500 uppercase font-bold mb-2">QR Code</p>
            <img
              src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(link)}&format=png&margin=10`}
              alt={`QR Code ${coupon.code}`}
              className="mx-auto rounded-lg"
              width={150}
              height={150}
            />
            <a
              href={`https://api.qrserver.com/v1/create-qr-code/?size=500x500&data=${encodeURIComponent(link)}&format=png&margin=10`}
              download={`qr_${coupon.code}.png`}
              target="_blank"
              className="text-xs text-blue-400 font-bold hover:underline mt-2 inline-block"
            >📥 Download HD</a>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-gray-800">
        {([["stats", "📊 Estatísticas"], ["usages", "📋 Utilizações"], ["history", "📜 Histórico"]] as const).map(([key, label]) => (
          <button key={key} onClick={() => setTab(key)} className={`px-4 py-2.5 text-sm font-bold transition-colors ${tab === key ? "text-green-400 border-b-2 border-green-500" : "text-gray-500 hover:text-white"}`}>{label}</button>
        ))}
      </div>

      {/* Tab content */}
      <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6">
        {tab === "usages" && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] text-gray-500 uppercase border-b border-gray-800">
                  <th className="text-left py-2 px-2">Data</th>
                  <th className="text-left py-2 px-2">Reserva</th>
                  <th className="text-left py-2 px-2">Original</th>
                  <th className="text-left py-2 px-2">Desconto</th>
                  <th className="text-left py-2 px-2">Final</th>
                  <th className="text-left py-2 px-2">Comissão</th>
                  <th className="text-left py-2 px-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {(coupon.usages || []).map((u: any) => (
                  <tr key={u.id} className="border-b border-gray-800/50">
                    <td className="py-2 px-2 text-gray-400">{fmtDate(u.usedAt)}</td>
                    <td className="py-2 px-2 text-white font-mono">{u.resNumber || "—"}</td>
                    <td className="py-2 px-2 text-gray-400">{fmtBRL(u.originalValue)}</td>
                    <td className="py-2 px-2 text-amber-400">-{fmtBRL(u.discountAmount)}</td>
                    <td className="py-2 px-2 text-green-400 font-bold">{fmtBRL(u.finalValue)}</td>
                    <td className="py-2 px-2 text-pink-400">{fmtBRL(u.commissionAmount || 0)}</td>
                    <td className="py-2 px-2"><span className="text-[11px] font-bold">{u.status}</span></td>
                  </tr>
                ))}
                {(!coupon.usages || coupon.usages.length === 0) && <tr><td colSpan={7} className="py-8 text-center text-gray-500">Nenhuma utilização registrada.</td></tr>}
              </tbody>
            </table>
          </div>
        )}

        {tab === "history" && (
          <div className="space-y-3">
            {(coupon.auditLogs || []).map((log: any) => (
              <div key={log.id} className="flex items-start gap-3 p-3 rounded-xl bg-gray-800/50">
                <div className="w-2 h-2 rounded-full bg-green-500 mt-2 shrink-0" />
                <div>
                  <p className="text-sm font-bold text-white">{auditActions[log.action] || log.action}</p>
                  <p className="text-[11px] text-gray-500">{fmtDate(log.createdAt)}</p>
                </div>
              </div>
            ))}
            {(!coupon.auditLogs || coupon.auditLogs.length === 0) && <p className="text-gray-500 text-center py-8">Nenhum registro de auditoria.</p>}
          </div>
        )}

        {tab === "stats" && (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            {[
              { l: "Total de utilizações", v: coupon.stats?.totalUses || 0 },
              { l: "Receita gerada", v: fmtBRL(coupon.stats?.revenue || 0) },
              { l: "Descontos concedidos", v: fmtBRL(coupon.stats?.discount || 0) },
              { l: "Comissão gerada", v: fmtBRL(coupon.stats?.commission || 0) },
              { l: "Ticket médio", v: fmtBRL(coupon.stats?.ticketMedio || 0) },
              { l: "Usos restantes", v: coupon.maxUses ? coupon.maxUses - coupon.currentUses : "∞" },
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
