"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type TabId =
  | "dashboard"
  | "pages"
  | "destinations"
  | "articles"
  | "redirects"
  | "audit"
  | "settings";

export default function PainelSeoPage() {
  const [tab, setTab] = useState<TabId>("dashboard");
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ msg: string; type: "ok" | "err" } | null>(null);

  const [overview, setOverview] = useState<any>(null);
  const [pages, setPages] = useState<any[]>([]);
  const [destinations, setDestinations] = useState<any[]>([]);
  const [stations, setStations] = useState<any[]>([]);
  const [articles, setArticles] = useState<any[]>([]);
  const [redirects, setRedirects] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [destStatusFilter, setDestStatusFilter] = useState<"ALL" | "ACTIVE" | "ARCHIVED">("ALL");
  const [showStationForm, setShowStationForm] = useState(false);
  const [stationForm, setStationForm] = useState({
    slug: "",
    stationCode: "",
    name: "",
    address: "",
    city: "",
    state: "",
    postalCode: "",
    country: "BR",
    phone: "",
    opens: "07:00",
    closes: "22:00",
    pickupInfo: "",
    returnInfo: "",
    servicesText: "Retirada Aeroporto, Atendimento Europcar",
    status: "PUBLISHED",
  });

  // Form states
  const [pageForm, setPageForm] = useState({
    id: "",
    adminName: "",
    title: "",
    slug: "",
    locale: "pt-BR",
    h1: "",
    subtitle: "",
    content: "<p>Conteúdo comercial verificado Europcar Brasil.</p>",
    metaTitle: "",
    metaDescription: "",
    canonicalUrl: "",
    indexable: true,
    follow: true,
    bookingStationCode: "",
    bookingStationName: "",
    ctaLabel: "Simular reserva",
    status: "DRAFT",
    scheduledAt: "",
  });
  const [selectedVersions, setSelectedVersions] = useState<any[]>([]);
  const [redirectForm, setRedirectForm] = useState({
    sourcePath: "",
    targetUrl: "",
    statusCode: 301,
    reason: "",
  });
  const [auditRunning, setAuditRunning] = useState(false);

  const notify = (msg: string, type: "ok" | "err" = "ok") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, pgRes, dsRes, arRes, rdRes] = await Promise.all([
        fetch("/api/admin/seo/overview", { cache: "no-store" }),
        fetch("/api/admin/seo/pages", { cache: "no-store" }),
        fetch("/api/admin/seo/destinations", { cache: "no-store" }),
        fetch("/api/admin/seo/articles", { cache: "no-store" }),
        fetch("/api/admin/seo/redirects", { cache: "no-store" }),
      ]);
      if (ovRes.ok) setOverview(await ovRes.json());
      if (pgRes.ok) setPages((await pgRes.json()).pages || []);
      if (dsRes.ok) {
        const dJson = await dsRes.json();
        setDestinations(dJson.destinations || []);
        setStations(dJson.stations || []);
      }
      if (arRes.ok) setArticles((await arRes.json()).articles || []);
      if (rdRes.ok) setRedirects((await rdRes.json()).redirects || []);
    } catch {
      notify("Erro ao carregar dados do módulo SEO & GEO.", "err");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filteredDestinations = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return destinations.filter((d) => {
      const isPublished = d.status === "PUBLISHED" && d.indexable !== false;
      if (destStatusFilter === "ACTIVE" && !isPublished) return false;
      if (destStatusFilter === "ARCHIVED" && isPublished) return false;
      if (!q) return true;
      return (
        String(d.slug || "").toLowerCase().includes(q) ||
        String(d.country || "").toLowerCase().includes(q) ||
        String(d.city || "").toLowerCase().includes(q) ||
        String(d.stationCode || "").toLowerCase().includes(q)
      );
    });
  }, [destinations, searchQuery, destStatusFilter]);

  const filteredPages = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return pages.filter((p) => {
      if (statusFilter && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(p.title || "").toLowerCase().includes(q) ||
        String(p.slug || "").toLowerCase().includes(q)
      );
    });
  }, [pages, searchQuery, statusFilter]);

  const handleSavePage = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const url = pageForm.id ? `/api/admin/seo/pages/${pageForm.id}` : "/api/admin/seo/pages";
      const method = pageForm.id ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pageForm),
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || "Falha ao salvar página.", "err");
        return;
      }
      notify("Página SEO salva com histórico de revisão.");
      setPageForm({
        id: "",
        adminName: "",
        title: "",
        slug: "",
        locale: "pt-BR",
        h1: "",
        subtitle: "",
        content: "<p>Conteúdo comercial verificado Europcar Brasil.</p>",
        metaTitle: "",
        metaDescription: "",
        canonicalUrl: "",
        indexable: true,
        follow: true,
        bookingStationCode: "",
        bookingStationName: "",
        ctaLabel: "Simular reserva",
        status: "DRAFT",
        scheduledAt: "",
      });
      setSelectedVersions([]);
      loadAll();
    } catch {
      notify("Erro de rede ao salvar página.", "err");
    }
  };

  const loadPageForEdit = async (id: string) => {
    const res = await fetch(`/api/admin/seo/pages/${id}`, { cache: "no-store" });
    if (!res.ok) return;
    const { page } = await res.json();
    setPageForm({
      id: page.id,
      adminName: page.adminName || "",
      title: page.title || "",
      slug: page.slug || "",
      locale: page.locale || "pt-BR",
      h1: page.h1 || "",
      subtitle: page.subtitle || "",
      content: page.content || "",
      metaTitle: page.metaTitle || "",
      metaDescription: page.metaDescription || "",
      canonicalUrl: page.canonicalUrl || "",
      indexable: page.indexable !== false,
      follow: page.follow !== false,
      bookingStationCode: page.bookingStationCode || "",
      bookingStationName: page.bookingStationName || "",
      ctaLabel: page.ctaLabel || "",
      status: page.status || "DRAFT",
      scheduledAt: page.scheduledAt ? String(page.scheduledAt).slice(0, 16) : "",
    });
    setSelectedVersions(page.versions || []);
  };

  const handleRestoreVersion = async (revision: number) => {
    if (!pageForm.id) return;
    const res = await fetch(`/api/admin/seo/pages/${pageForm.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restoreRevision: revision }),
    });
    if (res.ok) {
      notify(`Revisão #${revision} restaurada!`);
      loadPageForEdit(pageForm.id);
      loadAll();
    }
  };

  const handleSaveRedirect = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/seo/redirects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(redirectForm),
    });
    const json = await res.json();
    if (!res.ok) {
      notify(json.error || "Erro ao cadastrar redirecionamento.", "err");
      return;
    }
    notify("Redirecionamento salvo com validação anti-loop.");
    setRedirectForm({ sourcePath: "", targetUrl: "", statusCode: 301, reason: "" });
    loadAll();
  };

  const handleDeleteRedirect = async (id: string) => {
    await fetch(`/api/admin/seo/redirects?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    notify("Redirecionamento removido.");
    loadAll();
  };

  const handleRunAudit = async () => {
    setAuditRunning(true);
    try {
      const res = await fetch("/api/admin/seo/audit", { method: "POST" });
      if (res.ok) {
        notify("Auditoria técnica concluída.");
        loadAll();
      } else {
        notify("Falha ao executar auditoria.", "err");
      }
    } finally {
      setAuditRunning(false);
    }
  };

  const handleSaveSettings = async (nextSettings: any) => {
    const res = await fetch("/api/admin/seo/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(nextSettings),
    });
    if (res.ok) {
      notify("Configurações SEO & Política de Crawlers atualizadas.");
      loadAll();
    } else {
      notify("Permissão insuficiente ou erro ao salvar.", "err");
    }
  };

  const resetStationForm = () => {
    setStationForm({
      slug: "",
      stationCode: "",
      name: "",
      address: "",
      city: "",
      state: "",
      postalCode: "",
      country: "BR",
      phone: "",
      opens: "07:00",
      closes: "22:00",
      pickupInfo: "",
      returnInfo: "",
      servicesText: "Retirada Aeroporto, Atendimento Europcar",
      status: "PUBLISHED",
    });
  };

  const handleSaveStation = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/seo/stations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(stationForm),
    });
    const json = await res.json();
    if (!res.ok) {
      notify(json.error || "Erro ao salvar unidade.", "err");
      return;
    }
    notify(`Unidade ${stationForm.stationCode.toUpperCase()} salva com sucesso.`);
    resetStationForm();
    setShowStationForm(false);
    loadAll();
  };

  const handleEditStation = (s: any) => {
    const oh = Array.isArray(s.openingHours) && s.openingHours[0] ? s.openingHours[0] : null;
    setStationForm({
      slug: s.slug || "",
      stationCode: s.stationCode || "",
      name: s.name || "",
      address: s.address || "",
      city: s.city || "",
      state: s.state || "",
      postalCode: s.postalCode || "",
      country: s.country || "BR",
      phone: s.phone || "",
      opens: oh?.opens || "07:00",
      closes: oh?.closes || "22:00",
      pickupInfo: s.pickupInfo || "",
      returnInfo: s.returnInfo || "",
      servicesText: Array.isArray(s.services) ? s.services.join(", ") : "",
      status: s.status || "PUBLISHED",
    });
    setShowStationForm(true);
  };

  const handleToggleStationStatus = async (s: any) => {
    const isActive = s.status === "PUBLISHED" && s.indexable !== false;
    const nextStatus = isActive ? "ARCHIVED" : "PUBLISHED";
    const res = await fetch("/api/admin/seo/stations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug: s.slug, status: nextStatus, indexable: nextStatus === "PUBLISHED" }),
    });
    const json = await res.json();
    if (!res.ok) {
      notify(json.error || "Erro ao atualizar status da unidade.", "err");
      return;
    }
    notify(
      nextStatus === "PUBLISHED"
        ? `Unidade ${s.stationCode} ATIVADA no site.`
        : `Unidade ${s.stationCode} DESATIVADA (retorna 404).`
    );
    loadAll();
  };

  const handleDeleteStation = async (s: any) => {
    if (!window.confirm(`Deseja realmente excluir/desativar a unidade ${s.name} (${s.stationCode})? Ela deixará de aparecer em /unidades e /filiais e retornará 404.`)) {
      return;
    }
    const res = await fetch(`/api/admin/seo/stations?slug=${encodeURIComponent(s.slug)}`, {
      method: "DELETE",
    });
    const json = await res.json();
    if (!res.ok) {
      notify(json.error || "Erro ao excluir unidade.", "err");
      return;
    }
    notify(`Unidade ${s.stationCode} removida do site (404).`);
    loadAll();
  };

  const handleToggleDestinationStatus = async (d: any) => {
    const isActive = d.status === "PUBLISHED" && d.indexable !== false;
    const nextStatus = isActive ? "ARCHIVED" : "PUBLISHED";
    const res = await fetch("/api/admin/seo/destinations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slug: d.slug,
        locale: d.locale,
        status: nextStatus,
        indexable: nextStatus === "PUBLISHED",
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      notify(json.error || "Erro ao atualizar status do destino.", "err");
      return;
    }
    notify(
      nextStatus === "PUBLISHED"
        ? `Destino ${d.slug} (${d.locale}) REATIVADO no site.`
        : `Destino ${d.slug} (${d.locale}) DESATIVADO (retorna 404).`
    );
    loadAll();
  };

  const exportCsvInventory = () => {
    const rows = [
      ["Tipo", "Slug", "Idioma", "MetaTitle", "Indexavel", "Status"].join(";"),
      ...destinations.map((d) => ["Destino", d.slug, d.locale, `"${d.metaTitle}"`, d.indexable !== false && d.status === "PUBLISHED" ? "Sim" : "Nao", d.status || "PUBLISHED"].join(";")),
      ...stations.map((s) => ["Unidade", s.slug, s.locale, `"${s.metaTitle}"`, s.indexable !== false && s.status === "PUBLISHED" ? "Sim" : "Nao", s.status || "PUBLISHED"].join(";")),
      ...articles.map((a) => ["GuiaGEO", a.slug, a.locale, `"${a.metaTitle}"`, "Sim", "PUBLISHED"].join(";")),
      ...pages.map((p) => ["PaginaCMS", p.slug, p.locale, `"${p.metaTitle}"`, p.indexable ? "Sim" : "Nao", p.status].join(";")),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `europcar-seo-inventario-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading && !overview) {
    return (
      <div className="flex justify-center py-12">
        <div className="w-8 h-8 border-4 border-green-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const stats = overview?.stats || {};
  const gsc = overview?.searchConsole || {};
  const audit = overview?.latestAudit || {};
  const settings = overview?.settings || {};

  return (
    <div className="max-w-7xl space-y-6">
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 px-5 py-3 rounded-xl shadow-2xl text-sm font-bold ${
            toast.type === "ok" ? "bg-green-600 text-white" : "bg-red-600 text-white"
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">🔎 EUROPCAR SEO &amp; GEO ENGINE</h1>
          <p className="text-sm text-gray-400 mt-1">
            Infraestrutura orgânica, páginas comerciais, SEO Local, multilíngue (EN/ES), Search Console e GEO
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportCsvInventory}
            className="bg-gray-800 hover:bg-gray-700 text-white text-xs font-bold px-4 py-2.5 rounded-lg border border-gray-700"
          >
            ⬇ Exportar Inventário CSV
          </button>
          <a
            href="/sitemap.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="bg-gray-800 hover:bg-gray-700 text-green-400 text-xs font-bold px-4 py-2.5 rounded-lg border border-gray-700"
          >
            🗺️ Ver /sitemap.xml
          </a>
          <button
            type="button"
            onClick={handleRunAudit}
            disabled={auditRunning}
            className="bg-[#008d36] hover:bg-green-700 text-white text-xs font-bold px-4 py-2.5 rounded-lg disabled:opacity-50"
          >
            {auditRunning ? "Auditando..." : "⚡ Executar Auditoria"}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-gray-900 p-1.5 rounded-xl border border-gray-800">
        {(
          [
            ["dashboard", "Dashboard & GSC"],
            ["pages", "Gerenciador de Páginas"],
            ["destinations", "Destinos & Unidades"],
            ["articles", "Central GEO (Guias)"],
            ["redirects", "Redirecionamentos"],
            ["audit", "Auditoria & Sitemap"],
            ["settings", "Config & Crawlers IA"],
          ] as Array<[TabId, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
              tab === id ? "bg-[#008d36] text-white" : "text-gray-400 hover:text-white hover:bg-gray-800"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB: DASHBOARD */}
      {tab === "dashboard" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
              <span className="text-xs text-gray-400 block">SEO Health Score (Interno)</span>
              <span className="text-2xl font-black text-green-400">{stats.healthScore ?? 0}/100</span>
              <span className="text-[11px] text-gray-500 block mt-1">
                P0: {stats.p0Count ?? 0} · P1: {stats.p1Count ?? 0} · P2: {stats.p2Count ?? 0}
              </span>
            </div>
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
              <span className="text-xs text-gray-400 block">Páginas Públicas / Elegíveis</span>
              <span className="text-2xl font-black text-white">
                {stats.totalPublicPages ?? 0} / {stats.eligibleForIndexation ?? 0}
              </span>
              <span className="text-[11px] text-gray-500 block mt-1">
                Noindex CMS: {stats.noindexPages ?? 0} · Rascunhos: {stats.draftCount ?? 0}
              </span>
            </div>
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
              <span className="text-xs text-gray-400 block">Destinos, Unidades &amp; Guias</span>
              <span className="text-2xl font-black text-blue-400">
                {stats.destinationsCount ?? 0} / {stats.stationsCount ?? 0} / {stats.articlesCount ?? 0}
              </span>
              <span className="text-[11px] text-gray-500 block mt-1">
                Redirects ativos: {stats.activeRedirects ?? 0}
              </span>
            </div>
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
              <span className="text-xs text-gray-400 block">Search Console</span>
              <span className={`text-sm font-black block mt-1 ${gsc.connected ? "text-green-400" : "text-amber-300"}`}>
                {gsc.connected ? "✓ Conectado" : "Aguardando credenciais API"}
              </span>
              <span className="text-[11px] text-gray-500 block mt-1">
                Verificado: {gsc.verifiedProperty || "https://europcar.com.br/"}
              </span>
            </div>
          </div>

          <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
            <h2 className="text-sm font-bold text-white mb-2">📊 Desempenho Search Console</h2>
            {gsc.latestSnapshot ? (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                <div><span className="text-gray-400 block">Cliques</span><strong className="text-white text-lg">{gsc.latestSnapshot.clicks}</strong></div>
                <div><span className="text-gray-400 block">Impressões</span><strong className="text-white text-lg">{gsc.latestSnapshot.impressions}</strong></div>
                <div><span className="text-gray-400 block">CTR</span><strong className="text-white text-lg">{(gsc.latestSnapshot.ctr * 100).toFixed(2)}%</strong></div>
                <div><span className="text-gray-400 block">Posição Média</span><strong className="text-white text-lg">{gsc.latestSnapshot.avgPosition.toFixed(1)}</strong></div>
              </div>
            ) : (
              <p className="text-xs text-amber-300">
                {gsc.reason || "Dados do Search Console ainda não sincronizados — não exibimos zeros fictícios."}
              </p>
            )}
          </div>

          <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
            <h2 className="text-sm font-bold text-white mb-3">🕒 Histórico Recente de Alterações</h2>
            {(overview?.recentLogs || []).length === 0 ? (
              <p className="text-xs text-gray-500">Nenhuma alteração registrada ainda.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {overview.recentLogs.map((l: any) => (
                  <div key={l.id} className="flex justify-between border-b border-gray-800 pb-2 text-gray-300">
                    <span><strong>{l.action}</strong> — {l.diffSummary || l.entityType}</span>
                    <span className="text-gray-500">{l.actorEmail} · {new Date(l.createdAt).toLocaleString("pt-BR")}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: PAGES MANAGER */}
      {tab === "pages" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleSavePage} className="lg:col-span-2 bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">
                {pageForm.id ? "✏️ Editar Página Comercial" : "➕ Nova Página Comercial (/p/[slug])"}
              </h2>
              {pageForm.id && (
                <button
                  type="button"
                  onClick={() => {
                    setPageForm({ ...pageForm, id: "" });
                    setSelectedVersions([]);
                  }}
                  className="text-gray-400 hover:text-white underline"
                >
                  Limpar seleção
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                placeholder="Título público"
                value={pageForm.title}
                onChange={(e) => setPageForm({ ...pageForm, title: e.target.value })}
                className="bg-black/40 border border-gray-700 rounded-lg p-2.5 text-white"
              />
              <input
                required
                placeholder="Slug (ex: carros-luxo-sao-paulo)"
                value={pageForm.slug}
                onChange={(e) => setPageForm({ ...pageForm, slug: e.target.value })}
                className="bg-black/40 border border-gray-700 rounded-lg p-2.5 text-white"
              />
              <input
                placeholder="H1 principal"
                value={pageForm.h1}
                onChange={(e) => setPageForm({ ...pageForm, h1: e.target.value })}
                className="bg-black/40 border border-gray-700 rounded-lg p-2.5 text-white"
              />
              <input
                placeholder="Estação CTA opcional (ex: GRUT01)"
                value={pageForm.bookingStationCode}
                onChange={(e) => setPageForm({ ...pageForm, bookingStationCode: e.target.value.toUpperCase() })}
                className="bg-black/40 border border-gray-700 rounded-lg p-2.5 text-white"
              />
              <input
                required
                placeholder="Meta Title (45–65 caracteres)"
                value={pageForm.metaTitle}
                onChange={(e) => setPageForm({ ...pageForm, metaTitle: e.target.value })}
                className="bg-black/40 border border-gray-700 rounded-lg p-2.5 text-white sm:col-span-2"
              />
              <textarea
                required
                rows={2}
                placeholder="Meta Description (120–160 caracteres)"
                value={pageForm.metaDescription}
                onChange={(e) => setPageForm({ ...pageForm, metaDescription: e.target.value })}
                className="bg-black/40 border border-gray-700 rounded-lg p-2.5 text-white sm:col-span-2"
              />
              <textarea
                rows={4}
                placeholder="Conteúdo HTML sanitizado"
                value={pageForm.content}
                onChange={(e) => setPageForm({ ...pageForm, content: e.target.value })}
                className="bg-black/40 border border-gray-700 rounded-lg p-2.5 text-white sm:col-span-2 font-mono"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-center">
              <select
                value={pageForm.status}
                onChange={(e) => setPageForm({ ...pageForm, status: e.target.value })}
                className="bg-black/40 border border-gray-700 rounded-lg p-2.5 text-white"
              >
                <option value="DRAFT">Rascunho</option>
                <option value="IN_REVIEW">Em revisão</option>
                <option value="APPROVED">Aprovado</option>
                <option value="SCHEDULED">Agendado</option>
                <option value="PUBLISHED">Publicado</option>
              </select>
              <input
                type="datetime-local"
                value={pageForm.scheduledAt}
                onChange={(e) => setPageForm({ ...pageForm, scheduledAt: e.target.value })}
                className="bg-black/40 border border-gray-700 rounded-lg p-2.5 text-white"
              />
              <label className="flex items-center gap-2 text-gray-300">
                <input
                  type="checkbox"
                  checked={pageForm.indexable}
                  onChange={(e) => setPageForm({ ...pageForm, indexable: e.target.checked })}
                />
                Indexável
              </label>
              <button
                type="submit"
                className="bg-[#008d36] hover:bg-green-700 text-white font-bold py-2.5 px-4 rounded-lg"
              >
                Salvar Página
              </button>
            </div>

            {/* SERP Preview */}
            <div className="bg-white text-left rounded-xl p-4 text-gray-900">
              <span className="text-[10px] font-bold uppercase text-gray-400 block mb-1">Prévia SERP Google</span>
              <p className="text-xs text-[#202124]">https://europcar.com.br/p/{pageForm.slug || "sua-pagina"}</p>
              <p className="text-base text-[#1a0dab] font-medium truncate">
                {pageForm.metaTitle || pageForm.title || "Título SEO da página"}
              </p>
              <p className="text-xs text-[#4d5156] line-clamp-2">
                {pageForm.metaDescription || "Descrição comercial clara exibida nos resultados de busca."}
              </p>
            </div>
          </form>

          <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-4 text-xs">
            <h2 className="text-sm font-bold text-white">📑 Páginas Cadastradas ({filteredPages.length})</h2>
            <div className="flex gap-2">
              <input
                placeholder="Buscar..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="flex-1 bg-black/40 border border-gray-700 rounded-lg p-2 text-white"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-black/40 border border-gray-700 rounded-lg p-2 text-white"
              >
                <option value="">Todos</option>
                <option value="PUBLISHED">Publicadas</option>
                <option value="DRAFT">Rascunhos</option>
              </select>
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {filteredPages.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => loadPageForEdit(p.id)}
                  className="w-full text-left bg-black/30 hover:bg-black/50 border border-gray-800 rounded-lg p-3"
                >
                  <div className="flex justify-between font-bold text-white">
                    <span>/p/{p.slug}</span>
                    <span className="text-[10px] text-green-400">{p.status}</span>
                  </div>
                  <p className="text-gray-400 truncate mt-1">{p.title}</p>
                </button>
              ))}
              {filteredPages.length === 0 && <p className="text-gray-500">Nenhuma página CMS criada ainda.</p>}
            </div>

            {selectedVersions.length > 0 && (
              <div className="pt-3 border-t border-gray-800">
                <h3 className="font-bold text-white mb-2">Versões desta página</h3>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {selectedVersions.map((v) => (
                    <div key={v.id} className="flex items-center justify-between text-[11px] text-gray-400">
                      <span>Rev #{v.revision} — {v.changeNote}</span>
                      <button
                        type="button"
                        onClick={() => handleRestoreVersion(v.revision)}
                        className="text-green-400 hover:underline font-bold"
                      >
                        Restaurar
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: DESTINATIONS & STATIONS */}
      {tab === "destinations" && (
        <div className="space-y-4">
          <div className="bg-emerald-950/30 border border-emerald-800/50 rounded-xl px-4 py-3 text-xs text-emerald-200">
            <strong>Controle de lojas ativas:</strong> somente unidades e destinos com status <strong>ATIVA</strong> aparecem em <code>/unidades</code>, <code>/filiais</code>, <code>/aluguel-de-carros</code>, <code>/sitemap.xml</code> e <code>/llms.txt</code>. Ao desativar ou excluir, a URL passa a retornar <strong>404 imediatamente</strong>.
          </div>

          <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white">📍 Unidades / Lojas Oficiais ({stations.length})</h2>
                <p className="text-[11px] text-gray-400">
                  {stations.filter((s) => s.status === "PUBLISHED" && s.indexable !== false).length} ativa(s) · {stations.filter((s) => !(s.status === "PUBLISHED" && s.indexable !== false)).length} desativada(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (showStationForm) {
                    setShowStationForm(false);
                    resetStationForm();
                  } else {
                    resetStationForm();
                    setShowStationForm(true);
                  }
                }}
                className="bg-[#008d36] hover:bg-green-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg transition-colors"
              >
                {showStationForm ? "Cancelar" : "+ Nova Unidade"}
              </button>
            </div>

            {showStationForm && (
              <form onSubmit={handleSaveStation} className="bg-black/40 border border-gray-700 rounded-xl p-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <input
                  required
                  placeholder="Código XRS (ex: GRUT01)"
                  value={stationForm.stationCode}
                  onChange={(e) => setStationForm({ ...stationForm, stationCode: e.target.value.toUpperCase() })}
                  className="bg-gray-950 border border-gray-700 rounded-lg p-2.5 text-white"
                />
                <input
                  required
                  placeholder="Nome da unidade"
                  value={stationForm.name}
                  onChange={(e) => setStationForm({ ...stationForm, name: e.target.value })}
                  className="bg-gray-950 border border-gray-700 rounded-lg p-2.5 text-white md:col-span-2"
                />
                <input
                  placeholder="Slug (opcional, ex: aeroporto-guarulhos-grut01)"
                  value={stationForm.slug}
                  onChange={(e) => setStationForm({ ...stationForm, slug: e.target.value })}
                  className="bg-gray-950 border border-gray-700 rounded-lg p-2.5 text-white"
                />
                <input
                  required
                  placeholder="Endereço completo"
                  value={stationForm.address}
                  onChange={(e) => setStationForm({ ...stationForm, address: e.target.value })}
                  className="bg-gray-950 border border-gray-700 rounded-lg p-2.5 text-white md:col-span-2"
                />
                <input
                  required
                  placeholder="Cidade"
                  value={stationForm.city}
                  onChange={(e) => setStationForm({ ...stationForm, city: e.target.value })}
                  className="bg-gray-950 border border-gray-700 rounded-lg p-2.5 text-white"
                />
                <input
                  placeholder="UF (ex: SP)"
                  value={stationForm.state}
                  onChange={(e) => setStationForm({ ...stationForm, state: e.target.value.toUpperCase() })}
                  className="bg-gray-950 border border-gray-700 rounded-lg p-2.5 text-white"
                />
                <input
                  placeholder="CEP"
                  value={stationForm.postalCode}
                  onChange={(e) => setStationForm({ ...stationForm, postalCode: e.target.value })}
                  className="bg-gray-950 border border-gray-700 rounded-lg p-2.5 text-white"
                />
                <input
                  required
                  placeholder="Telefone oficial"
                  value={stationForm.phone}
                  onChange={(e) => setStationForm({ ...stationForm, phone: e.target.value })}
                  className="bg-gray-950 border border-gray-700 rounded-lg p-2.5 text-white"
                />
                <input
                  placeholder="Abertura (ex: 06:00)"
                  value={stationForm.opens}
                  onChange={(e) => setStationForm({ ...stationForm, opens: e.target.value })}
                  className="bg-gray-950 border border-gray-700 rounded-lg p-2.5 text-white"
                />
                <input
                  placeholder="Fechamento (ex: 23:59)"
                  value={stationForm.closes}
                  onChange={(e) => setStationForm({ ...stationForm, closes: e.target.value })}
                  className="bg-gray-950 border border-gray-700 rounded-lg p-2.5 text-white"
                />
                <input
                  placeholder="Serviços (separados por vírgula)"
                  value={stationForm.servicesText}
                  onChange={(e) => setStationForm({ ...stationForm, servicesText: e.target.value })}
                  className="bg-gray-950 border border-gray-700 rounded-lg p-2.5 text-white md:col-span-2"
                />
                <select
                  value={stationForm.status}
                  onChange={(e) => setStationForm({ ...stationForm, status: e.target.value })}
                  className="bg-gray-950 border border-gray-700 rounded-lg p-2.5 text-white"
                >
                  <option value="PUBLISHED">ATIVA (publicada)</option>
                  <option value="ARCHIVED">DESATIVADA (404)</option>
                </select>
                <textarea
                  placeholder="Orientações de retirada"
                  value={stationForm.pickupInfo}
                  onChange={(e) => setStationForm({ ...stationForm, pickupInfo: e.target.value })}
                  className="bg-gray-950 border border-gray-700 rounded-lg p-2.5 text-white md:col-span-3"
                  rows={2}
                />
                <textarea
                  placeholder="Orientações de devolução"
                  value={stationForm.returnInfo}
                  onChange={(e) => setStationForm({ ...stationForm, returnInfo: e.target.value })}
                  className="bg-gray-950 border border-gray-700 rounded-lg p-2.5 text-white md:col-span-3"
                  rows={2}
                />
                <div className="md:col-span-3 flex justify-end gap-2">
                  <button
                    type="submit"
                    className="bg-[#008d36] hover:bg-green-700 text-white font-bold px-4 py-2 rounded-lg"
                  >
                    Salvar Unidade
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {stations.map((s) => {
                const isActive = s.status === "PUBLISHED" && s.indexable !== false;
                return (
                  <div
                    key={s.slug}
                    className={`bg-black/40 border rounded-lg p-3 space-y-2 ${
                      isActive ? "border-gray-800" : "border-red-900/60 opacity-75"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-white">{s.name}</div>
                        <div className="text-[11px] font-mono text-gray-400">
                          {s.stationCode} · /unidades/{s.slug}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded border ${
                          isActive
                            ? "bg-emerald-500/15 text-emerald-400 border-emerald-600/30"
                            : "bg-red-500/15 text-red-400 border-red-600/30"
                        }`}
                      >
                        {isActive ? "ATIVA" : "DESATIVADA (404)"}
                      </span>
                    </div>
                    <div className="text-gray-400">{s.address} · {s.phone}</div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleToggleStationStatus(s)}
                        className={`px-2.5 py-1 rounded font-bold text-[11px] border transition-colors ${
                          isActive
                            ? "bg-red-950/60 hover:bg-red-900/80 text-red-300 border-red-800/60"
                            : "bg-emerald-950/60 hover:bg-emerald-900/80 text-emerald-300 border-emerald-800/60"
                        }`}
                      >
                        {isActive ? "Desativar (404)" : "Ativar"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEditStation(s)}
                        className="px-2.5 py-1 rounded font-bold text-[11px] bg-gray-800 hover:bg-gray-700 text-gray-200 border border-gray-700"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteStation(s)}
                        className="px-2.5 py-1 rounded font-bold text-[11px] bg-gray-900 hover:bg-red-950 text-red-400 border border-gray-800"
                      >
                        Excluir
                      </button>
                      {isActive && (
                        <a
                          href={`/unidades/${s.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-green-400 hover:underline ml-auto"
                        >
                          Abrir ↗
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
              {stations.length === 0 && (
                <p className="text-gray-500">Nenhuma unidade cadastrada.</p>
              )}
            </div>
          </div>

          <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <h2 className="text-sm font-bold text-white">🌍 Destinos Nacionais, Internacionais &amp; Multilíngues ({filteredDestinations.length})</h2>
              <div className="flex flex-wrap gap-2">
                <select
                  value={destStatusFilter}
                  onChange={(e) => setDestStatusFilter(e.target.value as any)}
                  className="bg-black/40 border border-gray-700 rounded-lg p-2 text-xs text-white"
                >
                  <option value="ALL">Todos os status</option>
                  <option value="ACTIVE">Somente ativas</option>
                  <option value="ARCHIVED">Somente desativadas (404)</option>
                </select>
                <input
                  placeholder="Filtrar destino ou estação..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="bg-black/40 border border-gray-700 rounded-lg p-2 text-xs text-white"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-gray-400 border-b border-gray-800">
                  <tr>
                    <th className="py-2 pr-3">Rota</th>
                    <th className="py-2 pr-3">País / Cidade</th>
                    <th className="py-2 pr-3">Idioma</th>
                    <th className="py-2 pr-3">Estação</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-800/60 text-gray-200">
                  {filteredDestinations.map((d) => {
                    const isActive = d.status === "PUBLISHED" && d.indexable !== false;
                    const href =
                      d.locale === "en"
                        ? `/en/car-rental/${d.slug}`
                        : d.locale === "es"
                        ? `/es/alquiler-de-autos/${d.slug}`
                        : `/aluguel-de-carros/${d.slug}`;
                    return (
                      <tr key={`${d.locale}:${d.slug}`} className={isActive ? "" : "opacity-60 bg-red-950/10"}>
                        <td className="py-2.5 pr-3 font-mono text-green-400">{href}</td>
                        <td className="py-2.5 pr-3">{d.country} {d.city ? `— ${d.city}` : ""}</td>
                        <td className="py-2.5 pr-3">{d.locale}</td>
                        <td className="py-2.5 pr-3 font-mono">{d.stationCode || "—"}</td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                              isActive
                                ? "bg-emerald-500/15 text-emerald-400 border-emerald-600/30"
                                : "bg-red-500/15 text-red-400 border-red-600/30"
                            }`}
                          >
                            {isActive ? "ATIVA" : "DESATIVADA"}
                          </span>
                        </td>
                        <td className="py-2.5 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleDestinationStatus(d)}
                            className={`px-2 py-1 rounded font-bold text-[10px] border transition-colors ${
                              isActive
                                ? "bg-red-950/60 hover:bg-red-900/80 text-red-300 border-red-800/60"
                                : "bg-emerald-950/60 hover:bg-emerald-900/80 text-emerald-300 border-emerald-800/60"
                            }`}
                          >
                            {isActive ? "Desativar (404)" : "Reativar"}
                          </button>
                          {isActive && (
                            <a href={href} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">
                              Abrir ↗
                            </a>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: GEO ARTICLES */}
      {tab === "articles" && (
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-3 text-xs">
          <h2 className="text-sm font-bold text-white">📚 Central de Conhecimento GEO (/guias) — 8 Clusters Ativos</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {articles.map((a) => (
              <div key={a.slug} className="bg-black/40 border border-gray-800 rounded-lg p-4">
                <span className="text-[10px] font-bold text-green-400 uppercase">{a.clusterName}</span>
                <div className="font-bold text-white text-sm mt-1">{a.title}</div>
                <p className="text-gray-400 mt-1 line-clamp-2">{a.directAnswer}</p>
                <a href={`/guias/${a.slug}`} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline inline-block mt-2">
                  /guias/{a.slug} ↗
                </a>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: REDIRECTS */}
      {tab === "redirects" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
          <form onSubmit={handleSaveRedirect} className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-white">↪️ Novo Redirecionamento Seguro</h2>
            <p className="text-gray-400">Valida automaticamente contra loops, cadeias, open redirect e rotas protegidas (/checkout, /painel, /api).</p>
            <input
              required
              placeholder="Origem (ex: /antiga-pagina)"
              value={redirectForm.sourcePath}
              onChange={(e) => setRedirectForm({ ...redirectForm, sourcePath: e.target.value })}
              className="w-full bg-black/40 border border-gray-700 rounded-lg p-2.5 text-white"
            />
            <input
              required
              placeholder="Destino (ex: /aluguel-de-carros/europa)"
              value={redirectForm.targetUrl}
              onChange={(e) => setRedirectForm({ ...redirectForm, targetUrl: e.target.value })}
              className="w-full bg-black/40 border border-gray-700 rounded-lg p-2.5 text-white"
            />
            <div className="flex gap-3">
              <select
                value={redirectForm.statusCode}
                onChange={(e) => setRedirectForm({ ...redirectForm, statusCode: Number(e.target.value) })}
                className="bg-black/40 border border-gray-700 rounded-lg p-2.5 text-white"
              >
                <option value={301}>301 Permanente</option>
                <option value={308}>308 Permanente (Preserva método)</option>
                <option value={302}>302 Temporário</option>
                <option value={410}>410 Removido (Gone)</option>
              </select>
              <input
                placeholder="Motivo"
                value={redirectForm.reason}
                onChange={(e) => setRedirectForm({ ...redirectForm, reason: e.target.value })}
                className="flex-1 bg-black/40 border border-gray-700 rounded-lg p-2.5 text-white"
              />
            </div>
            <button type="submit" className="bg-[#008d36] hover:bg-green-700 text-white font-bold px-4 py-2.5 rounded-lg">
              Salvar Redirect
            </button>
          </form>

          <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-2">
            <h2 className="text-sm font-bold text-white mb-2">Lista de Redirecionamentos ({redirects.length})</h2>
            {redirects.length === 0 ? (
              <p className="text-gray-500">Nenhum redirecionamento cadastrado.</p>
            ) : (
              redirects.map((r) => (
                <div key={r.id} className="flex items-center justify-between bg-black/30 border border-gray-800 rounded-lg p-3">
                  <div>
                    <span className="font-mono text-white">{r.sourcePath}</span> → <span className="text-green-400">{r.targetUrl}</span>
                    <span className="block text-[10px] text-gray-500">HTTP {r.statusCode} · {r.reason || "Sem motivo"}</span>
                  </div>
                  <button type="button" onClick={() => handleDeleteRedirect(r.id)} className="text-red-400 hover:underline font-bold">
                    Remover
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB: AUDIT & SITEMAP */}
      {tab === "audit" && (
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-4 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-white">🛡️ Auditoria Técnica Automatizada</h2>
              <p className="text-gray-400">{audit.summaryJson?.methodology || audit.methodology || "Indicador interno de integridade."}</p>
            </div>
            <span className="text-lg font-black text-green-400">Score: {audit.healthScore ?? 100}/100</span>
          </div>
          {(audit.issues || []).length === 0 ? (
            <p className="text-green-400 font-bold">✓ Nenhuma ocorrência aberta detectada nas rotas públicas e regras de segurança.</p>
          ) : (
            <div className="space-y-2">
              {audit.issues.map((iss: any, idx: number) => (
                <div key={iss.id || idx} className="bg-black/40 border border-gray-800 rounded-lg p-3">
                  <div className="flex justify-between font-bold">
                    <span className="text-white">{iss.url} — {iss.issueType}</span>
                    <span className={iss.severity === "P0" ? "text-red-400" : iss.severity === "P1" ? "text-amber-300" : "text-gray-400"}>
                      {iss.severity}
                    </span>
                  </div>
                  <p className="text-gray-400 mt-1">{iss.evidence} · <em>{iss.recommendation}</em></p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: SETTINGS & CRAWLERS */}
      {tab === "settings" && (
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-5 text-xs">
          <h2 className="text-sm font-bold text-white">⚙️ Domínio Canônico, llms.txt &amp; Política de Crawlers de IA</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-black/30 border border-gray-800 rounded-lg p-4 space-y-2">
              <div className="text-gray-400">Domínio Canônico Oficial</div>
              <div className="text-white font-mono font-bold">{settings.canonicalUrl}</div>
              <div className="text-gray-500">Redirect 308 automático: {settings.canonicalRedirectEnabled ? "ATIVO" : "DESATIVADO (Seguro)"}</div>
              <a href="/llms.txt" target="_blank" rel="noopener noreferrer" className="text-green-400 hover:underline inline-block">
                Visualizar /llms.txt ↗
              </a>
            </div>
            <div className="bg-black/30 border border-gray-800 rounded-lg p-4 space-y-2">
              <div className="text-gray-400">Ações Administrativas Seguras</div>
              <button
                type="button"
                onClick={() => handleSaveSettings({ ...settings, llmsTxtEnabled: !settings.llmsTxtEnabled })}
                className="bg-gray-800 hover:bg-gray-700 text-white px-3 py-2 rounded-lg font-bold mr-2"
              >
                {settings.llmsTxtEnabled ? "Desativar /llms.txt" : "Ativar /llms.txt"}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="font-bold text-white">Controle de Crawlers (Busca vs. Treinamento de Modelos IA)</h3>
            {(settings.crawlerPolicy || []).map((rule: any, idx: number) => (
              <div key={rule.userAgent} className="flex items-center justify-between bg-black/40 border border-gray-800 rounded-lg p-3">
                <div>
                  <span className="font-mono font-bold text-white">{rule.userAgent}</span>
                  <span className="ml-2 text-[10px] px-2 py-0.5 rounded bg-gray-800 text-gray-300">{rule.category}</span>
                  <p className="text-gray-400 text-[11px] mt-0.5">{rule.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const updated = [...settings.crawlerPolicy];
                    updated[idx] = { ...rule, allowed: !rule.allowed };
                    handleSaveSettings({ ...settings, crawlerPolicy: updated });
                  }}
                  className={`px-3 py-1.5 rounded-lg font-bold ${
                    rule.allowed ? "bg-green-600/20 text-green-400 border border-green-500/30" : "bg-red-600/20 text-red-400 border border-red-500/30"
                  }`}
                >
                  {rule.allowed ? "PERMITIDO" : "BLOQUEADO"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
