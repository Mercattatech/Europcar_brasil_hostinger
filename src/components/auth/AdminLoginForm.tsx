"use client";

import { signIn } from "next-auth/react";
import { useState, useEffect, useCallback } from "react";

function generateMathChallenge() {
  const a = Math.floor(Math.random() * 20) + 3;
  const b = Math.floor(Math.random() * 15) + 2;
  const ops = ['+', '-', '×'] as const;
  const op = ops[Math.floor(Math.random() * ops.length)];
  let answer: number;
  switch (op) {
    case '+': answer = a + b; break;
    case '-': answer = a - b; break;
    case '×': answer = a * b; break;
  }
  return { question: `${a} ${op} ${b}`, answer };
}

export default function AdminLoginForm() {
  const [step, setStep] = useState<"credentials" | "otp" | "forgot">("credentials");
  const [email, setEmail] = useState("");
  const [canonicalEmail, setCanonicalEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [infoMsg, setInfoMsg] = useState("");

  // 2FA state
  const [challengeId, setChallengeId] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);

  // Forgot password state
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotSent, setForgotSent] = useState(false);

  // Math CAPTCHA
  const [challenge, setChallenge] = useState<{ question: string; answer: number } | null>(null);
  const [captchaInput, setCaptchaInput] = useState("");

  // Rate limiting (client-side)
  const [attempts, setAttempts] = useState(0);
  const [lockUntil, setLockUntil] = useState<number>(0);
  const [lockCountdown, setLockCountdown] = useState(0);

  const newChallenge = useCallback(() => {
    setChallenge(generateMathChallenge());
    setCaptchaInput("");
  }, []);

  useEffect(() => { newChallenge(); }, [newChallenge]);

  // Countdown timer for lockout
  useEffect(() => {
    if (lockUntil <= Date.now()) { setLockCountdown(0); return; }
    const interval = setInterval(() => {
      const remaining = Math.ceil((lockUntil - Date.now()) / 1000);
      if (remaining <= 0) { setLockCountdown(0); setLockUntil(0); clearInterval(interval); }
      else setLockCountdown(remaining);
    }, 1000);
    return () => clearInterval(interval);
  }, [lockUntil]);

  // Countdown for OTP resend
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [resendCooldown]);

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setInfoMsg("");

    if (lockUntil > Date.now()) {
      setError(`Muitas tentativas. Aguarde ${Math.ceil((lockUntil - Date.now()) / 1000)}s.`);
      return;
    }

    if (!challenge || parseInt(captchaInput, 10) !== challenge.answer) {
      setError("Resposta da verificação matemática incorreta.");
      newChallenge();
      return;
    }

    setLoading(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const preRes = await fetch("/api/auth/2fa/pre-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail, password, context: "admin" }),
      });
      const preData = await preRes.json();

      if (!preRes.ok) {
        const newAttempts = attempts + 1;
        setAttempts(newAttempts);
        if (newAttempts >= 7) setLockUntil(Date.now() + 120_000);
        else if (newAttempts >= 5) setLockUntil(Date.now() + 60_000);
        else if (newAttempts >= 3) setLockUntil(Date.now() + 30_000);

        setError(preData.error || "E-mail ou senha incorretos.");
        newChallenge();
        setLoading(false);
        return;
      }

      setCanonicalEmail(preData.canonicalEmail || cleanEmail);
      setChallengeId(preData.challengeId);
      setMaskedEmail(preData.maskedEmail || cleanEmail);
      setOtpCode("");
      setResendCooldown(30);
      setStep("otp");
      setLoading(false);
    } catch {
      setError("Erro de conexão ao iniciar verificação. Tente novamente.");
      newChallenge();
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = otpCode.replace(/\D/g, "");
    if (cleanCode.length !== 6) {
      setError("Digite os 6 dígitos enviados ao seu e-mail.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const verRes = await fetch("/api/auth/2fa/verify-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: canonicalEmail || email.trim().toLowerCase(),
          challengeId,
          code: cleanCode,
          context: "admin",
        }),
      });
      const verData = await verRes.json();

      if (!verRes.ok) {
        setError(verData.error || "Código inválido.");
        setLoading(false);
        return;
      }

      const result = await signIn("credentials", {
        email: verData.canonicalEmail || canonicalEmail,
        password,
        mfaProof: verData.mfaProof,
        redirect: false,
      });

      if (result?.error) {
        setError(result.error || "Falha ao concluir autenticação.");
        setLoading(false);
        return;
      }

      setAttempts(0);
      window.location.assign(window.location.origin + "/painel");
    } catch {
      setError("Erro ao confirmar código. Tente novamente.");
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    if (resendCooldown > 0 || loading) return;
    setLoading(true);
    setError("");
    setInfoMsg("");
    try {
      const preRes = await fetch("/api/auth/2fa/pre-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: canonicalEmail || email.trim().toLowerCase(),
          password,
          context: "admin",
        }),
      });
      const preData = await preRes.json();
      if (!preRes.ok) {
        setError(preData.error || "Não foi possível reenviar o código.");
      } else {
        setChallengeId(preData.challengeId);
        setOtpCode("");
        setResendCooldown(30);
        setInfoMsg("Novo código de 6 dígitos enviado para seu e-mail.");
      }
    } catch {
      setError("Erro de rede ao reenviar código.");
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: forgotEmail.trim().toLowerCase() }),
      });
      setForgotSent(true);
    } catch {
      setError("Erro ao enviar link de recuperação.");
    } finally {
      setLoading(false);
    }
  };

  const isLocked = lockUntil > Date.now();

  return (
    <div className="min-h-screen bg-gray-900 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-8">
        <div className="text-center mb-6">
          <h1 className="text-2xl font-black text-[#008d36] italic tracking-tight mb-1">
            Europcar <span className="text-gray-900 not-italic font-bold">Admin</span>
          </h1>
          <p className="text-sm text-gray-500 font-bold">
            {step === "credentials"
              ? "Acesso protegido por 2FA via e-mail"
              : step === "otp"
              ? "Confirmação em duas etapas"
              : "Recuperação de senha"}
          </p>
        </div>

        {error && (
          <div className="bg-red-50 text-red-600 border border-red-200 p-3 rounded-lg text-sm mb-4 font-bold text-center">
            {error}
          </div>
        )}

        {infoMsg && (
          <div className="bg-emerald-50 text-emerald-700 border border-emerald-200 p-3 rounded-lg text-xs mb-4 font-bold text-center">
            {infoMsg}
          </div>
        )}

        {isLocked && step === "credentials" && (
          <div className="bg-amber-50 text-amber-700 border border-amber-200 p-3 rounded-lg text-sm mb-4 font-bold text-center">
            🔒 Bloqueado por {lockCountdown}s após {attempts} tentativas inválidas
          </div>
        )}

        {step === "credentials" && (
          <form onSubmit={handleCredentialsSubmit}>
            <div className="mb-4">
              <label className="block text-sm font-bold text-gray-700 mb-1">E-mail</label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-4 py-3 outline-none focus:border-[#008d36] text-gray-900"
                placeholder="admin@europcar.com.br"
              />
            </div>
            <div className="mb-2">
              <label className="block text-sm font-bold text-gray-700 mb-1">Senha</label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-4 py-3 outline-none focus:border-[#008d36] text-gray-900"
                placeholder="••••••••"
              />
            </div>

            <div className="text-right mb-4">
              <button
                type="button"
                onClick={() => {
                  setForgotEmail(email);
                  setForgotSent(false);
                  setError("");
                  setStep("forgot");
                }}
                className="text-xs font-bold text-[#008d36] hover:underline"
              >
                Esqueci minha senha
              </button>
            </div>

            {/* Math CAPTCHA */}
            <div className="mb-6 bg-gray-50 border border-gray-200 rounded-lg p-4">
              <label className="block text-xs font-bold text-gray-500 mb-2 uppercase tracking-wide">
                Verificação de segurança
              </label>
              <div className="flex items-center gap-3">
                <div className="bg-gray-900 text-white font-mono font-bold px-4 py-2.5 rounded text-lg tracking-widest select-none">
                  {challenge?.question || "..."}
                </div>
                <span className="text-gray-400 font-bold">=</span>
                <input
                  type="number"
                  required
                  value={captchaInput}
                  onChange={(e) => setCaptchaInput(e.target.value)}
                  className="w-20 border border-gray-300 rounded px-3 py-2.5 outline-none focus:border-[#008d36] text-center font-bold text-lg text-gray-900"
                  placeholder="?"
                />
                <button
                  type="button"
                  onClick={newChallenge}
                  className="p-2 rounded hover:bg-gray-200 transition-colors text-gray-400 hover:text-gray-600"
                  title="Novo cálculo"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || isLocked}
              className="w-full bg-[#008d36] hover:bg-[#007a2d] text-white font-bold py-3.5 rounded-lg transition-colors text-base disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? "Enviando código por e-mail..." : isLocked ? `Bloqueado (${lockCountdown}s)` : "Continuar com código 2FA"}
            </button>
          </form>
        )}

        {step === "otp" && (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 text-center">
              <p className="text-xs text-emerald-900 font-medium leading-relaxed">
                Enviamos um código de <strong>6 dígitos</strong> para{" "}
                <strong className="font-mono">{maskedEmail}</strong>.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1.5 text-center">
                Código de verificação
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={6}
                required
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                className="w-full border-2 border-gray-300 focus:border-[#008d36] rounded-xl px-4 py-3.5 text-center font-mono text-2xl font-black tracking-[0.45em] text-gray-900 outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading || otpCode.length !== 6}
              className="w-full bg-[#008d36] hover:bg-[#007a2d] text-white font-bold py-3.5 rounded-lg transition-colors text-base disabled:opacity-50"
            >
              {loading ? "Confirmando acesso..." : "Confirmar e entrar no painel"}
            </button>

            <div className="flex items-center justify-between pt-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setStep("credentials");
                  setError("");
                  setInfoMsg("");
                  newChallenge();
                }}
                className="text-gray-500 hover:text-gray-800"
              >
                ← Alterar conta
              </button>
              <button
                type="button"
                disabled={resendCooldown > 0 || loading}
                onClick={handleResendCode}
                className="text-[#008d36] hover:underline disabled:text-gray-400 disabled:no-underline"
              >
                {resendCooldown > 0 ? `Reenviar em ${resendCooldown}s` : "Reenviar código"}
              </button>
            </div>
          </form>
        )}

        {step === "forgot" && (
          <div className="space-y-4">
            {forgotSent ? (
              <div className="text-center py-3">
                <p className="text-emerald-700 font-bold text-sm mb-1">Link enviado se o e-mail estiver cadastrado!</p>
                <p className="text-gray-500 text-xs">Verifique sua caixa de entrada e spam.</p>
              </div>
            ) : (
              <form onSubmit={handleForgotSubmit} className="space-y-4">
                <p className="text-gray-600 text-xs leading-relaxed">
                  Informe seu e-mail administrativo para receber o link de redefinição de senha.
                </p>
                <input
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="seu@email.com"
                  className="w-full border border-gray-300 rounded-lg px-4 py-3 outline-none focus:border-[#008d36] text-gray-900 text-sm"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-[#008d36] hover:bg-[#007a2d] text-white font-bold py-3 rounded-lg text-sm disabled:opacity-50"
                >
                  {loading ? "Enviando..." : "Enviar link de recuperação"}
                </button>
              </form>
            )}
            <button
              type="button"
              onClick={() => { setStep("credentials"); setError(""); }}
              className="w-full text-center text-xs font-bold text-gray-500 hover:text-gray-800"
            >
              ← Voltar ao login
            </button>
          </div>
        )}

        <div className="mt-5 pt-4 border-t border-gray-100 text-center">
          <a href="/" className="text-xs font-bold text-gray-500 hover:text-gray-800">
            ← Voltar ao site principal
          </a>
        </div>
      </div>
    </div>
  );
}
