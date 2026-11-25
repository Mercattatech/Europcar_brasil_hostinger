"use client";

import React, { useEffect, useRef, useState } from "react";

type ChallengeMode =
  | {
      kind: "STEP_UP";
      scope: string;
      scopeLabel: string;
      singleUse: boolean;
    }
  | {
      kind: "RESERVATION";
      resNumber: string;
      email: string;
    };

interface ActivePrompt {
  key: string;
  mode: ChallengeMode;
  resolve: (token: string | null) => void;
}

interface CachedToken {
  token: string;
  expiresAtMs: number;
}

/**
 * Interceptador global de requisições HTTP 428 (Precondition Required):
 * - STEP_UP_2FA_REQUIRED (ações sensíveis no /painel e alteração de perfil)
 * - RESERVATION_2FA_REQUIRED (consulta sem login, alteração e cancelamento de reservas)
 *
 * Abre automaticamente o modal de 6 dígitos sem desmontar a página atual nem perder
 * os dados preenchidos no formulário, e reenvia a requisição original assim que confirmado.
 */
export default function GlobalTwoFactorInterceptor() {
  const [activePrompt, setActivePrompt] = useState<ActivePrompt | null>(null);
  const [challengeId, setChallengeId] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [cooldown, setCooldown] = useState(0);

  const cachedTokensRef = useRef<Map<string, CachedToken>>(new Map());
  const inflightPromptsRef = useRef<Map<string, Promise<string | null>>>(new Map());
  const promptQueueRef = useRef<ActivePrompt[]>([]);
  const activePromptRef = useRef<ActivePrompt | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((p) => (p <= 1 ? 0 : p - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  const sendCodeForPrompt = async (prompt: ActivePrompt) => {
    setSending(true);
    setError("");
    setInfo("");
    try {
      if (prompt.mode.kind === "STEP_UP") {
        const origFetch = (window as any).__europcarOrigFetch || window.fetch;
        const res = await origFetch("/api/auth/2fa/step-up/request", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scope: prompt.mode.scope }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Não foi possível enviar o código por e-mail.");
        } else {
          setChallengeId(data.challengeId);
          setMaskedEmail(data.maskedEmail || "seu e-mail");
          setCooldown(30);
        }
      } else {
        const origFetch = (window as any).__europcarOrigFetch || window.fetch;
        const res = await origFetch("/api/auth/2fa/public-reservation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "request",
            resNumber: prompt.mode.resNumber,
            email: prompt.mode.email,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Não foi possível enviar o código para o e-mail da reserva.");
        } else {
          setChallengeId(data.challengeId);
          setMaskedEmail(data.maskedEmail || prompt.mode.email);
          setCooldown(30);
        }
      }
    } catch {
      setError("Falha de conexão ao enviar o código de verificação.");
    } finally {
      setSending(false);
    }
  };

  const pumpQueue = () => {
    if (activePromptRef.current) return;
    const next = promptQueueRef.current.shift() || null;
    activePromptRef.current = next;
    setActivePrompt(next);
    setChallengeId("");
    setMaskedEmail("");
    setOtpCode("");
    setError("");
    setInfo("");
    if (next) {
      sendCodeForPrompt(next);
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!(window as any).__europcarOrigFetch) {
      (window as any).__europcarOrigFetch = window.fetch.bind(window);
    }
    const origFetch: typeof window.fetch = (window as any).__europcarOrigFetch;

    const requestTokenViaModal = (key: string, mode: ChallengeMode, shareInflight: boolean): Promise<string | null> => {
      if (shareInflight) {
        const existing = inflightPromptsRef.current.get(key);
        if (existing) return existing;
      }

      const promise = new Promise<string | null>((resolve) => {
        promptQueueRef.current.push({
          key,
          mode,
          resolve: (tok) => {
            if (shareInflight) inflightPromptsRef.current.delete(key);
            resolve(tok);
          },
        });
        pumpQueue();
      });

      if (shareInflight) {
        inflightPromptsRef.current.set(key, promise);
      }
      return promise;
    };

    const interceptedFetch: typeof window.fetch = async (input, init) => {
      const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

      // Nunca interceptar as próprias rotas de 2FA ou NextAuth interno
      if (urlStr.includes("/api/auth/2fa/") || urlStr.includes("/api/auth/callback/")) {
        return origFetch(input, init);
      }

      const res = await origFetch(input, init);
      if (res.status !== 428) return res;

      let payload: any = null;
      try {
        payload = await res.clone().json();
      } catch {
        return res;
      }

      if (payload?.code === "STEP_UP_2FA_REQUIRED" && payload?.scope) {
        const scope = String(payload.scope);
        const singleUse = Boolean(payload.singleUse);
        const cacheKey = `STEP_UP:${scope}`;

        if (!singleUse) {
          const cached = cachedTokensRef.current.get(cacheKey);
          if (cached && cached.expiresAtMs > Date.now() + 5_000) {
            const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
            headers.set("x-step-up-token", cached.token);
            const retryRes = await origFetch(input, { ...init, headers });
            if (retryRes.status !== 428) return retryRes;
            cachedTokensRef.current.delete(cacheKey);
          }
        }

        const token = await requestTokenViaModal(
          cacheKey,
          {
            kind: "STEP_UP",
            scope,
            scopeLabel: payload.scopeLabel || "Confirmação de operação crítica",
            singleUse,
          },
          !singleUse
        );

        if (!token) {
          return new Response(
            JSON.stringify({ error: "Operação cancelada: confirmação por e-mail não realizada." }),
            { status: 428, headers: { "Content-Type": "application/json" } }
          );
        }

        const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
        headers.set("x-step-up-token", token);
        return origFetch(input, { ...init, headers });
      }

      if (payload?.code === "RESERVATION_2FA_REQUIRED" && payload?.resNumber && payload?.email) {
        const resNumber = String(payload.resNumber);
        const email = String(payload.email);
        const cacheKey = `RES:${resNumber}:${email.toLowerCase()}`;

        const cached = cachedTokensRef.current.get(cacheKey);
        if (cached && cached.expiresAtMs > Date.now() + 5_000) {
          const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
          headers.set("x-reservation-2fa-token", cached.token);
          const retryRes = await origFetch(input, { ...init, headers });
          if (retryRes.status !== 428) return retryRes;
          cachedTokensRef.current.delete(cacheKey);
        }

        const token = await requestTokenViaModal(
          cacheKey,
          { kind: "RESERVATION", resNumber, email },
          true
        );

        if (!token) {
          return new Response(
            JSON.stringify({ error: "Verificação cancelada." }),
            { status: 428, headers: { "Content-Type": "application/json" } }
          );
        }

        const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
        headers.set("x-reservation-2fa-token", token);
        return origFetch(input, { ...init, headers });
      }

      return res;
    };

    window.fetch = interceptedFetch;
    return () => {
      window.fetch = origFetch;
    };
  }, []);

  const closeCurrentPrompt = (token: string | null) => {
    const current = activePromptRef.current;
    activePromptRef.current = null;
    setActivePrompt(null);
    if (current) current.resolve(token);
    setTimeout(pumpQueue, 0);
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePrompt) return;
    const clean = otpCode.replace(/\D/g, "");
    if (clean.length !== 6) {
      setError("Digite o código completo de 6 dígitos.");
      return;
    }

    setLoading(true);
    setError("");
    const origFetch: typeof window.fetch = (window as any).__europcarOrigFetch || window.fetch;

    try {
      if (activePrompt.mode.kind === "STEP_UP") {
        const res = await origFetch("/api/auth/2fa/step-up/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scope: activePrompt.mode.scope,
            challengeId,
            code: clean,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Código inválido.");
          setLoading(false);
          return;
        }
        if (!data.singleUse && data.stepUpToken) {
          cachedTokensRef.current.set(activePrompt.key, {
            token: data.stepUpToken,
            expiresAtMs: Date.now() + (Number(data.expiresInSeconds) || 600) * 1000,
          });
        }
        setLoading(false);
        closeCurrentPrompt(data.stepUpToken);
      } else {
        const res = await origFetch("/api/auth/2fa/public-reservation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "verify",
            resNumber: activePrompt.mode.resNumber,
            email: activePrompt.mode.email,
            challengeId,
            code: clean,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Código inválido.");
          setLoading(false);
          return;
        }
        cachedTokensRef.current.set(activePrompt.key, {
          token: data.reservationActionToken,
          expiresAtMs: Date.now() + 9 * 60_000,
        });
        setLoading(false);
        closeCurrentPrompt(data.reservationActionToken);
      }
    } catch {
      setError("Erro de rede ao validar o código.");
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (!activePrompt || cooldown > 0 || sending) return;
    await sendCodeForPrompt(activePrompt);
    setOtpCode("");
    setInfo("Um novo código de 6 dígitos foi enviado.");
  };

  if (!activePrompt) return null;

  const isStepUp = activePrompt.mode.kind === "STEP_UP";
  const subtitle = isStepUp
    ? (activePrompt.mode as any).scopeLabel
    : `Reserva #${(activePrompt.mode as any).resNumber}`;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-gray-200 max-w-md w-full overflow-hidden">
        <div className="bg-[#008d36] px-6 py-4 flex items-center justify-between border-b-4 border-[#FFD800]">
          <div className="flex items-center gap-2.5">
            <span className="text-xl">🔐</span>
            <div>
              <h3 className="text-white font-black text-base leading-tight">
                Confirmação em Duas Etapas
              </h3>
              <p className="text-emerald-100 text-xs font-medium truncate max-w-[280px]">
                {subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => closeCurrentPrompt(null)}
            className="text-white/80 hover:text-white p-1 rounded-lg"
            aria-label="Cancelar verificação"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleConfirm} className="p-6 space-y-4">
          <div className="bg-gray-50 border border-gray-200 rounded-xl p-3.5 text-center">
            {sending && !challengeId ? (
              <p className="text-xs text-gray-600 font-semibold">
                Enviando código de 6 dígitos para seu e-mail...
              </p>
            ) : (
              <p className="text-xs text-gray-700 leading-relaxed">
                Para autorizar esta operação importante, digite o código de <strong>6 dígitos</strong> enviado para{" "}
                <strong className="font-mono text-gray-900">{maskedEmail || "seu e-mail"}</strong>.
              </p>
            )}
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-3 text-xs font-bold text-center">
              {error}
            </div>
          )}

          {info && !error && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-lg p-2.5 text-xs font-bold text-center">
              {info}
            </div>
          )}

          <div>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              maxLength={6}
              required
              disabled={sending && !challengeId}
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              className="w-full border-2 border-gray-300 focus:border-[#008d36] rounded-xl px-4 py-3.5 text-center font-mono text-2xl font-black tracking-[0.45em] text-gray-900 outline-none disabled:bg-gray-100"
            />
          </div>

          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => closeCurrentPrompt(null)}
              className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-3 rounded-xl text-sm transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading || sending || !challengeId || otpCode.length !== 6}
              className="flex-[1.5] bg-[#008d36] hover:bg-[#007530] text-white font-bold py-3 rounded-xl text-sm transition-colors disabled:opacity-50"
            >
              {loading ? "Validando..." : "Confirmar código"}
            </button>
          </div>

          <div className="text-center pt-1">
            <button
              type="button"
              disabled={cooldown > 0 || sending || loading}
              onClick={handleResend}
              className="text-xs font-bold text-[#008d36] hover:underline disabled:text-gray-400 disabled:no-underline"
            >
              {cooldown > 0 ? `Reenviar código em ${cooldown}s` : "Não recebeu? Reenviar código"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
