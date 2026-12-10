import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';
import { callXRS } from '@/lib/europcar/xrsClient';
import { isValidXRSDate, isValidXRSTime } from '@/lib/europcar/validate';
import { escapeXml } from '@/lib/europcar/xmlEscape';
import { checkReservationAccess } from '@/lib/europcar/ownership';
import { checkAdmin } from '@/lib/checkAdmin';
import { requireStepUp2FA, verifyReservationActionToken } from '@/lib/security/twoFactor';
import prisma from '@/lib/prisma';
import { sendTransactionalEmail } from '@/lib/emailService';
import { fetchXrsSnapshot } from '@/lib/email/xrsReservationSnapshot';
import { getEquipmentMeta } from '@/lib/europcar/equipmentCatalog';
import { isSnowChainsCharge } from '@/lib/europcar/paymentSplit';
import { recordReservationEvent } from '@/lib/reservations/recordReservationEvent';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      resNumber,
      pickupStationID, pickupDate, pickupTime,
      returnStationID, returnDate, returnTime,
      carCategory,
      flightNumber,
      firstName, lastName,
      email: guestEmail,
      equipmentList,
      allowRemoveEquipment,
    } = body;

    if (!resNumber) {
      return NextResponse.json({ error: 'resNumber é obrigatório para modificação' }, { status: 400 });
    }

    // Admin call: exige sessão Admin real no banco + Step-Up 2FA (nunca confiar apenas no header x-admin-modify)
    const wantsAdminBypass = request.headers.get('x-admin-modify') === 'true';
    let isAdminCall = false;

    if (wantsAdminBypass) {
      if (!(await checkAdmin())) {
        return NextResponse.json({ error: 'Acesso administrativo não autorizado.' }, { status: 401 });
      }
      const stepUpErr = await requireStepUp2FA(request, 'RESERVATIONS_WRITE', `Modificação administrativa da reserva ${resNumber}`);
      if (stepUpErr) return stepUpErr;
      isAdminCall = true;
    }

    const localRes = await prisma.localReservation.findFirst({
      where: { resNumber: String(resNumber) }
    });
    let existingCustomerData: any = {};
    if (localRes?.customerData) {
      try {
        existingCustomerData = typeof localRes.customerData === 'string'
          ? JSON.parse(localRes.customerData as string)
          : localRes.customerData;
      } catch { existingCustomerData = {}; }
    }

    if (!isAdminCall) {
      const session = await getServerSession(authOptions);
      const rawGuestEmail = String(guestEmail || '').trim().toLowerCase();
      if (!session?.user?.email && !rawGuestEmail) {
        return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
      }
      const access = await checkReservationAccess(resNumber, {
        sessionEmail: session?.user?.email,
        guestEmail: rawGuestEmail || undefined,
      });
      if (!access.ok) {
        return NextResponse.json({ error: access.error }, { status: access.status });
      }

      const ownerEmail = (session?.user?.email || rawGuestEmail).trim().toLowerCase();
      const actionToken =
        request.headers.get('x-reservation-2fa-token')?.trim() ||
        String(body.reservationActionToken || '').trim();

      if (!verifyReservationActionToken(actionToken, ownerEmail, resNumber)) {
        return NextResponse.json(
          {
            error: 'Confirme o código de 6 dígitos enviado para seu e-mail antes de alterar a reserva.',
            code: 'RESERVATION_2FA_REQUIRED',
            resNumber,
            email: ownerEmail,
          },
          { status: 428 }
        );
      }

      // Impedir modificação se o veículo já foi retirado, entregue ou cancelado
      if (localRes) {
        if (localRes.status === 'CHECKED_OUT' || localRes.operationalStatus === 'CO') {
          return NextResponse.json(
            { error: 'Não é possível modificar uma reserva cujo veículo já foi retirado ou entregue.' },
            { status: 400 }
          );
        }
        if (localRes.status === 'CANCELLED' || localRes.status === 'CANCELLED_GREENWAY' || localRes.status === 'ON_REQUEST_REJECTED') {
          return NextResponse.json(
            { error: 'Não é possível modificar uma reserva que já foi cancelada.' },
            { status: 400 }
          );
        }
      }
    }

    // Validate dates/times if provided
    if (pickupDate && !isValidXRSDate(pickupDate)) {
      return NextResponse.json({ error: 'Data de retirada inválida. Use o formato YYYYMMDD.' }, { status: 400 });
    }
    if (returnDate && !isValidXRSDate(returnDate)) {
      return NextResponse.json({ error: 'Data de devolução inválida. Use o formato YYYYMMDD.' }, { status: 400 });
    }
    if (pickupTime && !isValidXRSTime(pickupTime)) {
      return NextResponse.json({ error: 'Horário de retirada inválido. Use o formato HHMM.' }, { status: 400 });
    }
    if (returnTime && !isValidXRSTime(returnTime)) {
      return NextResponse.json({ error: 'Horário de devolução inválido. Use o formato HHMM.' }, { status: 400 });
    }

    // Build checkout block (pickup modifications)
    const checkoutParts: string[] = [];
    if (pickupStationID) checkoutParts.push(`stationID="${escapeXml(pickupStationID)}"`);
    if (pickupDate) checkoutParts.push(`date="${escapeXml(pickupDate)}"`);
    if (pickupTime) checkoutParts.push(`time="${escapeXml(pickupTime)}"`);
    const checkoutBlock = checkoutParts.length > 0
      ? `\n      <checkout ${checkoutParts.join(' ')}/>`
      : '';

    // Build checkin block (return modifications)
    const checkinParts: string[] = [];
    if (returnStationID) checkinParts.push(`stationID="${escapeXml(returnStationID)}"`);
    if (returnDate) checkinParts.push(`date="${escapeXml(returnDate)}"`);
    if (returnTime) checkinParts.push(`time="${escapeXml(returnTime)}"`);
    const checkinBlock = checkinParts.length > 0
      ? `\n      <checkin ${checkinParts.join(' ')}/>`
      : '';

    // Build reservation attributes
    const carCategoryAttr = carCategory ? ` carCategory="${escapeXml(carCategory)}"` : '';
    // flightNumber: undefined = não alterar; string (inclusive vazia) = alterar
    const hasFlightChange = typeof flightNumber === 'string';
    const cleanFlight = hasFlightChange ? flightNumber.trim().toUpperCase() : '';
    if (hasFlightChange && cleanFlight && !/^[A-Z0-9]{2,8}$/.test(cleanFlight)) {
      return NextResponse.json({ error: 'Número do voo inválido. Use letras e números (ex: LA3212).' }, { status: 400 });
    }
    const flightAttr = hasFlightChange ? ` flightNumber="${escapeXml(cleanFlight)}"` : '';

    // Equipment additions / updates (merged safely with existing XRS equipment so prior extras aren't lost)
    const hasEquipmentChange = Array.isArray(equipmentList) && equipmentList.length > 0;
    let mergedEquipmentBlock = '';
    const mergedEquipmentMeta = new Map<string, {
      code: string;
      qty: number;
      name: string;
      icon: string;
      price: number;
      priceBRL: number;
      totalBRL: number;
      currency: string;
    }>();

    if (hasEquipmentChange) {
      const allowRemove = isAdminCall || allowRemoveEquipment === true;
      const snapBefore = await fetchXrsSnapshot(String(resNumber));
      const baseEqList = snapBefore?.equipment?.length
        ? snapBefore.equipment
        : (Array.isArray(existingCustomerData?.booking?.xrsEquipment) ? existingCustomerData.booking.xrsEquipment : []);

      for (const existing of baseEqList) {
        const code = String(existing?.code || '').trim().toUpperCase();
        if (!code || isSnowChainsCharge({ code, descr: existing?.rawDescr || existing?.name })) continue;
        const qty = Math.max(1, parseInt(String(existing?.qty || '1'), 10) || 1);
        const meta = getEquipmentMeta(code, existing?.name || existing?.rawDescr);
        mergedEquipmentMeta.set(code, {
          code,
          qty,
          name: existing?.name || meta.name,
          icon: existing?.icon || meta.icon,
          price: Number(existing?.priceLocal ?? existing?.price ?? 0) || 0,
          priceBRL: Number(existing?.priceBRL ?? 0) || 0,
          totalBRL: Number(existing?.totalBRL ?? 0) || 0,
          currency: String(existing?.currency || snapBefore?.quote?.currency || 'EUR'),
        });
      }

      for (const item of equipmentList) {
        const code = String(item?.code || '').trim().toUpperCase();
        if (!/^[A-Z0-9-]{2,10}$/.test(code)) {
          return NextResponse.json({ error: `Código de equipamento inválido: ${code || '(vazio)'}` }, { status: 400 });
        }
        const reqQty = Math.min(5, Math.max(0, Math.floor(Number(item?.qty ?? 0))));
        const prev = mergedEquipmentMeta.get(code);

        if (reqQty === 0) {
          if (allowRemove) mergedEquipmentMeta.delete(code);
          continue;
        }
        const finalQty = allowRemove ? reqQty : Math.max(prev?.qty || 0, reqQty);
        const meta = getEquipmentMeta(code, item?.name || prev?.name);
        mergedEquipmentMeta.set(code, {
          code,
          qty: finalQty,
          name: String(item?.name || prev?.name || meta.name),
          icon: String(item?.icon || prev?.icon || meta.icon),
          price: Number(item?.price ?? item?.priceLocal ?? prev?.price ?? 0) || 0,
          priceBRL: Number(item?.priceBRL ?? prev?.priceBRL ?? 0) || 0,
          totalBRL: Number(item?.totalBRL ?? prev?.totalBRL ?? 0) || 0,
          currency: String(item?.currency || prev?.currency || 'EUR'),
        });
      }

      const eqLines = Array.from(mergedEquipmentMeta.values())
        .filter((e) => e.qty > 0)
        .map((e) => `        <equipment code="${escapeXml(e.code)}" qty="${escapeXml(String(e.qty))}"/>`)
        .join('\n');
      mergedEquipmentBlock = eqLines
        ? `\n      <equipmentList>\n${eqLines}\n      </equipmentList>`
        : (allowRemove ? `\n      <equipmentList/>` : '');
    }

    const driverFirstName = String(firstName || existingCustomerData?.nome || existingCustomerData?.firstName || 'Passageiro').trim();
    const driverLastName = String(lastName || existingCustomerData?.sobrenome || existingCustomerData?.lastName || 'Europcar').trim();
    const driverCountry = String(existingCustomerData?.paisEmissao || existingCustomerData?.booking?.driverCountry || 'BR').trim().toUpperCase() || 'BR';

    const xmlRequest = `<?xml version="1.0" encoding="UTF-8"?>
<message>
  <serviceRequest serviceCode="modifyReservation">
    <serviceParameters>
      <reservation resNumber="${escapeXml(resNumber)}"${carCategoryAttr}${flightAttr}>${checkoutBlock}${checkinBlock}${mergedEquipmentBlock}
      </reservation>
      <driver countryOfResidence="${escapeXml(driverCountry)}" firstName="${escapeXml(driverFirstName)}" lastName="${escapeXml(driverLastName)}" title="MR"/>
    </serviceParameters>
  </serviceRequest>
</message>`;

    const config = {
      callerCode: process.env.XRS_CALLER_CODE || 'DEMO',
      password: process.env.XRS_PASSWORD || 'DEMO',
      action: 'modifyReservation',
      sourceFile: 'modifyReservation/route.ts'
    };

    const xrsResponse = await callXRS(xmlRequest, config);

    const returnCode =
      xrsResponse?.message?.serviceResponse?.$?.returnCode ||
      xrsResponse?.message?.serviceResponse?.returnCode ||
      null;

    let errorMsg = 'Erro desconhecido na Europcar';
    const errors = xrsResponse?.message?.serviceResponse?.errors?.error || xrsResponse?.serviceResponse?.errors?.error;
    if (Array.isArray(errors)) {
      errorMsg = errors.map((e: any) => e.errorText || e.$?.errorText || '').join(' | ');
    } else if (errors) {
      errorMsg = errors.errorText || errors.$?.errorText || errorMsg;
    }
    
    if (errorMsg === 'Erro desconhecido na Europcar' || !errorMsg.trim()) {
      try {
        const rawErr = xrsResponse?.message?.serviceResponse?.errors || xrsResponse?.serviceResponse?.errors || xrsResponse;
        errorMsg = `Erro XRS (KO): ${JSON.stringify(rawErr).slice(0, 150)}`;
      } catch(e) {
        errorMsg = "Erro desconhecido na Europcar (XRS KO)";
      }
    }

    const hasError = returnCode && returnCode !== 'OK';

    // On success: sync local DB + send email
    if (!hasError) {
      try {
        const localRes = await prisma.localReservation.findFirst({
          where: { resNumber }
        });

        if (localRes) {
          // Sync local DB with modified fields
          const cd: any = typeof localRes.customerData === 'string'
            ? JSON.parse(localRes.customerData as string)
            : localRes.customerData;

          if (cd.booking) {
            if (pickupDate) cd.booking.pickupDate = pickupDate;
            if (pickupTime) cd.booking.pickupTime = pickupTime;
            if (pickupStationID) cd.booking.pickupStation = pickupStationID;
            if (returnDate) cd.booking.returnDate = returnDate;
            if (returnTime) cd.booking.returnTime = returnTime;
            if (returnStationID) cd.booking.returnStation = returnStationID;
            if (carCategory && cd.booking.car) cd.booking.car.carCategoryCode = carCategory;

            // Recalculate days if dates changed
            const pDate = cd.booking.pickupDate;
            const rDate = cd.booking.returnDate;
            if (pDate && rDate && pDate.length === 8 && rDate.length === 8) {
              const p = new Date(`${pDate.slice(0,4)}-${pDate.slice(4,6)}-${pDate.slice(6,8)}`);
              const r = new Date(`${rDate.slice(0,4)}-${rDate.slice(4,6)}-${rDate.slice(6,8)}`);
              const diffDays = Math.max(1, Math.round((r.getTime() - p.getTime()) / (1000 * 60 * 60 * 24)));
              cd.booking.days = diffDays;
            }
          }

          if (hasFlightChange) {
            if (cleanFlight) cd.flightNumber = cleanFlight;
            else delete cd.flightNumber;
          }
          if (hasEquipmentChange) {
            if (!cd.booking) cd.booking = {};
            cd.booking.xrsEquipment = Array.from(mergedEquipmentMeta.values()).map((e) => ({
              code: e.code,
              qty: e.qty,
              name: e.name,
              icon: e.icon,
              price: e.price,
              priceBRL: e.priceBRL,
              totalBRL: e.totalBRL,
              currency: e.currency,
            }));
          }
          // Grava como string JSON — mesmo formato usado no resto do sistema (bookReservation, sync-pix...).
          // Gravar o objeto direto fazia /api/reservas/user falhar no JSON.parse e a reserva sumia do login do cliente.
          const updatedRes = await prisma.localReservation.update({
            where: { id: localRes.id },
            data: { customerData: JSON.stringify(cd), updatedAt: new Date() }
          });

          const modChanges: string[] = [];
          if (pickupDate || returnDate || pickupTime || returnTime) modChanges.push('datas/horários');
          if (pickupStationID || returnStationID) modChanges.push('estações');
          if (carCategory) modChanges.push('categoria');
          if (hasFlightChange) modChanges.push('voo');
          if (hasEquipmentChange) modChanges.push('extras/acessórios');

          recordReservationEvent({
            reservation: updatedRes,
            eventType: 'ALTERADA',
            source: 'MODIFY_API',
            previousStatus: localRes.status,
            newStatus: updatedRes.status,
            previousOpStatus: localRes.operationalStatus,
            newOpStatus: updatedRes.operationalStatus,
            reason: `Alteração via ${isAdminCall ? 'painel' : 'site'}: ${modChanges.join(', ') || 'dados da reserva'}`,
            metadata: {
              changes: modChanges,
              pickupDate: cd.booking?.pickupDate || null,
              returnDate: cd.booking?.returnDate || null,
              pickupStation: cd.booking?.pickupStation || null,
              returnStation: cd.booking?.returnStation || null,
              carCategory: cd.booking?.car?.carCategoryCode || null,
              flightNumber: cd.flightNumber || null,
              equipmentCount: Array.isArray(cd.booking?.xrsEquipment) ? cd.booking.xrsEquipment.length : 0,
            },
          }).catch(() => {});

          // Send modification email
          if (cd.email) {
            // XML da reserva no XRS (fonte da verdade): proteções/acessórios contratados + câmbio
            const { buildReservationEmailVars } = await import('@/lib/email/reservationEmailVars');
            const xrsSnap = await fetchXrsSnapshot(resNumber);
            const { vars: modVars } = buildReservationEmailVars({
              customerData: cd,
              resNumber,
              amountInCents: localRes.amountInCents || 0,
              paymentMethod: cd.paymentMethod,
              xrs: xrsSnap,
              preferPaidAmount: true, // R$ = valor realmente pago
            });
            await sendTransactionalEmail(cd.email, 'RESERVA_ALTERADA', modVars);
          }
        }
      } catch (syncErr: any) {
        console.error(`[modifyReservation] Erro ao sincronizar/enviar e-mail para ${resNumber}:`, syncErr.message);
      }
    } else if (isAdminCall && checkoutParts.length === 0 && checkinParts.length === 0 && !carCategory && hasFlightChange) {
      // Se era apenas alteração do número de voo e a Europcar rejeitou no XRS (reserva com voucher/tarifa fechada),
      // salva no banco local para manter o voo no voucher, e-mail e painel
      try {
        const localRes = await prisma.localReservation.findFirst({
          where: { resNumber }
        });
        if (localRes) {
          const cd: any = typeof localRes.customerData === 'string'
            ? JSON.parse(localRes.customerData as string)
            : localRes.customerData;
          if (cleanFlight) cd.flightNumber = cleanFlight;
          else delete cd.flightNumber;
          const updatedRes = await prisma.localReservation.update({
            where: { id: localRes.id },
            data: { customerData: JSON.stringify(cd), updatedAt: new Date() }
          });
          recordReservationEvent({
            reservation: updatedRes,
            eventType: 'ALTERADA',
            source: 'MODIFY_API',
            previousStatus: localRes.status,
            newStatus: updatedRes.status,
            previousOpStatus: localRes.operationalStatus,
            newOpStatus: updatedRes.operationalStatus,
            reason: 'Alteração de número de voo (salvo localmente)',
            metadata: { flightNumber: cleanFlight || null, savedLocally: true },
          }).catch(() => {});
          return NextResponse.json({
            success: true,
            warning: 'O XRS da Europcar bloqueia alteração remota nesta reserva (reserva fechada/voucher), mas o número do voo foi salvo com sucesso no sistema local.',
            savedLocally: true
          });
        }
      } catch (saveErr: any) {
        console.error('[modifyReservation] Erro ao salvar voo localmente:', saveErr.message);
      }
    }

    return NextResponse.json({
      success: !hasError,
      returnCode,
      error: hasError ? errorMsg : undefined,
      ...(hasEquipmentChange && !hasError ? { updatedEquipment: Array.from(mergedEquipmentMeta.values()) } : {}),
      raw: xrsResponse
    });

  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Erro ao modificar reserva no XRS' },
      { status: 500 }
    );
  }
}
