import { type NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import prisma from "./prisma";
import bcrypt from "bcryptjs";

export const authOptions: NextAuthOptions = {
  // NOTE: PrismaAdapter removed intentionally — with JWT session strategy the adapter
  // is not required and its presence caused /api/auth/session to return 500 on
  // serverless cold starts when the DB connection is slow.
  session: {
    strategy: "jwt",
  },
  useSecureCookies: process.env.NODE_ENV === "production" && (process.env.NEXTAUTH_URL || "").startsWith("https://"),
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email", placeholder: "seu@email.com" },
        password: { label: "Senha", type: "password" }
      },
      async authorize(credentials) {
        console.log("[AUTH] Tentativa de login para:", credentials?.email);
        if (!credentials?.email || !credentials?.password) {
          console.log("[AUTH] Credenciais faltantes");
          throw new Error("Credenciais inválidas");
        }

        try {
          const user = await prisma.user.findUnique({
            where: { email: credentials.email }
          });

          if (!user) {
            console.log("[AUTH] Falha de login");
            throw new Error("Credenciais inválidas");
          }

          if ((user as any).status === "BLOCKED") {
            console.log("[AUTH] Usuário bloqueado");
            throw new Error("Sua conta foi bloqueada. Entre em contato com o suporte.");
          }

          if (user.password) {
            const isCorrectPassword = await bcrypt.compare(credentials.password, user.password);
            if (!isCorrectPassword) {
              console.log("[AUTH] Falha de login");
              throw new Error("Credenciais inválidas");
            }
          } else {
             console.log("[AUTH] Falha de login");
            throw new Error("Credenciais inválidas");
          }

          console.log("[AUTH] Login bem-sucedido para:", user.email);
          return user;
        } catch (error: any) {
          if (error.message === "Credenciais inválidas" || 
              error.message === "Sua conta foi bloqueada. Entre em contato com o suporte.") {
            throw error;
          }
          console.error("[AUTH] Erro no banco de dados durante authorize:", error.message);
          throw new Error("Erro de conexão com o banco de dados.");
        }
      }
    })
  ],
  callbacks: {
    async session({ session, token }) {
      if (token.sub && session.user) {
        (session.user as any).id = token.sub;
        (session.user as any).role = token.role;
      }
      return session;
    },
    async jwt({ token, user }) {
      if (user) {
        token.sub = (user as any).id;
        token.role = (user as any).role;
        (token as any).roleSyncedAt = Date.now();
      } else if (token.sub && (!((token as any).roleSyncedAt) || Date.now() - Number((token as any).roleSyncedAt) > 30_000)) {
        try {
          const fresh = await prisma.user.findUnique({
            where: { id: token.sub },
            select: { role: true, status: true },
          });
          if (!fresh || fresh.status === "BLOCKED") {
            token.role = "BLOCKED";
            token.sub = undefined;
            token.email = undefined;
            (token as any).roleSyncedAt = Date.now();
          } else {
            token.role = fresh.role;
            (token as any).roleSyncedAt = Date.now();
          }
        } catch {
          // Mantém token.role em caso de lentidão temporária no banco
        }
      }
      return token;
    }
  },
  pages: {
    signIn: "/",
    signOut: "/",
  },
  secret: (() => {
    // Durante "next build", o Next.js importa as rotas para coletar metadados
    // (nenhuma requisição real é servida nessa fase) — não travar o build por
    // causa disso. Em runtime real (dev ou produção), exigir a variável.
    if (!process.env.NEXTAUTH_SECRET && process.env.NEXT_PHASE !== 'phase-production-build') {
      throw new Error("NEXTAUTH_SECRET não está definida. Configure essa variável de ambiente.");
    }
    return process.env.NEXTAUTH_SECRET || 'unused-build-time-placeholder';
  })(),
};
