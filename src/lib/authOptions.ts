import { type NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import prisma from "./prisma";
import bcrypt from "bcryptjs";
import { verifyLoginMfaProof } from "./security/twoFactor";
import { isAdminRole, isSellerRole } from "./sellerCommission";
import { isProtectedAdminEmail } from "./checkAdmin";

const ADMIN_SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000; // 8 horas para ADMIN / VENDEDOR

export const authOptions: NextAuthOptions = {
  session: {
    strategy: "jwt",
  },
  useSecureCookies: process.env.NODE_ENV === "production" && (process.env.NEXTAUTH_URL || "").startsWith("https://"),
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email", placeholder: "seu@email.com" },
        password: { label: "Senha", type: "password" },
        mfaProof: { label: "MFA Proof", type: "text" },
      },
      async authorize(credentials) {
        const cleanEmail = credentials?.email?.trim().toLowerCase();
        console.log("[AUTH] Tentativa de login para:", cleanEmail);
        if (!cleanEmail || !credentials?.password) {
          throw new Error("Credenciais inválidas");
        }

        try {
          const user = await prisma.user.findFirst({
            where: { email: { equals: cleanEmail, mode: "insensitive" } },
          });

          if (!user || !user.email) {
            throw new Error("Credenciais inválidas");
          }

          if ((user as any).status === "BLOCKED") {
            throw new Error("Sua conta foi bloqueada. Entre em contato com o suporte.");
          }

          if (!user.password) {
            throw new Error("Credenciais inválidas");
          }

          const isCorrectPassword = await bcrypt.compare(credentials.password, user.password);
          if (!isCorrectPassword) {
            throw new Error("Credenciais inválidas");
          }

          // Exige prova criptográfica de validação do segundo fator (2FA por e-mail)
          const mfaOk = verifyLoginMfaProof(credentials.mfaProof, user.id, user.email);
          if (!mfaOk) {
            console.warn("[AUTH] Tentativa de login sem prova MFA válida para:", user.email);
            throw new Error("Verificação de dois fatores por e-mail obrigatória.");
          }

          console.log("[AUTH] Login 2FA bem-sucedido para:", user.email);
          return user;
        } catch (error: any) {
          if (
            error.message === "Credenciais inválidas" ||
            error.message === "Sua conta foi bloqueada. Entre em contato com o suporte." ||
            error.message === "Verificação de dois fatores por e-mail obrigatória."
          ) {
            throw error;
          }
          console.error("[AUTH] Erro no banco de dados durante authorize:", error.message);
          throw new Error("Erro de conexão com o banco de dados.");
        }
      },
    }),
  ],
  callbacks: {
    async session({ session, token }) {
      if (!token.sub || !(token as any).mfaVerified) {
        // Sessão antiga (pré-2FA) ou expirada não autentica o usuário
        (session as any).user = undefined;
        (session as any).mfaVerified = false;
        return session;
      }
      if (session.user) {
        (session.user as any).id = token.sub;
        (session.user as any).role = token.role;
      }
      (session as any).mfaVerified = true;
      return session;
    },
    async jwt({ token, user }) {
      if (user) {
        token.sub = (user as any).id;
        token.role = (user as any).role;
        token.email = (user as any).email;
        (token as any).mfaVerified = true;
        (token as any).mfaVerifiedAt = Date.now();
        (token as any).roleSyncedAt = Date.now();
        return token;
      }

      // Invalida tokens antigos emitidos antes da ativação do 2FA
      if (!(token as any).mfaVerified) {
        token.sub = undefined;
        token.email = undefined;
        return token;
      }

      // Expiração máxima de 8h para contas privilegiadas (ADMIN, VENDEDOR_ADMIN, VENDEDOR)
      const roleStr = String(token.role || "");
      const isPriv =
        isAdminRole(roleStr) ||
        isSellerRole(roleStr) ||
        isProtectedAdminEmail(token.email as string | undefined);
      const mfaAt = Number((token as any).mfaVerifiedAt || 0);
      if (isPriv && (!mfaAt || Date.now() - mfaAt > ADMIN_SESSION_MAX_AGE_MS)) {
        token.sub = undefined;
        token.email = undefined;
        (token as any).mfaVerified = false;
        return token;
      }

      if (token.sub && (!((token as any).roleSyncedAt) || Date.now() - Number((token as any).roleSyncedAt) > 30_000)) {
        try {
          const fresh = await prisma.user.findUnique({
            where: { id: token.sub },
            select: { role: true, status: true, email: true },
          });
          if (!fresh || fresh.status === "BLOCKED") {
            token.role = "BLOCKED";
            token.sub = undefined;
            token.email = undefined;
            (token as any).mfaVerified = false;
            (token as any).roleSyncedAt = Date.now();
          } else {
            token.role = fresh.role;
            if (fresh.email) token.email = fresh.email;
            (token as any).roleSyncedAt = Date.now();
          }
        } catch {
          // Mantém token.role em caso de lentidão temporária no banco
        }
      }
      return token;
    },
  },
  pages: {
    signIn: "/",
    signOut: "/",
  },
  secret: (() => {
    if (!process.env.NEXTAUTH_SECRET && process.env.NEXT_PHASE !== "phase-production-build") {
      throw new Error("NEXTAUTH_SECRET não está definida. Configure essa variável de ambiente.");
    }
    return process.env.NEXTAUTH_SECRET || "unused-build-time-placeholder";
  })(),
};
