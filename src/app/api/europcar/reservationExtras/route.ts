import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';
import prisma from '@/lib/prisma';
import { checkAdmin } from '@/lib/checkAdmin';
import { checkReservationAccess } from '@/lib/europcar/ownership';
import { callXRS, readBooking } from '@/lib/europcar/xrsClient';
import { escapeXml } from '@/lib/europcar/xmlEscape';
import { isValidXRSDate, isValidXRSTime } from '@/lib/europcar/validate';
import { extractSnapshotFromXrsReservation } from '@/lib/email/xrsReservationSnapshot';
import { getEquipmentMeta, QUICK_ADD_EQUIPMENT_CODES } from '@/lib/europcar/equipmentCatalog';
import { isSnowChainsCharge } from '@/lib/europcar/paymentSplit';
import { calculateRentalDays } from '@/lib/europcar/rentalDuration';

export const dynamic = 'force-dynamic';

const asArray = <T,>(v: T | T[] | undefined | null): T[] =>
  v === undefined || v === null ? [] : Array.isArray(v) ? v : [v];

const num = (v: any): number => {
  const n = parseFloat(String(v ?? '0').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;

function parsePickupUtc(pickupDate?: string, pickupTime?: string): Date | null {
  const cleanD = String(pickupDate || '').replace(/\D/g, '');
  if (cleanD.length !== 8) return null;
  const cleanT = String(pickupTime || '1000').replace(/\D/g, '').padEnd(4, '0');
  const iso = `${cleanD.slice(0, 4)}-${cleanD.slice(4, 6)}-${cleanD.slice(6, 8)}T${cleanT.slice(0, 2)}:${cleanT.slice(2, 4)}:00Z`;
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : d;
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const resNumber = String(body.resNumber || '').trim();
    const guestEmail = String(body.email || '').trim().toLowerCase();

    if (!resNumber) {
      return NextResponse.json({ error: 'resNumber é obrigatório.' }, { status: 400 });
    }

    const isAdmin = await checkAdmin();
    if (!isAdmin) {
      const session = await getServerSession(authOptions);
      const access = await checkReservationAccess(resNumber, {
        sessionEmail: session?.user?.email,
        guestEmail: guestEmail || undefined,
      });
      if (!access.ok) {
        return NextResponse.json({ error: access.error }, { status: access.status });
      }
    }

    const [localRes, xrsRes, extrasCfgBlock] = await Promise.all([
      prisma.localReservation.findFirst({ where: { resNumber } }),
      readBooking(resNumber),
      prisma.contentBlock.findUnique({ where: { key: 'extras_search_config' } }).catch(() => null),
    ]);

    let cd: any = {};
    if (localRes?.customerData) {
      try {
        cd = typeof localRes.customerData === 'string'
          ? JSON.parse(localRes.customerData)
          : localRes.customerData;
      } catch { cd = {}; }
    }
    const booking = cd?.booking || {};

    let disabledEquipment = new Set<string>();
    if (extrasCfgBlock?.value_ptBR) {
      try {
        const parsedCfg = JSON.parse(extrasCfgBlock.value_ptBR);
        if (Array.isArray(parsedCfg?.disabledEquipment)) {
          disabledEquipment = new Set(parsedCfg.disabledEquipment.map((c: any) => String(c).toUpperCase()));
        }
      } catch {}
    }

    const pickupStation = (xrsRes.pickupStation || booking.pickupStation || '').toUpperCase().trim();
    const returnStation = (xrsRes.returnStation || booking.returnStation || pickupStation).toUpperCase().trim();
    const pickupDate = (xrsRes.pickupDate || booking.pickupDate || '').replace(/\D/g, '');
    const returnDate = (xrsRes.returnDate || booking.returnDate || '').replace(/\D/g, '');
    const pickupTime = (xrsRes.pickupTime || booking.pickupTime || '1000').replace(/\D/g, '').padStart(4, '0').slice(0, 4);
    const returnTime = (xrsRes.returnTime || booking.returnTime || '1000').replace(/\D/g, '').padStart(4, '0').slice(0, 4);
    const carCategory = (xrsRes.carCategory || booking.car?.carCategoryCode || booking.car?.acrissCode || '').toUpperCase().trim();

    const statusCode = (xrsRes.xrsStatusCode || '').toUpperCase();
    const localStatus = String(localRes?.status || '').toUpperCase();
    const pickupDt = parsePickupUtc(pickupDate, pickupTime);
    const isPastPickup = pickupDt ? Date.now() > pickupDt.getTime() : false;

    let isModifiable = true;
    let reason: string | undefined;
    if (
      ['CC', 'CP', 'CS', 'CO', 'NS', 'TD'].includes(statusCode) ||
      ['CANCELLED', 'CANCELLED_GREENWAY', 'ON_REQUEST_REJECTED', 'CHECKED_OUT', 'NO_SHOW'].includes(localStatus)
    ) {
      isModifiable = false;
      reason = 'Esta reserva já foi retirada, finalizada ou cancelada e não aceita alterações.';
    } else if (!isAdmin && isPastPickup) {
      isModifiable = false;
      reason = 'O horário de retirada desta reserva já passou. Solicite extras diretamente no balcão da estação.';
    }

    const snap = xrsRes.found && xrsRes.raw ? extractSnapshotFromXrsReservation(xrsRes.raw) : null;
    const rawDuration = xrsRes.raw?.$?.duration || xrsRes.raw?.duration || booking.duration;
    let durationDays = Number(rawDuration) || 0;
    if (!durationDays && pickupDate.length === 8 && returnDate.length === 8) {
      try {
        durationDays = calculateRentalDays({
          pickupDate,
          pickupTime,
          returnDate,
          returnTime,
          station: pickupStation,
          country: booking.stationCountry,
        });
      } catch { durationDays = 1; }
    }
    if (!durationDays || durationDays < 1) durationDays = 1;

    const bookingExchangeRate =
      snap?.quote?.exchangeRate ||
      num(booking.car?.exchangeRate) ||
      (num(booking.car?.totalRateEstimateInBookingCurrency) > 0 && num(booking.car?.totalRateEstimate) > 0
        ? num(booking.car?.totalRateEstimateInBookingCurrency) / num(booking.car?.totalRateEstimate)
        : 0);

    const bookingCurrency = (
      snap?.quote?.currency ||
      xrsRes.quote?.currency ||
      booking.car?.currency ||
      (pickupStation.startsWith('BR') ? 'BRL' : 'EUR')
    ).toUpperCase();

    // Equipamentos já contratados na reserva (XRS é fonte da verdade; fallback local)
    const rawCurrentEq = snap
      ? snap.equipment
      : (Array.isArray(booking.xrsEquipment) ? booking.xrsEquipment : []);

    const currentQtyMap = new Map<string, number>();
    const currentEquipment = rawCurrentEq
      .filter((e: any) => !isSnowChainsCharge({ code: e.code, descr: e.rawDescr || e.name }))
      .map((e: any) => {
        const code = String(e.code || '').trim().toUpperCase();
        const qty = Math.max(1, parseInt(String(e.qty || '1'), 10) || 1);
        currentQtyMap.set(code, qty);
        const meta = getEquipmentMeta(code, e.name || e.rawDescr);
        return {
          code,
          qty,
          name: meta.name,
          icon: meta.icon,
          priceLocal: num(e.priceLocal),
          totalLocal: num(e.totalLocal),
          priceBRL: num(e.priceBRL),
          totalBRL: num(e.totalBRL),
        };
      });

    // Consulta catálogo de extras pagáveis no balcão (prepaidMode="NP") no XRS
    const availableMap = new Map<string, {
      code: string;
      name: string;
      icon: string;
      description: string;
      maxQty: number;
      currentQty: number;
      priceLocal: number;
      totalLocal: number;
      priceBRL: number;
      totalBRL: number;
      per: string;
      currency: string;
      onRequest: boolean;
    }>();

    const xrsConfig = {
      callerCode: process.env.XRS_CALLER_CODE || 'DEMO',
      password: process.env.XRS_PASSWORD || 'DEMO',
      action: 'getQuote',
      sourceFile: 'reservationExtras/route.ts',
    };

    if (
      pickupStation &&
      carCategory &&
      isValidXRSDate(pickupDate) &&
      isValidXRSDate(returnDate) &&
      isValidXRSTime(pickupTime) &&
      isValidXRSTime(returnTime)
    ) {
      try {
        const quoteXml = `<?xml version="1.0" encoding="UTF-8"?>
<message>
  <serviceRequest serviceCode="getQuote">
    <serviceContext language="pt_PT"/>
    <caller/>
    <serviceParameters>
      <reservation chargesDetail="TRE" rateDetails="Y" prepaidMode="NP" carCategory="${escapeXml(carCategory)}">
        <checkout stationID="${escapeXml(pickupStation)}" date="${escapeXml(pickupDate)}" time="${escapeXml(pickupTime)}"/>
        <checkin stationID="${escapeXml(returnStation || pickupStation)}" date="${escapeXml(returnDate)}" time="${escapeXml(returnTime)}"/>
      </reservation>
      <driver countryOfResidence="BR"/>
    </serviceParameters>
  </serviceRequest>
</message>`;
        const qRes = await callXRS(quoteXml, xrsConfig);
        const qReservation =
          qRes?.message?.serviceResponse?.reservation ||
          qRes?.serviceResponse?.reservation;
        const qCurrency = (
          qReservation?.quote?.$?.currency ||
          qReservation?.quote?.currency ||
          bookingCurrency
        ).toUpperCase();
        const qExch =
          num(qReservation?.quote?.$?.exchangeRate || qReservation?.quote?.exchangeRate) ||
          bookingExchangeRate;

        const eqNodes = asArray(
          qReservation?.equipmentList?.equipment ??
          qReservation?.quote?.equipmentList?.equipment
        );

        for (const node of eqNodes) {
          const a = node?.$ || node || {};
          const code = String(a.code || a.equipmentCode || '').trim().toUpperCase();
          if (!code) continue;
          const st = String(a.statusCode || a.status || 'F').trim().toUpperCase();
          const eqType = String(a.type || 'O').trim().toUpperCase();
          if (st === 'U') continue;
          if (eqType && eqType !== 'O') continue;
          if (disabledEquipment.has(code)) continue;
          if (isSnowChainsCharge({ code, descr: a.descr || a.description })) continue;

          const meta = getEquipmentMeta(code, a.descr || a.description);
          const per = String(a.per || 'D').toUpperCase();
          const priceLocal = round2(num(a.price || a.pricePerDay));
          const rentalLocal = num(a.rentalPriceAI);
          const maxLocal = num(a.rentalMaxAI || a.rentalMax);
          let totalLocal = rentalLocal > 0
            ? round2(rentalLocal)
            : round2(per === 'R' ? priceLocal : priceLocal * durationDays);
          if (maxLocal > 0 && totalLocal > maxLocal) totalLocal = round2(maxLocal);

          const priceBRL = round2(
            num(a.priceInBookingCurrency) || (qExch > 0 ? priceLocal * qExch : (qCurrency === 'BRL' ? priceLocal : 0))
          );
          const rentalBRL = num(a.rentalPriceInBookingCurrencyAI);
          const maxBRL = num(a.rentalMaxInBookingCurrencyAI);
          let totalBRL = rentalBRL > 0
            ? round2(rentalBRL)
            : round2(qExch > 0 ? totalLocal * qExch : (qCurrency === 'BRL' ? totalLocal : 0));
          if (maxBRL > 0 && totalBRL > maxBRL) totalBRL = round2(maxBRL);

          const maxQty = Math.max(meta.maxQty, parseInt(String(a.maxQty || a.maxQuantity || '1'), 10) || 1);
          availableMap.set(code, {
            code,
            name: meta.name,
            icon: meta.icon,
            description: meta.description,
            maxQty,
            currentQty: currentQtyMap.get(code) || 0,
            priceLocal,
            totalLocal,
            priceBRL,
            totalBRL,
            per,
            currency: qCurrency,
            onRequest: st === 'R',
          });
        }
      } catch (qErr: any) {
        console.warn('[reservationExtras] Falha no getQuote de extras:', qErr?.message);
      }
    }

    // Fallback para getEquipmentList se getQuote não retornou opcionais
    if (availableMap.size === 0 && pickupStation && isValidXRSDate(pickupDate)) {
      try {
        const checkinNode = isValidXRSDate(returnDate)
          ? `\n        <checkin stationID="${escapeXml(returnStation || pickupStation)}" date="${escapeXml(returnDate)}"/>`
          : '';
        const listXml = `<?xml version="1.0" encoding="UTF-8"?>
<message>
  <serviceRequest serviceCode="getEquipmentList">
    <serviceContext language="pt_PT"/>
    <serviceParameters>
      <reservation prepaidMode="NP">
        <checkout stationID="${escapeXml(pickupStation)}" date="${escapeXml(pickupDate)}"/>${checkinNode}
      </reservation>
    </serviceParameters>
  </serviceRequest>
</message>`;
        const listRes = await callXRS(listXml, { ...xrsConfig, action: 'getEquipmentList' });
        const rawList = asArray(
          listRes?.message?.serviceResponse?.equipmentList?.equipment ??
          listRes?.serviceResponse?.equipmentList?.equipment
        );
        for (const node of rawList) {
          const a = node?.$ || node || {};
          const code = String(a.equipmentCode || a.code || '').trim().toUpperCase();
          if (!code) continue;
          const st = String(a.statusCode || a.status || 'F').trim().toUpperCase();
          const eqType = String(a.type || 'O').trim().toUpperCase();
          if (st === 'U' || (eqType && eqType !== 'O')) continue;
          if (disabledEquipment.has(code)) continue;
          if (isSnowChainsCharge({ code, descr: a.equipmentName || a.description })) continue;

          const meta = getEquipmentMeta(code, a.equipmentName || a.description);
          const priceLocal = round2(num(a.priceNP || a.price || a.pricePerDay));
          const totalLocal = round2(priceLocal * durationDays);
          const cur = (a.currency || bookingCurrency).toUpperCase();
          const priceBRL = bookingExchangeRate > 0 ? round2(priceLocal * bookingExchangeRate) : (cur === 'BRL' ? priceLocal : 0);
          const totalBRL = bookingExchangeRate > 0 ? round2(totalLocal * bookingExchangeRate) : (cur === 'BRL' ? totalLocal : 0);

          availableMap.set(code, {
            code,
            name: meta.name,
            icon: meta.icon,
            description: meta.description,
            maxQty: meta.maxQty,
            currentQty: currentQtyMap.get(code) || 0,
            priceLocal,
            totalLocal,
            priceBRL,
            totalBRL,
            per: 'D',
            currency: cur,
            onRequest: st === 'R',
          });
        }
      } catch (listErr: any) {
        console.warn('[reservationExtras] Falha no getEquipmentList fallback:', listErr?.message);
      }
    }

    // Garante que equipamentos já contratados na reserva também apareçam na lista
    for (const cur of currentEquipment) {
      if (!availableMap.has(cur.code)) {
        const meta = getEquipmentMeta(cur.code, cur.name);
        availableMap.set(cur.code, {
          code: cur.code,
          name: cur.name || meta.name,
          icon: cur.icon || meta.icon,
          description: meta.description,
          maxQty: Math.max(meta.maxQty, cur.qty),
          currentQty: cur.qty,
          priceLocal: cur.priceLocal,
          totalLocal: cur.totalLocal,
          priceBRL: cur.priceBRL,
          totalBRL: cur.totalBRL,
          per: 'D',
          currency: bookingCurrency,
          onRequest: false,
        });
      }
    }

    // Ordena: itens já contratados e itens populares (bebê, GPS, condutor) primeiro
    const priorityOrder = new Map<string, number>(
      QUICK_ADD_EQUIPMENT_CODES.map((c, idx) => [c, idx])
    );
    const availableEquipment = Array.from(availableMap.values()).sort((a, b) => {
      if ((a.currentQty > 0) !== (b.currentQty > 0)) return a.currentQty > 0 ? -1 : 1;
      const pa = priorityOrder.has(a.code) ? priorityOrder.get(a.code)! : 99;
      const pb = priorityOrder.has(b.code) ? priorityOrder.get(b.code)! : 99;
      if (pa !== pb) return pa - pb;
      return a.name.localeCompare(b.name, 'pt-BR');
    });

    return NextResponse.json({
      resNumber,
      isModifiable,
      reason,
      statusCode,
      currency: bookingCurrency,
      exchangeRate: bookingExchangeRate,
      durationDays,
      pickupStation,
      pickupDate,
      returnDate,
      carCategory,
      currentEquipment,
      availableEquipment,
    });
  } catch (err: any) {
    console.error('[reservationExtras] Erro:', err?.message);
    return NextResponse.json({ error: err?.message || 'Erro ao consultar extras da reserva.' }, { status: 500 });
  }
}
