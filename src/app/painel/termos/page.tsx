"use client";

import { useState, useEffect, useRef } from "react";
import { isTrustedTermsUrl, TRUSTED_TERMS_HOSTS } from "@/lib/termsUrlPolicy";

interface Integrity {
  status: "OK" | "WARNING" | "BLOCKED";
  reason?: string;
  untrustedLinks?: string[];
}

interface HistoryEntry {
  at: string;
  action: "UPLOAD" | "LINK" | "RESTORE";
  by: string;
  fileName: string;
  kind: "file" | "link";
  sha256?: string;
  sizeBytes?: number;
  untrustedLinks?: string[];
}

interface TermsDoc {
  id: string;
  type: string;
  fileName: string;
  mimeType: string;
  updatedAt: string;
  sha256?: string | null;
  sizeBytes?: number | null;
  uploadedBy?: string;
  integrity?: Integrity;
  previous?: {
    fileName: string;
    updatedAt: string;
    uploadedBy: string;
    isLink: boolean;
    integrity: Integrity;
  } | null;
  history?: HistoryEntry[];
}

const ALL_TERMS = [
  {
    type: "RESERVA",
    label: "Termos e Condições da Reserva",
    description: "Documento com os termos gerais para todas as reservas realizadas na plataforma.",
    supportLink: false,
  },
  {
    type: "PAIS",
    label: "Termos e Condições do País de Destino",
    description: "Termos específicos do país onde a reserva será realizada. Aceita arquivo ou link oficial Europcar.",
    supportLink: true,
  },
  {
    type: "BRASIL_ONLINE",
    label: "Termos de Reserva Online — Brasil",
    description: "Termos e condições para reservas online realizadas no Brasil.",
    supportLink: false,
  },
];

const ACTION_LABEL: Record<HistoryEntry["action"], string> = {
  UPLOAD: "Arquivo enviado",
  LINK: "Link alterado",
  RESTORE: "Versão restaurada",
};

function fmtDate(iso?: string) {
  if (!iso) return "—";
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "—" : d.toLocaleString("pt-BR");
}

function fmtSize(bytes?: number | null) {
  if (!bytes) return "";
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

function IntegrityBadge({ integrity }: { integrity?: Integrity }) {
  if (!integrity) return null;
  if (integrity.status === "OK") {
    return <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">Verificado</span>;
  }
  if (integrity.status === "WARNING") {
    return <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30">Revisar links</span>;
  }
  return <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-red-500/20 text-red-300 border border-red-500/40">Bloqueado no site</span>;
}

export default function TermosPage() {
  const [docs, setDocs] = useState<TermsDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: "success" | "error" | "warning"; text: string } | null>(null);
  const [paisUrl, setPaisUrl] = useState("");
  const [paisMode, setPaisMode] = useState<"file" | "link">("link");
  const [openHistory, setOpenHistory] = useState<string | null>(null);
  const [pendingUntrusted, setPendingUntrusted] = useState<{
    type: string;
    fileName: string;
    fileData: string;
    links: string[];
  } | null>(null);
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const fetchDocs = async () => {
    try {
      const res = await fetch("/api/admin/terms", { cache: "no-store" });
      const data = await res.json();
      const arr: TermsDoc[] = Array.isArray(data) ? data : [];
      setDocs(arr);
      const paisDoc = arr.find((d) => d.type === "PAIS");
      if (paisDoc) {
        if (paisDoc.mimeType === "text/uri-list") {
          setPaisUrl(paisDoc.fileName);
          setPaisMode("link");
        } else {
          setPaisMode("file");
        }
      }
    } catch {
      setDocs([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDocs();
  }, []);

  const getDoc = (type: string) => docs.find((d) => d.type === type);

  const postTerms = async (payload: Record<string, any>, successText: string) => {
    const res = await fetch("/api/admin/terms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setMessage({ type: "success", text: successText });
      fetchDocs();
      return { ok: true, data };
    }
    return { ok: false, status: res.status, data };
  };

  const handleUpload = async (type: string) => {
    const input = fileRefs.current[type];
    if (!input?.files?.length) return;
    const file = input.files[0];

    if (file.size > 10 * 1024 * 1024) {
      setMessage({ type: "error", text: "Arquivo muito grande. Máximo: 10MB." });
      input.value = "";
      return;
    }

    setBusy(type);
    setMessage(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = reader.result as string;
          resolve(result.split(",")[1] || result);
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const r = await postTerms(
        { type, fileName: file.name, fileData: base64 },
        `"${file.name}" verificado e publicado com sucesso.`
      );
      if (!r.ok) {
        if (r.status === 409 && r.data?.code === "UNTRUSTED_LINKS") {
          setPendingUntrusted({ type, fileName: file.name, fileData: base64, links: r.data.untrustedLinks || [] });
          setMessage({ type: "warning", text: r.data.error });
        } else {
          setMessage({ type: "error", text: r.data?.error || "Erro ao enviar arquivo." });
        }
      }
    } catch (e: any) {
      setMessage({ type: "error", text: e?.message || "Erro ao enviar arquivo." });
    } finally {
      setBusy(null);
      if (input) input.value = "";
    }
  };

  const confirmUntrusted = async () => {
    if (!pendingUntrusted) return;
    const p = pendingUntrusted;
    setBusy(p.type);
    setPendingUntrusted(null);
    const r = await postTerms(
      { type: p.type, fileName: p.fileName, fileData: p.fileData, acceptUntrustedLinks: true },
      `"${p.fileName}" publicado (links externos confirmados por você).`
    );
    if (!r.ok) setMessage({ type: "error", text: r.data?.error || "Erro ao enviar arquivo." });
    setBusy(null);
  };

  const handleSaveLink = async () => {
    const url = paisUrl.trim();
    if (!isTrustedTermsUrl(url)) {
      setMessage({ type: "error", text: "Use apenas um link HTTPS de domínio oficial Europcar (ex.: https://www.europcar.com/...)." });
      return;
    }
    setBusy("PAIS");
    setMessage(null);
    const r = await postTerms({ type: "PAIS", externalUrl: url }, "Link oficial salvo com sucesso.");
    if (!r.ok) setMessage({ type: "error", text: r.data?.error || "Erro ao salvar link." });
    setBusy(null);
  };

  const handleRestore = async (type: string) => {
    setBusy(type);
    setMessage(null);
    const r = await postTerms({ type, action: "restore" }, "Versão anterior restaurada com sucesso.");
    if (!r.ok) setMessage({ type: "error", text: r.data?.error || "Erro ao restaurar." });
    setBusy(null);
  };

  const getViewUrl = (type: string) => {
    const map: Record<string, string> = { RESERVA: "reserva", PAIS: "pais", BRASIL_ONLINE: "brasil" };
    return `/api/terms/${map[type]}`;
  };

  const blockedDocs = docs.filter((d) => d.integrity?.status === "BLOCKED");
  const linkTypedIsValid = !paisUrl.trim() || isTrustedTermsUrl(paisUrl);

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-black text-white">Termos e Condições</h1>
        <p className="text-gray-400 text-sm mt-1">
          Documentos exibidos no checkout e no rodapé do site. Toda alteração exige código enviado ao seu e-mail e fica registrada.
        </p>
      </div>

      {blockedDocs.length > 0 && (
        <div className="mb-6 p-4 rounded-xl border border-red-700 bg-red-950/40">
          <p className="text-red-300 text-sm font-bold mb-1">
            {blockedDocs.length === 1 ? "1 documento está bloqueado no site" : `${blockedDocs.length} documentos estão bloqueados no site`}
          </p>
          <ul className="text-red-200/90 text-xs space-y-1">
            {blockedDocs.map((d) => (
              <li key={d.type}>
                <strong>{ALL_TERMS.find((t) => t.type === d.type)?.label}:</strong> {d.integrity?.reason}
              </li>
            ))}
          </ul>
          <p className="text-red-200/70 text-xs mt-2">
            O cliente não vê esses documentos. Envie o arquivo oficial novamente ou restaure a versão anterior.
          </p>
        </div>
      )}

      {message && (
        <div
          className={`mb-6 p-4 rounded-lg border text-sm font-bold ${
            message.type === "success"
              ? "bg-green-900/30 border-green-800 text-green-400"
              : message.type === "warning"
              ? "bg-amber-900/30 border-amber-700 text-amber-300"
              : "bg-red-900/30 border-red-800 text-red-400"
          }`}
        >
          {message.text}
        </div>
      )}

      {pendingUntrusted && (
        <div className="mb-6 p-5 rounded-xl border border-amber-600 bg-amber-950/40">
          <p className="text-amber-200 text-sm font-bold mb-2">
            &ldquo;{pendingUntrusted.fileName}&rdquo; contém links para fora da Europcar:
          </p>
          <ul className="text-xs text-amber-100 font-mono space-y-1 mb-3 max-h-40 overflow-y-auto break-all">
            {pendingUntrusted.links.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          <p className="text-xs text-amber-200/80 mb-3">
            Se você não reconhece algum desses endereços, cancele: pode ser um documento adulterado.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPendingUntrusted(null)}
              className="px-4 py-2 rounded-lg bg-gray-800 text-gray-200 text-xs font-bold"
            >
              Cancelar envio
            </button>
            <button
              type="button"
              onClick={confirmUntrusted}
              className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold"
            >
              Conferi os links, publicar mesmo assim
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-green-500 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {ALL_TERMS.map((config) => {
            const doc = getDoc(config.type);
            const isBusy = busy === config.type;
            const isPais = config.type === "PAIS";
            const isLink = doc?.mimeType === "text/uri-list";
            const linkSafe = isLink && isTrustedTermsUrl(doc?.fileName);

            return (
              <div
                key={config.type}
                className={`bg-gray-900 border rounded-xl p-6 flex flex-col ${
                  doc?.integrity?.status === "BLOCKED" ? "border-red-700" : "border-gray-800"
                }`}
              >
                <div className="mb-4">
                  <h3 className="text-white font-bold text-sm">{config.label}</h3>
                  <p className="text-gray-500 text-xs mt-1">{config.description}</p>
                </div>

                {doc ? (
                  <div className="bg-gray-800 rounded-lg p-3 mb-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-gray-300 text-xs font-bold">{isLink ? "Link ativo" : "Arquivo ativo"}</span>
                      <IntegrityBadge integrity={doc.integrity} />
                    </div>

                    {isLink ? (
                      linkSafe ? (
                        <a href={doc.fileName} target="_blank" rel="noopener noreferrer" className="text-blue-400 text-sm font-medium hover:underline break-all">
                          {doc.fileName}
                        </a>
                      ) : (
                        <p className="text-red-300 text-xs font-mono break-all">{doc.fileName}</p>
                      )
                    ) : (
                      <p className="text-white text-sm font-medium truncate" title={doc.fileName}>{doc.fileName}</p>
                    )}

                    <div className="text-gray-500 text-[11px] space-y-0.5">
                      <p>Atualizado: {fmtDate(doc.updatedAt)}</p>
                      <p>Por: <span className="text-gray-300">{doc.uploadedBy}</span></p>
                      {doc.sha256 && (
                        <p title={doc.sha256}>
                          Impressão digital: <span className="font-mono text-gray-400">{doc.sha256.slice(0, 16)}…</span>
                          {doc.sizeBytes ? ` · ${fmtSize(doc.sizeBytes)}` : ""}
                        </p>
                      )}
                    </div>

                    {doc.integrity?.status !== "OK" && doc.integrity?.reason && (
                      <p className={`text-[11px] leading-snug ${doc.integrity.status === "BLOCKED" ? "text-red-300" : "text-amber-300"}`}>
                        {doc.integrity.reason}
                      </p>
                    )}
                    {doc.integrity?.untrustedLinks && doc.integrity.untrustedLinks.length > 0 && (
                      <ul className="text-[10px] font-mono text-amber-200/90 break-all max-h-24 overflow-y-auto">
                        {doc.integrity.untrustedLinks.map((l) => <li key={l}>{l}</li>)}
                      </ul>
                    )}

                    {!isLink && doc.integrity?.status !== "BLOCKED" && (
                      <a href={getViewUrl(config.type)} target="_blank" rel="noopener noreferrer" className="text-blue-400 text-xs hover:underline inline-block">
                        Visualizar documento publicado
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="bg-gray-800/50 border border-dashed border-gray-700 rounded-lg p-3 mb-4 text-center">
                    <span className="text-gray-500 text-xs">Nenhum conteúdo configurado</span>
                  </div>
                )}

                {isPais && (
                  <div className="flex rounded-lg overflow-hidden border border-gray-700 mb-4">
                    <button
                      type="button"
                      onClick={() => setPaisMode("link")}
                      className={`flex-1 py-2 text-xs font-bold transition-colors ${paisMode === "link" ? "bg-blue-600 text-white" : "bg-gray-800 text-gray-400 hover:text-white"}`}
                    >
                      Link oficial
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaisMode("file")}
                      className={`flex-1 py-2 text-xs font-bold transition-colors ${paisMode === "file" ? "bg-green-600 text-white" : "bg-gray-800 text-gray-400 hover:text-white"}`}
                    >
                      Arquivo
                    </button>
                  </div>
                )}

                <div className="mt-auto space-y-2">
                  {isPais && paisMode === "link" ? (
                    <>
                      <input
                        type="url"
                        value={paisUrl}
                        onChange={(e) => setPaisUrl(e.target.value)}
                        placeholder="https://www.europcar.com/..."
                        className={`w-full bg-gray-800 border rounded-lg px-4 py-3 text-white text-sm outline-none transition-colors ${
                          linkTypedIsValid ? "border-gray-700 focus:border-blue-500" : "border-red-600"
                        }`}
                      />
                      <p className={`text-[11px] ${linkTypedIsValid ? "text-gray-500" : "text-red-400"}`}>
                        Aceita apenas HTTPS em: {TRUSTED_TERMS_HOSTS.slice(0, 2).join(", ")} e demais domínios oficiais Europcar.
                      </p>
                      <button
                        type="button"
                        onClick={handleSaveLink}
                        disabled={isBusy || !paisUrl.trim() || !linkTypedIsValid}
                        className="w-full py-3 rounded-lg text-sm font-bold transition-colors bg-blue-600/20 text-blue-300 hover:bg-blue-600/30 border border-blue-600/30 disabled:bg-gray-800 disabled:text-gray-500 disabled:border-gray-800 disabled:cursor-not-allowed"
                      >
                        {isBusy ? "Salvando..." : "Salvar link oficial"}
                      </button>
                    </>
                  ) : (
                    <>
                      <input
                        ref={(el) => { fileRefs.current[config.type] = el; }}
                        type="file"
                        accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        className="hidden"
                        onChange={() => handleUpload(config.type)}
                      />
                      <button
                        type="button"
                        onClick={() => fileRefs.current[config.type]?.click()}
                        disabled={isBusy}
                        className="w-full py-3 rounded-lg text-sm font-bold transition-colors bg-yellow-600/20 text-yellow-300 hover:bg-yellow-600/30 border border-yellow-600/30 disabled:bg-gray-800 disabled:text-gray-500 disabled:cursor-wait"
                      >
                        {isBusy ? "Verificando arquivo..." : doc && !isLink ? "Substituir arquivo" : "Enviar arquivo (PDF ou DOC)"}
                      </button>
                    </>
                  )}

                  {doc?.previous && (
                    <button
                      type="button"
                      onClick={() => handleRestore(config.type)}
                      disabled={isBusy || doc.previous.integrity.status === "BLOCKED"}
                      title={`Anterior: ${doc.previous.fileName} — ${fmtDate(doc.previous.updatedAt)} por ${doc.previous.uploadedBy}`}
                      className="w-full py-2 rounded-lg text-xs font-bold bg-gray-800 hover:bg-gray-700 text-gray-200 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {doc.previous.integrity.status === "BLOCKED"
                        ? "Versão anterior bloqueada"
                        : `Restaurar versão anterior (${fmtDate(doc.previous.updatedAt)})`}
                    </button>
                  )}

                  {doc?.history && doc.history.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setOpenHistory(openHistory === config.type ? null : config.type)}
                      className="w-full text-[11px] font-bold text-gray-400 hover:text-white py-1"
                    >
                      {openHistory === config.type ? "Ocultar histórico" : `Ver histórico de alterações (${doc.history.length})`}
                    </button>
                  )}
                </div>

                {openHistory === config.type && doc?.history && (
                  <ul className="mt-3 border-t border-gray-800 pt-3 space-y-2 max-h-64 overflow-y-auto">
                    {doc.history.map((h, i) => (
                      <li key={`${h.at}-${i}`} className="text-[11px] text-gray-400 leading-snug">
                        <span className="text-gray-200 font-bold">{ACTION_LABEL[h.action]}</span> · {fmtDate(h.at)}
                        <br />
                        <span className="text-gray-300">{h.by}</span> — <span className="break-all">{h.fileName}</span>
                        {h.sha256 && <span className="font-mono text-gray-500"> · {h.sha256.slice(0, 12)}…</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-8 bg-blue-900/20 border border-blue-800/30 rounded-xl p-5">
        <h4 className="text-blue-300 text-sm font-bold mb-2">Como a proteção funciona</h4>
        <ul className="text-gray-400 text-xs space-y-1.5">
          <li>• Cada substituição pede um <strong className="text-white">código de 6 dígitos no seu e-mail</strong> e avisa o e-mail do proprietário.</li>
          <li>• O sistema confere o conteúdo real do arquivo: só aceita PDF, DOC ou DOCX verdadeiros, sem JavaScript, macros ou arquivos escondidos.</li>
          <li>• Links do País de Destino só podem apontar para domínios oficiais Europcar em HTTPS.</li>
          <li>• Documentos ou links reprovados ficam <strong className="text-white">invisíveis para o cliente</strong> até serem corrigidos.</li>
          <li>• A versão anterior fica guardada e pode ser restaurada em um clique; o histórico mostra quem alterou e quando.</li>
        </ul>
      </div>
    </div>
  );
}
