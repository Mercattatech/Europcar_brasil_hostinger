"use client";

import React, { useState, useEffect, useCallback } from "react";
import "./cio.css";

function formatDt(iso?: string | null): string {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function renderSnippet(raw?: string) {
  if (!raw) return null;
  const parts = raw.split(/(\u0002[\s\S]*?\u0003)/g);
  return (
    <p className="cio-trecho">
      {parts.map((part, idx) => {
        if (part.startsWith("\u0002") && part.endsWith("\u0003")) {
          return <mark key={idx}>{part.slice(1, -1)}</mark>;
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </p>
  );
}

export default function ComunicadoCioPortalPage() {
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [user, setUser] = useState<any>(null);
  const [areas, setAreas] = useState<any[]>([]);
  const [sync, setSync] = useState<any>(null);
  const [podeEnviar, setPodeEnviar] = useState(false);

  // Navegação principal
  const [view, setView] = useState<string>("inicio");
  const [viewTitle, setViewTitle] = useState<string>("Início");
  const [data, setData] = useState<any>({});
  const [notice, setNotice] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);

  // Login state
  const [loginEmail, setLoginEmail] = useState("");
  const [zohoLoginConfigured, setZohoLoginConfigured] = useState(false);
  const [allowedDomain, setAllowedDomain] = useState("europcar.com.br");

  // Filtros de Busca / Histórico
  const [searchQ, setSearchQ] = useState("");
  const [searchArea, setSearchArea] = useState("");
  const [searchPrio, setSearchPrio] = useState("");
  const [searchDe, setSearchDe] = useState("");
  const [searchAte, setSearchAte] = useState("");
  const [searchOrdem, setSearchOrdem] = useState("data");
  const [searchStatus, setSearchStatus] = useState("");
  const [searchPage, setSearchPage] = useState(1);

  // Envio Manual (Arquivo PDF/Imagem ou Comunicado Direto)
  const [uploadMode, setUploadMode] = useState<"file" | "comunicado">("file");
  const [upTitle, setUpTitle] = useState("");
  const [upDate, setUpDate] = useState("");
  const [upAreaId, setUpAreaId] = useState<number>(0);
  const [upPriority, setUpPriority] = useState("normal");
  const [upGroups, setUpGroups] = useState<number[]>([]);
  const [upDesc, setUpDesc] = useState("");
  const [upFile, setUpFile] = useState<File | null>(null);

  // Edição de Usuário no Admin
  const [editUserEmail, setEditUserEmail] = useState("");
  const [editUserName, setEditUserName] = useState("");
  const [editUserGroup, setEditUserGroup] = useState<number>(0);
  const [editUserAdmin, setEditUserAdmin] = useState(false);
  const [editUserActive, setEditUserActive] = useState(true);
  const [isEditingExistingUser, setIsEditingExistingUser] = useState(false);

  // Nova Fonte / Área / Grupo / Regra / Pasta / Zoho no Admin
  const [newSourceEmail, setNewSourceEmail] = useState("");
  const [newSourceNote, setNewSourceNote] = useState("");
  const [newSourcePrefix, setNewSourcePrefix] = useState(true);
  const [newSourceActive, setNewSourceActive] = useState(true);
  const [newAreaName, setNewAreaName] = useState("");
  const [newAreaActive, setNewAreaActive] = useState(true);

  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupParent, setNewGroupParent] = useState<number>(0);
  const [newGroupKind, setNewGroupKind] = useState("franqueado");
  const [newGroupPos, setNewGroupPos] = useState(100);
  const [newGroupUpload, setNewGroupUpload] = useState(false);
  const [newGroupActive, setNewGroupActive] = useState(true);
  const [newGroupSees, setNewGroupSees] = useState<number[]>([]);

  const [zohoForm, setZohoForm] = useState<any>({});
  const [zohoAuthCode, setZohoAuthCode] = useState("");

  const loadPortalView = useCallback(
    async (targetView: string, extraQuery = "") => {
      setLoading(true);
      setErrorMsg("");
      try {
        const res = await fetch(`/api/comunicado/portal?view=${encodeURIComponent(targetView)}${extraQuery}`);
        const json = await res.json();
        if (!res.ok) {
          setErrorMsg(json.error || "Erro ao carregar página.");
          return;
        }
        if (!json.authenticated) {
          setAuthenticated(false);
          setZohoLoginConfigured(Boolean(json.zohoLoginConfigured));
          setAllowedDomain(json.allowedDomain || "europcar.com.br");
          return;
        }
        setAuthenticated(true);
        setUser(json.user);
        setAreas(json.areas || []);
        setSync(json.sync || null);
        setPodeEnviar(Boolean(json.pode_enviar));
        setData(json);
        setView(targetView);

        if (targetView === "enviar_meta" && json.hoje && !upDate) {
          setUpDate(json.hoje);
        }
        if (targetView === "admin_zoho" && json.zohoConfig) {
          setZohoForm(json.zohoConfig);
        }
      } catch (e: any) {
        setErrorMsg(e?.message || "Falha de conexão.");
      } finally {
        setLoading(false);
      }
    },
    [upDate]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const erroParam = params.get("erro");
    if (erroParam) {
      const map: Record<string, string> = {
        sessao: "Sessão de login expirada ou inválida. Tente novamente.",
        zoho: "Não foi possível concluir o login com a Zoho. Tente novamente.",
        identidade: "Sua identidade não pôde ser confirmada.",
        conta: "Esta conta não está autorizada a usar o portal.",
        "sem-acesso": "Seu acesso ainda não foi liberado. Fale com o administrador.",
      };
      setErrorMsg(map[erroParam] || "Erro no login.");
    }
    loadPortalView("inicio");
  }, [loadPortalView]);

  const navigate = (nextView: string, title?: string, extraQuery = "") => {
    setNotice("");
    setErrorMsg("");
    if (title) setViewTitle(title);
    loadPortalView(nextView, extraQuery);
  };

  const openReportDetail = (reportId: number) => {
    navigate("detalhe", "Detalhe do Relatório", `&id=${reportId}`);
  };

  const openArea = (slug: string, name: string) => {
    setSearchArea(slug);
    setSearchQ("");
    setViewTitle(name);
    loadPortalView("busca", `&area=${encodeURIComponent(slug)}`);
  };

  const openFolder = (folderId: number, name: string) => {
    setViewTitle(name);
    loadPortalView("pasta_detail", `&id=${folderId}`);
  };

  const submitSearch = (e?: React.FormEvent, pageOverride?: number) => {
    if (e) e.preventDefault();
    const pg = pageOverride || 1;
    setSearchPage(pg);
    const qs = new URLSearchParams({
      q: searchQ,
      area: searchArea,
      prioridade: searchPrio,
      de: searchDe,
      ate: searchAte,
      ordem: searchOrdem,
      status: searchStatus,
      pagina: String(pg),
    });
    const target = view === "historico" ? "historico" : "busca";
    loadPortalView(target, `&${qs.toString()}`);
  };

  const handleLoginEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/comunicado/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login_email", email: loginEmail }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Acesso negado.");
      } else {
        await loadPortalView("inicio");
      }
    } catch {
      setErrorMsg("Erro de conexão.");
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/comunicado/portal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    });
    setAuthenticated(false);
    setUser(null);
  };

  const handleManualUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg("");
    setNotice("");
    try {
      if (uploadMode === "comunicado") {
        const res = await fetch("/api/comunicado/portal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "create_comunicado",
            title: upTitle,
            content: upDesc,
            area_id: upAreaId,
            priority: upPriority,
            group_ids: upGroups,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          setErrorMsg(json.error || "Falha ao publicar comunicado.");
        } else {
          setUpTitle("");
          setUpDesc("");
          setUpGroups([]);
          openReportDetail(json.reportId);
        }
      } else {
        const fd = new FormData();
        fd.append("titulo", upTitle);
        fd.append("data", upDate);
        fd.append("area_id", String(upAreaId));
        fd.append("priority", upPriority);
        fd.append("descricao", upDesc);
        for (const gid of upGroups) fd.append("grupos", String(gid));
        if (upFile) fd.append("arquivo", upFile);

        const res = await fetch("/api/comunicado/portal", {
          method: "POST",
          body: fd,
        });
        const json = await res.json();
        if (!res.ok) {
          setErrorMsg(json.error || "Falha ao enviar arquivo.");
        } else {
          setUpTitle("");
          setUpDesc("");
          setUpFile(null);
          setUpGroups([]);
          openReportDetail(json.reportId);
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Erro no envio.");
    } finally {
      setBusy(false);
    }
  };

  const postAdminAction = async (payload: any, reloadView: string, successMessage?: string) => {
    setBusy(true);
    setErrorMsg("");
    setNotice("");
    try {
      const res = await fetch("/api/comunicado/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Erro ao executar ação.");
        return false;
      }
      if (successMessage) setNotice(successMessage);
      await loadPortalView(reloadView, reloadView === "detalhe" && payload.report_id ? `&id=${payload.report_id}` : "");
      return true;
    } catch (e: any) {
      setErrorMsg(e?.message || "Erro na requisição.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Renderizador de lista de relatórios (_lista_itens.html)
  const renderReportItems = (rows?: any[]) => {
    if (!rows || rows.length === 0) {
      return <p className="cio-vazio">Nenhum relatório encontrado.</p>;
    }
    return (
      <ul className="cio-itens">
        {rows.map((r) => (
          <li key={r.id} className={`cio-item ${r.priority === "alta" ? "alta" : ""}`}>
            <button
              type="button"
              onClick={() => openReportDetail(r.id)}
              className="cio-titulo-btn"
            >
              {r.subject}
            </button>
            <div className="cio-meta">
              <span>{formatDt(r.received_at)}</span>
              {r.area_name && <span className="cio-tag">{r.area_name}</span>}
              {r.source === "manual" && (
                <span className="cio-tag arquivo">
                  {r.file_mime === "application/pdf" ? "PDF" : "Imagem"}
                </span>
              )}
              {r.priority === "alta" && <span className="cio-tag alerta">Prioridade alta</span>}
              {user?.is_admin && r.status !== "publicado" && (
                <span className="cio-tag status">{r.status}</span>
              )}
            </div>
            {r.trecho && renderSnippet(r.trecho)}
          </li>
        ))}
      </ul>
    );
  };

  // Menu de Sub-navegação da Administração (admin/_nav.html)
  const renderAdminNav = () => (
    <nav className="cio-subnav" aria-label="Administração">
      {[
        { id: "admin_index", label: "Painel e fila de revisão" },
        { id: "admin_fontes", label: "Fontes de e-mail" },
        { id: "admin_regras", label: "Regras de classificação" },
        { id: "admin_areas", label: "Áreas" },
        { id: "admin_pastas", label: "Pastas de pesquisa" },
        { id: "admin_grupos", label: "Grupos de acesso" },
        { id: "admin_usuarios", label: "Usuários" },
        { id: "admin_auditoria", label: "Auditoria" },
        { id: "admin_zoho", label: "Integração Zoho Mail & WorkDrive" },
      ].map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => navigate(tab.id, tab.label)}
          className={view === tab.id ? "ativo" : ""}
        >
          {tab.label}
        </button>
      ))}
      <button
        type="button"
        onClick={() => {
          setSearchStatus("quarentena");
          setViewTitle("Busca na Quarentena");
          loadPortalView("busca", "&status=quarentena");
        }}
      >
        Buscar na quarentena
      </button>
    </nav>
  );

  // ── Tela de Login (quando não autenticado) ──────────────────────────────────
  if (!loading && !authenticated) {
    return (
      <div className="cio-root">
        <main className="cio-main">
          <section className="cio-login">
            <h1>Central de Inteligência Operacional</h1>
            <p>Acesso restrito a colaboradores e franqueados autorizados ({allowedDomain}).</p>
            {errorMsg && (
              <p className="cio-erro" role="alert">
                {errorMsg}
              </p>
            )}
            {zohoLoginConfigured && (
              <a className="cio-botao" href="/api/comunicado/auth/zoho">
                Entrar com Zoho ({allowedDomain})
              </a>
            )}
            <form onSubmit={handleLoginEmail} className="cio-dev">
              <label>
                E-mail corporativo autorizado
                <input
                  type="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder={`nome@${allowedDomain}`}
                  required
                />
              </label>
              <button type="submit" disabled={busy} className="cio-botao">
                {busy ? "Verificando..." : "Entrar na Central de Inteligência"}
              </button>
            </form>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="cio-root">
      {/* Topo da Central de Inteligência Operacional (base.html) */}
      {user && (
        <header className="cio-topo">
          <div className="cio-marca">
            <button type="button" onClick={() => navigate("inicio", "Início")}>
              Central de Inteligência
            </button>
          </div>
          <nav aria-label="Principal">
            <button
              type="button"
              aria-current={view === "inicio" ? "page" : undefined}
              onClick={() => navigate("inicio", "Início")}
            >
              Início
            </button>
            <button
              type="button"
              aria-current={view === "hoje" ? "page" : undefined}
              onClick={() => navigate("hoje", "Relatórios de hoje")}
            >
              Hoje
            </button>
            <button
              type="button"
              aria-current={view === "areas" ? "page" : undefined}
              onClick={() => navigate("areas", "Áreas")}
            >
              Áreas
            </button>
            <button
              type="button"
              aria-current={view === "busca" ? "page" : undefined}
              onClick={() => {
                setSearchQ("");
                setSearchArea("");
                navigate("busca", "Busca");
              }}
            >
              Busca
            </button>
            <button
              type="button"
              aria-current={view === "historico" ? "page" : undefined}
              onClick={() => navigate("historico", "Histórico")}
            >
              Histórico
            </button>
            <button
              type="button"
              aria-current={view === "pastas" || view === "pasta_detail" ? "page" : undefined}
              onClick={() => navigate("pastas", "Pastas")}
            >
              Pastas
            </button>
            {podeEnviar && (
              <button
                type="button"
                aria-current={view === "enviar_meta" ? "page" : undefined}
                onClick={() => navigate("enviar_meta", "Enviar arquivo ou comunicado")}
              >
                Enviar arquivo
              </button>
            )}
            {user.is_admin && (
              <button
                type="button"
                aria-current={view.startsWith("admin_") ? "page" : undefined}
                onClick={() => navigate("admin_index", "Administração")}
              >
                Administração
              </button>
            )}
          </nav>
          <div className="cio-sair">
            <span
              className="cio-quem"
              data-inicial={String(user.name || user.email || "U").slice(0, 1).toUpperCase()}
            >
              <span>{user.email}</span>
            </span>
            <button type="button" onClick={handleLogout}>
              Sair
            </button>
          </div>
        </header>
      )}

      <main className="cio-main" id="conteudo">
        {user && sync && (
          <>
            {user.is_admin && sync.falhando && (
              <p className="cio-alerta-sync" role="alert">
                Atenção: as últimas sincronizações com o Zoho falharam. Veja os erros em{" "}
                <button
                  type="button"
                  className="cio-link-inline"
                  onClick={() => navigate("admin_index", "Administração")}
                >
                  Administração
                </button>
                .
              </p>
            )}
            <p className="cio-sync">
              {sync.ultima_ok
                ? `Atualizado em ${formatDt(sync.ultima_ok)}`
                : "Sincronização Zoho pronta para execução"}
            </p>
          </>
        )}

        {notice && (
          <p className="cio-aviso" role="status">
            {notice}
          </p>
        )}
        {errorMsg && (
          <p className="cio-erro" role="alert">
            {errorMsg}
          </p>
        )}

        {loading ? (
          <p className="cio-vazio">Carregando...</p>
        ) : (
          <>
            {/* ── 1. INÍCIO (inicio.html) ───────────────────────────────────── */}
            {view === "inicio" && (
              <>
                <h1>Início</h1>
                <div className="cio-cards">
                  <button
                    type="button"
                    className="cio-card"
                    onClick={() => navigate("hoje", "Relatórios de hoje")}
                  >
                    <strong>{data.hoje ?? 0}</strong>
                    <span>relatórios hoje</span>
                  </button>
                  {areas.map((a) => (
                    <button
                      key={a.slug}
                      type="button"
                      className="cio-card"
                      onClick={() => openArea(a.slug, a.name)}
                    >
                      <strong>{a.total}</strong>
                      <span>{a.name}</span>
                    </button>
                  ))}
                </div>

                {data.alertas && data.alertas.length > 0 && (
                  <section aria-labelledby="t-alertas">
                    <h2 id="t-alertas">Alertas de hoje (prioridade alta)</h2>
                    {renderReportItems(data.alertas)}
                  </section>
                )}

                <section aria-labelledby="t-ultimos">
                  <h2 id="t-ultimos">Últimas publicações</h2>
                  {renderReportItems(data.ultimos)}
                </section>
              </>
            )}

            {/* ── 2. HOJE (lista.html) ──────────────────────────────────────── */}
            {view === "hoje" && (
              <>
                <h1>Relatórios de hoje</h1>
                {renderReportItems(data.rows)}
              </>
            )}

            {/* ── 3. ÁREAS (areas.html) ─────────────────────────────────────── */}
            {view === "areas" && (
              <>
                <h1>Áreas</h1>
                <div className="cio-cards">
                  {areas.length > 0 ? (
                    areas.map((a) => (
                      <button
                        key={a.slug}
                        type="button"
                        className="cio-card"
                        onClick={() => openArea(a.slug, a.name)}
                      >
                        <strong>{a.total}</strong>
                        <span>{a.name}</span>
                      </button>
                    ))
                  ) : (
                    <p className="cio-vazio">Você ainda não tem áreas liberadas.</p>
                  )}
                </div>
              </>
            )}

            {/* ── 4. BUSCA E HISTÓRICO (busca.html) ─────────────────────────── */}
            {(view === "busca" || view === "historico") && (
              <>
                <h1>{view === "historico" ? "Histórico" : viewTitle || "Busca"}</h1>
                <form onSubmit={(e) => submitSearch(e, 1)} className="cio-filtros" role="search">
                  {view === "busca" && (
                    <label className="largo">
                      Pesquisar
                      <input
                        type="search"
                        value={searchQ}
                        onChange={(e) => setSearchQ(e.target.value)}
                        placeholder='palavras ou "frase exata"'
                      />
                    </label>
                  )}
                  <label>
                    Área
                    <select value={searchArea} onChange={(e) => setSearchArea(e.target.value)}>
                      <option value="">Todas</option>
                      {areas.map((a) => (
                        <option key={a.slug} value={a.slug}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Prioridade
                    <select value={searchPrio} onChange={(e) => setSearchPrio(e.target.value)}>
                      <option value="">Todas</option>
                      <option value="alta">Alta</option>
                      <option value="normal">Normal</option>
                      <option value="baixa">Baixa</option>
                    </select>
                  </label>
                  <label>
                    De
                    <input type="date" value={searchDe} onChange={(e) => setSearchDe(e.target.value)} />
                  </label>
                  <label>
                    Até
                    <input type="date" value={searchAte} onChange={(e) => setSearchAte(e.target.value)} />
                  </label>
                  <label>
                    Ordenar
                    <select value={searchOrdem} onChange={(e) => setSearchOrdem(e.target.value)}>
                      <option value="data">Mais recentes</option>
                      <option value="data_asc">Mais antigos</option>
                    </select>
                  </label>
                  {user?.is_admin && (
                    <label>
                      Status
                      <select value={searchStatus} onChange={(e) => setSearchStatus(e.target.value)}>
                        <option value="">Todos</option>
                        <option value="publicado">publicado</option>
                        <option value="quarentena">quarentena</option>
                        <option value="despublicado">despublicado</option>
                      </select>
                    </label>
                  )}
                  <button type="submit" className="cio-botao">
                    Filtrar
                  </button>
                </form>

                <p className="cio-total">
                  {data.total ?? 0} resultado{(data.total ?? 0) === 1 ? "" : "s"}
                </p>
                {renderReportItems(data.rows)}

                {Math.ceil((data.total || 0) / 20) > 1 && (
                  <nav className="cio-paginacao" aria-label="Paginação">
                    {searchPage > 1 && (
                      <button type="button" onClick={() => submitSearch(undefined, searchPage - 1)}>
                        ← Anterior
                      </button>
                    )}
                    <span>
                      Página {searchPage} de {Math.ceil((data.total || 0) / 20)}
                    </span>
                    {searchPage < Math.ceil((data.total || 0) / 20) && (
                      <button type="button" onClick={() => submitSearch(undefined, searchPage + 1)}>
                        Próxima →
                      </button>
                    )}
                  </nav>
                )}
              </>
            )}

            {/* ── 5. PASTAS DE PESQUISA (pastas.html) ───────────────────────── */}
            {view === "pastas" && (
              <>
                <h1>Pastas</h1>
                <p className="cio-vazio">
                  Pesquisas prontas criadas pela administração. Cada pasta mostra só o que o seu perfil pode ver.
                </p>
                <div className="cio-cards">
                  {data.pastas && data.pastas.length > 0 ? (
                    data.pastas.map((f: any) => (
                      <button
                        key={f.id}
                        type="button"
                        className="cio-card"
                        onClick={() => openFolder(f.id, f.name)}
                      >
                        <strong>{f.total}</strong>
                        <span>{f.name}</span>
                      </button>
                    ))
                  ) : (
                    <p className="cio-vazio">Nenhuma pasta disponível ainda.</p>
                  )}
                </div>
              </>
            )}

            {view === "pasta_detail" && (
              <>
                <p>
                  <button
                    type="button"
                    className="cio-voltar"
                    onClick={() => navigate("pastas", "Pastas")}
                  >
                    ← Voltar às pastas
                  </button>
                </p>
                <h1>{data.pasta?.name || viewTitle}</h1>
                <p className="cio-total">
                  {data.total ?? 0} resultado{(data.total ?? 0) === 1 ? "" : "s"}
                </p>
                {renderReportItems(data.rows)}
              </>
            )}

            {/* ── 6. DETALHE DO RELATÓRIO (detalhe.html) ────────────────────── */}
            {view === "detalhe" && data.report && (
              <>
                <p>
                  <button
                    type="button"
                    className="cio-voltar"
                    onClick={() => navigate("busca", "Busca")}
                  >
                    ← Voltar à busca
                  </button>
                </p>
                <h1 className="cio-assunto">{data.report.subject}</h1>
                <dl className="cio-ficha">
                  <div>
                    <dt>Recebido</dt>
                    <dd>{formatDt(data.report.received_at)}</dd>
                  </div>
                  <div>
                    <dt>{data.report.source === "manual" ? "Enviado por" : "Remetente"}</dt>
                    <dd>{data.report.sender}</dd>
                  </div>
                  <div>
                    <dt>Área</dt>
                    <dd>{data.report.area_name || "—"}</dd>
                  </div>
                  <div>
                    <dt>Prioridade</dt>
                    <dd>{data.report.priority}</dd>
                  </div>
                  {user?.is_admin && (
                    <>
                      <div>
                        <dt>Status</dt>
                        <dd>
                          {data.report.status} — {data.report.status_reason}
                        </dd>
                      </div>
                      <div>
                        <dt>Quem vê</dt>
                        <dd>
                          {data.grupos && data.grupos.length > 0
                            ? data.grupos.join(", ")
                            : "— (ninguém além de administradores)"}
                        </dd>
                      </div>
                      {data.report.recipients && (
                        <div>
                          <dt>Destinatários do e-mail</dt>
                          <dd>{String(data.report.recipients).replace(/,/g, ", ")}</dd>
                        </div>
                      )}
                      <div>
                        <dt>Versão</dt>
                        <dd>{data.report.version}</dd>
                      </div>
                    </>
                  )}
                </dl>

                <div className="cio-acoes">
                  {data.report.download_allowed && data.report.has_original && (
                    <a
                      className="cio-botao sec"
                      href={`/api/comunicado/relatorio/${data.report.id}/arquivo?download=1`}
                    >
                      Baixar original
                    </a>
                  )}
                </div>

                {data.report.source === "manual" ? (
                  <>
                    {data.report.description && (
                      <div className="cio-descricao">{data.report.description}</div>
                    )}
                    {data.report.file_mime === "application/pdf" ? (
                      <>
                        <p>
                          <a
                            className="cio-botao sec"
                            href={`/api/comunicado/relatorio/${data.report.id}/arquivo`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Abrir PDF em nova aba
                          </a>
                        </p>
                        <iframe
                          className="cio-email-frame"
                          src={`/api/comunicado/relatorio/${data.report.id}/arquivo`}
                          title="PDF do relatório"
                        />
                      </>
                    ) : (
                      <img
                        className="cio-enviado"
                        src={`/api/comunicado/relatorio/${data.report.id}/arquivo`}
                        alt={data.report.subject}
                      />
                    )}
                  </>
                ) : (
                  <iframe
                    className="cio-email-frame"
                    src={`/api/comunicado/relatorio/${data.report.id}/conteudo`}
                    sandbox="allow-popups allow-popups-to-escape-sandbox"
                    title="Conteúdo do relatório"
                  />
                )}

                {data.anexos && data.anexos.length > 0 && (
                  <>
                    <h2>Anexos</h2>
                    <ul>
                      {data.anexos.map((a: any) => (
                        <li key={a.id}>
                          {data.report.download_allowed ? (
                            <a
                              href={`/api/comunicado/relatorio/${data.report.id}/arquivo?anexoId=${a.id}`}
                            >
                              {a.filename}
                            </a>
                          ) : (
                            a.filename
                          )}{" "}
                          ({(a.size / 1024).toFixed(1)} KB)
                          {!a.supported && (
                            <>
                              {" "}
                              — <em>formato sem texto pesquisável</em>
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                  </>
                )}

                {user?.is_admin && (
                  <ReportAdminEditor
                    report={data.report}
                    allAreas={data.all_areas || []}
                    allGroups={data.all_groups || []}
                    initialGroups={data.grupos_atuais || []}
                    onSave={(payload) =>
                      postAdminAction(payload, "detalhe", "Relatório atualizado com sucesso.")
                    }
                  />
                )}
              </>
            )}

            {/* ── 7. ENVIAR ARQUIVO OU COMUNICADO (enviar.html) ─────────────── */}
            {view === "enviar_meta" && (
              <>
                <h1>Publicar arquivo ou comunicado</h1>
                <div className="cio-acoes" style={{ marginBottom: 16 }}>
                  <button
                    type="button"
                    className={`cio-botao ${uploadMode === "file" ? "" : "sec"}`}
                    onClick={() => setUploadMode("file")}
                  >
                    📄 Enviar Arquivo (PDF, JPG ou PNG)
                  </button>
                  <button
                    type="button"
                    className={`cio-botao ${uploadMode === "comunicado" ? "" : "sec"}`}
                    onClick={() => setUploadMode("comunicado")}
                  >
                    📢 Escrever Comunicado Direto
                  </button>
                </div>

                <form onSubmit={handleManualUploadSubmit} className="cio-regra">
                  <label className="largo">
                    Título
                    <input
                      value={upTitle}
                      onChange={(e) => setUpTitle(e.target.value)}
                      required
                      maxLength={300}
                      placeholder="ex.: Fechamento mensal da frota — novembro/2026"
                    />
                  </label>
                  {uploadMode === "file" && (
                    <label>
                      Data de referência
                      <input
                        type="date"
                        value={upDate}
                        onChange={(e) => setUpDate(e.target.value)}
                        required
                      />
                    </label>
                  )}
                  <label>
                    Área (assunto)
                    <select
                      value={upAreaId}
                      onChange={(e) => setUpAreaId(Number(e.target.value))}
                      required
                    >
                      <option value={0}>Selecione a área…</option>
                      {(data.destinos || []).map((a: any) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Prioridade
                    <select value={upPriority} onChange={(e) => setUpPriority(e.target.value)}>
                      <option value="normal">normal</option>
                      <option value="alta">alta</option>
                      <option value="baixa">baixa</option>
                    </select>
                  </label>

                  <fieldset className="largo">
                    <legend>Quem vê</legend>
                    <div className="cio-grupos">
                      {(data.grupos || []).map((g: any) => (
                        <label key={g.id} className="check">
                          <input
                            type="checkbox"
                            checked={upGroups.includes(g.id)}
                            onChange={(e) => {
                              if (e.target.checked) setUpGroups([...upGroups, g.id]);
                              else setUpGroups(upGroups.filter((id) => id !== g.id));
                            }}
                          />{" "}
                          {g.caminho}
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  <label className="largo">
                    {uploadMode === "comunicado"
                      ? "Conteúdo do Comunicado (texto ou HTML)"
                      : "Descrição e palavras-chave"}
                    <textarea
                      rows={uploadMode === "comunicado" ? 8 : 4}
                      maxLength={5000}
                      value={upDesc}
                      onChange={(e) => setUpDesc(e.target.value)}
                      required={uploadMode === "comunicado"}
                      placeholder={
                        uploadMode === "comunicado"
                          ? "Escreva o conteúdo completo do comunicado..."
                          : "Resumo do conteúdo. Para imagens, é o que permite encontrá-las na busca."
                      }
                    />
                  </label>

                  {uploadMode === "file" && (
                    <label className="largo">
                      Arquivo (PDF, JPG ou PNG até {data.limite_mb || 25} MB)
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                        onChange={(e) => setUpFile(e.target.files?.[0] || null)}
                        required
                      />
                    </label>
                  )}

                  <button type="submit" disabled={busy} className="cio-botao">
                    {busy ? "Publicando..." : "Publicar"}
                  </button>
                </form>
              </>
            )}

            {/* ── 8.1 ADMINISTRAÇÃO: PAINEL E FILA DE REVISÃO (admin/index.html) ─ */}
            {view === "admin_index" && (
              <>
                <h1>Administração</h1>
                {renderAdminNav()}

                <div className="cio-cards">
                  {Object.entries(data.stats || {}).map(([k, v]) => (
                    <div key={k} className="cio-card">
                      <strong>{String(v)}</strong>
                      <span>{k}</span>
                    </div>
                  ))}
                </div>

                <div className="cio-acoes">
                  <button
                    type="button"
                    disabled={busy}
                    className="cio-botao"
                    onClick={() =>
                      postAdminAction(
                        { action: "admin_run_ingest" },
                        "admin_index",
                        "Sincronização com Zoho Mail concluída."
                      )
                    }
                  >
                    Sincronizar agora
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className="cio-botao sec"
                    onClick={() =>
                      postAdminAction(
                        { action: "admin_reclassify" },
                        "admin_index",
                        "Regras reaplicadas aos itens em quarentena."
                      )
                    }
                  >
                    Reaplicar regras à quarentena
                  </button>
                </div>

                <h2>Fila de revisão (quarentena)</h2>
                {data.fila && data.fila.length > 0 ? (
                  <div className="cio-tabela">
                    <table>
                      <thead>
                        <tr>
                          <th>Recebido</th>
                          <th>Assunto</th>
                          <th>Motivo</th>
                          <th>Publicar para</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.fila.map((r: any) => (
                          <QuarantineRow
                            key={r.id}
                            row={r}
                            allAreas={data.all_areas || []}
                            allGroups={data.all_groups || []}
                            onOpen={() => openReportDetail(r.id)}
                            onAction={(payload) =>
                              postAdminAction(payload, "admin_index", "Fila de revisão atualizada.")
                            }
                          />
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="cio-vazio">Fila vazia.</p>
                )}

                <h2>Erros de ingestão não resolvidos</h2>
                {data.erros && data.erros.length > 0 ? (
                  <div className="cio-tabela">
                    <table>
                      <thead>
                        <tr>
                          <th>Quando</th>
                          <th>Etapa</th>
                          <th>Mensagem</th>
                          <th>Tentativas</th>
                          <th>Erro</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.erros.map((e: any) => (
                          <tr key={e.id}>
                            <td>{formatDt(e.created_at)}</td>
                            <td>{e.stage}</td>
                            <td>{e.message_id}</td>
                            <td>
                              {e.attempts}
                              {e.stage === "processamento" &&
                                e.attempts >= (data.max_tentativas || 5) && (
                                  <>
                                    <br />
                                    <strong>isolada</strong>
                                  </>
                                )}
                            </td>
                            <td>
                              <small>{e.error}</small>
                            </td>
                            <td>
                              {e.stage === "processamento" && e.message_id && (
                                <button
                                  type="button"
                                  className="cio-botao sec"
                                  onClick={() =>
                                    postAdminAction(
                                      { action: "admin_retry_error", error_id: e.id },
                                      "admin_index",
                                      "A mensagem voltará a ser processada na próxima sincronização."
                                    )
                                  }
                                >
                                  Tentar de novo
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="cio-vazio">Nenhum erro pendente.</p>
                )}

                <h2>Últimas execuções</h2>
                <div className="cio-tabela">
                  <table>
                    <thead>
                      <tr>
                        <th>Início</th>
                        <th>Modo</th>
                        <th>Lidas</th>
                        <th>Novas</th>
                        <th>Versões</th>
                        <th>Duplicadas</th>
                        <th>Ignoradas</th>
                        <th>Erros</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.runs && data.runs.length > 0 ? (
                        data.runs.map((r: any) => (
                          <tr key={r.id} className={!r.ok ? "falha" : ""}>
                            <td>{formatDt(r.started_at)}</td>
                            <td>{r.mode}</td>
                            <td>{r.fetched}</td>
                            <td>{r.new}</td>
                            <td>{r.versions}</td>
                            <td>{r.duplicates}</td>
                            <td>{r.skipped}</td>
                            <td>{r.errors}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={8}>Nenhuma execução registrada ainda.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {/* ── 8.2 ADMINISTRAÇÃO: FONTES DE E-MAIL (admin/fontes.html) ───── */}
            {view === "admin_fontes" && (
              <>
                <h1>Fontes de e-mail</h1>
                {renderAdminNav()}
                <p>
                  O portal captura apenas e-mails enviados pelos remetentes <strong>ativos</strong> desta lista. A cada
                  ciclo ele procura mensagens deles na caixa monitorada ({data.contas}).
                </p>

                <div className="cio-tabela">
                  <table>
                    <thead>
                      <tr>
                        <th>Remetente</th>
                        <th>Exige {data.prefixo} no assunto</th>
                        <th>Ativa</th>
                        <th>Observação</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.fontes || []).map((f: any) => (
                        <SourceRow
                          key={f.id}
                          source={f}
                          onSave={(payload) =>
                            postAdminAction(payload, "admin_fontes", "Fonte atualizada.")
                          }
                        />
                      ))}
                    </tbody>
                  </table>
                </div>

                <h2>Adicionar fonte</h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    postAdminAction(
                      {
                        action: "admin_save_source",
                        email: newSourceEmail,
                        note: newSourceNote,
                        require_prefix: newSourcePrefix,
                        active: newSourceActive,
                      },
                      "admin_fontes",
                      "Fonte adicionada com sucesso."
                    ).then((ok) => {
                      if (ok) {
                        setNewSourceEmail("");
                        setNewSourceNote("");
                      }
                    });
                  }}
                  className="cio-regra"
                >
                  <label>
                    E-mail do remetente
                    <input
                      type="email"
                      value={newSourceEmail}
                      onChange={(e) => setNewSourceEmail(e.target.value)}
                      required
                      placeholder="relatorios@europcar.com.br"
                    />
                  </label>
                  <label>
                    Observação
                    <input
                      value={newSourceNote}
                      onChange={(e) => setNewSourceNote(e.target.value)}
                      placeholder="ex.: relatórios da frota"
                    />
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={newSourcePrefix}
                      onChange={(e) => setNewSourcePrefix(e.target.checked)}
                    />{" "}
                    Exigir {data.prefixo} no início do assunto
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={newSourceActive}
                      onChange={(e) => setNewSourceActive(e.target.checked)}
                    />{" "}
                    Ativa
                  </label>
                  <button type="submit" className="cio-botao">
                    Adicionar
                  </button>
                </form>
              </>
            )}

            {/* ── 8.3 ADMINISTRAÇÃO: REGRAS DE CLASSIFICAÇÃO (admin/regras.html) ─ */}
            {view === "admin_regras" && (
              <>
                <h1>Regras de classificação</h1>
                {renderAdminNav()}
                <p>
                  Avaliadas em ordem de posição; a primeira que casar define área (assunto), prioridade e público. Sem
                  regra correspondente → <strong>quarentena</strong>.
                </p>

                {[...(data.rules || []), null].map((r: any, idx: number) => (
                  <RuleFormCard
                    key={r ? r.id : `new-${idx}`}
                    rule={r}
                    allAreas={data.all_areas || []}
                    allGroups={data.all_groups || []}
                    onSave={(payload) =>
                      postAdminAction(payload, "admin_regras", "Regra salva com sucesso.")
                    }
                  />
                ))}
              </>
            )}

            {/* ── 8.4 ADMINISTRAÇÃO: ÁREAS (admin/areas.html) ───────────────── */}
            {view === "admin_areas" && (
              <>
                <h1>Áreas</h1>
                {renderAdminNav()}
                <p>
                  Áreas são o <strong>assunto</strong> dos relatórios (para organizar e filtrar).
                </p>
                <div className="cio-tabela">
                  <table>
                    <thead>
                      <tr>
                        <th>Nome</th>
                        <th>Relatórios</th>
                        <th>Ativa</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.lista || []).map((a: any) => (
                        <AreaRow
                          key={a.id}
                          area={a}
                          onSave={(payload) =>
                            postAdminAction(payload, "admin_areas", "Área atualizada.")
                          }
                        />
                      ))}
                    </tbody>
                  </table>
                </div>

                <h2>Nova área</h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    postAdminAction(
                      {
                        action: "admin_save_area",
                        name: newAreaName,
                        active: newAreaActive,
                      },
                      "admin_areas",
                      "Nova área criada."
                    ).then((ok) => {
                      if (ok) setNewAreaName("");
                    });
                  }}
                  className="cio-regra"
                >
                  <label>
                    Nome
                    <input
                      value={newAreaName}
                      onChange={(e) => setNewAreaName(e.target.value)}
                      required
                      maxLength={60}
                      placeholder="ex.: Frota"
                    />
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={newAreaActive}
                      onChange={(e) => setNewAreaActive(e.target.checked)}
                    />{" "}
                    Ativa
                  </label>
                  <button type="submit" className="cio-botao">
                    Criar área
                  </button>
                </form>
              </>
            )}

            {/* ── 8.5 ADMINISTRAÇÃO: PASTAS DE PESQUISA (admin/pastas.html) ── */}
            {view === "admin_pastas" && (
              <>
                <h1>Pastas de pesquisa</h1>
                {renderAdminNav()}
                <p>
                  Cada pasta é uma pesquisa salva que aparece para todos no menu Pastas.
                </p>
                {[...(data.lista || []), null].map((f: any, idx: number) => (
                  <FolderFormCard
                    key={f ? f.id : `new-folder-${idx}`}
                    folder={f}
                    allAreas={data.all_areas || []}
                    onSave={(payload) =>
                      postAdminAction(payload, "admin_pastas", "Pasta de pesquisa salva.")
                    }
                  />
                ))}
              </>
            )}

            {/* ── 8.6 ADMINISTRAÇÃO: GRUPOS DE ACESSO (admin/grupos.html) ──── */}
            {view === "admin_grupos" && (
              <>
                <h1>Grupos de acesso</h1>
                {renderAdminNav()}
                <p>
                  Os grupos definem <strong>quem vê</strong> cada relatório (a área é só o assunto). Cada pessoa
                  pertence a um grupo e vê os relatórios do próprio grupo, dos grupos marcados em &ldquo;Também
                  vê&rdquo; e os marcados para <strong>Todos</strong>.
                </p>

                {(data.lista || [])
                  .filter((g: any) => g.kind !== "todos")
                  .map((g: any) => (
                    <GroupFormCard
                      key={g.id}
                      group={g}
                      allGroups={data.lista || []}
                      initialSees={(data.sees && data.sees[g.id]) || []}
                      onSave={(payload) =>
                        postAdminAction(payload, "admin_grupos", `Grupo "${g.name}" atualizado.`)
                      }
                    />
                  ))}

                <h2>Novo grupo</h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    postAdminAction(
                      {
                        action: "admin_save_group",
                        name: newGroupName,
                        parent_id: newGroupParent || null,
                        kind: newGroupKind,
                        position: newGroupPos,
                        can_upload: newGroupUpload,
                        active: newGroupActive,
                        sees: newGroupSees,
                      },
                      "admin_grupos",
                      "Novo grupo criado."
                    ).then((ok) => {
                      if (ok) {
                        setNewGroupName("");
                        setNewGroupSees([]);
                      }
                    });
                  }}
                  className="cio-regra"
                >
                  <label>
                    Nome
                    <input
                      value={newGroupName}
                      onChange={(e) => setNewGroupName(e.target.value)}
                      required
                      maxLength={60}
                      placeholder="ex.: Franqueado Campinas"
                    />
                  </label>
                  <label>
                    Grupo pai
                    <select
                      value={newGroupParent}
                      onChange={(e) => setNewGroupParent(Number(e.target.value))}
                    >
                      <option value={0}>— nenhum (grupo principal)</option>
                      {(data.lista || [])
                        .filter((o: any) => o.kind !== "todos")
                        .map((o: any) => (
                          <option key={o.id} value={o.id}>
                            {o.caminho}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Tipo
                    <select value={newGroupKind} onChange={(e) => setNewGroupKind(e.target.value)}>
                      <option value="franqueado">Franqueado</option>
                      <option value="interno">Interno (funcionários)</option>
                    </select>
                  </label>
                  <label>
                    Ordem
                    <input
                      type="number"
                      value={newGroupPos}
                      onChange={(e) => setNewGroupPos(Number(e.target.value))}
                    />
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={newGroupUpload}
                      onChange={(e) => setNewGroupUpload(e.target.checked)}
                    />{" "}
                    Pode enviar arquivos
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={newGroupActive}
                      onChange={(e) => setNewGroupActive(e.target.checked)}
                    />{" "}
                    Ativo
                  </label>
                  <fieldset>
                    <legend>Também vê os relatórios de</legend>
                    <div className="cio-grupos">
                      {(data.lista || [])
                        .filter((o: any) => o.kind !== "todos")
                        .map((o: any) => (
                          <label key={o.id} className="check">
                            <input
                              type="checkbox"
                              checked={newGroupSees.includes(o.id)}
                              onChange={(e) => {
                                if (e.target.checked) setNewGroupSees([...newGroupSees, o.id]);
                                else setNewGroupSees(newGroupSees.filter((id) => id !== o.id));
                              }}
                            />{" "}
                            {o.caminho}
                          </label>
                        ))}
                    </div>
                  </fieldset>
                  <button type="submit" className="cio-botao">
                    Criar grupo
                  </button>
                </form>
              </>
            )}

            {/* ── 8.7 ADMINISTRAÇÃO: USUÁRIOS (admin/usuarios.html) ────────── */}
            {view === "admin_usuarios" && (
              <>
                <h1>Usuários autorizados</h1>
                {renderAdminNav()}
                <p>
                  Somente e-mails desta lista conseguem entrar. O grupo define o que a pessoa vê e também o público de
                  relatórios enviados a ela por e-mail.
                </p>

                <div className="cio-tabela">
                  <table>
                    <thead>
                      <tr>
                        <th>E-mail</th>
                        <th>Nome</th>
                        <th>Grupo</th>
                        <th>Administrador</th>
                        <th>Ativo</th>
                        <th>Último login</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.users || []).map((u: any) => (
                        <tr key={u.id}>
                          <td>{u.email}</td>
                          <td>{u.name}</td>
                          <td>{u.group_name || '— (só vê "Todos")'}</td>
                          <td>{u.role === "admin" ? "sim" : ""}</td>
                          <td>{u.active ? "sim" : "não"}</td>
                          <td>{u.last_login_at ? formatDt(u.last_login_at) : "—"}</td>
                          <td>
                            <button
                              type="button"
                              className="cio-link-inline"
                              onClick={() => {
                                setIsEditingExistingUser(true);
                                setEditUserEmail(u.email);
                                setEditUserName(u.name || "");
                                setEditUserGroup(u.group_id || 0);
                                setEditUserAdmin(u.role === "admin");
                                setEditUserActive(Boolean(u.active));
                              }}
                            >
                              Editar
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <h2 id="form-usuario">
                  {isEditingExistingUser ? `Alterar ${editUserEmail}` : "Adicionar usuário"}
                </h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    postAdminAction(
                      {
                        action: "admin_save_user",
                        email: editUserEmail,
                        name: editUserName,
                        group_id: editUserGroup || null,
                        is_admin: editUserAdmin,
                        active: editUserActive,
                      },
                      "admin_usuarios",
                      "Usuário salvo com sucesso."
                    ).then((ok) => {
                      if (ok) {
                        setIsEditingExistingUser(false);
                        setEditUserEmail("");
                        setEditUserName("");
                        setEditUserGroup(0);
                        setEditUserAdmin(false);
                        setEditUserActive(true);
                      }
                    });
                  }}
                  className="cio-regra"
                >
                  {isEditingExistingUser ? (
                    <p className="largo">
                      <strong>{editUserEmail}</strong> ·{" "}
                      <button
                        type="button"
                        className="cio-link-inline"
                        onClick={() => {
                          setIsEditingExistingUser(false);
                          setEditUserEmail("");
                          setEditUserName("");
                        }}
                      >
                        cancelar
                      </button>
                    </p>
                  ) : (
                    <label>
                      E-mail
                      <input
                        type="email"
                        value={editUserEmail}
                        onChange={(e) => setEditUserEmail(e.target.value)}
                        required
                        placeholder="colaborador@europcar.com.br"
                      />
                    </label>
                  )}
                  <label>
                    Nome
                    <input
                      value={editUserName}
                      onChange={(e) => setEditUserName(e.target.value)}
                      placeholder="Nome completo"
                    />
                  </label>
                  <label>
                    Grupo
                    <select
                      value={editUserGroup}
                      onChange={(e) => setEditUserGroup(Number(e.target.value))}
                    >
                      <option value={0}>— nenhum (só vê &ldquo;Todos&rdquo;)</option>
                      {(data.all_groups || []).map((g: any) => (
                        <option key={g.id} value={g.id}>
                          {g.caminho}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={editUserAdmin}
                      onChange={(e) => setEditUserAdmin(e.target.checked)}
                    />{" "}
                    Administrador (vê tudo e configura o portal)
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={editUserActive}
                      onChange={(e) => setEditUserActive(e.target.checked)}
                    />{" "}
                    Ativo
                  </label>
                  <button type="submit" className="cio-botao">
                    Salvar
                  </button>
                </form>
              </>
            )}

            {/* ── 8.8 ADMINISTRAÇÃO: AUDITORIA (admin/auditoria.html) ──────── */}
            {view === "admin_auditoria" && (
              <>
                <h1>Auditoria</h1>
                {renderAdminNav()}
                <div className="cio-tabela">
                  <table>
                    <thead>
                      <tr>
                        <th>Quando</th>
                        <th>Usuário</th>
                        <th>Ação</th>
                        <th>Alvo</th>
                        <th>Detalhes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.rows || []).map((l: any) => (
                        <tr key={l.id}>
                          <td>{formatDt(l.at)}</td>
                          <td>{l.email}</td>
                          <td>{l.action}</td>
                          <td>{l.target}</td>
                          <td>
                            <small>{l.details}</small>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {/* ── 8.9 ADMINISTRAÇÃO: INTEGRAÇÃO ZOHO MAIL & WORKDRIVE ──────── */}
            {view === "admin_zoho" && (
              <>
                <h1>Integração Zoho Mail &amp; WorkDrive</h1>
                {renderAdminNav()}
                <p>
                  Configure as credenciais OAuth da Zoho para captura automática dos relatórios enviados ao Zoho Mail e
                  arquivamento no WorkDrive, sem precisar acessar o terminal do servidor.
                </p>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    postAdminAction(
                      {
                        action: "admin_save_zoho",
                        ...zohoForm,
                      },
                      "admin_zoho",
                      "Configurações Zoho salvas com sucesso."
                    );
                  }}
                  className="cio-regra"
                >
                  <h2>Parâmetros de Ingestão e Domínio</h2>
                  <label>
                    Domínio Corporativo Permitido
                    <input
                      value={zohoForm.allowed_domain || ""}
                      onChange={(e) => setZohoForm({ ...zohoForm, allowed_domain: e.target.value })}
                    />
                  </label>
                  <label>
                    Prefixo de Assunto Exigido
                    <input
                      value={zohoForm.subject_prefix || ""}
                      onChange={(e) => setZohoForm({ ...zohoForm, subject_prefix: e.target.value })}
                    />
                  </label>
                  <label>
                    IDs das Contas Zoho Mail (separados por vírgula)
                    <input
                      value={zohoForm.mail_account_ids || ""}
                      onChange={(e) => setZohoForm({ ...zohoForm, mail_account_ids: e.target.value })}
                    />
                  </label>
                  <label>
                    Pasta Raiz WorkDrive (ID)
                    <input
                      value={zohoForm.workdrive_root_folder_id || ""}
                      onChange={(e) =>
                        setZohoForm({ ...zohoForm, workdrive_root_folder_id: e.target.value })
                      }
                    />
                  </label>

                  <h2>Cliente OAuth Zoho de Ingestão (Self Client)</h2>
                  <label>
                    ZOHO_INGEST_CLIENT_ID
                    <input
                      value={zohoForm.zoho_ingest_client_id || ""}
                      onChange={(e) =>
                        setZohoForm({ ...zohoForm, zoho_ingest_client_id: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    ZOHO_INGEST_CLIENT_SECRET{" "}
                    {zohoForm.has_ingest_secret && "(já salvo — preencha apenas para substituir)"}
                    <input
                      type="password"
                      value={zohoForm.zoho_ingest_client_secret || ""}
                      onChange={(e) =>
                        setZohoForm({ ...zohoForm, zoho_ingest_client_secret: e.target.value })
                      }
                      placeholder={zohoForm.has_ingest_secret ? "••••••••••••" : ""}
                    />
                  </label>
                  <label>
                    ZOHO_INGEST_REFRESH_TOKEN{" "}
                    {zohoForm.has_ingest_refresh_token && "(já configurado ✅)"}
                    <input
                      type="password"
                      value={zohoForm.zoho_ingest_refresh_token || ""}
                      onChange={(e) =>
                        setZohoForm({ ...zohoForm, zoho_ingest_refresh_token: e.target.value })
                      }
                      placeholder={
                        zohoForm.has_ingest_refresh_token
                          ? "••••••••••••"
                          : "Ou gere abaixo com o código Self Client"
                      }
                    />
                  </label>

                  <h2>Cliente OAuth Zoho de Login (OIDC)</h2>
                  <label>
                    ZOHO_LOGIN_CLIENT_ID
                    <input
                      value={zohoForm.zoho_login_client_id || ""}
                      onChange={(e) =>
                        setZohoForm({ ...zohoForm, zoho_login_client_id: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    ZOHO_LOGIN_CLIENT_SECRET {zohoForm.has_login_secret && "(já salvo)"}
                    <input
                      type="password"
                      value={zohoForm.zoho_login_client_secret || ""}
                      onChange={(e) =>
                        setZohoForm({ ...zohoForm, zoho_login_client_secret: e.target.value })
                      }
                      placeholder={zohoForm.has_login_secret ? "••••••••••••" : ""}
                    />
                  </label>

                  <label className="check">
                    <input
                      type="checkbox"
                      checked={Boolean(zohoForm.ingest_enabled)}
                      onChange={(e) =>
                        setZohoForm({ ...zohoForm, ingest_enabled: e.target.checked })
                      }
                    />{" "}
                    INGEST_ENABLED (Ativar sincronização automática via cron)
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={Boolean(zohoForm.require_dmarc)}
                      onChange={(e) =>
                        setZohoForm({ ...zohoForm, require_dmarc: e.target.checked })
                      }
                    />{" "}
                    Exigir verificação DMARC=pass nos e-mails recebidos
                  </label>

                  <button type="submit" className="cio-botao">
                    Salvar Configurações Zoho
                  </button>
                </form>

                <h2>Gerar Refresh Token a partir do Código Zoho Self Client</h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    postAdminAction(
                      {
                        action: "admin_exchange_zoho_code",
                        code: zohoAuthCode,
                      },
                      "admin_zoho",
                      "Refresh Token gerado e salvo automaticamente!"
                    ).then((ok) => {
                      if (ok) setZohoAuthCode("");
                    });
                  }}
                  className="cio-regra"
                >
                  <label className="largo">
                    Código temporário gerado em Zoho API Console › Self Client › Generate Code (escopos:
                    ZohoMail.accounts.READ, ZohoMail.folders.READ, ZohoMail.messages.READ, WorkDrive.files.READ,
                    WorkDrive.files.CREATE)
                    <input
                      value={zohoAuthCode}
                      onChange={(e) => setZohoAuthCode(e.target.value)}
                      placeholder="1000.xxxx..."
                      required
                    />
                  </label>
                  <button type="submit" className="cio-botao sec">
                    Trocar Código por Refresh Token
                  </button>
                </form>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}

// ─── Subcomponentes de Formulários Administrativos ────────────────────────────

function ReportAdminEditor({
  report,
  allAreas,
  allGroups,
  initialGroups,
  onSave,
}: {
  report: any;
  allAreas: any[];
  allGroups: any[];
  initialGroups: number[];
  onSave: (payload: any) => void;
}) {
  const [areaId, setAreaId] = useState<number>(report.area_id || 0);
  const [groups, setGroups] = useState<number[]>(initialGroups);
  const [confirmSender, setConfirmSender] = useState(false);

  return (
    <section className="cio-painel-admin" aria-labelledby="t-admin">
      <h2 id="t-admin">Administração deste relatório</h2>
      <p>
        Status: <strong>{report.status}</strong>
        {!report.sender_verified && (
          <>
            {" "}
            · <strong className="cio-erro">remetente não autenticado</strong>
          </>
        )}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave({
            action: "admin_report_action",
            report_id: report.id,
            acao: "publicar",
            area_id: areaId,
            group_ids: groups,
            confirmar_remetente: confirmSender,
          });
        }}
        className="cio-regra"
      >
        <label>
          Área (assunto)
          <select value={areaId} onChange={(e) => setAreaId(Number(e.target.value))}>
            <option value={0}>—</option>
            {allAreas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="largo">
          <legend>Quem vê</legend>
          <div className="cio-grupos">
            {allGroups.map((g) => (
              <label key={g.id} className="check">
                <input
                  type="checkbox"
                  checked={groups.includes(g.id)}
                  onChange={(e) => {
                    if (e.target.checked) setGroups([...groups, g.id]);
                    else setGroups(groups.filter((id) => id !== g.id));
                  }}
                />{" "}
                {g.caminho}
              </label>
            ))}
          </div>
        </fieldset>
        {!report.sender_verified && (
          <label className="check largo">
            <input
              type="checkbox"
              checked={confirmSender}
              onChange={(e) => setConfirmSender(e.target.checked)}
            />{" "}
            Confirmo que o remetente é legítimo
          </label>
        )}
        <button type="submit" className="cio-botao">
          {report.status === "publicado" ? "Salvar e manter publicado" : "Publicar"}
        </button>
      </form>
      {report.status === "publicado" && (
        <div style={{ marginTop: 10 }}>
          <button
            type="button"
            className="cio-botao perigo"
            onClick={() =>
              onSave({
                action: "admin_report_action",
                report_id: report.id,
                acao: "despublicar",
              })
            }
          >
            Despublicar (ninguém além de administradores verá)
          </button>
        </div>
      )}
    </section>
  );
}

function QuarantineRow({
  row,
  allAreas,
  allGroups,
  onOpen,
  onAction,
}: {
  row: any;
  allAreas: any[];
  allGroups: any[];
  onOpen: () => void;
  onAction: (payload: any) => void;
}) {
  const [areaId, setAreaId] = useState<number>(row.area_id || 0);
  const [groups, setGroups] = useState<number[]>(row.grupos_sugeridos || []);
  const [confirmSender, setConfirmSender] = useState(false);

  return (
    <tr>
      <td>{formatDt(row.received_at)}</td>
      <td>
        <button type="button" className="cio-link-inline" onClick={onOpen}>
          {row.subject}
        </button>
        <br />
        <small>{row.sender}</small>
      </td>
      <td>
        <small>{row.status_reason}</small>
        {!row.sender_verified && (
          <>
            <br />
            <strong className="cio-erro">Remetente não autenticado — confira antes de publicar.</strong>
          </>
        )}
        {row.reconhecidos?.length > 0 && (
          <>
            <br />
            <small>Destinatários cadastrados: {row.reconhecidos.join(", ")}</small>
          </>
        )}
        {row.ignorados?.length > 0 && (
          <>
            <br />
            <small>Não cadastrados (ignorados): {row.ignorados.join(", ")}</small>
          </>
        )}
      </td>
      <td>
        <div className="cio-inline-form">
          <select value={areaId} onChange={(e) => setAreaId(Number(e.target.value))}>
            <option value={0}>Área…</option>
            {allAreas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <div className="cio-grupos">
            {allGroups.map((g) => (
              <label key={g.id} className="check">
                <input
                  type="checkbox"
                  checked={groups.includes(g.id)}
                  onChange={(e) => {
                    if (e.target.checked) setGroups([...groups, g.id]);
                    else setGroups(groups.filter((id) => id !== g.id));
                  }}
                />{" "}
                {g.caminho}
              </label>
            ))}
          </div>
          {!row.sender_verified && (
            <label className="check">
              <input
                type="checkbox"
                checked={confirmSender}
                onChange={(e) => setConfirmSender(e.target.checked)}
              />{" "}
              Confirmo que o remetente é legítimo
            </label>
          )}
          <button
            type="button"
            className="cio-botao"
            onClick={() =>
              onAction({
                action: "admin_report_action",
                report_id: row.id,
                acao: "publicar",
                area_id: areaId,
                group_ids: groups,
                confirmar_remetente: confirmSender,
              })
            }
          >
            Publicar
          </button>
        </div>
      </td>
      <td>
        <button
          type="button"
          className="cio-botao sec"
          onClick={() =>
            onAction({
              action: "admin_report_action",
              report_id: row.id,
              acao: "despublicar",
            })
          }
        >
          Descartar
        </button>
      </td>
    </tr>
  );
}

function SourceRow({ source, onSave }: { source: any; onSave: (p: any) => void }) {
  const [reqPrefix, setReqPrefix] = useState(Boolean(source.require_prefix));
  const [active, setActive] = useState(Boolean(source.active));
  const [note, setNote] = useState(source.note || "");

  return (
    <tr>
      <td>
        <strong>{source.email}</strong>
        <br />
        <small>desde {formatDt(source.created_at)}</small>
      </td>
      <td>
        <label className="check">
          <input
            type="checkbox"
            checked={reqPrefix}
            onChange={(e) => setReqPrefix(e.target.checked)}
          />{" "}
          sim
        </label>
      </td>
      <td>
        <label className="check">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> sim
        </label>
      </td>
      <td>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
      </td>
      <td>
        <button
          type="button"
          className="cio-botao"
          onClick={() =>
            onSave({
              action: "admin_save_source",
              source_id: source.id,
              require_prefix: reqPrefix,
              active,
              note,
            })
          }
        >
          Salvar
        </button>
      </td>
    </tr>
  );
}

function AreaRow({ area, onSave }: { area: any; onSave: (p: any) => void }) {
  const [name, setName] = useState(area.name || "");
  const [active, setActive] = useState(Boolean(area.active));

  return (
    <tr>
      <td>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
      </td>
      <td>{area.total}</td>
      <td>
        <label className="check">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> sim
        </label>
      </td>
      <td>
        <button
          type="button"
          className="cio-botao"
          onClick={() =>
            onSave({
              action: "admin_save_area",
              area_id: area.id,
              name,
              active,
            })
          }
        >
          Salvar
        </button>
      </td>
    </tr>
  );
}

function RuleFormCard({
  rule,
  allAreas,
  allGroups,
  onSave,
}: {
  rule: any | null;
  allAreas: any[];
  allGroups: any[];
  onSave: (p: any) => void;
}) {
  const [name, setName] = useState(rule?.name || "");
  const [position, setPosition] = useState<number>(rule?.position ?? 100);
  const [senderPattern, setSenderPattern] = useState(rule?.sender_pattern || "");
  const [subjectRegex, setSubjectRegex] = useState(rule?.subject_regex || "");
  const [areaId, setAreaId] = useState<number>(rule?.area_id || 0);
  const [priority, setPriority] = useState(rule?.priority || "normal");
  const [groupId, setGroupId] = useState<number>(rule?.group_id || 0);
  const [audienceMode, setAudienceMode] = useState(rule?.audience_mode || "destinatarios");
  const [ruleAction, setRuleAction] = useState(rule?.action || "quarentena");
  const [active, setActive] = useState(rule ? Boolean(rule.active) : true);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          action: "admin_save_rule",
          rule_id: rule?.id || 0,
          name,
          position,
          sender_pattern: senderPattern,
          subject_regex: subjectRegex,
          area_id: areaId,
          priority,
          group_id: groupId,
          audience_mode: audienceMode,
          rule_action: ruleAction,
          active,
        });
        if (!rule) {
          setName("");
          setSenderPattern("");
          setSubjectRegex("");
        }
      }}
      className="cio-regra"
    >
      <h2>{rule ? rule.name : "Nova regra"}</h2>
      <label>
        Nome
        <input value={name} onChange={(e) => setName(e.target.value)} required />
      </label>
      <label>
        Posição
        <input
          type="number"
          value={position}
          onChange={(e) => setPosition(Number(e.target.value))}
        />
      </label>
      <label>
        Remetente (regex)
        <input value={senderPattern} onChange={(e) => setSenderPattern(e.target.value)} />
      </label>
      <label>
        Assunto (regex)
        <input value={subjectRegex} onChange={(e) => setSubjectRegex(e.target.value)} />
      </label>
      <label>
        Área
        <select value={areaId} onChange={(e) => setAreaId(Number(e.target.value))}>
          <option value={0}>—</option>
          {allAreas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Prioridade
        <select value={priority} onChange={(e) => setPriority(e.target.value)}>
          <option value="baixa">baixa</option>
          <option value="normal">normal</option>
          <option value="alta">alta</option>
        </select>
      </label>
      <label>
        Público padrão
        <select value={groupId} onChange={(e) => setGroupId(Number(e.target.value))}>
          <option value={0}>— (só pelos destinatários)</option>
          {allGroups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.caminho}
            </option>
          ))}
        </select>
      </label>
      <label>
        Como definir o público
        <select value={audienceMode} onChange={(e) => setAudienceMode(e.target.value)}>
          <option value="destinatarios">Pelos destinatários do e-mail</option>
          <option value="fixo">Fixo (ignorar destinatários)</option>
        </select>
      </label>
      <label>
        Ação
        <select value={ruleAction} onChange={(e) => setRuleAction(e.target.value)}>
          <option value="quarentena">quarentena</option>
          <option value="publicar">publicar</option>
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Ativa
      </label>
      <button type="submit" className="cio-botao">
        Salvar
      </button>
    </form>
  );
}

function FolderFormCard({
  folder,
  allAreas,
  onSave,
}: {
  folder: any | null;
  allAreas: any[];
  onSave: (p: any) => void;
}) {
  const [name, setName] = useState(folder?.name || "");
  const [q, setQ] = useState(folder?.q || "");
  const [matchAny, setMatchAny] = useState(Boolean(folder?.match_any));
  const [areaSlug, setAreaSlug] = useState(folder?.area_slug || "");
  const [priority, setPriority] = useState(folder?.priority || "");
  const [position, setPosition] = useState<number>(folder?.position ?? 100);
  const [active, setActive] = useState(folder ? Boolean(folder.active) : true);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          action: "admin_save_folder",
          folder_id: folder?.id || 0,
          name,
          q,
          match_any: matchAny,
          area_slug: areaSlug,
          priority,
          position,
          active,
        });
        if (!folder) {
          setName("");
          setQ("");
        }
      }}
      className="cio-regra"
    >
      <h2>
        {folder ? folder.name : "Nova pasta"}
        {folder && !folder.active && <small> (desativada)</small>}
      </h2>
      <label>
        Nome
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={80}
          placeholder="ex.: Reclamações de caução"
        />
      </label>
      <label>
        Termos de busca
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          maxLength={200}
          placeholder='ex.: caução estorno ou "stop sell"'
        />
      </label>
      <label>
        Combinar termos
        <select
          value={matchAny ? "1" : ""}
          onChange={(e) => setMatchAny(e.target.value === "1")}
        >
          <option value="">Todas as palavras</option>
          <option value="1">Qualquer uma das palavras</option>
        </select>
      </label>
      <label>
        Área
        <select value={areaSlug} onChange={(e) => setAreaSlug(e.target.value)}>
          <option value="">Todas</option>
          {allAreas.map((a) => (
            <option key={a.slug} value={a.slug}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Prioridade
        <select value={priority} onChange={(e) => setPriority(e.target.value)}>
          <option value="">Todas</option>
          <option value="alta">alta</option>
          <option value="normal">normal</option>
          <option value="baixa">baixa</option>
        </select>
      </label>
      <label>
        Ordem no menu
        <input
          type="number"
          value={position}
          onChange={(e) => setPosition(Number(e.target.value))}
        />
      </label>
      <label className="check">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Ativa
      </label>
      <button type="submit" className="cio-botao">
        Salvar
      </button>
    </form>
  );
}

function GroupFormCard({
  group,
  allGroups,
  initialSees,
  onSave,
}: {
  group: any;
  allGroups: any[];
  initialSees: number[];
  onSave: (p: any) => void;
}) {
  const [name, setName] = useState(group.name || "");
  const [kind, setKind] = useState(group.kind || "interno");
  const [parentId, setParentId] = useState<number>(group.parent_id || 0);
  const [position, setPosition] = useState<number>(group.position ?? 100);
  const [canUpload, setCanUpload] = useState(Boolean(group.can_upload));
  const [active, setActive] = useState(Boolean(group.active));
  const [sees, setSees] = useState<number[]>(initialSees);

  const levelClass = group.nivel ? `subgrupo nivel-${Math.min(group.nivel, 3)}` : "";

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          action: "admin_save_group",
          group_id: group.id,
          name,
          kind,
          parent_id: parentId || null,
          position,
          can_upload: canUpload,
          active,
          sees,
        });
      }}
      className={`cio-regra ${levelClass}`}
    >
      <h2>
        {group.caminho}{" "}
        <small className="cio-vazio">
          · {group.pessoas} pessoa{group.pessoas === 1 ? "" : "s"} · {group.relatorios} relatório
          {group.relatorios === 1 ? "" : "s"}
          {!group.active ? " · desativado" : ""}
        </small>
      </h2>
      <label>
        Nome
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
      </label>
      <label>
        Tipo
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="interno">Interno (funcionários)</option>
          <option value="franqueado">Franqueado</option>
        </select>
      </label>
      <label>
        Grupo pai
        <select value={parentId} onChange={(e) => setParentId(Number(e.target.value))}>
          <option value={0}>— nenhum (grupo principal)</option>
          {allGroups
            .filter((o) => o.kind !== "todos" && o.id !== group.id)
            .map((o) => (
              <option key={o.id} value={o.id}>
                {o.caminho}
              </option>
            ))}
        </select>
      </label>
      <label>
        Ordem
        <input
          type="number"
          value={position}
          onChange={(e) => setPosition(Number(e.target.value))}
        />
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={canUpload}
          onChange={(e) => setCanUpload(e.target.checked)}
        />{" "}
        Pode enviar arquivos
      </label>
      <label className="check">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Ativo
      </label>
      <fieldset>
        <legend>Também vê os relatórios de</legend>
        <div className="cio-grupos">
          {allGroups
            .filter((o) => o.kind !== "todos" && o.id !== group.id)
            .map((o) => (
              <label key={o.id} className="check">
                <input
                  type="checkbox"
                  checked={sees.includes(o.id)}
                  onChange={(e) => {
                    if (e.target.checked) setSees([...sees, o.id]);
                    else setSees(sees.filter((id) => id !== o.id));
                  }}
                />{" "}
                {o.caminho}
              </label>
            ))}
        </div>
      </fieldset>
      <button type="submit" className="cio-botao">
        Salvar
      </button>
    </form>
  );
}
