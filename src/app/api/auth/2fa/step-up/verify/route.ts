import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';
import { checkAdmin } from '@/lib/checkAdmin';
import prisma from '@/lib/prisma';
import {
  getClientMeta,
  signStepUpToken,
  STEP_UP_POLICIES,
  verifyChallengeCode,
  type StepUpScope,
} from '@/lib/security/twoFactor';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/2fa/step-up/verify
 * Valida o código de 6 dígitos e emite o token assinado x-step-up-token para concluir a operação crítica.
 */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    const rawEmail = session?.user?.email?.trim().toLowerCase();
    if (!rawEmail) {
      return NextResponse.json({ error: 'Sessão expirada. Faça login novamente.' }, { status: 401 });
    }

    const body = await req.json();
    const scope = String(body.scope || '') as StepUpScope;
    const challengeId = String(body.challengeId || '').trim();
    const code = String(body.code || '').trim();
    const policy = STEP_UP_POLICIES[scope];

    if (!policy || !challengeId || !code) {
      return NextResponse.json({ error: 'Dados incompletos para confirmação.' }, { status: 400 });
    }

    if (policy.adminOnly) {
      const isAdmin = await checkAdmin();
      if (!isAdmin) {
        return NextResponse.json({ error: 'Acesso restrito a administradores.' }, { status: 403 });
      }
    }

    const dbUser = await prisma.user.findFirst({
      where: { email: { equals: rawEmail, mode: 'insensitive' } },
      select: { id: true, email: true, status: true },
    });

    if (!dbUser || !dbUser.email || dbUser.status === 'BLOCKED') {
      return NextResponse.json({ error: 'Conta não encontrada ou bloqueada.' }, { status: 403 });
    }

    const { ipAddress, userAgent } = getClientMeta(req);
    const verified = await verifyChallengeCode({
      challengeId,
      email: dbUser.email,
      code,
      expectedPurpose: 'STEP_UP',
      expectedScope: scope,
      ipAddress,
      userAgent,
      alertOnExhaustion: policy.adminOnly,
    });

    if (!verified.ok) {
      return NextResponse.json({ error: verified.error }, { status: verified.status });
    }

    const signed = signStepUpToken({
      userId: dbUser.id,
      email: dbUser.email,
      scope,
      challengeId: verified.challengeId,
    });

    return NextResponse.json({
      ok: true,
      stepUpToken: signed.token,
      scope,
      singleUse: signed.singleUse,
      expiresInSeconds: signed.expiresInSeconds,
    });
  } catch (err: any) {
    console.error('[2FA step-up/verify] Erro:', err?.message);
    return NextResponse.json({ error: 'Erro interno ao validar confirmação.' }, { status: 500 });
  }
}
