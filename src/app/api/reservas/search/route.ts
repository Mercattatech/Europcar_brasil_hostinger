import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { verifyReservationActionToken } from '@/lib/security/twoFactor';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
   try {
      const body = await req.json();
      const rawEmail = String(body.email || '').trim().toLowerCase();
      const cleanRes = String(body.resNumber || '').trim();

      if (!rawEmail || !cleanRes) {
         return NextResponse.json({ error: 'Email e Número da Reserva são obrigatórios' }, { status: 400 });
      }

      const reservation = await prisma.localReservation.findUnique({
         where: { resNumber: cleanRes }
      });

      if (!reservation) {
         return NextResponse.json({ error: 'Reserva não encontrada' }, { status: 404 });
      }

      const customerData = typeof reservation.customerData === 'string'
         ? JSON.parse(reservation.customerData)
         : reservation.customerData;
      const ownerEmail = String(customerData?.email || '').trim().toLowerCase();

      if (!ownerEmail || ownerEmail !== rawEmail) {
         return NextResponse.json({ error: 'Email não corresponde à reserva' }, { status: 403 });
      }

      // Exige confirmação 2FA por e-mail antes de liberar os dados pessoais da reserva sem login
      const actionToken =
         req.headers.get('x-reservation-2fa-token')?.trim() ||
         String(body.reservationActionToken || '').trim();

      if (!verifyReservationActionToken(actionToken, ownerEmail, cleanRes)) {
         return NextResponse.json(
            {
               error: 'Confirme o código de 6 dígitos enviado para o e-mail da reserva.',
               code: 'RESERVATION_2FA_REQUIRED',
               resNumber: cleanRes,
               email: ownerEmail,
            },
            { status: 428 }
         );
      }

      return NextResponse.json({
         resNumber: reservation.resNumber,
         status: reservation.status,
         createdAt: reservation.createdAt,
         customer: customerData,
         pickupDate: customerData?.booking?.pickupDate,
         returnDate: customerData?.booking?.returnDate,
         car: customerData?.booking?.car?.name || customerData?.booking?.car?.carCategoryName,
         total: customerData?.booking?.totalDay
      });

   } catch {
      return NextResponse.json({ error: 'Erro no servidor' }, { status: 500 });
   }
}
