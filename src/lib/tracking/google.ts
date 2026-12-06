import { getTrackingConfig, type TrackingRuntimeConfig } from './config';
import { EVENT_TAXONOMY, type TrackingEventInput } from './types';

export interface Ga4SendResult {
  ok: boolean;
  dryRun?: boolean;
  httpStatus?: number;
  error?: string;
  endpointUrl?: string;
  payloadSummary?: Record<string, unknown>;
}

export function buildGa4MeasurementPayload(input: TrackingEventInput): Record<string, unknown> {
  const tax = EVENT_TAXONOMY[input.eventName];
  const ga4EventName = tax?.ga4Event || input.eventName.toLowerCase();
  const commerce = input.commerce || {};
  const attr = input.attribution || {};
  const user = input.userData || {};

  const clientId =
    user.gaClientId ||
    attr.gaClientId ||
    input.sessionId ||
    input.journeyId ||
    `srv.${input.eventId}`;

  const params: Record<string, unknown> = {
    event_id: input.eventId,
    engagement_time_msec: 1,
  };

  if (commerce.transactionId || input.transactionId || input.resNumber) {
    params.transaction_id = commerce.transactionId || input.transactionId || input.resNumber;
  }
  if (typeof commerce.value === 'number' && Number.isFinite(commerce.value)) {
    params.value = Number(commerce.value.toFixed(2));
    params.currency = (commerce.currency || 'BRL').toUpperCase();
  }
  if (commerce.paymentMethod) params.payment_type = commerce.paymentMethod;
  if (commerce.pickupStation) params.pickup_station = commerce.pickupStation;
  if (commerce.stationCountry) params.station_country = commerce.stationCountry;
  if (typeof commerce.isInternational === 'boolean') params.is_international = commerce.isInternational;
  if (commerce.searchTerm) params.search_term = commerce.searchTerm;
  if (typeof commerce.abandonedStep === 'number') params.abandoned_step = commerce.abandonedStep;

  if (attr.lastTouch?.utm_source) params.source = attr.lastTouch.utm_source;
  if (attr.lastTouch?.utm_medium) params.medium = attr.lastTouch.utm_medium;
  if (attr.lastTouch?.utm_campaign) params.campaign = attr.lastTouch.utm_campaign;

  if (commerce.items && commerce.items.length > 0) {
    params.items = commerce.items.map((item) => ({
      item_id: item.item_id,
      item_name: item.item_name,
      item_category: item.item_category || 'Car Rental',
      price: item.price,
      quantity: item.quantity,
    }));
  }

  return {
    client_id: clientId,
    non_personalized_ads: !input.consent?.marketing,
    events: [
      {
        name: ga4EventName,
        params,
      },
    ],
  };
}

export async function sendGa4MeasurementEvent(
  input: TrackingEventInput,
  opts?: {
    config?: TrackingRuntimeConfig;
    fetchImpl?: typeof fetch;
  }
): Promise<Ga4SendResult> {
  const config = opts?.config || getTrackingConfig();
  const fetchFn = opts?.fetchImpl || fetch;

  const baseEndpoint = 'https://www.google-analytics.com/mp/collect';
  const safeEndpointSummary = `${baseEndpoint}?measurement_id=${encodeURIComponent(config.ga4MeasurementId)}`;
  const payload = buildGa4MeasurementPayload(input);

  if (config.dryRun) {
    return {
      ok: true,
      dryRun: true,
      httpStatus: 204,
      endpointUrl: safeEndpointSummary,
      payloadSummary: payload,
    };
  }

  if (!config.ga4MeasurementId || !config.ga4ApiSecret) {
    return {
      ok: false,
      httpStatus: 0,
      error: 'GA4_MEASUREMENT_ID ou GA4_API_SECRET não configurado',
      endpointUrl: safeEndpointSummary,
    };
  }

  const fullUrl = `${baseEndpoint}?measurement_id=${encodeURIComponent(config.ga4MeasurementId)}&api_secret=${encodeURIComponent(config.ga4ApiSecret)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.httpTimeoutMs);

  try {
    const res = await fetchFn(fullUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        httpStatus: res.status,
        error: errText.slice(0, 200) || `HTTP ${res.status}`,
        endpointUrl: safeEndpointSummary,
      };
    }

    return {
      ok: true,
      httpStatus: res.status,
      endpointUrl: safeEndpointSummary,
    };
  } catch (err: any) {
    return {
      ok: false,
      httpStatus: 0,
      error: err?.name === 'AbortError' ? 'GA4 MP timeout (5s)' : String(err?.message || 'Erro de rede GA4 MP'),
      endpointUrl: safeEndpointSummary,
    };
  } finally {
    clearTimeout(timeout);
  }
}
