// Strict validation for values that get interpolated directly into XRS XML
// requests (date="${...}" time="${...}"). Client-side checks (input maxlength,
// onChange guards) can always be bypassed by calling these API routes
// directly, so every route that builds XML from these fields must validate
// here first — an unvalidated string can break the XML attribute it's
// injected into or smuggle extra attributes/nodes into the request.

const DATE_RE = /^\d{8}$/;              // YYYYMMDD, as sent to <checkout/checkin date="...">
const TIME_RE = /^([01]\d|2[0-3])[0-5]\d$/; // HHMM, 0000–2359

export function isValidXRSDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const year  = parseInt(value.slice(0, 4), 10);
  const month = parseInt(value.slice(4, 6), 10);
  const day   = parseInt(value.slice(6, 8), 10);
  if (year < 2000 || year > 2099) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  return true;
}

export function isValidXRSTime(value: unknown): value is string {
  return typeof value === 'string' && TIME_RE.test(value);
}

const STATION_RE = /^[A-Z0-9]{5,8}$/; // Ex.: GRUO02, LIST01, FCOT01, MXPT01, OPOST01
const CATEGORY_RE = /^[A-Z0-9]{4}$/;  // ACRISS 4 chars (ex.: ECMR, CDMR, LVAR)

export function isValidXRSStation(value: unknown): value is string {
  return typeof value === 'string' && STATION_RE.test(value.trim().toUpperCase());
}

export function isValidXRSCategory(value: unknown): value is string {
  return typeof value === 'string' && CATEGORY_RE.test(value.trim().toUpperCase());
}

const BLOCKED_EMAIL_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'teste.com',
  'localhost',
  'invalid',
  'mailinator.com',
  'guerrillamail.com',
  'tempmail.com',
  '10minutemail.com',
  'yopmail.com',
  'sharklasers.com',
  'trashmail.com',
]);

/** Bloqueia domínios RFC 2606 / descartáveis / probes automatizados (ex.: @example.com, probe.*@). */
export function isBlockedTestEmail(value: unknown): boolean {
  if (typeof value !== 'string') return true;
  const clean = value.trim().toLowerCase();
  const atIdx = clean.lastIndexOf('@');
  if (atIdx <= 0 || atIdx === clean.length - 1) return true;
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  if (!domain.includes('.')) return true;
  if (BLOCKED_EMAIL_DOMAINS.has(domain)) return true;
  if (
    domain.endsWith('.example') ||
    domain.endsWith('.invalid') ||
    domain.endsWith('.localhost') ||
    domain.endsWith('.test')
  ) {
    return true;
  }
  if (/^(probe[._-]|teste?\.probe)/.test(local)) return true;
  return false;
}

/** Detecta telefones claramente fictícios usados por robôs/probes (ex.: 11999990000, 00000000). */
export function isFakePhone(value: unknown): boolean {
  if (typeof value !== 'string') return true;
  const digits = value.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 16) return true;
  const tail9 = digits.slice(-9);
  const tail8 = digits.slice(-8);
  if (tail9 === '999990000' || tail9 === '123456789' || tail8 === '12345678') return true;
  if (/^(\d)\1{7}$/.test(tail8)) return true;
  return false;
}
