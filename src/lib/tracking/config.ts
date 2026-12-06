export const OFFICIAL_META_PIXEL_ID = '2293361004832895';
export const SECONDARY_META_PIXEL_ID = '780092648130905';
export const DEFAULT_META_GRAPH_API_VERSION = 'v22.0';
export const PROTECTED_CHECKOUT_PREFIXES = ['/checkout', '/pagar', '/pix-retry', '/painel'] as const;

export interface TrackingRuntimeConfig {
  trackingEnabled: boolean;
  dryRun: boolean;
  metaCapiEnabled: boolean;
  metaPixelId: string;
  metaCapiAccessToken: string;
  metaGraphApiVersion: string;
  metaTestEventCode: string;
  googleTrackingEnabled: boolean;
  ga4MeasurementId: string;
  ga4ApiSecret: string;
  countCounterAsPurchase: boolean;
  forceSandbox: boolean;
  httpTimeoutMs: number;
}

function envBool(key: string, defaultValue: boolean): boolean {
  const raw = process.env[key];
  if (raw === undefined || raw === null || raw === '') return defaultValue;
  return String(raw).trim().toLowerCase() === 'true';
}

export function getTrackingConfig(): TrackingRuntimeConfig {
  const metaVersion = (process.env.META_GRAPH_API_VERSION || DEFAULT_META_GRAPH_API_VERSION).trim();
  const safeMetaVersion = /^v\d+\.\d+$/.test(metaVersion) ? metaVersion : DEFAULT_META_GRAPH_API_VERSION;

  return {
    trackingEnabled: envBool('TRACKING_ENABLED', false),
    dryRun: envBool('TRACKING_DRY_RUN', true),
    metaCapiEnabled: envBool('META_CAPI_ENABLED', false),
    metaPixelId: (process.env.META_PIXEL_ID || OFFICIAL_META_PIXEL_ID).trim(),
    metaCapiAccessToken: (process.env.META_CAPI_ACCESS_TOKEN || '').trim(),
    metaGraphApiVersion: safeMetaVersion,
    metaTestEventCode: (process.env.META_TEST_EVENT_CODE || '').trim(),
    googleTrackingEnabled: envBool('GOOGLE_TRACKING_ENABLED', false),
    ga4MeasurementId: (process.env.GA4_MEASUREMENT_ID || process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID || '').trim(),
    ga4ApiSecret: (process.env.GA4_API_SECRET || '').trim(),
    countCounterAsPurchase: envBool('TRACKING_COUNT_COUNTER_AS_PURCHASE', false),
    forceSandbox: envBool('TRACKING_FORCE_SANDBOX', false),
    httpTimeoutMs: 5000,
  };
}

export function getSanitizedTrackingConfigStatus() {
  const cfg = getTrackingConfig();
  return {
    trackingEnabled: cfg.trackingEnabled,
    dryRun: cfg.dryRun,
    metaCapiEnabled: cfg.metaCapiEnabled,
    metaPixelId: cfg.metaPixelId,
    metaAccessTokenConfigured: cfg.metaCapiAccessToken.length > 0,
    metaGraphApiVersion: cfg.metaGraphApiVersion,
    metaTestEventCodeConfigured: cfg.metaTestEventCode.length > 0,
    googleTrackingEnabled: cfg.googleTrackingEnabled,
    ga4MeasurementId: cfg.ga4MeasurementId || null,
    ga4ApiSecretConfigured: cfg.ga4ApiSecret.length > 0,
    countCounterAsPurchase: cfg.countCounterAsPurchase,
    forceSandbox: cfg.forceSandbox,
  };
}

export function isProtectedCheckoutRoute(pathname?: string | null): boolean {
  if (!pathname) return false;
  return PROTECTED_CHECKOUT_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}
