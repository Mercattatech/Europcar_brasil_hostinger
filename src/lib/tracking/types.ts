export type CanonicalTrackingEvent =
  | 'PageView'
  | 'Search'
  | 'ViewContent'
  | 'AddToCart'
  | 'InitiateCheckout'
  | 'AddPaymentInfo'
  | 'ReservationConfirmed'
  | 'Purchase'
  | 'CheckoutAbandoned'
  | 'ReservationCancelled'
  | 'RefundConfirmed';

export type TrackingPriority = 'P0' | 'P1' | 'P2';

export interface EventTaxonomyEntry {
  canonical: CanonicalTrackingEvent;
  metaEvent: string;
  ga4Event: string;
  dataLayerEvent: string;
  priority: TrackingPriority;
  isMetaCustom: boolean;
}

export const EVENT_TAXONOMY: Record<CanonicalTrackingEvent, EventTaxonomyEntry> = {
  PageView: {
    canonical: 'PageView',
    metaEvent: 'PageView',
    ga4Event: 'page_view',
    dataLayerEvent: 'page_view',
    priority: 'P1',
    isMetaCustom: false,
  },
  Search: {
    canonical: 'Search',
    metaEvent: 'Search',
    ga4Event: 'search',
    dataLayerEvent: 'mer_c_search',
    priority: 'P1',
    isMetaCustom: false,
  },
  ViewContent: {
    canonical: 'ViewContent',
    metaEvent: 'ViewContent',
    ga4Event: 'view_item',
    dataLayerEvent: 'mer_c_view_item',
    priority: 'P1',
    isMetaCustom: false,
  },
  AddToCart: {
    canonical: 'AddToCart',
    metaEvent: 'AddToCart',
    ga4Event: 'add_to_cart',
    dataLayerEvent: 'mer_c_add_to_cart',
    priority: 'P1',
    isMetaCustom: false,
  },
  InitiateCheckout: {
    canonical: 'InitiateCheckout',
    metaEvent: 'InitiateCheckout',
    ga4Event: 'begin_checkout',
    dataLayerEvent: 'mer_c_checkout_started',
    priority: 'P0',
    isMetaCustom: false,
  },
  AddPaymentInfo: {
    canonical: 'AddPaymentInfo',
    metaEvent: 'AddPaymentInfo',
    ga4Event: 'add_payment_info',
    dataLayerEvent: 'mer_c_add_payment_info',
    priority: 'P1',
    isMetaCustom: false,
  },
  ReservationConfirmed: {
    canonical: 'ReservationConfirmed',
    metaEvent: 'ReservationConfirmed',
    ga4Event: 'reservation_confirmed',
    dataLayerEvent: 'mer_c_reservation_confirmed',
    priority: 'P1',
    isMetaCustom: true,
  },
  Purchase: {
    canonical: 'Purchase',
    metaEvent: 'Purchase',
    ga4Event: 'purchase',
    dataLayerEvent: 'mer_c_purchase_confirmed',
    priority: 'P0',
    isMetaCustom: false,
  },
  CheckoutAbandoned: {
    canonical: 'CheckoutAbandoned',
    metaEvent: 'CheckoutAbandoned',
    ga4Event: 'checkout_abandoned',
    dataLayerEvent: 'mer_c_checkout_abandoned',
    priority: 'P0',
    isMetaCustom: true,
  },
  ReservationCancelled: {
    canonical: 'ReservationCancelled',
    metaEvent: 'ReservationCancelled',
    ga4Event: 'reservation_cancelled',
    dataLayerEvent: 'mer_c_reservation_cancelled',
    priority: 'P2',
    isMetaCustom: true,
  },
  RefundConfirmed: {
    canonical: 'RefundConfirmed',
    metaEvent: 'RefundConfirmed',
    ga4Event: 'refund',
    dataLayerEvent: 'mer_c_refund_confirmed',
    priority: 'P2',
    isMetaCustom: true,
  },
};

export interface ConsentState {
  version: string;
  essential: true;
  analytics: boolean;
  marketing: boolean;
  decided: boolean;
  source: 'default' | 'banner' | 'preferences' | 'revoked' | 'legacy';
  updatedAt: string | null;
}

export interface AttributionTouch {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
  utm_id?: string;
  gclid?: string;
  gbraid?: string;
  wbraid?: string;
  fbclid?: string;
  landing_page?: string;
  referrer?: string;
  capturedAt: string;
}

export interface AttributionPayload {
  firstTouch?: AttributionTouch;
  lastTouch?: AttributionTouch;
  fbp?: string;
  fbc?: string;
  gaClientId?: string;
  deviceType?: 'mobile' | 'tablet' | 'desktop' | 'unknown';
}

export interface TrackingUserData {
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  externalId?: string;
  country?: string;
  fbp?: string;
  fbc?: string;
  gaClientId?: string;
  clientIpAddress?: string;
  clientUserAgent?: string;
}

export interface TrackingItem {
  item_id: string;
  item_name: string;
  item_category?: string;
  item_category2?: string;
  price: number;
  quantity: number;
}

export interface TrackingCommerceData {
  transactionId?: string;
  resNumber?: string;
  value?: number;
  currency?: string;
  paymentMethod?: string;
  pickupStation?: string;
  returnStation?: string;
  stationCountry?: string;
  isInternational?: boolean;
  grossReservationBRL?: number;
  onlinePaidBRL?: number;
  counterDueBRL?: number;
  items?: TrackingItem[];
  contentIds?: string[];
  contentType?: string;
  abandonedStep?: number;
  searchTerm?: string;
}

export type OutboxDestination = 'META_CAPI' | 'GA4_MP' | 'BROWSER_VERIFIED';

export type OutboxStatus = 'PENDING' | 'PROCESSING' | 'SENT' | 'FAILED' | 'SKIPPED';

export interface TrackingEventInput {
  eventName: CanonicalTrackingEvent;
  eventId: string;
  eventTime?: number;
  eventSourceUrl?: string;
  journeyId?: string;
  sessionId?: string;
  transactionId?: string;
  resNumber?: string;
  isSandbox: boolean;
  consent: ConsentState;
  attribution?: AttributionPayload;
  userData?: TrackingUserData;
  commerce?: TrackingCommerceData;
  destinations?: OutboxDestination[];
}

export interface PurchaseEligibilityContext {
  paymentMethod: string;
  cieloPaymentStatus?: number | null;
  reservationStatus?: string | null;
  operationalStatus?: string | null;
  amountInCents?: number | null;
  paymentSplit?: {
    online?: { subtotalBRL?: number };
    counter?: { subtotalBRL?: number };
    totalPackageBRL?: number;
  } | null;
  isSandbox: boolean;
  countCounterAsPurchase?: boolean;
}

export interface PurchaseEligibilityResult {
  eligibleForPurchase: boolean;
  eligibleForReservationConfirmed: boolean;
  reason: string;
  grossReservationBRL: number;
  onlinePaidBRL: number;
  counterDueBRL: number;
  attributedRevenueBRL: number;
  currency: 'BRL';
  paymentState:
    | 'CAPTURED'
    | 'AUTHORIZED_NOT_CAPTURED'
    | 'PENDING'
    | 'DECLINED'
    | 'COUNTER_RESERVED'
    | 'SANDBOX'
    | 'CANCELLED';
}
