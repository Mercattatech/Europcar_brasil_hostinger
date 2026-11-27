import { NextResponse } from 'next/server';
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/authOptions";
import prisma from '@/lib/prisma';
import { buildReservationEmailVars } from '@/lib/email/reservationEmailVars';
import { loadEmailSummaryConfigFromDb } from '@/lib/email/enrichReservationEmailVars';

// Force dynamic rendering — this route reads session headers and cannot be statically generated
export const dynamic = 'force-dynamic';

export async function GET() {
   try {
      const session = await getServerSession(authOptions);
      if (!session?.user?.email) {
         return NextResponse.json([], { status: 401 });
      }

      const norm = (v: any) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
      const sessionEmail = norm(session.user.email);

      const [allReservations, emailCfg] = await Promise.all([
         prisma.localReservation.findMany({
            orderBy: { createdAt: 'desc' },
         }),
         loadEmailSummaryConfigFromDb(),
      ]);

      const userReservations = allReservations
         .map((r) => {
            let cd: any = {};
            try {
               cd =
                  typeof r.customerData === 'string'
                     ? JSON.parse(r.customerData)
                     : (r.customerData as any) || {};
            } catch {}

            const emails = [
               cd?.email,
               cd?.customer?.email,
               cd?.driver?.email,
               cd?.booking?.email,
               cd?.booking?.customer?.email,
               cd?.booking?.driver?.email,
            ]
               .map(norm)
               .filter(Boolean);

            if (!emails.includes(sessionEmail)) return null;

            const finalResNumber = r.resNumber || r.merchantOrderId || '';
            const built = buildReservationEmailVars({
               customerData: cd,
               resNumber: finalResNumber,
               amountInCents: r.amountInCents,
               paymentMethod: cd?.paymentMethod,
               emailSummaryConfig: emailCfg,
            });
            const v = built.vars;

            return {
               id: r.id,
               resNumber: r.resNumber,
               status: r.status,
               createdAt: r.createdAt,
               email: cd?.email || session.user?.email,
               driverName: v.NOME_CLIENTE || `${v.NOME || ''} ${v.SOBRENOME || ''}`.trim(),
               pickupDate: cd?.booking?.pickupDate,
               pickupTime: cd?.booking?.pickupTime,
               returnDate: cd?.booking?.returnDate,
               returnTime: cd?.booking?.returnTime,
               pickupStation: cd?.booking?.pickupStation,
               returnStation: cd?.booking?.returnStation,
               pickupStationName: v.NOME_LOJA_RETIRADA || cd?.booking?.pickupStation,
               returnStationName: v.NOME_LOJA_DEVOLUCAO || cd?.booking?.returnStation,
               pickupStationAddress: v.ENDERECO_LOJA_RETIRADA || '',
               returnStationAddress: v.ENDERECO_LOJA_DEVOLUCAO || '',
               car: v.MODELO_CARRO || v.CARRO,
               acrissCode: v.CATEGORIA_CARRO || '',
               carSpecs: v.ESPECIFICACOES_CARRO || '',
               mileage: v.XML_QUILOMETRAGEM || v.QUILOMETRAGEM || '',
               protectionsHtml: v.XML_PROTECOES_CONTRATADAS || v.LISTA_PROTECOES || '',
               extrasHtml: v.XML_EXTRAS_EQUIPAMENTOS || v.LISTA_EXTRAS || '',
               franchiseHtml: v.LISTA_FRANQUIA || '',
               cashSummaryHtml: v.RESUMO_CAIXA || '',
               valorTotalFormatted: v.VALOR_TOTAL || '',
               valorPagoOnline: v.VALOR_PAGO_ONLINE || '',
               valorBalcao: v.VALOR_BALCAO || '',
               total: built.totalBRL > 0 ? built.totalBRL : undefined,
               paymentMethod: cd?.paymentMethod || cd?.booking?.paymentMethod,
               paymentData: cd?.booking?.paymentData || r.status,
            };
         })
         .filter(Boolean);

      return NextResponse.json(userReservations);
   } catch (error) {
      console.error(error);
      return NextResponse.json({ error: 'Erro no servidor' }, { status: 500 });
   }
}
