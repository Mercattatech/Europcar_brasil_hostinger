import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import prisma from '@/lib/prisma';
import { isAdminRole, isSellerRole } from '@/lib/sellerCommission';
import { isProtectedAdminEmail } from '@/lib/checkAdmin';
import {
  createAndSendChallenge,
  getClientMeta,
  signLoginMfaProof,
  verifyTrustedDeviceCookie,
} from '@/lib/security/twoFactor';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/2fa/pre-login
 * Etapa 1 do login: valida e-mail + senha no banco e envia código 2FA de 6 dígitos por e-mail.
 * Para clientes comuns (role = USER e não protegido) que já marcaram "Lembrar navegador por 30 dias",
 * emite mfaProof imediato sem exigir novo código. Para ADMIN / VENDEDOR_ADMIN / VENDEDOR é 100% obrigatório.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const rawEmail = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const context = body.context === 'admin' ? 'admin' : 'site';

    if (!rawEmail || !password) {
      return NextResponse.json({ error: 'E-mail e senha são obrigatórios.' }, { status: 400 });
    }

    const user = await prisma.user.findFirst({
      where: { email: { equals: rawEmail, mode: 'insensitive' } },
    });

    if (!user || !user.email || !user.password) {
      return NextResponse.json({ error: 'E-mail ou senha incorretos.' }, { status: 401 });
    }

    if (user.status === 'BLOCKED') {
      return NextResponse.json(
        { error: 'Sua conta foi bloqueada. Entre em contato com o suporte.' },
        { status: 403 }
      );
    }

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) {
      return NextResponse.json({ error: 'E-mail ou senha incorretos.' }, { status: 401 });
    }

    const isPrivileged =
      isAdminRole(user.role) ||
      isSellerRole(user.role) ||
      isProtectedAdminEmail(user.email) ||
      context === 'admin';

    // No painel (/painel), bloqueia imediatamente contas USER comuns antes mesmo de enviar e-mail
    if (context === 'admin' && !isAdminRole(user.role) && !isSellerRole(user.role) && !isProtectedAdminEmail(user.email)) {
      return NextResponse.json(
        { error: 'Esta conta não possui permissão de acesso ao painel administrativo.' },
        { status: 403 }
      );
    }

    // Dispositivo confiável por 30 dias APENAS para clientes comuns (USER) no site público
    if (!isPrivileged && user.role === 'USER') {
      const trusted = verifyTrustedDeviceCookie(req.headers.get('cookie'), user.id, user.email);
      if (trusted) {
        const mfaProof = signLoginMfaProof({
          userId: user.id,
          email: user.email,
          challengeId: 'trusted-device',
        });
        return NextResponse.json({
          requires2FA: false,
          mfaProof,
          canonicalEmail: user.email,
        });
      }
    }

    const { ipAddress, userAgent } = getClientMeta(req);
    const challenge = await createAndSendChallenge({
      email: user.email,
      recipientName: user.name,
      userId: user.id,
      purpose: 'LOGIN',
      actionScope: context,
      purposeLabel: context === 'admin' ? 'Acesso ao Painel Europcar Brasil' : 'Login na sua conta Europcar Brasil',
      ttlSeconds: 600,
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
      requires2FA: true,
      challengeId: challenge.challengeId,
      maskedEmail: challenge.maskedEmail,
      canonicalEmail: user.email,
      canRememberDevice: !isPrivileged && user.role === 'USER',
    });
  } catch (err: any) {
    console.error('[2FA pre-login] Erro:', err?.message);
    return NextResponse.json({ error: 'Erro interno ao iniciar verificação.' }, { status: 500 });
  }
}
