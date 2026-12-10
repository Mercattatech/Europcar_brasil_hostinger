import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';
import { cancelXRSReservation, voidCieloPaymentForLocalReservation } from '@/lib/europcar/cancelService';
import { checkReservationAccess } from '@/lib/europcar/ownership';
import { checkAdmin } from '@/lib/checkAdmin';
import { requireStepUp2FA, verifyReservationActionToken } from '@/lib/security/twoFactor';
import prisma from '@/lib/prisma';
import { sendTransactionalEmail } from '@/lib/emailService';
import { parseConsentState, getDefaultRestrictiveConsent } from '@/lib/tracking/consent';
import { dispatchCancellationOrRefund } from '@/lib/tracking/dispatcher';
import { recordReservationEvent } from '@/lib/reservations/recordReservationEvent';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { email } = body;
    const resNumber = String(body.resNumber || '').trim();

    if (!resNumber) {
      return NextResponse.json({ error: 'resNumber é obrigatório para cancelamento' }, { status: 400 });
    }

    // Cliente logado (sessão) OU cliente sem login (nº da reserva + e-mail da compra)
    const session = await getServerSession(authOptions);
    const isAdmin = await checkAdmin().catch(() => false);

    if (isAdmin) {
      const stepUpErr = await requireStepUp2FA(request, 'RESERVATIONS_WRITE', `Cancelamento XRS reserva ${resNumber}`);
      if (stepUpErr) return stepUpErr;
    } else {
      const access = await checkReservationAccess(resNumber, {
        sessionEmail: session?.user?.email,
        guestEmail: email,
      });
      if (!access.ok) {
        return NextResponse.json({ error: access.error }, { status: access.status });
      }

      const targetEmail = String(session?.user?.email || email || '').trim().toLowerCase();
      const actionToken =
        request.headers.get('x-reservation-2fa-token')?.trim() ||
        String(body.reservationActionToken || '').trim();

      if (!verifyReservationActionToken(actionToken, targetEmail, resNumber)) {
        return NextResponse.json(
          {
            error: 'Confirme o código de 6 dígitos enviado para seu e-mail antes de cancelar a reserva.',
            code: 'RESERVATION_2FA_REQUIRED',
            resNumber,
            email: targetEmail,
          },
          { status: 428 }
        );
      }
    }

    // Impedir cancelamento se o veículo já foi retirado ou entregue
    const localRes = await prisma.localReservation.findUnique({
      where: { resNumber: String(resNumber) }
    });
    if (localRes) {
      if (localRes.status === 'CHECKED_OUT' || localRes.operationalStatus === 'CO') {
        return NextResponse.json(
          { error: 'Não é possível cancelar uma reserva cujo veículo já foi retirado ou entregue.' },
          { status: 400 }
        );
      }
    }

    const { hasError, returnCode, errorMsg, raw: xrsResponse } = await cancelXRSReservation(resNumber);

    if (hasError) {

      // Se a Europcar já tiver cancelado previamente, a string de erro costuma ter "cancel" ou "already"
      const isAlreadyCancelled = errorMsg.toLowerCase().includes('cancel') || errorMsg.toLowerCase().includes('already');
      if (isAlreadyCancelled) {
        try {
          const localRes = await prisma.localReservation.update({
            where: { resNumber },
            data: { status: 'CANCELLED' }
          });
          voidCieloPaymentForLocalReservation(localRes.id).catch(() => {});
          recordReservationEvent({
            reservation: localRes,
            eventType: 'CANCELADA',
            source: 'CANCEL_API',
            newStatus: 'CANCELLED',
            newOpStatus: 'CC',
            reason: body?.reason ? String(body.reason).trim() : 'Cancelada (já constava cancelada na Europcar)',
          }).catch(() => {});

          if (localRes?.customerData) {
             // customerData é gravado como string JSON — sem o parse, cd.email era undefined e o e-mail nunca saía
             const cd: any = typeof localRes.customerData === 'string' ? JSON.parse(localRes.customerData) : localRes.customerData;
             if (cd.email) {
                const booking = cd.booking || {};
                const car = booking.car || {};
                const fmtD = (d: string) => d && d.length >= 8 ? `${d.slice(6,8)}/${d.slice(4,6)}/${d.slice(0,4)}` : d || '';
                const fmtT = (t: string) => /^\d{4}$/.test(t) ? `${t.slice(0,2)}:${t.slice(2,4)}` : '';
                const amtBRL = (localRes.amountInCents || 0) / 100;
                const valorBRL = `R$ ${amtBRL.toFixed(2).replace('.',',')}`;
                const rawAmt = parseFloat(car?.totalRateEstimate || car?.total || '0');
                const localCur = (car?.bookingCurrencyOfTotalRateEstimate || car?.currency || 'BRL').toUpperCase();
                let valorLocal = valorBRL;
                if (localCur !== 'BRL' && rawAmt > 0) {
                  try { valorLocal = new Intl.NumberFormat('pt-BR',{style:'currency',currency:localCur}).format(rawAmt); } catch { valorLocal = `${localCur} ${rawAmt.toFixed(2)}`; }
                }
                const valorTotal = localCur === 'BRL' ? valorLocal : `${valorLocal} (≈ ${valorBRL})`;
                const fmtPag: Record<string,string> = { BALCAO:'Pagamento no Balcão', PIX:'PIX', CREDIT:'Cartão de Crédito', VOUCHER:'Voucher ETO (Faturado)' };
                const pickupStationCode = booking.pickupStation || '';
                const pickupStationName = booking.pickupStationName || pickupStationCode;
                const pickupStationAddress = booking.pickupStationAddress || booking.pickupAddress || booking.stationAddress || '';
                const pickupStationPhone = booking.pickupStationPhone || '';

                const returnStationCode = booking.returnStation || booking.pickupStation || '';
                const returnStationName = booking.returnStationName || (returnStationCode === pickupStationCode ? pickupStationName : returnStationCode);
                const returnStationAddress = booking.returnStationAddress || booking.returnAddress || (returnStationCode === pickupStationCode ? pickupStationAddress : '');
                const returnStationPhone = booking.returnStationPhone || (returnStationCode === pickupStationCode ? pickupStationPhone : '');

                const formatLine = (name: string, code: string, addr: string) => {
                  if (!code) return '';
                  const head = name && name !== code ? `${name} (${code})` : code;
                  return addr ? `${head} — ${addr}` : head;
                };

                const cancelResult = await sendTransactionalEmail(cd.email, 'CANCELAMENTO', {
                   NOME: cd.nome || '',
                   SOBRENOME: cd.sobrenome || '',
                   EMAIL: cd.email || '',
                   TELEFONE: cd.telefone || '',
                   NUMERO_RESERVA: resNumber,
                   CARRO: car.carCategorySample || booking.selectedCarName || car.carCategoryName || car.name || '',
                   MODELO_CARRO: car.carCategorySample || booking.selectedCarName || car.carCategoryName || car.name || '',
                   CATEGORIA_CARRO: car.carCategoryCode || car.acrissCode || '',
                   DATA_RETIRADA: fmtD(booking.pickupDate || ''),
                   HORARIO_RETIRADA: fmtT(booking.pickupTime || ''),
                   CODIGO_LOJA_RETIRADA: pickupStationCode,
                   NOME_LOJA_RETIRADA: pickupStationName,
                   ENDERECO_LOJA_RETIRADA: pickupStationAddress,
                   TELEFONE_LOJA_RETIRADA: pickupStationPhone,
                   LOCAL_RETIRADA: formatLine(pickupStationName, pickupStationCode, pickupStationAddress),
                   DATA_DEVOLUCAO: fmtD(booking.returnDate || ''),
                   HORARIO_DEVOLUCAO: fmtT(booking.returnTime || ''),
                   CODIGO_LOJA_DEVOLUCAO: returnStationCode,
                   NOME_LOJA_DEVOLUCAO: returnStationName,
                   ENDERECO_LOJA_DEVOLUCAO: returnStationAddress,
                   TELEFONE_LOJA_DEVOLUCAO: returnStationPhone,
                   LOCAL_DEVOLUCAO: formatLine(returnStationName, returnStationCode, returnStationAddress),
                   VALOR_LOCAL: valorLocal,
                   VALOR_BRL: valorBRL,
                   VALOR_TOTAL: valorTotal,
                   MOEDA: localCur,
                   FORMA_PAGAMENTO: fmtPag[cd.paymentMethod || ''] || cd.paymentMethod || '',
                });
                if (!cancelResult.success && cancelResult.error === 'Template não encontrado') {
                  const { sendCancellationEmail } = await import('@/lib/email/sendCancellationEmail');
                  await sendCancellationEmail({
                    toEmail: cd.email, customerName: `${cd.nome||''} ${cd.sobrenome||''}`.trim(),
                    resNumber, carName: car.carCategorySample || booking.selectedCarName || car.carCategoryName || '',
                    pickupStation: pickupStationCode, returnStation: returnStationCode,
                    pickupStationName, returnStationName,
                    pickupStationAddress, returnStationAddress,
                    pickupStationPhone, returnStationPhone,
                    pickupDate: booking.pickupDate || '', returnDate: booking.returnDate || '',
                    paymentMethod: cd.paymentMethod || '', totalBRL: amtBRL,
                  });
                }
             }
          }
        } catch (dbErr) {}
        
        return NextResponse.json({
          success: true,
          returnCode,
          error: "Reserva já estava cancelada na Europcar.",
          raw: xrsResponse
        });
      }

      return NextResponse.json({
        success: false,
        returnCode,
        error: errorMsg,
        raw: xrsResponse
      }, { status: 400 });
    }

    // Se cancelou com sucesso na Europcar, atualiza o status local para CANCELLED
    if (!hasError) {
      try {
        const localRes = await prisma.localReservation.update({
          where: { resNumber },
          data: { status: 'CANCELLED' }
        });
        voidCieloPaymentForLocalReservation(localRes.id).catch(() => {});
        recordReservationEvent({
          reservation: localRes,
          eventType: 'CANCELADA',
          source: 'CANCEL_API',
          newStatus: 'CANCELLED',
          newOpStatus: 'CC',
          reason: body?.reason ? String(body.reason).trim() : 'Cancelamento confirmado via site/painel',
        }).catch(() => {});

        try {
          const cdParsed: any = typeof localRes.customerData === 'string' ? JSON.parse(localRes.customerData) : (localRes.customerData || {});
          const attrRec = await prisma.trackingAttribution.findFirst({ where: { resNumber } }).catch(() => null);
          const consent = attrRec?.consentSnapshot ? parseConsentState(attrRec.consentSnapshot) : getDefaultRestrictiveConsent();
          await dispatchCancellationOrRefund({
            type: 'ReservationCancelled',
            resNumber,
            transactionId: localRes.merchantOrderId,
            valueBRL: localRes.amountInCents ? localRes.amountInCents / 100 : undefined,
            isSandbox: cdParsed?.isSandbox === true,
            consent,
            customerEmail: cdParsed?.email,
            customerPhone: cdParsed?.telefone,
          });
        } catch (trackErr: any) {
          console.warn('[cancelReservation] Falha isolada de tracking:', trackErr?.message);
        }

        // Trigger Email
        if (localRes?.customerData) {
           // customerData é gravado como string JSON — sem o parse, cd.email era undefined e o e-mail nunca saía
           const cd: any = typeof localRes.customerData === 'string' ? JSON.parse(localRes.customerData) : localRes.customerData;
           if (cd.email) {
              const booking = cd.booking || {};
              const car = booking.car || {};
              const fmtD = (d: string) => d && d.length >= 8 ? `${d.slice(6,8)}/${d.slice(4,6)}/${d.slice(0,4)}` : d || '';
              const fmtT = (t: string) => /^\d{4}$/.test(t) ? `${t.slice(0,2)}:${t.slice(2,4)}` : '';
              const amtBRL = (localRes.amountInCents || 0) / 100;
              const valorBRL = `R$ ${amtBRL.toFixed(2).replace('.',',')}`;
              const rawAmt = parseFloat(car?.totalRateEstimate || car?.total || '0');
              const localCur = (car?.bookingCurrencyOfTotalRateEstimate || car?.currency || 'BRL').toUpperCase();
              let valorLocal = valorBRL;
              if (localCur !== 'BRL' && rawAmt > 0) {
                try { valorLocal = new Intl.NumberFormat('pt-BR',{style:'currency',currency:localCur}).format(rawAmt); } catch { valorLocal = `${localCur} ${rawAmt.toFixed(2)}`; }
              }
              const valorTotal = localCur === 'BRL' ? valorLocal : `${valorLocal} (≈ ${valorBRL})`;
              const fmtPag: Record<string,string> = { BALCAO:'Pagamento no Balcão', PIX:'PIX', CREDIT:'Cartão de Crédito', VOUCHER:'Voucher ETO (Faturado)' };
              const pickupStationCode = booking.pickupStation || '';
              const pickupStationName = booking.pickupStationName || pickupStationCode;
              const pickupStationAddress = booking.pickupStationAddress || booking.pickupAddress || booking.stationAddress || '';
              const pickupStationPhone = booking.pickupStationPhone || '';

              const returnStationCode = booking.returnStation || booking.pickupStation || '';
              const returnStationName = booking.returnStationName || (returnStationCode === pickupStationCode ? pickupStationName : returnStationCode);
              const returnStationAddress = booking.returnStationAddress || booking.returnAddress || (returnStationCode === pickupStationCode ? pickupStationAddress : '');
              const returnStationPhone = booking.returnStationPhone || (returnStationCode === pickupStationCode ? pickupStationPhone : '');

              const formatLine = (name: string, code: string, addr: string) => {
                if (!code) return '';
                const head = name && name !== code ? `${name} (${code})` : code;
                return addr ? `${head} — ${addr}` : head;
              };

              const cancelResult2 = await sendTransactionalEmail(cd.email, 'CANCELAMENTO', {
                 NOME: cd.nome || '',
                 SOBRENOME: cd.sobrenome || '',
                 EMAIL: cd.email || '',
                 TELEFONE: cd.telefone || '',
                 NUMERO_RESERVA: resNumber,
                 CARRO: car.carCategorySample || booking.selectedCarName || car.carCategoryName || car.name || '',
                 MODELO_CARRO: car.carCategorySample || booking.selectedCarName || car.carCategoryName || car.name || '',
                 CATEGORIA_CARRO: car.carCategoryCode || car.acrissCode || '',
                 DATA_RETIRADA: fmtD(booking.pickupDate || ''),
                 HORARIO_RETIRADA: fmtT(booking.pickupTime || ''),
                 CODIGO_LOJA_RETIRADA: pickupStationCode,
                 NOME_LOJA_RETIRADA: pickupStationName,
                 ENDERECO_LOJA_RETIRADA: pickupStationAddress,
                 TELEFONE_LOJA_RETIRADA: pickupStationPhone,
                 LOCAL_RETIRADA: formatLine(pickupStationName, pickupStationCode, pickupStationAddress),
                 DATA_DEVOLUCAO: fmtD(booking.returnDate || ''),
                 HORARIO_DEVOLUCAO: fmtT(booking.returnTime || ''),
                 CODIGO_LOJA_DEVOLUCAO: returnStationCode,
                 NOME_LOJA_DEVOLUCAO: returnStationName,
                 ENDERECO_LOJA_DEVOLUCAO: returnStationAddress,
                 TELEFONE_LOJA_DEVOLUCAO: returnStationPhone,
                 LOCAL_DEVOLUCAO: formatLine(returnStationName, returnStationCode, returnStationAddress),
                 VALOR_LOCAL: valorLocal,
                 VALOR_BRL: valorBRL,
                 VALOR_TOTAL: valorTotal,
                 MOEDA: localCur,
                 FORMA_PAGAMENTO: fmtPag[cd.paymentMethod || ''] || cd.paymentMethod || '',
              });
              if (!cancelResult2.success && cancelResult2.error === 'Template não encontrado') {
                const { sendCancellationEmail } = await import('@/lib/email/sendCancellationEmail');
                await sendCancellationEmail({
                  toEmail: cd.email, customerName: `${cd.nome||''} ${cd.sobrenome||''}`.trim(),
                  resNumber, carName: car.carCategoryName || car.carCategorySample || '',
                  pickupStation: pickupStationCode, returnStation: returnStationCode,
                  pickupStationName, returnStationName,
                  pickupStationAddress, returnStationAddress,
                  pickupStationPhone, returnStationPhone,
                  pickupDate: booking.pickupDate || '', returnDate: booking.returnDate || '',
                  paymentMethod: cd.paymentMethod || '', totalBRL: amtBRL,
                });
              }
           }
        }
      } catch (dbErr) {
        console.error("Erro ao atualizar status local para CANCELLED:", dbErr);
      }
    }

    return NextResponse.json({
      success: true,
      returnCode,
      raw: xrsResponse
    });

  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Erro ao cancelar reserva no XRS' },
      { status: 500 }
    );
  }
}
