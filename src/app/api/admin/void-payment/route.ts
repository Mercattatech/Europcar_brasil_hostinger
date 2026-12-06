import { NextResponse } from 'next/server';
import { checkAdmin } from '@/lib/checkAdmin';
import prisma from '@/lib/prisma';
import { voidCieloPayment } from '@/lib/cielo/cieloClient';
import { requireStepUp2FA } from '@/lib/security/twoFactor';
import { parseConsentState, getDefaultRestrictiveConsent } from '@/lib/tracking/consent';
import { dispatchCancellationOrRefund } from '@/lib/tracking/dispatcher';

export const dynamic = 'force-dynamic';

/** POST /api/admin/void-payment
 * Body: { paymentId: string }
 * Estorna manualmente um pagamento Cielo pelo PaymentId.
 */
export async function POST(request: Request) {
  const stepUpErr = await requireStepUp2FA(request, 'VOID_PAYMENT', 'Estorno manual de pagamento Cielo');
  if (stepUpErr) return stepUpErr;

  try {
    const { paymentId } = await request.json();
    if (!paymentId || typeof paymentId !== 'string') {
      return NextResponse.json({ error: 'paymentId é obrigatório' }, { status: 400 });
    }

    // Load Cielo credentials from DB
    let cieloConfig: any = null;
    try {
      cieloConfig = await prisma.cieloConfig.findFirst();
    } catch {
      const rows = await prisma.$queryRaw<any[]>`SELECT "merchantId","merchantKey","isSandbox" FROM "CieloConfig" LIMIT 1`;
      if (rows.length > 0) cieloConfig = rows[0];
    }

    if (!cieloConfig?.merchantId || !cieloConfig?.merchantKey) {
      return NextResponse.json({ error: 'Credenciais Cielo não configuradas' }, { status: 500 });
    }

    const isSandbox = cieloConfig.isSandbox === true;

    console.log(`[admin/void-payment] Estornando PaymentId: ${paymentId} | Sandbox: ${isSandbox}`);

    const result = await voidCieloPayment(
      paymentId.trim(),
      cieloConfig.merchantId,
      cieloConfig.merchantKey,
      isSandbox
    );

    if (result.voided) {
      console.log(`[admin/void-payment] ✅ Estorno bem-sucedido: ${paymentId}`);
      try {
        const resMatches = await prisma.localReservation.findMany({
          take: 50,
          orderBy: { createdAt: 'desc' },
        });
        const matched = resMatches.find((r) => {
          try {
            const cd: any = typeof r.customerData === 'string' ? JSON.parse(r.customerData) : r.customerData;
            return cd?.paymentId === paymentId.trim() || cd?.cieloPaymentId === paymentId.trim();
          } catch { return false; }
        });
        if (matched) {
          const cd: any = typeof matched.customerData === 'string' ? JSON.parse(matched.customerData) : (matched.customerData || {});
          const attrRec = matched.resNumber
            ? await prisma.trackingAttribution.findFirst({ where: { resNumber: matched.resNumber } }).catch(() => null)
            : null;
          await dispatchCancellationOrRefund({
            type: 'RefundConfirmed',
            resNumber: matched.resNumber,
            transactionId: matched.merchantOrderId,
            paymentId: paymentId.trim(),
            valueBRL: matched.amountInCents ? matched.amountInCents / 100 : undefined,
            isSandbox,
            consent: attrRec?.consentSnapshot ? parseConsentState(attrRec.consentSnapshot) : getDefaultRestrictiveConsent(),
            customerEmail: cd?.email,
            customerPhone: cd?.telefone,
          });
        }
      } catch (trackErr: any) {
        console.warn('[admin/void-payment] Falha isolada de tracking:', trackErr?.message);
      }
      return NextResponse.json({ success: true, message: `Pagamento ${paymentId} estornado com sucesso.` });
    } else {
      console.error(`[admin/void-payment] ❌ Estorno falhou: ${result.message}`);
      return NextResponse.json({ error: `Estorno falhou: ${result.message}` }, { status: 400 });
    }
  } catch (err: any) {
    console.error('[admin/void-payment] Exceção:', err.message);
    return NextResponse.json({ error: 'Erro interno: ' + err.message }, { status: 500 });
  }
}
