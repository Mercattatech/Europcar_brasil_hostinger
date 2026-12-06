import { getTrackingConfig, type TrackingRuntimeConfig } from './config';
import { EVENT_TAXONOMY, type TrackingEventInput } from './types';
import {
  hashCountryForCapi,
  hashEmailForCapi,
  hashExternalIdForCapi,
  hashNameForCapi,
  hashPhoneForCapi,
} from './validation';

export interface MetaCapiSendResult {
  ok: boolean;
  dryRun?: boolean;
  httpStatus?: number;
  error?: string;
  eventsReceived?: number;
  endpointUrl?: string;
  payloadSummary?: Record<string, unknown>;
}

export function buildMetaCapiPayload(
  input: TrackingEventInput,
  config: TrackingRuntimeConfig = getTrackingConfig()
): Record<string, unknown> {
  const tax = EVENT_TAXONOMY[input.eventName];
  const eventName = tax?.metaEvent || input.eventName;
  const eventTime = Math.floor(input.eventTime ?? Date.now() / 1000);

  const user = input.userData || {};
  const attr = input.attribution || {};

  // Conforme documentação oficial Meta CAPI:
  // - em, ph, fn, ln, external_id, country devem ser normalizados e hasheados com SHA-256
  // - fbp, fbc, client_ip_address e client_user_agent DEVEM ser enviados sem hash
  const userData: Record<string, unknown> = {};
  const em = hashEmailForCapi(user.email);
  const ph = hashPhoneForCapi(user.phone);
  const fn = hashNameForCapi(user.firstName);
  const ln = hashNameForCapi(user.lastName);
  const ext = hashExternalIdForCapi(user.externalId || input.journeyId || input.sessionId);
  const country = hashCountryForCapi(user.country || 'br');

  if (em) userData.em = [em];
  if (ph) userData.ph = [ph];
  if (fn) userData.fn = [fn];
  if (ln) userData.ln = [ln];
  if (ext) userData.external_id = [ext];
  if (country) userData.country = [country];
  if (user.fbp || attr.fbp) userData.fbp = user.fbp || attr.fbp;
  if (user.fbc || attr.fbc) userData.fbc = user.fbc || attr.fbc;
  if (user.clientIpAddress) userData.client_ip_address = user.clientIpAddress;
  if (user.clientUserAgent) userData.client_user_agent = user.clientUserAgent;

  const commerce = input.commerce || {};
  const customData: Record<string, unknown> = {};

  if (typeof commerce.value === 'number' && Number.isFinite(commerce.value)) {
    customData.value = Number(commerce.value.toFixed(2));
    customData.currency = (commerce.currency || 'BRL').toUpperCase();
  }
  if (commerce.transactionId || input.transactionId || input.resNumber) {
    customData.order_id = commerce.transactionId || input.transactionId || input.resNumber;
  }
  if (commerce.contentIds && commerce.contentIds.length > 0) {
    customData.content_ids = commerce.contentIds;
    customData.content_type = commerce.contentType || 'product';
  }
  if (commerce.items && commerce.items.length > 0) {
    customData.contents = commerce.items.map((it) => ({
      id: it.item_id,
      quantity: it.quantity,
      item_price: it.price,
    }));
    customData.num_items = commerce.items.reduce((acc, it) => acc + (it.quantity || 1), 0);
  }
  if (commerce.paymentMethod) customData.payment_method = commerce.paymentMethod;
  if (commerce.pickupStation) customData.pickup_station = commerce.pickupStation;
  if (commerce.stationCountry) customData.station_country = commerce.stationCountry;
  if (typeof commerce.isInternational === 'boolean') {
    customData.is_international = commerce.isInternational;
  }
  if (commerce.searchTerm) customData.search_string = commerce.searchTerm;
  if (typeof commerce.abandonedStep === 'number') customData.abandoned_step = commerce.abandonedStep;

  const eventObj: Record<string, unknown> = {
    event_name: eventName,
    event_time: eventTime,
    event_id: input.eventId,
    action_source: 'website',
    event_source_url: input.eventSourceUrl || 'https://www.europcar.com.br/',
    user_data: userData,
    custom_data: customData,
  };

  const payload: Record<string, unknown> = {
    data: [eventObj],
  };

  if (config.metaTestEventCode) {
    payload.test_event_code = config.metaTestEventCode;
  }

  return payload;
}

export async function sendMetaCapiEvent(
  input: TrackingEventInput,
  opts?: {
    config?: TrackingRuntimeConfig;
    fetchImpl?: typeof fetch;
  }
): Promise<MetaCapiSendResult> {
  const config = opts?.config || getTrackingConfig();
  const fetchFn = opts?.fetchImpl || fetch;
  const endpointUrl = `https://graph.facebook.com/${config.metaGraphApiVersion}/${encodeURIComponent(config.metaPixelId)}/events`;
  const payload = buildMetaCapiPayload(input, config);

  if (config.dryRun) {
    return {
      ok: true,
      dryRun: true,
      httpStatus: 200,
      endpointUrl,
      payloadSummary: payload,
    };
  }

  if (!config.metaCapiAccessToken) {
    return {
      ok: false,
      httpStatus: 0,
      error: 'META_CAPI_ACCESS_TOKEN não configurado',
      endpointUrl,
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.httpTimeoutMs);

  try {
    const res = await fetchFn(endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.metaCapiAccessToken}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const text = await res.text().catch(() => '');
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }

    if (!res.ok) {
      const msg = json?.error?.message || text.slice(0, 250) || `HTTP ${res.status}`;
      return {
        ok: false,
        httpStatus: res.status,
        error: msg,
        endpointUrl,
      };
    }

    return {
      ok: true,
      httpStatus: res.status,
      eventsReceived: Number(json?.events_received ?? 1),
      endpointUrl,
    };
  } catch (err: any) {
    return {
      ok: false,
      httpStatus: 0,
      error: err?.name === 'AbortError' ? 'Meta CAPI timeout (5s)' : String(err?.message || 'Erro de rede Meta CAPI'),
      endpointUrl,
    };
  } finally {
    clearTimeout(timeout);
  }
}
