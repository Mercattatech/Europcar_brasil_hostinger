import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { cancelXRSReservation, voidCieloPaymentForLocalReservation } from '@/lib/europcar/cancelService';
import { requireStepUp2FA } from '@/lib/security/twoFactor';
import { recordReservationEvent, mapOperationalStatusToEventType } from '@/lib/reservations/recordReservationEvent';
export const dynamic = 'force-dynamic';

// PATCH - Update reservation status
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
   const stepUpErr = await requireStepUp2FA(req, 'RESERVATIONS_WRITE', `Alteração de status da reserva ${params.id}`);
   if (stepUpErr) return stepUpErr;

   try {
      const body = await req.json();
      const updateData: any = {};

      if (body.status !== undefined) updateData.status = body.status;
      if (body.operationalStatus !== undefined) updateData.operationalStatus = body.operationalStatus;

      const current = await prisma.localReservation.findUnique({ where: { id: params.id } });

      // Selecionar "Cancelada" no dropdown de status também precisa avisar o GreenWay
      // (XRS cancelReservation) — não só marcar localmente, senão a reserva continua
      // ativa/cobrando no sistema da Europcar.
      let xrsCancelResult: any = null;
      if (body.status === 'CANCELLED') {
         if (current && current.status !== 'CANCELLED' && current.resNumber && !current.resNumber.startsWith('LOCAL_')) {
            try {
               const { hasError, raw, errorMsg } = await cancelXRSReservation(current.resNumber);
               xrsCancelResult = { success: !hasError, raw, error: errorMsg };
               console.log(`[PATCH] XRS cancelamento para ${current.resNumber}:`, JSON.stringify(xrsCancelResult));
            } catch (xrsErr: any) {
               console.error(`[PATCH] Falha ao cancelar no XRS (${current.resNumber}):`, xrsErr.message);
            }
         }
      }

      const updated = await prisma.localReservation.update({
         where: { id: params.id },
         data: updateData,
      });
      if (body.status === 'CANCELLED') {
         voidCieloPaymentForLocalReservation(params.id).catch(() => {});
      }

      const evType = mapOperationalStatusToEventType({
         previousStatus: current?.status,
         newStatus: updated.status,
         previousOpStatus: current?.operationalStatus,
         newOpStatus: updated.operationalStatus,
      });
      recordReservationEvent({
         reservation: updated,
         eventType: evType,
         source: 'ADMIN_PANEL',
         previousStatus: current?.status || null,
         newStatus: updated.status,
         previousOpStatus: current?.operationalStatus || null,
         newOpStatus: updated.operationalStatus,
         reason: body?.reason ? String(body.reason).trim() : 'Atualização de status no painel administrativo',
      }).catch(() => {});

      return NextResponse.json({ ...updated, xrsCancelled: xrsCancelResult?.success });
   } catch (error: any) {
      console.error('Error updating reservation:', error);
      return NextResponse.json({ error: 'Erro ao atualizar reserva' }, { status: 500 });
   }
}

// DELETE - Cancel reservation (XRS + local)
export async function DELETE(req: Request, { params }: { params: { id: string } }) {
   const stepUpErr = await requireStepUp2FA(req, 'RESERVATIONS_WRITE', `Cancelamento administrativo da reserva ${params.id}`);
   if (stepUpErr) return stepUpErr;

   try {
      // 1. Buscar a reserva local para pegar o resNumber
      const reservation = await prisma.localReservation.findUnique({
         where: { id: params.id }
      });

      if (!reservation) {
         return NextResponse.json({ error: 'Reserva não encontrada' }, { status: 404 });
      }

      // 2. Se tem resNumber válido (não é local fake), cancelar na Europcar via XRS
      let xrsCancelResult: any = null;
      if (reservation.resNumber && !reservation.resNumber.startsWith('LOCAL_')) {
         try {
            const { hasError, raw, errorMsg } = await cancelXRSReservation(reservation.resNumber);
            xrsCancelResult = { success: !hasError, raw, error: errorMsg };
            console.log(`[CANCEL] XRS cancelamento para ${reservation.resNumber}:`, JSON.stringify(xrsCancelResult));
         } catch (xrsErr: any) {
            // Log mas não bloqueia — o admin pode cancelar manualmente no Greenway
            console.error(`[CANCEL] Falha ao cancelar no XRS (${reservation.resNumber}):`, xrsErr.message);
         }
      }

      // 3. Marcar como CANCELLED localmente (nunca deletar — preservar histórico)
      const updated = await prisma.localReservation.update({
         where: { id: params.id },
         data: { status: 'CANCELLED' }
      });
      voidCieloPaymentForLocalReservation(params.id).catch(() => {});

      recordReservationEvent({
         reservation: updated,
         eventType: 'CANCELADA',
         source: 'ADMIN_PANEL',
         previousStatus: reservation.status,
         newStatus: 'CANCELLED',
         previousOpStatus: reservation.operationalStatus,
         newOpStatus: updated.operationalStatus,
         reason: 'Cancelamento administrativo pelo painel',
      }).catch(() => {});

      return NextResponse.json({
         success: true,
         xrsCancelled: xrsCancelResult?.success || false,
         reservation: updated
      });
   } catch (error: any) {
      console.error('Error cancelling reservation:', error);
      return NextResponse.json({ error: 'Erro ao cancelar reserva' }, { status: 500 });
   }
}
