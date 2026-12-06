import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { computeReservationMetrics } from '@/lib/europcar/reservationMetrics';
import { getTrackingConfig, OFFICIAL_META_PIXEL_ID } from '@/lib/tracking/config';
import { canDispatchForDestination, parseConsentFromCookieHeader } from '@/lib/tracking/consent';
import {
  makeOutboxDedupeKey,
  makePurchaseEventId,
  makeReservationEventId,
  verifyConversionToken,
} from '@/lib/tracking/eventId';
import { evaluatePurchaseEligibility } from '@/lib/tracking/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const resNumber = String(searchParams.get('res') || '').trim();
    const token = String(searchParams.get('tk') || '').trim();

    if (!resNumber || !token) {
      return NextResponse.json(
        { verified: false, reason: 'MISSING_VERIFICATION_TOKEN' },
        { status: 403 }
      );
    }

    const tokenCheck = verifyConversionToken(token, resNumber);
    if (!tokenCheck.valid) {
      return NextResponse.json(
        { verified: false, reason: tokenCheck.reason || 'INVALID_TOKEN' },
        { status: 403 }
      );
    }

    const reserva = await prisma.localReservation.findUnique({
      where: { resNumber },
    });

    if (!reserva) {
      return NextResponse.json(
        { verified: false, reason: 'RESERVATION_NOT_FOUND' },
        { status: 404 }
      );
    }

    let parsedData: any = {};
    try {
      parsedData =
        typeof reserva.customerData === 'string'
          ? JSON.parse(reserva.customerData)
          : reserva.customerData || {};
    } catch {
      parsedData = {};
    }

    const metrics = computeReservationMetrics(reserva, parsedData);
    const config = getTrackingConfig();
    const isSandbox = parsedData?.isSandbox === true || config.forceSandbox;

    const eligibility = evaluatePurchaseEligibility({
      paymentMethod: metrics.paymentMethod,
      cieloPaymentStatus:
        typeof parsedData?.cieloPaymentStatus === 'number'
          ? parsedData.cieloPaymentStatus
          : undefined,
      reservationStatus: reserva.status,
      operationalStatus: reserva.operationalStatus,
      amountInCents: reserva.amountInCents,
      paymentSplit: parsedData?.paymentSplit || parsedData?.booking?.paymentSplit || null,
      isSandbox,
      countCounterAsPurchase: config.countCounterAsPurchase,
    });

    const transactionId = reserva.merchantOrderId || resNumber;
    const eventName = eligibility.eligibleForPurchase
      ? 'Purchase'
      : eligibility.eligibleForReservationConfirmed
      ? 'ReservationConfirmed'
      : 'None';
    const eventId =
      eventName === 'Purchase'
        ? makePurchaseEventId(transactionId)
        : makeReservationEventId(resNumber);

    const consent = parseConsentFromCookieHeader(request.headers.get('cookie'));
    const consentCheck = canDispatchForDestination(consent, 'BROWSER_VERIFIED');

    let alreadySentBrowser = false;
    if (eventName !== 'None') {
      const dedupeKey = makeOutboxDedupeKey('BROWSER_VERIFIED', eventName, eventId);
      const existing = await prisma.trackingEventOutbox.findUnique({
        where: { dedupeKey },
        select: { status: true },
      });
      alreadySentBrowser = Boolean(existing && existing.status === 'SENT');
    }

    const booking = parsedData?.booking || {};
    const car = booking?.car || {};
    const carCode = String(car.carCategoryCode || car.category || booking.carCategory || 'CAR');
    const carName = String(
      car.carCategorySample || booking.selectedCarName || car.carCategoryName || 'Reserva Europcar'
    );
    const stationCountry = String(booking.stationCountry || '').toUpperCase() || undefined;

    return NextResponse.json({
      verified: true,
      resNumber,
      transactionId,
      paymentMethod: metrics.paymentMethod,
      isSandbox,
      eligibleForPurchase: eligibility.eligibleForPurchase,
      eligibleForReservationConfirmed: eligibility.eligibleForReservationConfirmed,
      reason: eligibility.reason,
      eventName,
      eventId,
      dataLayerEvent:
        eventName === 'Purchase'
          ? 'mer_c_purchase_confirmed'
          : eventName === 'ReservationConfirmed'
          ? 'mer_c_reservation_confirmed'
          : null,
      value: eligibility.eligibleForPurchase
        ? eligibility.attributedRevenueBRL
        : eligibility.grossReservationBRL,
      grossReservationBRL: eligibility.grossReservationBRL,
      onlinePaidBRL: eligibility.onlinePaidBRL,
      counterDueBRL: eligibility.counterDueBRL,
      currency: eligibility.currency,
      consentAllowed: consentCheck.allowed,
      marketingAllowed: consent.decided && consent.marketing,
      analyticsAllowed: consent.decided && consent.analytics,
      alreadySentBrowser,
      metaPixelId: OFFICIAL_META_PIXEL_ID,
      items: [
        {
          item_id: carCode,
          item_name: carName,
          item_category: stationCountry === 'BR' ? 'Nacional' : 'Internacional',
          price: eligibility.eligibleForPurchase
            ? eligibility.attributedRevenueBRL
            : eligibility.grossReservationBRL,
          quantity: 1,
        },
      ],
    });
  } catch (err: any) {
    console.error('[verify-conversion GET Error]', err?.message);
    return NextResponse.json(
      { verified: false, reason: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const resNumber = String(body.res || '').trim();
    const token = String(body.tk || '').trim();
    const eventId = String(body.eventId || '').trim();
    const eventName = String(body.eventName || '').trim();

    if (!resNumber || !token || !eventId || !eventName) {
      return NextResponse.json({ ok: false, reason: 'MISSING_FIELDS' }, { status: 400 });
    }

    const tokenCheck = verifyConversionToken(token, resNumber);
    if (!tokenCheck.valid) {
      return NextResponse.json({ ok: false, reason: tokenCheck.reason }, { status: 403 });
    }

    const dedupeKey = makeOutboxDedupeKey('BROWSER_VERIFIED', eventName, eventId);
    const existing = await prisma.trackingEventOutbox.findUnique({ where: { dedupeKey } });
    if (existing) {
      return NextResponse.json({ ok: true, deduplicated: true });
    }

    try {
      await prisma.trackingEventOutbox.create({
        data: {
          eventId,
          eventName,
          destination: 'BROWSER_VERIFIED',
          status: 'SENT',
          dedupeKey,
          transactionId: tokenCheck.merchantOrderId || resNumber,
          resNumber,
          isSandbox: false,
          attempts: 1,
          sentAt: new Date(),
        },
      });
    } catch (e: any) {
      if (e?.code === 'P2002') {
        return NextResponse.json({ ok: true, deduplicated: true });
      }
      throw e;
    }

    return NextResponse.json({ ok: true, deduplicated: false });
  } catch (err: any) {
    console.error('[verify-conversion POST Error]', err?.message);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
