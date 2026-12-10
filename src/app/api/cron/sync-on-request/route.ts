import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { callXRS } from '@/lib/europcar/xrsClient';
import { escapeXml } from '@/lib/europcar/xmlEscape';
import { buildEmailCurrencyVars } from '@/lib/receiptLocales';
import { recordReservationEvent } from '@/lib/reservations/recordReservationEvent';
export const dynamic = 'force-dynamic';

/**
 * Cron: GET /api/cron/sync-on-request
 * Schedule (Coolify): a cada 5 minutos — expressao: asterisco/5 asterisco asterisco asterisco asterisco
 *
 * Polls XRS search.searchbyid for all reservations with status=ON_REQUEST.
 *
 * Transitions:
 *   ON_REQUEST + CF       -> CONFIRMED_NON_PREPAID  (email: RESERVA_CONFIRMADA)
 *   ON_REQUEST + R + warn -> ON_REQUEST_REJECTED    (cancela XRS + email: RESERVA_REJEITADA)
 *   ON_REQUEST + R        -> still pending
 */

export async function GET(req: Request) {
  const authHeader = req.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET || '';
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const xrsConfig = await prisma.xRSConfig.findFirst();
    if (!xrsConfig) return NextResponse.json({ error: 'XRS config missing' }, { status: 500 });
    const pending = await prisma.localReservation.findMany({
      where: {
        OR: [
          { status: 'ON_REQUEST' },
          { operationalStatus: 'R' }
        ]
      },
      orderBy: { createdAt: 'asc' },
    });
    console.log(`[sync-on-request] Verificando ${pending.length} reservas ON_REQUEST`);
    const results: any[] = [];
    for (const reserva of pending) {
      if (!reserva.resNumber) { results.push({ id: reserva.id, status: 'skipped' }); continue; }
      try {
        const xrsResp = await callXRS(
          `<?xml version="1.0" encoding="UTF-8"?><message><serviceRequest serviceCode="search.searchbyid"><serviceParameters><reservation resNumber="${escapeXml(reserva.resNumber)}" /></serviceParameters></serviceRequest></message>`,
          { callerCode: xrsConfig.callerCode, password: xrsConfig.password, action: 'search.searchbyid', sourceFile: 'cron/sync-on-request' }
        );
        const resNode = xrsResp?.message?.serviceResponse?.reservation || xrsResp?.serviceResponse?.reservation;
        const statusCode: string = (resNode?.$.statusCode || '').toUpperCase();
        const warningList = resNode?.warningList?.warning ?? null;
        const warnings: any[] = Array.isArray(warningList) ? warningList.map((w: any) => w.$ || w) : warningList ? [warningList.$ || warningList] : [];
        const isRejected = statusCode === 'R' && warnings.some((w: any) => (w.warningDesc||'').toLowerCase().includes('onrequestitemfailed') || (w.warningDesc||'').toLowerCase().includes('nochangeallowed'));
        const isConfirmed = statusCode === 'CF' || statusCode === 'S';
        const parsedData = typeof reserva.customerData === 'string'
          ? JSON.parse(reserva.customerData)
          : ((reserva.customerData as any) || {});
        const booking = parsedData.booking || {};
        const car = booking.car || {};
        const fmtDate = (d: string) => d && d.length >= 8 ? `${d.slice(6,8)}/${d.slice(4,6)}/${d.slice(0,4)}` : d || '';
        const isPrepaid = parsedData.paymentMethod === 'CREDIT' || parsedData.paymentMethod === 'PIX' || !!parsedData.cieloPaymentId || reserva.status === 'CONFIRMED_PREPAID';
        const targetStatus = isPrepaid ? 'CONFIRMED_PREPAID' : 'CONFIRMED_NON_PREPAID';
        if (isConfirmed) {
          const updatedRes = await prisma.localReservation.update({ where: { id: reserva.id }, data: { status: targetStatus, operationalStatus: statusCode || 'CF' } });
          recordReservationEvent({
            reservation: updatedRes,
            eventType: 'ON_REQUEST_APROVADA',
            source: 'SYNC_ON_REQUEST',
            previousStatus: reserva.status,
            newStatus: targetStatus,
            previousOpStatus: reserva.operationalStatus,
            newOpStatus: statusCode || 'CF',
            eventKey: `onreq:${reserva.id}:APPROVED`,
            reason: 'Reserva On-Request aprovada pelo XRS',
          }).catch(() => {});
          const totalBRL = reserva.amountInCents ? reserva.amountInCents / 100 : 0;
          const { sendTransactionalEmail } = await import('@/lib/emailService');
          // Variáveis completas (inclui LISTA_PROTECOES/LISTA_EXTRAS — proteções/franquias e acessórios
          // contratados). Antes essas listas não eram enviadas e o template exibia o texto cru.
          const { buildReservationEmailVars } = await import('@/lib/email/reservationEmailVars');
          const built = buildReservationEmailVars({
            customerData: parsedData,
            resNumber: reserva.resNumber || '',
            amountInCents: reserva.amountInCents,
            paymentMethod: isPrepaid ? (parsedData.paymentMethod || 'CREDIT') : (parsedData.paymentMethod || 'BALCAO'),
          });
          const emailVars = {
            ...built.vars,
            FORMA_PAGAMENTO: isPrepaid ? 'Pago Online (Cielo)' : (parsedData.paymentMethod || 'Pagar no Balcão'),
          };
          let sent = await sendTransactionalEmail(parsedData.email, 'RESERVA_CONFIRMADA', emailVars);
          if (!sent.success) {
            sent = await sendTransactionalEmail(parsedData.email, 'RESERVA_SUCESSO', emailVars);
          }
          if (!sent.success) {
            console.log(`[sync-on-request] Template não encontrado no banco. Enviando via sendBookingConfirmation fallback...`);
            const { sendBookingConfirmation } = await import('@/lib/email/sendBookingConfirmation');
            await sendBookingConfirmation({
              toEmail: parsedData.email,
              customerName: `${parsedData.nome||''} ${parsedData.sobrenome||''}`.trim(),
              resNumber: reserva.resNumber||'',
              carName: car.carCategorySample || booking.selectedCarName || car.carCategoryName || car.name || '',
              pickupStation: booking.pickupStation || '',
              returnStation: booking.returnStation || booking.pickupStation || '',
              pickupStationName: built.vars.NOME_LOJA_RETIRADA,
              pickupStationAddress: built.vars.ENDERECO_LOJA_RETIRADA,
              pickupStationPhone: built.vars.TELEFONE_LOJA_RETIRADA,
              returnStationName: built.vars.NOME_LOJA_DEVOLUCAO,
              returnStationAddress: built.vars.ENDERECO_LOJA_DEVOLUCAO,
              returnStationPhone: built.vars.TELEFONE_LOJA_DEVOLUCAO,
              pickupDate: booking.pickupDate || '',
              returnDate: booking.returnDate || '',
              paymentMethod: isPrepaid ? 'CREDIT' : 'BALCAO',
              totalBRL: totalBRL,
              isOnRequest: false,
              xrsEquipment: built.lists.equipment,
              extras: built.lists.extras,
            });
          }
          console.log(`[sync-on-request] CONFIRMADA: ${reserva.resNumber} (${targetStatus})`);
          results.push({ resNumber: reserva.resNumber, status: 'CONFIRMED', targetStatus, opStatus: statusCode || 'CF' });
        } else if (isRejected) {
          try {
            await callXRS(
              `<?xml version="1.0" encoding="UTF-8"?><message><serviceRequest serviceCode="cancelReservation"><serviceParameters><reservation resNumber="${escapeXml(reserva.resNumber)}" /></serviceParameters></serviceRequest></message>`,
              { callerCode: xrsConfig.callerCode, password: xrsConfig.password, action: 'cancelReservation', sourceFile: 'cron/sync-on-request' }
            );
          } catch(e) { console.error('[sync-on-request] cancel XRS falhou:', e); }
          const updatedRes = await prisma.localReservation.update({ where: { id: reserva.id }, data: { status: 'ON_REQUEST_REJECTED', operationalStatus: 'CC' } });
          const rejectReason = warnings.map((w: any) => w.warningDesc||'').filter(Boolean).join(', ')||'Item não disponível';
          recordReservationEvent({
            reservation: updatedRes,
            eventType: 'ON_REQUEST_RECUSADA',
            source: 'SYNC_ON_REQUEST',
            previousStatus: reserva.status,
            newStatus: 'ON_REQUEST_REJECTED',
            previousOpStatus: reserva.operationalStatus,
            newOpStatus: 'CC',
            eventKey: `onreq:${reserva.id}:REJECTED`,
            reason: rejectReason,
          }).catch(() => {});
          const { sendTransactionalEmail } = await import('@/lib/emailService');
          await sendTransactionalEmail(parsedData.email, 'RESERVA_REJEITADA', {
            NOME: parsedData.nome||'', SOBRENOME: parsedData.sobrenome||'', EMAIL: parsedData.email||'',
            NUMERO_RESERVA: reserva.resNumber||'', CARRO: car.carCategorySample||booking.selectedCarName||car.carCategoryName||car.name||'',
            DATA_RETIRADA: fmtDate(booking.pickupDate||''), LOCAL_RETIRADA: booking.pickupStation||'',
            DATA_DEVOLUCAO: fmtDate(booking.returnDate||''), LOCAL_DEVOLUCAO: booking.returnStation||booking.pickupStation||'',
            MOTIVO: rejectReason,
          });
          console.log(`[sync-on-request] REJEITADA: ${reserva.resNumber}`);
          results.push({ resNumber: reserva.resNumber, status: 'REJECTED' });
        } else {
          results.push({ resNumber: reserva.resNumber, status: 'PENDING', statusCode });
        }
      } catch(err: any) {
        results.push({ resNumber: reserva.resNumber, status: 'error', reason: err.message });
      }
    }
    return NextResponse.json({ message: `Verificadas ${pending.length} reservas ON_REQUEST`, results });
  } catch(error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
