import prisma from '@/lib/prisma';
import { getTrackingConfig, type TrackingRuntimeConfig } from './config';
import { canDispatchForDestination, getDefaultRestrictiveConsent, parseConsentState } from './consent';
import {
  makeCancellationEventId,
  makeOutboxDedupeKey,
  makePurchaseEventId,
  makeRefundEventId,
  makeReservationEventId,
} from './eventId';
import { sendGa4MeasurementEvent } from './google';
import { sendMetaCapiEvent } from './metaCapi';
import type {
  AttributionPayload,
  ConsentState,
  OutboxDestination,
  OutboxStatus,
  TrackingEventInput,
} from './types';
import { evaluatePurchaseEligibility, sanitizePayloadForStorage } from './validation';

const BACKOFF_SECONDS = [60, 300, 900, 3600, 14400] as const;

export interface OutboxRecord {
  id: string;
  eventId: string;
  eventName: string;
  destination: string;
  status: string;
  skipReason?: string | null;
  dedupeKey: string;
  transactionId?: string | null;
  journeyId?: string | null;
  resNumber?: string | null;
  isSandbox: boolean;
  valueBRL?: number | null;
  currency?: string | null;
  payloadJson?: any;
  attempts: number;
  maxAttempts: number;
  nextRetryAt?: Date | null;
  lastError?: string | null;
  responseStatus?: number | null;
  sentAt?: Date | null;
}

export interface OutboxStoreAdapter {
  findByDedupeKey(dedupeKey: string): Promise<OutboxRecord | null>;
  create(data: Omit<OutboxRecord, 'id'>): Promise<OutboxRecord>;
  update(id: string, data: Partial<OutboxRecord>): Promise<OutboxRecord>;
  findDueRetries(limit: number): Promise<OutboxRecord[]>;
}

const prismaOutboxStore: OutboxStoreAdapter = {
  async findByDedupeKey(dedupeKey) {
    return (await prisma.trackingEventOutbox.findUnique({ where: { dedupeKey } })) as OutboxRecord | null;
  },
  async create(data) {
    return (await prisma.trackingEventOutbox.create({
      data: {
        eventId: data.eventId,
        eventName: data.eventName,
        destination: data.destination,
        status: data.status,
        skipReason: data.skipReason ?? null,
        dedupeKey: data.dedupeKey,
        transactionId: data.transactionId ?? null,
        journeyId: data.journeyId ?? null,
        resNumber: data.resNumber ?? null,
        isSandbox: data.isSandbox,
        valueBRL: data.valueBRL ?? null,
        currency: data.currency ?? 'BRL',
        payloadJson: data.payloadJson ?? undefined,
        attempts: data.attempts,
        maxAttempts: data.maxAttempts,
        nextRetryAt: data.nextRetryAt ?? null,
        lastError: data.lastError ?? null,
        responseStatus: data.responseStatus ?? null,
        sentAt: data.sentAt ?? null,
      },
    })) as OutboxRecord;
  },
  async update(id, data) {
    return (await prisma.trackingEventOutbox.update({
      where: { id },
      data: data as any,
    })) as OutboxRecord;
  },
  async findDueRetries(limit) {
    return (await prisma.trackingEventOutbox.findMany({
      where: {
        status: { in: ['PENDING', 'FAILED'] },
        nextRetryAt: { lte: new Date() },
      },
      orderBy: { createdAt: 'asc' },
      take: limit,
    })) as OutboxRecord[];
  },
};

export interface DispatchOutcomeItem {
  destination: OutboxDestination;
  status: OutboxStatus | 'DUPLICATE';
  reason?: string;
  eventId: string;
}

export interface DispatchDependencies {
  store?: OutboxStoreAdapter;
  config?: TrackingRuntimeConfig;
  fetchImpl?: typeof fetch;
}

function getSkipReason(
  input: TrackingEventInput,
  destination: OutboxDestination,
  config: TrackingRuntimeConfig
): string | null {
  if (input.isSandbox || config.forceSandbox) {
    return 'SANDBOX_EXCLUDED';
  }
  const consentCheck = canDispatchForDestination(input.consent, destination);
  if (!consentCheck.allowed) {
    return consentCheck.reason || 'CONSENT_DENIED';
  }
  if (!config.trackingEnabled) {
    return 'TRACKING_DISABLED';
  }
  if (destination === 'META_CAPI' && !config.metaCapiEnabled) {
    return 'META_CAPI_DISABLED';
  }
  if (destination === 'GA4_MP' && !config.googleTrackingEnabled) {
    return 'GOOGLE_TRACKING_DISABLED';
  }
  return null;
}

export async function dispatchTrackingEvent(
  input: TrackingEventInput,
  deps?: DispatchDependencies
): Promise<DispatchOutcomeItem[]> {
  const store = deps?.store || prismaOutboxStore;
  const config = deps?.config || getTrackingConfig();
  const destinations: OutboxDestination[] = input.destinations || ['META_CAPI', 'GA4_MP'];
  const results: DispatchOutcomeItem[] = [];

  for (const destination of destinations) {
    if (destination === 'BROWSER_VERIFIED') continue;

    const dedupeKey = makeOutboxDedupeKey(destination, input.eventName, input.eventId);

    try {
      const existing = await store.findByDedupeKey(dedupeKey);
      if (existing) {
        results.push({
          destination,
          status: 'DUPLICATE',
          reason: `ALREADY_RECORDED:${existing.status}`,
          eventId: input.eventId,
        });
        continue;
      }

      const skipReason = getSkipReason(input, destination, config);
      const sanitizedStoredPayload = sanitizePayloadForStorage({
        eventId: input.eventId,
        eventName: input.eventName,
        destination,
        eventSourceUrl: input.eventSourceUrl,
        commerce: input.commerce,
        attribution: input.attribution,
        consent: input.consent,
        dryRun: config.dryRun,
      });

      if (skipReason) {
        await store.create({
          eventId: input.eventId,
          eventName: input.eventName,
          destination,
          status: 'SKIPPED',
          skipReason,
          dedupeKey,
          transactionId: input.transactionId ?? input.commerce?.transactionId ?? null,
          journeyId: input.journeyId ?? null,
          resNumber: input.resNumber ?? input.commerce?.resNumber ?? null,
          isSandbox: input.isSandbox || config.forceSandbox,
          valueBRL: typeof input.commerce?.value === 'number' ? input.commerce.value : null,
          currency: input.commerce?.currency || 'BRL',
          payloadJson: sanitizedStoredPayload,
          attempts: 0,
          maxAttempts: 5,
        });
        results.push({ destination, status: 'SKIPPED', reason: skipReason, eventId: input.eventId });
        continue;
      }

      let record: OutboxRecord;
      try {
        record = await store.create({
          eventId: input.eventId,
          eventName: input.eventName,
          destination,
          status: 'PROCESSING',
          dedupeKey,
          transactionId: input.transactionId ?? input.commerce?.transactionId ?? null,
          journeyId: input.journeyId ?? null,
          resNumber: input.resNumber ?? input.commerce?.resNumber ?? null,
          isSandbox: false,
          valueBRL: typeof input.commerce?.value === 'number' ? input.commerce.value : null,
          currency: input.commerce?.currency || 'BRL',
          payloadJson: sanitizedStoredPayload,
          attempts: 1,
          maxAttempts: 5,
        });
      } catch (createErr: any) {
        if (createErr?.code === 'P2002') {
          results.push({
            destination,
            status: 'DUPLICATE',
            reason: 'UNIQUE_CONSTRAINT_P2002',
            eventId: input.eventId,
          });
          continue;
        }
        throw createErr;
      }

      const sendResult =
        destination === 'META_CAPI'
          ? await sendMetaCapiEvent(input, { config, fetchImpl: deps?.fetchImpl })
          : await sendGa4MeasurementEvent(input, { config, fetchImpl: deps?.fetchImpl });

      if (sendResult.ok) {
        await store.update(record.id, {
          status: 'SENT',
          responseStatus: sendResult.httpStatus ?? 200,
          sentAt: new Date(),
          skipReason: sendResult.dryRun ? 'DRY_RUN_LOGGED' : null,
          lastError: null,
        });
        results.push({
          destination,
          status: 'SENT',
          reason: sendResult.dryRun ? 'DRY_RUN' : undefined,
          eventId: input.eventId,
        });
      } else {
        const httpStatus = sendResult.httpStatus ?? 0;
        const isPermanentClientError = httpStatus >= 400 && httpStatus < 500 && httpStatus !== 429;
        const nextRetryAt = isPermanentClientError
          ? null
          : new Date(Date.now() + BACKOFF_SECONDS[0] * 1000);

        await store.update(record.id, {
          status: 'FAILED',
          responseStatus: httpStatus || null,
          lastError: String(sendResult.error || 'Unknown dispatch error').slice(0, 500),
          nextRetryAt,
        });
        results.push({
          destination,
          status: 'FAILED',
          reason: sendResult.error,
          eventId: input.eventId,
        });
      }
    } catch (err: any) {
      // Regra inegociável: falha de tracking nunca pode derrubar reserva ou checkout
      console.error(`[tracking] Falha isolada ao processar ${input.eventName} -> ${destination}:`, err?.message);
      results.push({
        destination,
        status: 'FAILED',
        reason: String(err?.message || 'INTERNAL_DISPATCH_ERROR'),
        eventId: input.eventId,
      });
    }
  }

  return results;
}

export async function processPendingOutbox(
  limit: number = 50,
  deps?: DispatchDependencies
): Promise<{ processed: number; sent: number; failed: number }> {
  const store = deps?.store || prismaOutboxStore;
  const config = deps?.config || getTrackingConfig();
  let processed = 0;
  let sent = 0;
  let failed = 0;

  try {
    const due = await store.findDueRetries(limit);
    for (const item of due) {
      if (item.attempts >= item.maxAttempts) {
        await store.update(item.id, { status: 'FAILED', nextRetryAt: null });
        continue;
      }
      processed++;
      const stored = (item.payloadJson || {}) as any;
      const input: TrackingEventInput = {
        eventName: item.eventName as any,
        eventId: item.eventId,
        eventSourceUrl: stored.eventSourceUrl,
        journeyId: item.journeyId || undefined,
        transactionId: item.transactionId || undefined,
        resNumber: item.resNumber || undefined,
        isSandbox: item.isSandbox,
        consent: parseConsentState(stored.consent),
        attribution: stored.attribution,
        commerce: stored.commerce,
      };

      const sendResult =
        item.destination === 'META_CAPI'
          ? await sendMetaCapiEvent(input, { config, fetchImpl: deps?.fetchImpl })
          : await sendGa4MeasurementEvent(input, { config, fetchImpl: deps?.fetchImpl });

      const nextAttempts = item.attempts + 1;
      if (sendResult.ok) {
        sent++;
        await store.update(item.id, {
          status: 'SENT',
          attempts: nextAttempts,
          responseStatus: sendResult.httpStatus ?? 200,
          sentAt: new Date(),
          nextRetryAt: null,
          lastError: null,
        });
      } else {
        failed++;
        const idx = Math.min(nextAttempts - 1, BACKOFF_SECONDS.length - 1);
        const canRetryMore = nextAttempts < item.maxAttempts;
        await store.update(item.id, {
          status: 'FAILED',
          attempts: nextAttempts,
          responseStatus: sendResult.httpStatus || null,
          lastError: String(sendResult.error || 'Retry failed').slice(0, 500),
          nextRetryAt: canRetryMore ? new Date(Date.now() + BACKOFF_SECONDS[idx] * 1000) : null,
        });
      }
    }
  } catch (err: any) {
    console.error('[tracking] Erro ao processar fila de outbox:', err?.message);
  }

  return { processed, sent, failed };
}

export async function upsertTrackingAttribution(params: {
  sessionId?: string | null;
  journeyId?: string | null;
  merchantOrderId?: string | null;
  resNumber?: string | null;
  attribution?: AttributionPayload | null;
  consent?: ConsentState | null;
}): Promise<void> {
  if (!params.sessionId) return;
  try {
    const existing = await prisma.trackingAttribution.findUnique({
      where: { sessionId: params.sessionId },
    });

    const attr = params.attribution || {};
    if (!existing) {
      await prisma.trackingAttribution.create({
        data: {
          sessionId: params.sessionId,
          journeyId: params.journeyId || null,
          merchantOrderId: params.merchantOrderId || null,
          resNumber: params.resNumber || null,
          firstTouch: (attr.firstTouch || attr.lastTouch || null) as any,
          lastTouch: (attr.lastTouch || attr.firstTouch || null) as any,
          fbp: attr.fbp || null,
          fbc: attr.fbc || null,
          gaClientId: attr.gaClientId || null,
          consentSnapshot: (params.consent || null) as any,
          deviceType: attr.deviceType || null,
        },
      });
      return;
    }

    await prisma.trackingAttribution.update({
      where: { id: existing.id },
      data: {
        journeyId: params.journeyId || existing.journeyId,
        merchantOrderId: params.merchantOrderId || existing.merchantOrderId,
        resNumber: params.resNumber || existing.resNumber,
        firstTouch: (existing.firstTouch || attr.firstTouch || attr.lastTouch || null) as any,
        lastTouch: (attr.lastTouch || existing.lastTouch || null) as any,
        fbp: attr.fbp || existing.fbp,
        fbc: attr.fbc || existing.fbc,
        gaClientId: attr.gaClientId || existing.gaClientId,
        consentSnapshot: (params.consent || existing.consentSnapshot || null) as any,
        deviceType: attr.deviceType || existing.deviceType,
      },
    });
  } catch (err: any) {
    console.error('[tracking] Falha isolada ao salvar TrackingAttribution:', err?.message);
  }
}

export async function dispatchReservationOutcome(
  params: {
    resNumber: string;
    merchantOrderId: string;
    journeyId?: string | null;
    sessionId?: string | null;
    paymentMethod: string;
    cieloPaymentStatus?: number | null;
    reservationStatus?: string | null;
    operationalStatus?: string | null;
    amountInCents?: number | null;
    isSandbox: boolean;
    bookingData?: any;
    customerData?: any;
    paymentSplit?: any;
    consent?: ConsentState;
    attribution?: AttributionPayload;
    clientIpAddress?: string;
    clientUserAgent?: string;
  },
  deps?: DispatchDependencies
): Promise<{
  eligibility: ReturnType<typeof evaluatePurchaseEligibility>;
  dispatched: DispatchOutcomeItem[];
}> {
  const config = deps?.config || getTrackingConfig();
  const eligibility = evaluatePurchaseEligibility({
    paymentMethod: params.paymentMethod,
    cieloPaymentStatus: params.cieloPaymentStatus,
    reservationStatus: params.reservationStatus,
    operationalStatus: params.operationalStatus,
    amountInCents: params.amountInCents,
    paymentSplit: params.paymentSplit,
    isSandbox: params.isSandbox || config.forceSandbox,
    countCounterAsPurchase: config.countCounterAsPurchase,
  });

  const dispatched: DispatchOutcomeItem[] = [];
  const consent = params.consent || getDefaultRestrictiveConsent();
  const booking = params.bookingData || {};
  const car = booking.car || {};
  const stationCountry = String(booking.stationCountry || '').toUpperCase() || undefined;
  const carCode = String(car.carCategoryCode || car.category || booking.carCategory || 'CAR');
  const carName = String(car.carCategorySample || booking.selectedCarName || car.carCategoryName || 'Reserva Europcar');

  const baseInput = {
    eventSourceUrl: 'https://www.europcar.com.br/obrigado',
    journeyId: params.journeyId || undefined,
    sessionId: params.sessionId || undefined,
    transactionId: params.merchantOrderId,
    resNumber: params.resNumber,
    isSandbox: params.isSandbox || config.forceSandbox,
    consent,
    attribution: params.attribution,
    userData: {
      email: params.customerData?.email,
      phone: params.customerData?.telefone,
      firstName: params.customerData?.nome,
      lastName: params.customerData?.sobrenome,
      country: params.customerData?.paisEmissao || booking.driverCountry || 'BR',
      clientIpAddress: params.clientIpAddress,
      clientUserAgent: params.clientUserAgent,
    },
    commerce: {
      transactionId: params.merchantOrderId,
      resNumber: params.resNumber,
      value: eligibility.eligibleForPurchase ? eligibility.attributedRevenueBRL : eligibility.grossReservationBRL,
      currency: eligibility.currency,
      paymentMethod: params.paymentMethod,
      pickupStation: booking.pickupStation,
      returnStation: booking.returnStation || booking.pickupStation,
      stationCountry,
      isInternational: Boolean(stationCountry && stationCountry !== 'BR'),
      grossReservationBRL: eligibility.grossReservationBRL,
      onlinePaidBRL: eligibility.onlinePaidBRL,
      counterDueBRL: eligibility.counterDueBRL,
      contentIds: [carCode],
      contentType: 'product',
      items: [
        {
          item_id: carCode,
          item_name: carName,
          item_category: stationCountry === 'BR' ? 'Nacional' : 'Internacional',
          price: eligibility.eligibleForPurchase ? eligibility.attributedRevenueBRL : eligibility.grossReservationBRL,
          quantity: 1,
        },
      ],
    },
  };

  if (eligibility.eligibleForReservationConfirmed) {
    const resItems = await dispatchTrackingEvent(
      {
        ...baseInput,
        eventName: 'ReservationConfirmed',
        eventId: makeReservationEventId(params.resNumber),
      },
      deps
    );
    dispatched.push(...resItems);
  }

  if (eligibility.eligibleForPurchase) {
    const purItems = await dispatchTrackingEvent(
      {
        ...baseInput,
        eventName: 'Purchase',
        eventId: makePurchaseEventId(params.merchantOrderId),
        commerce: {
          ...baseInput.commerce,
          value: eligibility.attributedRevenueBRL,
        },
      },
      deps
    );
    dispatched.push(...purItems);
  } else if (params.isSandbox && params.paymentMethod !== 'VOUCHER') {
    // Registra tentativa sandbox explicitamente como SKIPPED para observabilidade no painel
    const sbItems = await dispatchTrackingEvent(
      {
        ...baseInput,
        eventName: 'Purchase',
        eventId: makePurchaseEventId(params.merchantOrderId),
        isSandbox: true,
      },
      deps
    );
    dispatched.push(...sbItems);
  }

  return { eligibility, dispatched };
}

export async function dispatchCancellationOrRefund(
  params: {
    type: 'ReservationCancelled' | 'RefundConfirmed';
    resNumber?: string | null;
    transactionId?: string | null;
    paymentId?: string | null;
    valueBRL?: number | null;
    isSandbox: boolean;
    consent?: ConsentState;
    customerEmail?: string;
    customerPhone?: string;
  },
  deps?: DispatchDependencies
): Promise<DispatchOutcomeItem[]> {
  const idKey = params.resNumber || params.transactionId || params.paymentId || String(Date.now());
  const eventId =
    params.type === 'ReservationCancelled'
      ? makeCancellationEventId(idKey)
      : makeRefundEventId(params.paymentId || idKey);

  return dispatchTrackingEvent(
    {
      eventName: params.type,
      eventId,
      transactionId: params.transactionId || params.paymentId || undefined,
      resNumber: params.resNumber || undefined,
      isSandbox: params.isSandbox,
      consent: params.consent || getDefaultRestrictiveConsent(),
      userData: {
        email: params.customerEmail,
        phone: params.customerPhone,
      },
      commerce: {
        transactionId: params.transactionId || params.paymentId || idKey,
        resNumber: params.resNumber || undefined,
        value: typeof params.valueBRL === 'number' ? Number(params.valueBRL.toFixed(2)) : undefined,
        currency: 'BRL',
      },
    },
    deps
  );
}
