'use client';

import { OFFICIAL_META_PIXEL_ID, isProtectedCheckoutRoute } from './config';
import {
  CONSENT_COOKIE_NAME,
  LEGACY_CONSENT_KEY,
  createConsentState,
  getDefaultRestrictiveConsent,
  parseConsentState,
  toGoogleConsentModeV2,
} from './consent';
import {
  ATTRIBUTION_COOKIE_NAME,
  ATTRIBUTION_STORAGE_KEY,
  buildFbcFromFbclid,
  extractTouchFromSearchParams,
  mergeAttributionPayload,
  parseGaClientIdFromCookie,
} from './attribution';
import type { AttributionPayload, ConsentState } from './types';

function getBrowserCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function setBrowserCookie(name: string, value: string, maxAgeSeconds: number) {
  if (typeof document === 'undefined') return;
  const secure = typeof window !== 'undefined' && window.location?.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${name}=${encodeURIComponent(value)}; Max-Age=${maxAgeSeconds}; Path=/; SameSite=Lax${secure}`;
}

export function readBrowserConsent(): ConsentState {
  if (typeof window === 'undefined') return getDefaultRestrictiveConsent();
  const fromCookie = getBrowserCookie(CONSENT_COOKIE_NAME);
  if (fromCookie) return parseConsentState(fromCookie);

  try {
    const legacy = localStorage.getItem(LEGACY_CONSENT_KEY);
    if (legacy) return parseConsentState(legacy);
  } catch {
    // ignore storage restriction
  }
  return getDefaultRestrictiveConsent();
}

export function applyGoogleConsentModeDefault(consent: ConsentState) {
  if (typeof window === 'undefined') return;
  const w = window as any;
  w.dataLayer = w.dataLayer || [];
  const gtag =
    typeof w.gtag === 'function'
      ? w.gtag
      : function () {
          w.dataLayer.push(arguments);
        };
  w.gtag = gtag;

  const mode = toGoogleConsentModeV2(consent);
  gtag('consent', 'default', {
    ...mode,
    wait_for_update: 500,
  });
}

export function applyGoogleConsentModeUpdate(consent: ConsentState) {
  if (typeof window === 'undefined') return;
  const w = window as any;
  w.dataLayer = w.dataLayer || [];
  const gtag =
    typeof w.gtag === 'function'
      ? w.gtag
      : function () {
          w.dataLayer.push(arguments);
        };
  w.gtag = gtag;

  const mode = toGoogleConsentModeV2(consent);
  gtag('consent', 'update', mode);
  w.dataLayer.push({
    event: 'europcar_consent_updated',
    consent_analytics: consent.analytics,
    consent_marketing: consent.marketing,
    consent_version: consent.version,
  });
}

export function saveBrowserConsent(opts: {
  analytics: boolean;
  marketing: boolean;
  source?: ConsentState['source'];
}): ConsentState {
  const next = createConsentState(opts);
  const serialized = JSON.stringify(next);
  setBrowserCookie(CONSENT_COOKIE_NAME, serialized, 60 * 60 * 24 * 180);

  const legacyVal = next.analytics || next.marketing ? 'accepted' : 'rejected';
  try {
    localStorage.setItem(LEGACY_CONSENT_KEY, legacyVal);
  } catch {
    // ignore
  }
  setBrowserCookie(LEGACY_CONSENT_KEY, legacyVal, 60 * 60 * 24 * 180);

  applyGoogleConsentModeUpdate(next);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('europcar:consent-updated', { detail: next }));
  }

  return next;
}

export function revokeBrowserConsent(): ConsentState {
  return saveBrowserConsent({
    analytics: false,
    marketing: false,
    source: 'revoked',
  });
}

export function captureBrowserAttribution(consent: ConsentState): AttributionPayload | null {
  if (typeof window === 'undefined') return null;
  if (!consent.decided || (!consent.analytics && !consent.marketing)) {
    return null;
  }

  try {
    let existing: AttributionPayload = {};
    const rawSaved = localStorage.getItem(ATTRIBUTION_STORAGE_KEY);
    if (rawSaved) {
      existing = JSON.parse(rawSaved);
    }

    const params = new URLSearchParams(window.location.search);
    const touch = extractTouchFromSearchParams(params, {
      landingPage: window.location.href,
      referrer: document.referrer,
    });

    const fbp = getBrowserCookie('_fbp') || existing.fbp;
    const fbc =
      getBrowserCookie('_fbc') ||
      (touch.fbclid ? buildFbcFromFbclid(touch.fbclid) : undefined) ||
      existing.fbc;
    const gaClientId = parseGaClientIdFromCookie(getBrowserCookie('_ga')) || existing.gaClientId;

    const merged = mergeAttributionPayload(existing, touch, { fbp, fbc, gaClientId });
    const json = JSON.stringify(merged);
    localStorage.setItem(ATTRIBUTION_STORAGE_KEY, json);
    setBrowserCookie(ATTRIBUTION_COOKIE_NAME, json, 60 * 60 * 24 * 30);
    return merged;
  } catch {
    return null;
  }
}

export function readStoredAttribution(): AttributionPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(ATTRIBUTION_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function pushSafeDataLayerEvent(payload: Record<string, unknown>): boolean {
  if (typeof window === 'undefined') return false;
  if (isProtectedCheckoutRoute(window.location.pathname)) {
    return false;
  }
  const consent = readBrowserConsent();
  if (!consent.decided || (!consent.analytics && !consent.marketing)) {
    return false;
  }
  const w = window as any;
  w.dataLayer = w.dataLayer || [];
  w.dataLayer.push(payload);
  return true;
}

export function trackMetaSinglePixel(
  eventName: string,
  params: Record<string, unknown>,
  eventId: string,
  isCustom: boolean = false
): boolean {
  if (typeof window === 'undefined') return false;
  if (isProtectedCheckoutRoute(window.location.pathname)) {
    return false;
  }
  const consent = readBrowserConsent();
  if (!consent.decided || !consent.marketing) {
    return false;
  }
  const w = window as any;
  if (typeof w.fbq !== 'function') return false;

  // Direcionamento explícito ao Pixel Oficial 2293361004832895 — nunca dispara fbq('track') genérico para o pixel secundário.
  const method = isCustom ? 'trackSingleCustom' : 'trackSingle';
  w.fbq(method, OFFICIAL_META_PIXEL_ID, eventName, params, { eventID: eventId });
  return true;
}
