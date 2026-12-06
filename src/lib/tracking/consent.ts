import type { ConsentState, OutboxDestination } from './types';

export const CONSENT_COOKIE_NAME = 'europcar_consent_v2';
export const LEGACY_CONSENT_KEY = 'europcar_cookie_consent';
export const CONSENT_VERSION = '2.0';

export function getDefaultRestrictiveConsent(): ConsentState {
  return {
    version: CONSENT_VERSION,
    essential: true,
    analytics: false,
    marketing: false,
    decided: false,
    source: 'default',
    updatedAt: null,
  };
}

export function createConsentState(opts: {
  analytics: boolean;
  marketing: boolean;
  source?: ConsentState['source'];
  updatedAt?: string | null;
}): ConsentState {
  return {
    version: CONSENT_VERSION,
    essential: true,
    analytics: Boolean(opts.analytics),
    marketing: Boolean(opts.marketing),
    decided: true,
    source: opts.source || 'banner',
    updatedAt: opts.updatedAt ?? new Date().toISOString(),
  };
}

export function parseConsentState(raw: unknown): ConsentState {
  if (!raw) return getDefaultRestrictiveConsent();

  if (typeof raw === 'object' && raw !== null) {
    const obj = raw as Record<string, unknown>;
    return {
      version: String(obj.version || CONSENT_VERSION),
      essential: true,
      analytics: Boolean(obj.analytics),
      marketing: Boolean(obj.marketing),
      decided: obj.decided !== undefined ? Boolean(obj.decided) : true,
      source: (obj.source as ConsentState['source']) || 'preferences',
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : null,
    };
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed === 'accepted') {
      return createConsentState({ analytics: true, marketing: true, source: 'legacy', updatedAt: null });
    }
    if (trimmed === 'rejected') {
      return createConsentState({ analytics: false, marketing: false, source: 'legacy', updatedAt: null });
    }
    try {
      const decoded = trimmed.startsWith('%7B') ? decodeURIComponent(trimmed) : trimmed;
      const parsed = JSON.parse(decoded);
      return parseConsentState(parsed);
    } catch {
      return getDefaultRestrictiveConsent();
    }
  }

  return getDefaultRestrictiveConsent();
}

export function parseCookiesFromHeader(cookieHeader?: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = val;
  }
  return out;
}

export function parseConsentFromCookieHeader(cookieHeader?: string | null): ConsentState {
  const cookies = parseCookiesFromHeader(cookieHeader);
  if (cookies[CONSENT_COOKIE_NAME]) {
    return parseConsentState(cookies[CONSENT_COOKIE_NAME]);
  }
  if (cookies[LEGACY_CONSENT_KEY]) {
    return parseConsentState(cookies[LEGACY_CONSENT_KEY]);
  }
  return getDefaultRestrictiveConsent();
}

export interface GoogleConsentModeV2 {
  ad_storage: 'granted' | 'denied';
  analytics_storage: 'granted' | 'denied';
  ad_user_data: 'granted' | 'denied';
  ad_personalization: 'granted' | 'denied';
  functionality_storage: 'granted';
  security_storage: 'granted';
}

export function toGoogleConsentModeV2(consent: ConsentState): GoogleConsentModeV2 {
  const ad: 'granted' | 'denied' = consent.decided && consent.marketing ? 'granted' : 'denied';
  const an: 'granted' | 'denied' = consent.decided && consent.analytics ? 'granted' : 'denied';
  return {
    ad_storage: ad,
    analytics_storage: an,
    ad_user_data: ad,
    ad_personalization: ad,
    functionality_storage: 'granted',
    security_storage: 'granted',
  };
}

export function canDispatchForDestination(
  consent: ConsentState,
  destination: OutboxDestination
): { allowed: boolean; reason?: string } {
  if (!consent || !consent.decided) {
    return { allowed: false, reason: 'CONSENT_NOT_DECIDED' };
  }
  if (destination === 'META_CAPI') {
    if (!consent.marketing) return { allowed: false, reason: 'MARKETING_CONSENT_DENIED' };
    return { allowed: true };
  }
  if (destination === 'GA4_MP') {
    if (!consent.analytics) return { allowed: false, reason: 'ANALYTICS_CONSENT_DENIED' };
    return { allowed: true };
  }
  // BROWSER_VERIFIED (dataLayer / Google Ads / GA4 / Meta Pixel on /obrigado)
  if (!consent.analytics && !consent.marketing) {
    return { allowed: false, reason: 'ALL_TRACKING_CONSENT_DENIED' };
  }
  return { allowed: true };
}
