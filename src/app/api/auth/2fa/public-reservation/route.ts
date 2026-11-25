import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';
import { checkReservationAccess } from '@/lib/europcar/ownership';
import {
  createAndSendChallenge,
  getClientMeta,
  signReservationActionToken,
  verifyChallengeCode,
} from '@/lib/security/twoFactor';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/2fa/public-reservation
 * Protege consulta sem login, alteração e cancelamento de reservas exigindo código 2FA enviado
 * ao e-mail titular da reserva.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const action = body.action === 'verify' ? 'verify' : 'request';
    const resNumber = String(body.resNumber || '').trim();
    const session = await getServerSession(authOptions);
    const rawEmail = String(body.email || session?.user?.email || '').trim().toLowerCase();

    if (!resNumber || !rawEmail) {
      return NextResponse.json(
        { error: 'Informe o número da reserva e o e-mail utilizado na compra.' },
        { status: 400 }
      );
    }

    const access = await checkReservationAccess(resNumber, {
      sessionEmail: session?.user?.email,
      guestEmail: rawEmail,
    });

    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }

    const { ipAddress, userAgent } = getClientMeta(req);
    const scopeKey = `RES:${resNumber}`;

    if (action === 'request') {
      const challenge = await createAndSendChallenge({
        email: rawEmail,
        purpose: 'RESERVATION_ACTION',
        actionScope: scopeKey,
        purposeLabel: `Acesso / Alteração da Reserva #${resNumber}`,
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
        ok: true,
        challengeId: challenge.challengeId,
        maskedEmail: challenge.maskedEmail,
      });
    }

    const challengeId = String(body.challengeId || '').trim();
    const code = String(body.code || '').trim();
    const verified = await verifyChallengeCode({
      challengeId,
      email: rawEmail,
      code,
      expectedPurpose: 'RESERVATION_ACTION',
      expectedScope: scopeKey,
      ipAddress,
      userAgent,
    });

    if (!verified.ok) {
      return NextResponse.json({ error: verified.error }, { status: verified.status });
    }

    const reservationActionToken = signReservationActionToken({
      email: rawEmail,
      resNumber,
    });

    return NextResponse.json({
      ok: true,
      reservationActionToken,
    });
  } catch (err: any) {
    console.error('[2FA public-reservation] Erro:', err?.message);
    return NextResponse.json({ error: 'Erro interno ao validar reserva.' }, { status: 500 });
  }
}
