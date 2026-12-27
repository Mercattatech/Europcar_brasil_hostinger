import { computeReservationMetrics } from '@/lib/europcar/reservationMetrics';

export interface ReportRowMetrics {
  amountBRL: number;
  amountEUR: number;
  onlinePaidBRL: number;
  counterDueBRL: number;
  totalGeralBRL: number;
  currencyLocal: string;
  isCancelled: boolean;
  isPendingPix: boolean;
  isActive: boolean;
  paymentMethod: 'PIX' | 'CREDIT' | 'BALCAO' | 'VOUCHER' | 'UNKNOWN';
  isPrepaid: boolean;
  isCounter: boolean;
  isPixPaid: boolean;
  isCreditCard: boolean;
  isVoucher: boolean;
  days: number;
  opStatus: string;
}

export interface ReportRowItem {
  id: string;
  resNumber: string | null;
  createdAt: string;
  createdAtMs: number;
  status: string;
  operationalStatus: string | null;
  nome: string;
  sobrenome: string;
  email: string;
  cpf: string;
  pickupDate: string;
  pickupTime: string;
  returnDate: string;
  returnTime: string;
  pickupStation: string;
  returnStation: string;
  carCategorySample: string;
  carCategoryName: string;
  carCategoryCode: string;
  exchangeRate: string | null;
  contractID: string;
  paymentMethodRaw: string | null;
  metrics: ReportRowMetrics;
}

export interface ReportSummary {
  totalFiltered: number;
  activeCount: number;
  pendingPixCount: number;
  cancelledCount: number;
  targetCount: number;
  totalActiveBRL: number;
  totalActiveEUR: number;
  currencyTotalsEntries: [string, { total: number; count: number }][];
  totalActiveDays: number;
  totalActivePixBRL: number;
  totalActiveCreditBRL: number;
  totalActiveCounterBRL: number;
  totalActiveVoucherBRL: number;
  countActivePix: number;
  countActiveCredit: number;
  countActiveCounter: number;
  countActiveVoucher: number;
  totalCancelledBRL: number;
  totalCancelledEUR: number;
  totalPendingPixBRL: number;
  countMomentary: number;
  countCheckedOut: number;
}

export interface ReportFilterOptions {
  status?: string | null;
  operationalStatus?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  page?: number;
  pageSize?: number;
}

export interface ReportResult {
  items: ReportRowItem[];
  summary: ReportSummary;
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

function parseJsonSafe(raw: any): any {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return raw;
}

export function buildPreparedReportRow(rawRow: any, parsedCustomerData?: any): ReportRowItem {
  const parsed = parsedCustomerData !== undefined ? parseJsonSafe(parsedCustomerData) : parseJsonSafe(rawRow?.customerData);
  const booking = parsed?.booking || parsed?.bookingData || {};
  const car = booking?.car || {};
  const m = computeReservationMetrics(rawRow, parsed);

  const createdAtDate = rawRow?.createdAt instanceof Date ? rawRow.createdAt : new Date(rawRow?.createdAt || Date.now());
  const createdAtMs = Number.isFinite(createdAtDate.getTime()) ? createdAtDate.getTime() : 0;
  const createdAtIso = Number.isFinite(createdAtDate.getTime()) ? createdAtDate.toISOString() : '';

  const pmRaw = parsed?.paymentMethod ?? parsed?.paymentData?.method ?? null;
  const paymentMethodRaw = pmRaw ? String(pmRaw).trim().toUpperCase() : null;

  const pickupStation = String(booking?.pickupStation || '').trim();
  const returnStation = String(booking?.returnStation || pickupStation).trim();

  return {
    id: String(rawRow?.id || ''),
    resNumber: rawRow?.resNumber ? String(rawRow.resNumber) : null,
    createdAt: createdAtIso,
    createdAtMs,
    status: String(rawRow?.status || ''),
    operationalStatus: rawRow?.operationalStatus !== null && rawRow?.operationalStatus !== undefined
      ? String(rawRow.operationalStatus)
      : null,
    nome: String(parsed?.nome || ''),
    sobrenome: String(parsed?.sobrenome || ''),
    email: String(parsed?.email || ''),
    cpf: String(parsed?.cpf || ''),
    pickupDate: String(booking?.pickupDate || ''),
    pickupTime: String(booking?.pickupTime || ''),
    returnDate: String(booking?.returnDate || ''),
    returnTime: String(booking?.returnTime || ''),
    pickupStation,
    returnStation,
    carCategorySample: String(car?.carCategorySample || ''),
    carCategoryName: String(car?.carCategoryName || ''),
    carCategoryCode: String(car?.carCategoryCode || ''),
    exchangeRate: car?.exchangeRate !== null && car?.exchangeRate !== undefined && car?.exchangeRate !== ''
      ? String(car.exchangeRate)
      : null,
    contractID: String(parsed?.contractID || booking?.contractID || ''),
    paymentMethodRaw,
    metrics: {
      amountBRL: m.amountBRL,
      amountEUR: m.amountEUR,
      onlinePaidBRL: m.onlinePaidBRL ?? 0,
      counterDueBRL: m.counterDueBRL ?? 0,
      totalGeralBRL: m.totalGeralBRL ?? m.amountBRL,
      currencyLocal: m.currencyLocal || 'EUR',
      isCancelled: m.isCancelled,
      isPendingPix: m.isPendingPix,
      isActive: m.isActive,
      paymentMethod: m.paymentMethod,
      isPrepaid: m.isPrepaid,
      isCounter: m.isCounter,
      isPixPaid: m.isPixPaid,
      isCreditCard: m.isCreditCard,
      isVoucher: m.isVoucher,
      days: m.days,
      opStatus: m.opStatus,
    },
  };
}

function parseFilterDateBound(raw: string | null | undefined, endOfDay: boolean): number | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s)
    ? new Date(`${s}T${endOfDay ? '23:59:59.999' : '00:00:00'}-03:00`)
    : new Date(s);
  const ms = d.getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function filterAndSummarizeReportRows(
  rows: ReportRowItem[],
  filters: ReportFilterOptions = {}
): ReportResult {
  const statusFilter = String(filters.status || 'ALL').trim();
  const opStatusFilter = String(filters.operationalStatus || 'ALL').trim();
  const startMs = parseFilterDateBound(filters.startDate, false);
  const endMs = parseFilterDateBound(filters.endDate, true);

  const page = Math.max(1, Number.isFinite(Number(filters.page)) ? Math.floor(Number(filters.page)) : 1);
  const rawPageSize = Number(filters.pageSize);
  const pageSize = Math.min(200, Math.max(1, Number.isFinite(rawPageSize) && rawPageSize > 0 ? Math.floor(rawPageSize) : 50));

  const filtered: ReportRowItem[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];

    // Date bounds (BRT)
    if (startMs !== null && r.createdAtMs < startMs) continue;
    if (endMs !== null && r.createdAtMs > endMs) continue;

    // Payment / reservation status filter (matches /api/admin/reservations and /export)
    if (statusFilter && statusFilter !== 'ALL') {
      if (statusFilter === 'CANCELLED') {
        if (r.status !== 'CANCELLED' && r.status !== 'CANCELLED_GREENWAY') continue;
      } else if (statusFilter === 'PIX_PAID') {
        const okStatus = r.status === 'CONFIRMED_PREPAID' || r.status === 'CONFIRMED' || r.status === 'ON_REQUEST';
        if (!okStatus || r.paymentMethodRaw !== 'PIX') continue;
      } else if (statusFilter === 'CREDIT_CARD') {
        if (r.status !== 'CONFIRMED_PREPAID' || r.paymentMethodRaw === 'PIX') continue;
      } else {
        if (r.status !== statusFilter) continue;
      }
    }

    // Operational status filter
    if (opStatusFilter && opStatusFilter !== 'ALL') {
      const rawOp = r.operationalStatus ? r.operationalStatus.toUpperCase() : null;
      if (opStatusFilter === 'R') {
        if (rawOp !== null && rawOp !== 'R') continue;
      } else if (opStatusFilter === 'ACTIVE') {
        if (rawOp !== null && rawOp !== 'R' && rawOp !== 'S' && rawOp !== 'CF') continue;
      } else if (opStatusFilter === 'DONE') {
        if (rawOp !== 'CC' && rawOp !== 'CP' && rawOp !== 'CO' && rawOp !== 'TD' && rawOp !== 'NS') continue;
      } else {
        if (rawOp !== opStatusFilter) continue;
      }
    }

    filtered.push(r);
  }

  const isPendingPixFilter = statusFilter === 'PENDING_PIX';
  const isCancelledFilter = statusFilter === 'CANCELLED';

  let activeCount = 0;
  let pendingPixCount = 0;
  let cancelledCount = 0;
  let targetCount = 0;
  let totalActiveBRL = 0;
  let totalActiveEUR = 0;
  let totalActiveDays = 0;
  let totalActivePixBRL = 0;
  let totalActiveCreditBRL = 0;
  let totalActiveCounterBRL = 0;
  let totalActiveVoucherBRL = 0;
  let countActivePix = 0;
  let countActiveCredit = 0;
  let countActiveCounter = 0;
  let countActiveVoucher = 0;
  let totalCancelledBRL = 0;
  let totalCancelledEUR = 0;
  let totalPendingPixBRL = 0;
  let countMomentary = 0;
  let countCheckedOut = 0;

  const totalsByCurrency: Record<string, { total: number; count: number }> = {};

  for (let i = 0; i < filtered.length; i++) {
    const m = filtered[i].metrics;

    if (m.isActive) {
      activeCount++;
      if (m.opStatus === 'R' || m.opStatus === 'S' || m.opStatus === 'CF') countMomentary++;
      if (m.opStatus === 'CO') countCheckedOut++;
    }
    if (m.isPendingPix) {
      pendingPixCount++;
      totalPendingPixBRL += m.amountBRL;
    }
    if (m.isCancelled) {
      cancelledCount++;
      totalCancelledBRL += m.amountBRL;
      totalCancelledEUR += m.amountEUR;
    }

    const inTarget = isPendingPixFilter
      ? m.isPendingPix
      : isCancelledFilter
      ? m.isCancelled
      : m.isActive;

    if (inTarget) {
      targetCount++;
      totalActiveBRL += m.amountBRL;
      totalActiveEUR += m.amountEUR;
      totalActiveDays += m.days;

      const cur = (m.currencyLocal || 'EUR').toUpperCase();
      if (!totalsByCurrency[cur]) totalsByCurrency[cur] = { total: 0, count: 0 };
      totalsByCurrency[cur].total += m.amountEUR || 0;
      totalsByCurrency[cur].count += 1;

      if (m.isPixPaid || (isPendingPixFilter && m.isPendingPix)) {
        countActivePix++;
        totalActivePixBRL += m.onlinePaidBRL || m.amountBRL;
      }
      if (m.isCreditCard) {
        countActiveCredit++;
        totalActiveCreditBRL += m.onlinePaidBRL || m.amountBRL;
      }
      totalActiveCounterBRL += m.isCounter ? m.totalGeralBRL : (m.counterDueBRL || 0);
      if (m.isCounter) countActiveCounter++;
      if (m.isVoucher) {
        countActiveVoucher++;
        totalActiveVoucherBRL += m.amountBRL;
      }
    }
  }

  const currencyTotalsEntries = Object.entries(totalsByCurrency).sort((a, b) => b[1].total - a[1].total);

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const items = filtered.slice(startIdx, startIdx + pageSize);

  return {
    items,
    summary: {
      totalFiltered: total,
      activeCount,
      pendingPixCount,
      cancelledCount,
      targetCount,
      totalActiveBRL,
      totalActiveEUR,
      currencyTotalsEntries,
      totalActiveDays,
      totalActivePixBRL,
      totalActiveCreditBRL,
      totalActiveCounterBRL,
      totalActiveVoucherBRL,
      countActivePix,
      countActiveCredit,
      countActiveCounter,
      countActiveVoucher,
      totalCancelledBRL,
      totalCancelledEUR,
      totalPendingPixBRL,
      countMomentary,
      countCheckedOut,
    },
    page: safePage,
    pageSize,
    total,
    totalPages,
  };
}
