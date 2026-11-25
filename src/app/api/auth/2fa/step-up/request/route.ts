import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';
import { checkAdmin } from '@/lib/checkAdmin';
import prisma from '@/lib/prisma';
import {
  createAndSendChallenge,
  getClientMeta,
  STEP_UP_POLICIES,
  type StepUpScope,
} from '@/lib/security/twoFactor';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/2fa/step-up/request
 * Envia um código de 6 dígitos ao e-mail do usuário autenticado para autorizar uma ação crítica (Step-Up).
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
    const policy = STEP_UP_POLICIES[scope];

    if (!policy) {
      return NextResponse.json({ error: 'Escopo de segurança inválido.' }, { status: 400 });
    }

    if (policy.adminOnly) {
      const isAdmin = await checkAdmin();
      if (!isAdmin) {
        return NextResponse.json({ error: 'Acesso restrito a administradores.' }, { status: 403 });
      }
    }

    const dbUser = await prisma.user.findFirst({
      where: { email: { equals: rawEmail, mode: 'insensitive' } },
      select: { id: true, name: true, email: true, status: true },
    });

    if (!dbUser || !dbUser.email || dbUser.status === 'BLOCKED') {
      return NextResponse.json({ error: 'Conta não encontrada ou bloqueada.' }, { status: 403 });
    }

    const { ipAddress, userAgent } = getClientMeta(req);
    const challenge = await createAndSendChallenge({
      email: dbUser.email,
      recipientName: dbUser.name,
      userId: dbUser.id,
      purpose: 'STEP_UP',
      actionScope: scope,
      purposeLabel: 'Confirmação de Operação Sensível',
      actionLabel: policy.label,
      ttlSeconds: 300, // Código expira em 5 minutos
      ipAddress,
      userAgent,
    });

    if (!challenge.ok) {
      return NextResponse.json(
        { error: challenge.error, retryAfterSec: challenge.retryAfterSec },
        { status: challenge.status }
      );
    }

    return NextResponse.json({
      ok: true,
      challengeId: challenge.challengeId,
      maskedEmail: challenge.maskedEmail,
      scope,
      scopeLabel: policy.label,
      singleUse: policy.singleUse,
    });
  } catch (err: any) {
    console.error('[2FA step-up/request] Erro:', err?.message);
    return NextResponse.json({ error: 'Erro interno ao enviar código de confirmação.' }, { status: 500 });
  }
}
