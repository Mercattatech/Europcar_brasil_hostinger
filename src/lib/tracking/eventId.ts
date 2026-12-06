import crypto from 'node:crypto';

function normalizeIdPart(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 80);
}

export function makeCheckoutEventId(journeyId: string): string {
  return `checkout:${normalizeIdPart(journeyId)}`;
}

export function makePurchaseEventId(transactionId: string): string {
  return `purchase:${normalizeIdPart(transactionId)}`;
}

export function makeReservationEventId(resNumber: string): string {
  return `reservation:${normalizeIdPart(resNumber)}`;
}

export function makeAbandonmentEventId(journeyId: string, episode: number = 1): string {
  return `abandonment:${normalizeIdPart(journeyId)}:${Math.max(1, Math.floor(episode))}`;
}

export function makeCancellationEventId(resNumber: string): string {
  return `cancellation:${normalizeIdPart(resNumber)}`;
}

export function makeRefundEventId(refundKey: string): string {
  return `refund:${normalizeIdPart(refundKey)}`;
}

export function makeFunnelEventId(stepName: string, sessionId: string, qualifier?: string): string {
  const base = `${normalizeIdPart(stepName)}:${normalizeIdPart(sessionId)}`;
  return qualifier ? `${base}:${normalizeIdPart(qualifier)}` : base;
}

export function makeOutboxDedupeKey(destination: string, eventName: string, eventId: string): string {
  return `${destination}:${eventName}:${eventId}`.slice(0, 190);
}

function getConversionTokenSecret(): string {
  return (
    process.env.TRACKING_SIGNING_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    'europcar-tracking-fallback-dev-only-secret'
  );
}

export interface SignedConversionPayload {
  resNumber: string;
  merchantOrderId: string;
  issuedAt: number;
}

export function signConversionToken(params: {
  resNumber: string;
  merchantOrderId: string;
  issuedAt?: number;
}): string {
  const issuedAt = params.issuedAt ?? Date.now();
  const payload = `${params.resNumber}|${params.merchantOrderId}|${issuedAt}`;
  const sig = crypto
    .createHmac('sha256', getConversionTokenSecret())
    .update(payload)
    .digest('hex');
  return Buffer.from(`${payload}|${sig}`, 'utf8').toString('base64url');
}

export function verifyConversionToken(
  token: string | null | undefined,
  expectedResNumber: string,
  maxAgeMs: number = 24 * 60 * 60 * 1000
): { valid: boolean; merchantOrderId?: string; reason?: string } {
  if (!token || !expectedResNumber) {
    return { valid: false, reason: 'MISSING_TOKEN_OR_RESNUMBER' };
  }

  try {
    const decoded = Buffer.from(token, 'base64url').toString('utf8');
    const parts = decoded.split('|');
    if (parts.length !== 4) {
      return { valid: false, reason: 'INVALID_TOKEN_FORMAT' };
    }
    const [resNumber, merchantOrderId, issuedAtStr, sigHex] = parts;
    if (resNumber !== expectedResNumber) {
      return { valid: false, reason: 'RESNUMBER_MISMATCH' };
    }

    const issuedAt = Number(issuedAtStr);
    if (!Number.isFinite(issuedAt) || Date.now() - issuedAt > maxAgeMs) {
      return { valid: false, reason: 'TOKEN_EXPIRED' };
    }

    const expectedSig = crypto
      .createHmac('sha256', getConversionTokenSecret())
      .update(`${resNumber}|${merchantOrderId}|${issuedAtStr}`)
      .digest('hex');

    const a = Buffer.from(sigHex, 'hex');
    const b = Buffer.from(expectedSig, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { valid: false, reason: 'SIGNATURE_INVALID' };
    }

    return { valid: true, merchantOrderId };
  } catch {
    return { valid: false, reason: 'TOKEN_DECODE_ERROR' };
  }
}
