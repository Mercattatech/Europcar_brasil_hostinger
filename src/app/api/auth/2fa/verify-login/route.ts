import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { isAdminRole, isSellerRole } from '@/lib/sellerCommission';
import { isProtectedAdminEmail } from '@/lib/checkAdmin';
import {
  getClientMeta,
  signLoginMfaProof,
  signTrustedDeviceToken,
  TRUSTED_DEVICE_COOKIE,
  verifyChallengeCode,
} from '@/lib/security/twoFactor';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/2fa/verify-login
 * Etapa 2 do login: confere o código 2FA de 6 dígitos e emite mfaProof curto (90s)
 * para concluir o signIn("credentials") no NextAuth.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const rawEmail = String(body.email || '').trim().toLowerCase();
    const challengeId = String(body.challengeId || '').trim();
    const code = String(body.code || '').trim();
    const context = body.context === 'admin' ? 'admin' : 'site';
    const rememberDevice = Boolean(body.rememberDevice);

    if (!rawEmail || !challengeId || !code) {
      return NextResponse.json({ error: 'Dados de verificação incompletos.' }, { status: 400 });
    }

    const user = await prisma.user.findFirst({
      where: { email: { equals: rawEmail, mode: 'insensitive' } },
    });

    if (!user || !user.email || user.status === 'BLOCKED') {
      return NextResponse.json({ error: 'Conta inválida ou bloqueada.' }, { status: 403 });
    }

    const isPrivileged =
      isAdminRole(user.role) ||
      isSellerRole(user.role) ||
      isProtectedAdminEmail(user.email);

    const { ipAddress, userAgent } = getClientMeta(req);
    const verified = await verifyChallengeCode({
      challengeId,
      email: user.email,
      code,
      expectedPurpose: 'LOGIN',
      expectedScope: context,
      ipAddress,
      userAgent,
      alertOnExhaustion: isPrivileged,
    });

    if (!verified.ok) {
      return NextResponse.json({ error: verified.error }, { status: verified.status });
    }

    const mfaProof = signLoginMfaProof({
      userId: user.id,
      email: user.email,
      challengeId: verified.challengeId,
    });

    const response = NextResponse.json({
      ok: true,
      mfaProof,
      canonicalEmail: user.email,
    });

    // Cookie de navegador confiável por 30 dias APENAS para clientes USER comuns
    if (rememberDevice && !isPrivileged && user.role === 'USER' && context === 'site') {
      const trustedToken = signTrustedDeviceToken({ userId: user.id, email: user.email });
      response.cookies.set(TRUSTED_DEVICE_COOKIE, trustedToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 60 * 60 * 24 * 30,
        path: '/',
      });
    }

    return response;
  } catch (err: any) {
    console.error('[2FA verify-login] Erro:', err?.message);
    return NextResponse.json({ error: 'Erro interno ao validar código.' }, { status: 500 });
  }
}
