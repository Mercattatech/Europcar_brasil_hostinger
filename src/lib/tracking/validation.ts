import crypto from 'node:crypto';
import type { PurchaseEligibilityContext, PurchaseEligibilityResult } from './types';

function sha256Hex(normalized: string): string {
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

export function hashEmailForCapi(email?: string | null): string | undefined {
  if (!email || typeof email !== 'string') return undefined;
  const clean = email.trim().toLowerCase();
  if (!clean || !clean.includes('@')) return undefined;
  return sha256Hex(clean);
}

export function hashPhoneForCapi(phone?: string | null): string | undefined {
  if (!phone || typeof phone !== 'string') return undefined;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 8) return undefined;
  const withCountry = digits.length <= 11 && !digits.startsWith('55') ? `55${digits}` : digits;
  return sha256Hex(withCountry);
}

export function hashNameForCapi(name?: string | null): string | undefined {
  if (!name || typeof name !== 'string') return undefined;
  const clean = name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
  if (!clean) return undefined;
  return sha256Hex(clean);
}

export function hashExternalIdForCapi(externalId?: string | null): string | undefined {
  if (!externalId || typeof externalId !== 'string') return undefined;
  const clean = externalId.trim().toLowerCase();
  if (!clean) return undefined;
  return sha256Hex(clean);
}

export function hashCountryForCapi(country?: string | null): string | undefined {
  if (!country || typeof country !== 'string') return undefined;
  const clean = country.trim().toLowerCase().slice(0, 2);
  if (!clean) return undefined;
  return sha256Hex(clean);
}

const SENSITIVE_STORAGE_KEYS = new Set([
  'email',
  'email_cliente',
  'telefone',
  'phone',
  'cpf',
  'passport',
  'document',
  'creditcard',
  'cardnumber',
  'number',
  'cvv',
  'securitycode',
  'password',
  'senha',
  'token',
  'access_token',
  'api_secret',
  'merchantkey',
  'clientsecret3ds',
  'em',
  'ph',
  'fn',
  'ln',
]);

export function sanitizePayloadForStorage<T>(input: T, depth: number = 0): T {
  if (depth > 8 || input === null || input === undefined) return input;
  if (Array.isArray(input)) {
    return input.map((item) => sanitizePayloadForStorage(item, depth + 1)) as unknown as T;
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_STORAGE_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizePayloadForStorage(v, depth + 1);
      }
    }
    return out as T;
  }
  return input;
}

export function detectSandboxEnvironment(params: {
  cieloIsSandbox?: boolean | null;
  xrsEndpointUrl?: string | null;
  forceSandbox?: boolean;
}): boolean {
  if (params.forceSandbox) return true;
  if (params.cieloIsSandbox === true) return true;
  const url = (params.xrsEndpointUrl || process.env.XRS_ENDPOINT_URL || '').toLowerCase();
  if (url.includes('applications-ptn.europcar.com') || url.includes('sandbox')) {
    return false; // Nota: XRS_ENDPOINT_URL padrão em produção Brasil também usa endpoint configurado; Cielo isSandbox é a chave real de transação sandbox quando method !== BALCAO.
  }
  return false;
}

export function evaluatePurchaseEligibility(ctx: PurchaseEligibilityContext): PurchaseEligibilityResult {
  const method = String(ctx.paymentMethod || '').toUpperCase().trim();
  const resStatus = String(ctx.reservationStatus || '').toUpperCase().trim();
  const opStatus = String(ctx.operationalStatus || '').toUpperCase().trim();

  const isCancelled =
    ['CANCELLED', 'CANCELLED_GREENWAY', 'ON_REQUEST_REJECTED'].includes(resStatus) ||
    ['CC', 'CP', 'TD'].includes(opStatus);

  const amountBRL = Number(ctx.amountInCents || 0) > 0
    ? Number((Number(ctx.amountInCents) / 100).toFixed(2))
    : 0;

  const splitOnline = Number(ctx.paymentSplit?.online?.subtotalBRL || 0);
  const splitCounter = Number(ctx.paymentSplit?.counter?.subtotalBRL || 0);
  const splitTotal = Number(ctx.paymentSplit?.totalPackageBRL || 0);

  // Nunca somar online + balcão como receita paga online!
  const onlinePaidBRL = method === 'BALCAO'
    ? 0
    : Number((amountBRL > 0 ? amountBRL : splitOnline).toFixed(2));
  const counterDueBRL = method === 'BALCAO'
    ? Number((amountBRL > 0 ? amountBRL : splitTotal).toFixed(2))
    : Number(splitCounter.toFixed(2));
  const grossReservationBRL = Number(
    (splitTotal > 0 ? splitTotal : onlinePaidBRL + counterDueBRL || amountBRL).toFixed(2)
  );

  if (isCancelled) {
    return {
      eligibleForPurchase: false,
      eligibleForReservationConfirmed: false,
      reason: 'RESERVATION_CANCELLED',
      grossReservationBRL,
      onlinePaidBRL,
      counterDueBRL,
      attributedRevenueBRL: 0,
      currency: 'BRL',
      paymentState: 'CANCELLED',
    };
  }

  if (ctx.isSandbox) {
    return {
      eligibleForPurchase: false,
      eligibleForReservationConfirmed: false,
      reason: 'SANDBOX_TRANSACTION',
      grossReservationBRL,
      onlinePaidBRL,
      counterDueBRL,
      attributedRevenueBRL: 0,
      currency: 'BRL',
      paymentState: 'SANDBOX',
    };
  }

  if (method === 'BALCAO') {
    const allowCounterAsPurchase = ctx.countCounterAsPurchase === true;
    return {
      eligibleForPurchase: allowCounterAsPurchase && grossReservationBRL > 0,
      eligibleForReservationConfirmed: true,
      reason: allowCounterAsPurchase ? 'COUNTER_COUNTED_AS_PURCHASE' : 'COUNTER_PAY_AT_PICKUP_NO_PREPAID_REVENUE',
      grossReservationBRL,
      onlinePaidBRL: 0,
      counterDueBRL,
      attributedRevenueBRL: allowCounterAsPurchase ? grossReservationBRL : 0,
      currency: 'BRL',
      paymentState: 'COUNTER_RESERVED',
    };
  }

  if (method === 'PIX') {
    const cieloStatus = ctx.cieloPaymentStatus;
    if (resStatus === 'PENDING_PIX' || (cieloStatus !== undefined && cieloStatus !== null && cieloStatus !== 2 && cieloStatus !== 1)) {
      const state = cieloStatus === 3 || cieloStatus === 10 || cieloStatus === 13 ? 'DECLINED' : 'PENDING';
      return {
        eligibleForPurchase: false,
        eligibleForReservationConfirmed: false,
        reason: state === 'DECLINED' ? 'PIX_DECLINED_OR_ABORTED' : 'PIX_PENDING_PAYMENT',
        grossReservationBRL,
        onlinePaidBRL: 0,
        counterDueBRL,
        attributedRevenueBRL: 0,
        currency: 'BRL',
        paymentState: state,
      };
    }

    if (onlinePaidBRL <= 0) {
      return {
        eligibleForPurchase: false,
        eligibleForReservationConfirmed: false,
        reason: 'ZERO_OR_INVALID_AMOUNT',
        grossReservationBRL,
        onlinePaidBRL: 0,
        counterDueBRL,
        attributedRevenueBRL: 0,
        currency: 'BRL',
        paymentState: 'PENDING',
      };
    }

    return {
      eligibleForPurchase: true,
      eligibleForReservationConfirmed: true,
      reason: 'PIX_CONFIRMED',
      grossReservationBRL,
      onlinePaidBRL,
      counterDueBRL,
      attributedRevenueBRL: onlinePaidBRL,
      currency: 'BRL',
      paymentState: 'CAPTURED',
    };
  }

  if (method === 'CREDIT') {
    const cieloStatus = ctx.cieloPaymentStatus;
    if (cieloStatus === 1) {
      // Cielo Status 1 = Authorized, Status 2 = PaymentConfirmed (Capturado).
      return {
        eligibleForPurchase: false,
        eligibleForReservationConfirmed: true,
        reason: 'PAYMENT_AUTHORIZED_NOT_CAPTURED',
        grossReservationBRL,
        onlinePaidBRL: 0,
        counterDueBRL,
        attributedRevenueBRL: 0,
        currency: 'BRL',
        paymentState: 'AUTHORIZED_NOT_CAPTURED',
      };
    }
    if (cieloStatus !== undefined && cieloStatus !== null && cieloStatus !== 2) {
      return {
        eligibleForPurchase: false,
        eligibleForReservationConfirmed: false,
        reason: 'PAYMENT_DECLINED_OR_NOT_CAPTURED',
        grossReservationBRL,
        onlinePaidBRL: 0,
        counterDueBRL,
        attributedRevenueBRL: 0,
        currency: 'BRL',
        paymentState: 'DECLINED',
      };
    }
    if (onlinePaidBRL <= 0) {
      return {
        eligibleForPurchase: false,
        eligibleForReservationConfirmed: false,
        reason: 'ZERO_OR_INVALID_AMOUNT',
        grossReservationBRL,
        onlinePaidBRL: 0,
        counterDueBRL,
        attributedRevenueBRL: 0,
        currency: 'BRL',
        paymentState: 'DECLINED',
      };
    }

    return {
      eligibleForPurchase: true,
      eligibleForReservationConfirmed: true,
      reason: 'CREDIT_CAPTURED',
      grossReservationBRL,
      onlinePaidBRL,
      counterDueBRL,
      attributedRevenueBRL: onlinePaidBRL,
      currency: 'BRL',
      paymentState: 'CAPTURED',
    };
  }

  if (method === 'VOUCHER') {
    return {
      eligibleForPurchase: false,
      eligibleForReservationConfirmed: true,
      reason: 'INTERNAL_ADMIN_VOUCHER',
      grossReservationBRL,
      onlinePaidBRL: 0,
      counterDueBRL,
      attributedRevenueBRL: 0,
      currency: 'BRL',
      paymentState: 'COUNTER_RESERVED',
    };
  }

  return {
    eligibleForPurchase: false,
    eligibleForReservationConfirmed: false,
    reason: 'UNKNOWN_PAYMENT_METHOD',
    grossReservationBRL,
    onlinePaidBRL: 0,
    counterDueBRL,
    attributedRevenueBRL: 0,
    currency: 'BRL',
    paymentState: 'DECLINED',
  };
}
