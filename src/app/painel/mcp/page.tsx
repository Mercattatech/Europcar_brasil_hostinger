"use client";

import { useCallback, useEffect, useState } from "react";

interface McpTokenRow {
  id: string;
  name: string;
  tokenPrefix: string;
  userEmail: string;
  createdBy: string;
  scope: "READ" | "WRITE";
  allowedIps: string;
  expiresAt: string | null;
  revokedAt: string | null;
  revokedBy: string | null;
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  useCount: number;
  createdAt: string;
}

interface ToolInfo {
  name: string;
  description: string;
  kind: "READ" | "WRITE";
}

interface LogRow {
  id: string;
  at: string;
  email: string;
  event: string;
  scope: string;
  ip: string | null;
  metadata: any;
}

const SESSION_KEY = "europcar_mcp_panel_session";

const EVENT_LABEL: Record<string, string> = {
  MCP_TOOL_CALL: "Consulta",
  MCP_WRITE_ACTION: "Ação executada",
  MCP_AUTH_FAILED: "Acesso recusado",
  MCP_TOKEN_CREATED: "Token criado",
  MCP_TOKEN_REVOKED: "Token revogado",
  MCP_PANEL_UNLOCKED: "Central desbloqueada",
  MCP_PIN_FAILED: "Código de acesso errado",
  MCP_PIN_CHANGED: "Código de acesso alterado",
  MCP_ENABLED: "MCP ligado",
  MCP_DISABLED: "MCP desligado",
};

function fmt(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "—" : d.toLocaleString("pt-BR");
}

function tokenStatus(t: McpTokenRow): { label: string; cls: string } {
  if (t.revokedAt) return { label: "Revogado", cls: "bg-gray-700/60 text-gray-400 border-gray-600" };
  if (t.expiresAt && new Date(t.expiresAt) < new Date()) return { label: "Expirado", cls: "bg-amber-500/15 text-amber-300 border-amber-500/30" };
  return { label: "Ativo", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" };
}

export default function PainelMcp() {
  const [loading, setLoading] = useState(true);
  const [pinConfigured, setPinConfigured] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [session, setSession] = useState<string | null>(null);

  const [pin, setPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [newPin2, setNewPin2] = useState("");
  const [currentPin, setCurrentPin] = useState("");
  const [showChangePin, setShowChangePin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [baseUrl, setBaseUrl] = useState("");
  const [tokens, setTokens] = useState<McpTokenRow[]>([]);
  const [users, setUsers] = useState<{ id: string; name: string | null; email: string; role: string }[]>([]);
  const [tools, setTools] = useState<ToolInfo[]>([]);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [logFilter, setLogFilter] = useState<string>("");

  const [form, setForm] = useState({ name: "", userId: "", scope: "READ", expiresInDays: "90", allowedIps: "" });
  const [createdLink, setCreatedLink] = useState<{ link: string; name: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);

  const flash = (type: "ok" | "err", text: string) => {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 6000);
  };

  const lock = useCallback(() => {
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
    setCreatedLink(null);
  }, []);

  const panelFetch = useCallback(
    async (url: string, init?: RequestInit) => {
      const s = session || "";
      const res = await fetch(url, {
        ...init,
        headers: { "Content-Type": "application/json", "x-mcp-panel-session": s, ...(init?.headers || {}) },
      });
      if (res.status === 401) {
        const d = await res.clone().json().catch(() => ({}));
        if (d.code === "MCP_PANEL_LOCKED") lock();
      }
      return res;
    },
    [session, lock]
  );

  const loadStatus = useCallback(async () => {
    const r = await fetch("/api/admin/mcp/status");
    const d = await r.json().catch(() => ({}));
    setPinConfigured(Boolean(d.pinConfigured));
    setIsOwner(Boolean(d.isOwner));
    setEnabled(d.enabled !== false);
    setLoading(false);
  }, []);

  const loadData = useCallback(async () => {
    const [tr, lr] = await Promise.all([panelFetch("/api/admin/mcp/tokens"), panelFetch("/api/admin/mcp/logs")]);
    if (tr.ok) {
      const d = await tr.json();
      setBaseUrl(d.baseUrl);
      setTokens(d.tokens || []);
      setUsers(d.users || []);
      setTools(d.tools || []);
      setForm((f) => (f.userId || !d.users?.length ? f : { ...f, userId: d.users[0].id }));
    }
    if (lr.ok) {
      const d = await lr.json();
      setLogs(d.logs || []);
    }
  }, [panelFetch]);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
      if (saved?.token && new Date(saved.expiresAt) > new Date()) setSession(saved.token);
    } catch {}
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (session) loadData();
  }, [session, loadData]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await fetch("/api/admin/mcp/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.panelSession) {
        flash("err", d.error || "Não foi possível desbloquear.");
      } else {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify({ token: d.panelSession, expiresAt: d.expiresAt }));
        setSession(d.panelSession);
        setPin("");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPin !== newPin2) {
      flash("err", "Os dois códigos não são iguais.");
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/admin/mcp/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPin, currentPin }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        flash("err", d.error || "Não foi possível salvar o código.");
      } else {
        flash("ok", "Código de acesso salvo. Guarde-o em local seguro.");
        setNewPin("");
        setNewPin2("");
        setCurrentPin("");
        setShowChangePin(false);
        setPinConfigured(true);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async () => {
    const r = await panelFetch("/api/admin/mcp/status", { method: "POST", body: JSON.stringify({ enabled: !enabled }) });
    if (r.ok) {
      setEnabled(!enabled);
      flash("ok", !enabled ? "MCP ligado." : "MCP desligado: todos os links param de funcionar até você religar.");
      loadData();
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await panelFetch("/api/admin/mcp/tokens", {
        method: "POST",
        body: JSON.stringify({ ...form, expiresInDays: Number(form.expiresInDays) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        flash("err", d.error || "Não foi possível criar o token.");
      } else {
        setCreatedLink({ link: d.link, name: form.name });
        setForm((f) => ({ ...f, name: "", allowedIps: "" }));
        loadData();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (id: string) => {
    const r = await panelFetch(`/api/admin/mcp/tokens?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    setConfirmRevoke(null);
    if (r.ok) {
      flash("ok", "Token revogado. O link dele parou de funcionar.");
      loadData();
    }
  };

  const copy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 2500);
  };

  const tokenNameById = (scope: string) => {
    const id = scope.startsWith("MCP:") ? scope.slice(4) : "";
    return tokens.find((t) => t.id === id)?.name || "";
  };

  const visibleLogs = logFilter ? logs.filter((l) => l.scope === `MCP:${logFilter}`) : logs;

  const Banner = () =>
    msg ? (
      <div className={`p-3.5 rounded-xl text-sm font-bold border ${msg.type === "ok" ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300" : "bg-red-500/15 border-red-500/30 text-red-300"}`}>
        {msg.text}
      </div>
    ) : null;

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-10 h-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // ── Tela 1: código de acesso ainda não definido ──
  if (!pinConfigured) {
    return (
      <div className="max-w-md mx-auto mt-10 space-y-4">
        <h1 className="text-2xl font-black text-white">Central MCP</h1>
        <Banner />
        {isOwner ? (
          <form onSubmit={handleSavePin} className="bg-gray-900 border border-gray-800 rounded-2xl p-6 space-y-4">
            <p className="text-sm text-gray-300">
              Defina o <strong className="text-white">código de acesso</strong> da central MCP. Ele será pedido, junto com um código enviado por e-mail, toda vez que alguém abrir esta tela.
            </p>
            <input type="password" inputMode="numeric" value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 12))} placeholder="Novo código (6 a 12 números)" className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 text-white font-mono tracking-widest outline-none focus:border-emerald-500" />
            <input type="password" inputMode="numeric" value={newPin2} onChange={(e) => setNewPin2(e.target.value.replace(/\D/g, "").slice(0, 12))} placeholder="Repita o código" className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 text-white font-mono tracking-widest outline-none focus:border-emerald-500" />
            <button type="submit" disabled={busy || newPin.length < 6} className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold py-3 rounded-lg">
              {busy ? "Salvando..." : "Salvar código de acesso"}
            </button>
          </form>
        ) : (
          <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6 text-sm text-gray-300">
            A central MCP ainda não tem código de acesso. Peça para a conta proprietária configurar.
          </div>
        )}
      </div>
    );
  }

  // ── Tela 2: bloqueada (código de acesso + código por e-mail) ──
  if (!session) {
    return (
      <div className="max-w-md mx-auto mt-10 space-y-4">
        <h1 className="text-2xl font-black text-white">Central MCP</h1>
        <Banner />
        <form onSubmit={handleUnlock} className="bg-gray-900 border border-gray-800 rounded-2xl p-6 space-y-4">
          <p className="text-sm text-gray-300">
            Digite o código de acesso. Em seguida enviaremos um código de 6 dígitos para o seu e-mail.
          </p>
          <input type="password" inputMode="numeric" autoFocus value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 12))} placeholder="Código de acesso" className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 text-white font-mono text-lg tracking-[0.4em] text-center outline-none focus:border-emerald-500" />
          <button type="submit" disabled={busy || pin.length < 6} className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold py-3 rounded-lg">
            {busy ? "Verificando..." : "Continuar"}
          </button>
          <p className="text-[11px] text-gray-500">A central fecha sozinha após 20 minutos. 5 erros seguidos bloqueiam por 15 minutos e avisam o proprietário.</p>
        </form>
      </div>
    );
  }

  // ── Tela 3: central desbloqueada ──
  const activeTokens = tokens.filter((t) => tokenStatus(t).label === "Ativo").length;

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-white">Central MCP</h1>
          <p className="text-sm text-gray-400 mt-1">
            Conecte o Claude (ou outro assistente) ao sistema com um link individual por pessoa. Cada uso fica registrado.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handleToggle} className={`px-4 py-2 rounded-lg text-sm font-bold ${enabled ? "bg-emerald-600/20 text-emerald-300 border border-emerald-600/40" : "bg-red-600/20 text-red-300 border border-red-600/40"}`}>
            {enabled ? "MCP ligado" : "MCP desligado"}
          </button>
          <button onClick={lock} className="px-4 py-2 rounded-lg text-sm font-bold bg-gray-800 text-gray-300 hover:bg-gray-700">
            Bloquear central
          </button>
        </div>
      </div>

      <Banner />

      {/* Link recém-criado (mostrado uma única vez) */}
      {createdLink && (
        <section className="bg-emerald-950/40 border-2 border-emerald-600 rounded-2xl p-5 space-y-4">
          <div>
            <h2 className="text-white font-black">Link MCP de &ldquo;{createdLink.name}&rdquo;</h2>
            <p className="text-xs text-emerald-200/80 mt-1">
              Copie agora: por segurança, o link completo não será mostrado de novo. Quem tiver este link acessa o sistema em nome deste usuário.
            </p>
          </div>
          <div className="flex gap-2">
            <code className="flex-1 bg-black/60 text-emerald-200 text-xs font-mono px-3 py-2.5 rounded-lg break-all">{createdLink.link}</code>
            <button onClick={() => copy(createdLink.link, "link")} className="px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0">
              {copied === "link" ? "Copiado" : "Copiar link"}
            </button>
          </div>
          <div className="grid md:grid-cols-2 gap-3 text-xs text-gray-300">
            <div className="bg-gray-900/80 rounded-xl p-3 space-y-1.5">
              <p className="font-bold text-white">Claude (site ou app)</p>
              <p>Configurações → Conectores → Adicionar conector personalizado → cole o link acima.</p>
            </div>
            <div className="bg-gray-900/80 rounded-xl p-3 space-y-1.5">
              <p className="font-bold text-white">Claude Desktop (arquivo de configuração)</p>
              <pre className="bg-black/60 rounded-lg p-2 text-[10px] overflow-x-auto">{JSON.stringify({ mcpServers: { "europcar-brasil": { command: "npx", args: ["-y", "mcp-remote", createdLink.link] } } }, null, 2)}</pre>
              <button onClick={() => copy(JSON.stringify({ mcpServers: { "europcar-brasil": { command: "npx", args: ["-y", "mcp-remote", createdLink.link] } } }, null, 2), "json")} className="text-emerald-300 font-bold hover:underline">
                {copied === "json" ? "Copiado" : "Copiar configuração"}
              </button>
            </div>
          </div>
          <button onClick={() => setCreatedLink(null)} className="text-xs font-bold text-gray-300 hover:text-white">
            Já copiei, fechar
          </button>
        </section>
      )}

      <div className="grid xl:grid-cols-5 gap-6">
        {/* Criar token */}
        <form onSubmit={handleCreate} className="xl:col-span-2 bg-gray-900 border border-gray-800 rounded-2xl p-5 space-y-3">
          <h2 className="text-white font-bold">Criar link para um usuário</h2>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Nome do link</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder='Ex.: "Claude do Matheus"' className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-500" />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Usuário dono do link</label>
            <select value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-500">
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.name || u.email} — {u.email}</option>
              ))}
            </select>
            <p className="text-[11px] text-gray-500 mt-1">Somente administradores ativos. Se a pessoa for bloqueada ou perder o perfil de admin, o link para na hora.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-gray-400 mb-1">Permissão</label>
              <select value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-sm text-white outline-none">
                <option value="READ">Somente consulta</option>
                <option value="WRITE">Consulta + ações</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">Validade</label>
              <select value={form.expiresInDays} onChange={(e) => setForm({ ...form, expiresInDays: e.target.value })} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-sm text-white outline-none">
                <option value="7">7 dias</option>
                <option value="30">30 dias</option>
                <option value="90">90 dias</option>
                <option value="180">180 dias</option>
                <option value="365">1 ano</option>
                <option value="0">Sem expiração</option>
              </select>
            </div>
          </div>
          {form.scope === "WRITE" && (
            <p className="text-[11px] text-amber-300 bg-amber-950/40 border border-amber-800 rounded-lg p-2.5">
              Consulta + ações permite cancelar e alterar reservas, reenviar e-mails, criar/pausar cupons, ligar popups e mudar o markup. Cada ação avisa o e-mail do proprietário.
            </p>
          )}
          <div>
            <label className="block text-xs text-gray-400 mb-1">IPs liberados (opcional)</label>
            <input value={form.allowedIps} onChange={(e) => setForm({ ...form, allowedIps: e.target.value })} placeholder="Ex.: 177.20.10.5, 200.150.0.0/24" className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-sm text-white font-mono outline-none focus:border-emerald-500" />
            <p className="text-[11px] text-gray-500 mt-1">Em branco = qualquer IP. Para o Claude no site, deixe em branco (ele chama de servidores da Anthropic).</p>
          </div>
          <button type="submit" disabled={busy || !form.name.trim() || !form.userId} className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold py-3 rounded-lg text-sm">
            {busy ? "Criando..." : "Gerar link MCP"}
          </button>
        </form>

        {/* Lista de tokens */}
        <section className="xl:col-span-3 bg-gray-900 border border-gray-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-white font-bold">Links emitidos</h2>
            <span className="text-xs text-gray-400">{activeTokens} ativo{activeTokens === 1 ? "" : "s"} de {tokens.length}</span>
          </div>
          {tokens.length === 0 ? (
            <p className="text-sm text-gray-500 py-6 text-center">Nenhum link criado ainda.</p>
          ) : (
            <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
              {tokens.map((t) => {
                const st = tokenStatus(t);
                return (
                  <div key={t.id} className="bg-gray-950/70 border border-gray-800 rounded-xl p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${st.cls}`}>{st.label}</span>
                        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${t.scope === "WRITE" ? "bg-amber-500/15 text-amber-300 border-amber-500/30" : "bg-sky-500/15 text-sky-300 border-sky-500/30"}`}>
                          {t.scope === "WRITE" ? "Consulta + ações" : "Somente consulta"}
                        </span>
                        <strong className="text-sm text-white truncate">{t.name}</strong>
                      </div>
                      <div className="flex items-center gap-2">
                        <button onClick={() => setLogFilter(logFilter === t.id ? "" : t.id)} className="text-xs font-bold text-gray-300 hover:text-white px-2 py-1 rounded bg-gray-800">
                          {logFilter === t.id ? "Ver todos os logs" : "Ver logs"}
                        </button>
                        {!t.revokedAt && (confirmRevoke === t.id ? (
                          <>
                            <button onClick={() => handleRevoke(t.id)} className="text-xs font-bold text-white px-2 py-1 rounded bg-red-600 hover:bg-red-500">Confirmar</button>
                            <button onClick={() => setConfirmRevoke(null)} className="text-xs font-bold text-gray-300 px-2 py-1 rounded bg-gray-800">Cancelar</button>
                          </>
                        ) : (
                          <button onClick={() => setConfirmRevoke(t.id)} className="text-xs font-bold text-red-300 px-2 py-1 rounded bg-red-950/60 hover:bg-red-900/70">Revogar</button>
                        ))}
                      </div>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-x-4 gap-y-0.5 text-[11px] text-gray-400">
                      <span>Usuário: <span className="text-gray-200">{t.userEmail}</span></span>
                      <span>Link: <span className="font-mono text-gray-300">{baseUrl}/{t.tokenPrefix}…</span></span>
                      <span>Criado: {fmt(t.createdAt)} por {t.createdBy}</span>
                      <span>Expira: {t.expiresAt ? fmt(t.expiresAt) : "nunca"}</span>
                      <span>Último uso: {fmt(t.lastUsedAt)}{t.lastUsedIp ? ` · ${t.lastUsedIp}` : ""}</span>
                      <span>Chamadas: {t.useCount}{t.allowedIps ? ` · IPs: ${t.allowedIps}` : ""}</span>
                      {t.revokedAt && <span className="text-red-300">Revogado em {fmt(t.revokedAt)} por {t.revokedBy}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Log de segurança */}
      <section className="bg-gray-900 border border-gray-800 rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-white font-bold">
            Log de segurança {logFilter ? `— ${tokens.find((t) => t.id === logFilter)?.name || ""}` : "(últimos 30 dias)"}
          </h2>
          <button onClick={loadData} className="text-xs font-bold text-gray-300 hover:text-white px-3 py-1.5 rounded bg-gray-800">Atualizar</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-gray-500 border-b border-gray-800 text-left">
                <th className="py-2 pr-3 font-semibold">Quando</th>
                <th className="py-2 pr-3 font-semibold">Evento</th>
                <th className="py-2 pr-3 font-semibold">Usuário</th>
                <th className="py-2 pr-3 font-semibold">Link</th>
                <th className="py-2 pr-3 font-semibold">Ferramenta / detalhe</th>
                <th className="py-2 pr-3 font-semibold">IP</th>
              </tr>
            </thead>
            <tbody>
              {visibleLogs.map((l) => {
                const m = l.metadata || {};
                const bad = l.event === "MCP_AUTH_FAILED" || l.event === "MCP_PIN_FAILED" || m.sucesso === false;
                return (
                  <tr key={l.id} className="border-b border-gray-800/60">
                    <td className="py-2 pr-3 text-gray-400 whitespace-nowrap">{fmt(l.at)}</td>
                    <td className={`py-2 pr-3 font-bold whitespace-nowrap ${bad ? "text-red-300" : l.event === "MCP_WRITE_ACTION" ? "text-amber-300" : "text-gray-200"}`}>
                      {EVENT_LABEL[l.event] || l.event}
                    </td>
                    <td className="py-2 pr-3 text-gray-300">{l.email}</td>
                    <td className="py-2 pr-3 text-gray-400">{m.token || tokenNameById(l.scope) || "—"}</td>
                    <td className="py-2 pr-3 text-gray-300 max-w-[360px]">
                      {m.ferramenta ? <span className="font-mono">{m.ferramenta}</span> : null}
                      {m.erro ? <span className="text-red-300"> · {String(m.erro).slice(0, 140)}</span> : null}
                      {m.motivo ? <span className="text-red-300">{m.motivo}</span> : null}
                      {m.argumentos && Object.keys(m.argumentos).length > 0 ? (
                        <span className="text-gray-500"> · {JSON.stringify(m.argumentos).slice(0, 140)}</span>
                      ) : null}
                    </td>
                    <td className="py-2 pr-3 font-mono text-gray-400 whitespace-nowrap">{l.ip || "—"}</td>
                  </tr>
                );
              })}
              {visibleLogs.length === 0 && (
                <tr><td colSpan={6} className="py-6 text-center text-gray-500">Nenhum registro.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Ferramentas disponíveis */}
      <section className="bg-gray-900 border border-gray-800 rounded-2xl p-5 space-y-3">
        <h2 className="text-white font-bold">Ferramentas disponíveis ({tools.length})</h2>
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {tools.map((t) => (
            <div key={t.name} className="bg-gray-950/70 border border-gray-800 rounded-xl p-3">
              <div className="flex items-center justify-between gap-2 mb-1">
                <code className="text-xs font-bold text-white">{t.name}</code>
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${t.kind === "WRITE" ? "bg-amber-500/15 text-amber-300" : "bg-sky-500/15 text-sky-300"}`}>
                  {t.kind === "WRITE" ? "Ação" : "Consulta"}
                </span>
              </div>
              <p className="text-[11px] text-gray-400 leading-snug line-clamp-3">{t.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Trocar código de acesso */}
      {isOwner && (
        <section className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
          {!showChangePin ? (
            <button onClick={() => setShowChangePin(true)} className="text-sm font-bold text-gray-300 hover:text-white">Trocar código de acesso da central</button>
          ) : (
            <form onSubmit={handleSavePin} className="grid md:grid-cols-4 gap-3 items-end">
              <input type="password" inputMode="numeric" value={currentPin} onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, "").slice(0, 12))} placeholder="Código atual" className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-white font-mono outline-none" />
              <input type="password" inputMode="numeric" value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 12))} placeholder="Novo código" className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-white font-mono outline-none" />
              <input type="password" inputMode="numeric" value={newPin2} onChange={(e) => setNewPin2(e.target.value.replace(/\D/g, "").slice(0, 12))} placeholder="Repita o novo" className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-white font-mono outline-none" />
              <div className="flex gap-2">
                <button type="submit" disabled={busy} className="flex-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold py-2.5 rounded-lg text-sm">Salvar</button>
                <button type="button" onClick={() => setShowChangePin(false)} className="px-3 bg-gray-800 text-gray-300 rounded-lg text-sm font-bold">Cancelar</button>
              </div>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
