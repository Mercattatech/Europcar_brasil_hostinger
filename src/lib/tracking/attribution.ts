import { parseCookiesFromHeader } from './consent';
import type { AttributionPayload, AttributionTouch } from './types';

export const ATTRIBUTION_COOKIE_NAME = 'europcar_attr';
export const SERVER_ATTRIBUTION_COOKIE_NAME = 'europcar_attr_srv';
export const ATTRIBUTION_STORAGE_KEY = 'europcar_attribution_v1';

const SENSITIVE_QUERY_KEYS = new Set([
  'email',
  'cpf',
  'passport',
  'tk',
  'token',
  'res',
  'resnumber',
  'password',
  'senha',
  'card',
  'cvv',
  'authorization',
]);

const ATTRIBUTION_PARAM_KEYS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'utm_id',
  'gclid',
  'gbraid',
  'wbraid',
  'fbclid',
] as const;

export function sanitizeUrlForAttribution(rawUrl?: string | null): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  try {
    const parsed = new URL(rawUrl, 'https://www.europcar.com.br');
    const cleanParams = new URLSearchParams();
    parsed.searchParams.forEach((val, key) => {
      if (!SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
        cleanParams.set(key, val.slice(0, 180));
      }
    });
    const qs = cleanParams.toString();
    return `${parsed.origin}${parsed.pathname}${qs ? '?' + qs : ''}`;
  } catch {
    return undefined;
  }
}

export function buildFbcFromFbclid(fbclid?: string | null, timestampMs: number = Date.now()): string | undefined {
  if (!fbclid || typeof fbclid !== 'string') return undefined;
  const clean = fbclid.trim().replace(/[^a-zA-Z0-9._-]/g, '');
  if (!clean) return undefined;
  return `fb.1.${Math.floor(timestampMs)}.${clean}`;
}

export function parseGaClientIdFromCookie(gaCookie?: string | null): string | undefined {
  if (!gaCookie) return undefined;
  // _ga format: GA1.1.1234567890.1234567890 -> client_id = 1234567890.1234567890
  const m = gaCookie.trim().match(/^GA\d+\.\d+\.(\d+\.\d+)$/);
  return m ? m[1] : undefined;
}

export function hasCampaignSignal(touch?: Partial<AttributionTouch> | null): boolean {
  if (!touch) return false;
  return Boolean(
    touch.utm_source ||
      touch.utm_medium ||
      touch.utm_campaign ||
      touch.utm_id ||
      touch.gclid ||
      touch.gbraid ||
      touch.wbraid ||
      touch.fbclid
  );
}

export function isExternalReferrer(referrer?: string | null): boolean {
  if (!referrer) return false;
  try {
    const host = new URL(referrer).hostname.toLowerCase();
    return !host.includes('europcar.com.br');
  } catch {
    return false;
  }
}

export function extractTouchFromSearchParams(
  params: URLSearchParams,
  opts?: { landingPage?: string; referrer?: string; capturedAt?: string }
): AttributionTouch {
  const touch: AttributionTouch = {
    capturedAt: opts?.capturedAt || new Date().toISOString(),
  };

  for (const key of ATTRIBUTION_PARAM_KEYS) {
    const val = params.get(key);
    if (val && val.trim()) {
      touch[key] = val.trim().slice(0, 180);
    }
  }

  const cleanLanding = sanitizeUrlForAttribution(opts?.landingPage);
  if (cleanLanding) touch.landing_page = cleanLanding;

  if (opts?.referrer && isExternalReferrer(opts.referrer)) {
    const cleanRef = sanitizeUrlForAttribution(opts.referrer);
    if (cleanRef) touch.referrer = cleanRef;
  }

  return touch;
}

/**
 * Preserva sempre o firstTouch inicial e nunca sobrescreve lastTouch com tráfego direto sem sinal.
 */
export function mergeAttributionPayload(
  existing: AttributionPayload | null | undefined,
  incomingTouch: AttributionTouch | null | undefined,
  extras?: Partial<Pick<AttributionPayload, 'fbp' | 'fbc' | 'gaClientId' | 'deviceType'>>
): AttributionPayload {
  const base: AttributionPayload = existing ? { ...existing } : {};

  if (incomingTouch) {
    if (!base.firstTouch) {
      base.firstTouch = incomingTouch;
    }
    const incomingIsMeaningful =
      hasCampaignSignal(incomingTouch) || isExternalReferrer(incomingTouch.referrer);
    if (!base.lastTouch || incomingIsMeaningful) {
      base.lastTouch = incomingTouch;
    }
  }

  if (extras?.fbp) base.fbp = extras.fbp;
  if (extras?.fbc) {
    base.fbc = extras.fbc;
  } else if (!base.fbc && incomingTouch?.fbclid) {
    base.fbc = buildFbcFromFbclid(incomingTouch.fbclid);
  }
  if (extras?.gaClientId) base.gaClientId = extras.gaClientId;
  if (extras?.deviceType) base.deviceType = extras.deviceType;

  return base;
}

export function detectDeviceType(userAgent?: string | null): AttributionPayload['deviceType'] {
  if (!userAgent) return 'unknown';
  const ua = userAgent.toLowerCase();
  if (/ipad|tablet|playbook|silk/.test(ua)) return 'tablet';
  if (/mobile|iphone|ipod|android.*mobile|blackberry|opera mini|iemobile/.test(ua)) return 'mobile';
  return 'desktop';
}

export function extractAttributionFromRequest(
  headers: Headers,
  bodyAttribution?: AttributionPayload | null
): AttributionPayload {
  const cookieHeader = headers.get('cookie');
  const cookies = parseCookiesFromHeader(cookieHeader);

  let merged: AttributionPayload = {};

  for (const cookieName of [SERVER_ATTRIBUTION_COOKIE_NAME, ATTRIBUTION_COOKIE_NAME]) {
    const raw = cookies[cookieName];
    if (!raw) continue;
    try {
      const parsed = JSON.parse(decodeURIComponent(raw));
      if (parsed && typeof parsed === 'object') {
        merged = mergeAttributionPayload(merged, parsed.lastTouch || parsed.firstTouch || parsed, {
          fbp: parsed.fbp,
          fbc: parsed.fbc,
          gaClientId: parsed.gaClientId,
        });
      }
    } catch {
      // ignore malformed cookie
    }
  }

  // Fallback legado ?ref= UTMs gravados pelo middleware
  if (!hasCampaignSignal(merged.lastTouch) && (cookies.utm_source || cookies.utm_campaign || cookies.utm_medium)) {
    merged = mergeAttributionPayload(merged, {
      utm_source: cookies.utm_source ? decodeURIComponent(cookies.utm_source) : undefined,
      utm_medium: cookies.utm_medium ? decodeURIComponent(cookies.utm_medium) : undefined,
      utm_campaign: cookies.utm_campaign ? decodeURIComponent(cookies.utm_campaign) : undefined,
      utm_content: cookies.utm_content ? decodeURIComponent(cookies.utm_content) : undefined,
      capturedAt: new Date().toISOString(),
    });
  }

  if (bodyAttribution) {
    if (bodyAttribution.firstTouch && !merged.firstTouch) {
      merged.firstTouch = bodyAttribution.firstTouch;
    }
    if (bodyAttribution.lastTouch) {
      merged = mergeAttributionPayload(merged, bodyAttribution.lastTouch);
    }
    if (bodyAttribution.fbp) merged.fbp = bodyAttribution.fbp;
    if (bodyAttribution.fbc) merged.fbc = bodyAttribution.fbc;
    if (bodyAttribution.gaClientId) merged.gaClientId = bodyAttribution.gaClientId;
  }

  if (cookies._fbp) merged.fbp = cookies._fbp;
  if (cookies._fbc) merged.fbc = cookies._fbc;
  const gaCid = parseGaClientIdFromCookie(cookies._ga);
  if (gaCid) merged.gaClientId = gaCid;

  if (!merged.fbc && merged.lastTouch?.fbclid) {
    merged.fbc = buildFbcFromFbclid(merged.lastTouch.fbclid);
  }

  merged.deviceType = bodyAttribution?.deviceType || detectDeviceType(headers.get('user-agent'));

  return merged;
}
