"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";

type PaymentFilter = "ALL" | "ONLINE" | "CREDIT_CARD" | "PIX" | "BALCAO" | "PIX_PENDING";
type CheckoutFilter = "ALL" | "CHECKED_OUT" | "NOT_CHECKED_OUT";
type DateField = "createdAt" | "pickupDate";
type NetStatusFilter = "ALL" | "AVAILABLE" | "UNAVAILABLE";
type AuditFilter = "ALL" | "ETO" | "POA" | "MATCH" | "DIVERGENT";

interface ChargeLine {
  chrgTy: string;
  auxK: string;
  chrgTyDesc: string;
  chrgPct: number | null;
  price: number;
  priceInBookingCurrency: number;
  payerSide: "online" | "counter";
  businessAccount: string | null;
  dvrName: string | null;
}

interface PayerItem {
  side: "online" | "counter";
  businessAccount: string | null;
  dvrName: string | null;
  dueLocal: number;
  dueBrl: number;
}

interface InsuranceItem {
  code: string;
  descr: string;
  type: string;
  dailyPrice: number | null;
  dailyPriceBrl: number | null;
  rentalPriceAI: number | null;
  rentalPriceBrlAI: number | null;
  excessLocal: number | null;
  excessBrl: number | null;
}

interface EquipmentItem {
  code: string;
  descr: string;
  qty: number;
  type: string;
  dailyPrice: number | null;
  dailyPriceBrl: number | null;
  rentalPriceAI: number | null;
  rentalPriceBrlAI: number | null;
}

interface XrsBreakdown {
  source: string;
  capturedAt: string;
  netAvailable: boolean;
  reason?: string;
  xrsStatusCode: string | null;
  quoteRaw: Record<string, string | null>;
  chargeLines: ChargeLine[];
  payers: PayerItem[];
  onlineDueLocal: number | null;
  onlineDueBrl: number | null;
  counterDueLocal: number | null;
  counterDueBrl: number | null;
  includedInsurances: InsuranceItem[];
  mandatoryInsurances: InsuranceItem[];
  optionalInsurances: InsuranceItem[];
  equipments: EquipmentItem[];
}

interface ReservationRow {
  id: string;
  resNumber: string | null;
  merchantOrderId: string;
  status: string;
  operationalStatus: string;
  checkedOut: boolean;
  createdAt: string;
  createdAtIsoBrt: string;
  pickupDate: string | null;
  returnDate: string | null;
  pickupStation: string | null;
  returnStation: string | null;
  contractID: string | null;
  tarifa: string | null;
  isPoa: boolean;
  carCategory: string | null;
  couponCode: string | null;
  couponDiscountBrl: number;
  customerName: string;
  customerEmail: string;
  tipoPagamento: string;
  geraComissao: boolean;
  cieloPaidBrl: number;
  hasNet: boolean;
  originalXrsBrl: number | null;
  originalXrsLocal: number | null;
  netCurrency: string | null;
  exchangeRate: number | null;
  markupBaseBrl: number | null;
  noMarkupItemsBrl: number;
  clientTotalBrl: number | null;
  markupRealBrl: number | null;
  markupBeforeCouponBrl: number | null;
  markupRealPercent: number | null;
  markupBeforeCouponPercent: number | null;
  adminMarkupPercent: number | null;
  expectedMarkupBrl: number | null;
  diffPercentPoints: number | null;
  auditStatus: "POA_NO_MARKUP" | "NET_UNAVAILABLE" | "MATCH" | "DIVERGENT" | "NO_ADMIN_RECORD";
  divergenceReasonCode?: string;
  divergenceShortLabel?: string | null;
  divergenceExplanation?: string | null;
  baseComissaoBrl: number | null;
  comissaoBrl: number;
  hasBasicRental: boolean;
  basicRentalLocal: number | null;
  basicRentalBrl: number | null;
  basicRentalDiscountBrl: number;
  europcarPoaEligible: boolean;
  europcarPoaComissaoLocal: number | null;
  europcarPoaComissaoBrl: number;
  xrsBasePriceLocal: number | null;
  xrsBasePriceBrl: number | null;
  optionalTotalBrl: number;
  onlineDueBrl: number | null;
  counterDueBrl: number | null;
  xrsSource: string | null;
  xrsBreakdown: XrsBreakdown | null;
}

const OP_STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  R: { label: "R - On Request", cls: "bg-yellow-500/15 text-yellow-300 border-yellow-500/30" },
  S: { label: "S - Sold", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
  CF: { label: "CF - Confirmed", cls: "bg-blue-500/15 text-blue-300 border-blue-500/30" },
  CO: { label: "CO - Check-out feito", cls: "bg-purple-500/20 text-purple-300 border-purple-500/40" },
  CC: { label: "CC - Cancelled", cls: "bg-red-500/15 text-red-300 border-red-500/30" },
  CP: { label: "CP - Cancelled Prepaid", cls: "bg-orange-500/15 text-orange-300 border-orange-500/30" },
  TD: { label: "TD - Turn Down", cls: "bg-gray-600/20 text-gray-300 border-gray-500/30" },
  NS: { label: "NS - No Show", cls: "bg-gray-600/20 text-gray-400 border-gray-500/30" },
};

const PAYMENT_OPTIONS: { key: PaymentFilter; label: string; cls: string; activeCls: string }[] = [
  { key: "ALL", label: "Todas", cls: "text-gray-300 border-gray-700 bg-gray-800/60", activeCls: "text-white border-white bg-gray-700" },
  { key: "ONLINE", label: "Cartão + PIX", cls: "text-teal-300 border-teal-800 bg-teal-950/40", activeCls: "text-white border-teal-400 bg-teal-700" },
  { key: "CREDIT_CARD", label: "Cartão Crédito", cls: "text-blue-300 border-blue-800 bg-blue-950/40", activeCls: "text-white border-blue-400 bg-blue-700" },
  { key: "PIX", label: "PIX (Pago)", cls: "text-emerald-300 border-emerald-800 bg-emerald-950/40", activeCls: "text-white border-emerald-400 bg-emerald-700" },
  { key: "BALCAO", label: "Balcão (POA)", cls: "text-amber-300 border-amber-800 bg-amber-950/40", activeCls: "text-white border-amber-400 bg-amber-700" },
  { key: "PIX_PENDING", label: "PIX Pendente", cls: "text-orange-300 border-orange-800 bg-orange-950/40", activeCls: "text-white border-orange-400 bg-orange-700" },
];

const CHECKOUT_OPTIONS: { key: CheckoutFilter; label: string }[] = [
  { key: "ALL", label: "Todos (Check-out)" },
  { key: "CHECKED_OUT", label: "Check-out feito (CO)" },
  { key: "NOT_CHECKED_OUT", label: "Ainda não retirou" },
];

const AUDIT_OPTIONS: { key: AuditFilter; label: string }[] = [
  { key: "ALL", label: "Todas tarifas" },
  { key: "ETO", label: "Somente ETO (c/ markup)" },
  { key: "POA", label: "Somente POA (0% markup)" },
  { key: "MATCH", label: "✓ % Bate c/ Admin" },
  { key: "DIVERGENT", label: "⚠ % Diverge do Admin" },
];

function fmtBrl(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function fmtMoney(v: number | null | undefined, currency: string | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const cur = (currency || "").toUpperCase();
  const numStr = v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (!cur) return numStr;
  if (cur === "BRL") return `R$ ${numStr}`;
  return `${cur} ${numStr}`;
}

function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

function toISODate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function formatDateBr(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export default function PainelComissoesXrsPage() {
  const [rows, setRows] = useState<ReservationRow[]>([]);
  const [stations, setStations] = useState<string[]>([]);
  const [rate, setRate] = useState<number>(0);
  const [totals, setTotals] = useState<any>(null);
  const [totalRecordsInDb, setTotalRecordsInDb] = useState<number>(0);

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");

  // Filtros
  const [dateField, setDateField] = useState<DateField>("createdAt");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [stationFilter, setStationFilter] = useState<string>("ALL");
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>("ALL");
  const [checkoutFilter, setCheckoutFilter] = useState<CheckoutFilter>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("NOT_CANCELLED");
  const [netStatusFilter, setNetStatusFilter] = useState<NetStatusFilter>("ALL");
  const [auditFilter, setAuditFilter] = useState<AuditFilter>("ALL");
  const [searchText, setSearchText] = useState<string>("");

  // Paginação
  const [page, setPage] = useState<number>(1);
  const [pageSize] = useState<number>(25);
  const [pagination, setPagination] = useState<{
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  }>({ page: 1, pageSize: 25, totalItems: 0, totalPages: 1 });

  // Detalhes expansíveis XRS e explicação de divergência
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [openDivergenceId, setOpenDivergenceId] = useState<string | null>(null);
  const [showAuditHelp, setShowAuditHelp] = useState<boolean>(false);

  // Backfill histórico
  const [backfillCounts, setBackfillCounts] = useState<{
    total: number;
    withNet: number;
    pending: number;
    netUnavailable: number;
    checkedOutCount: number;
  } | null>(null);
  const [backfilling, setBackfilling] = useState<boolean>(false);
  const [backfillMsg, setBackfillMsg] = useState<string>("");
  const stopBackfillRef = useRef<boolean>(false);

  const buildFilterParams = useCallback(() => {
    const params = new URLSearchParams();
    params.set("dateField", dateField);
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);
    if (stationFilter !== "ALL") params.set("station", stationFilter);
    if (paymentFilter !== "ALL") params.set("payment", paymentFilter);
    if (checkoutFilter !== "ALL") params.set("checkout", checkoutFilter);
    if (statusFilter) params.set("status", statusFilter);
    if (netStatusFilter !== "ALL") params.set("netStatus", netStatusFilter);
    if (auditFilter !== "ALL") params.set("audit", auditFilter);
    if (searchText.trim()) params.set("q", searchText.trim());
    return params;
  }, [
    dateField,
    startDate,
    endDate,
    stationFilter,
    paymentFilter,
    checkoutFilter,
    statusFilter,
    netStatusFilter,
    auditFilter,
    searchText,
  ]);

  const fetchBackfillStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/comissoes-xrs/backfill");
      if (res.ok) {
        const d = await res.json();
        setBackfillCounts(d);
      }
    } catch {
      /* silencioso */
    }
  }, []);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = buildFilterParams();
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));

      const res = await fetch(`/api/admin/comissoes-xrs?${params.toString()}`);
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        setError(errData?.error || `Erro HTTP ${res.status} ao carregar relatório`);
        return;
      }
      const d = await res.json();
      if (d.error) {
        setError(d.error);
      } else {
        setRows(Array.isArray(d.reservations) ? d.reservations : []);
        setStations(Array.isArray(d.stations) ? d.stations : []);
        setRate(Number(d.rate || 0));
        setTotals(d.totals || null);
        setTotalRecordsInDb(Number(d.totalRecordsInDb || 0));
        if (d.pagination) setPagination(d.pagination);
      }
    } catch {
      setError("Erro de conexão com o servidor");
    } finally {
      setLoading(false);
    }
  }, [buildFilterParams, page, pageSize]);

  useEffect(() => {
    setPage(1);
  }, [dateField, startDate, endDate, stationFilter, paymentFilter, checkoutFilter, statusFilter, netStatusFilter, auditFilter, searchText]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  useEffect(() => {
    fetchBackfillStatus();
  }, [fetchBackfillStatus]);

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const runBackfill = async (mode: "pending" | "missing_xrs" | "all", useXrsFallback = false) => {
    stopBackfillRef.current = false;
    setBackfilling(true);
    let processedTotal = 0;
    let fromLog = 0;
    let fromXrs = 0;
    let unavail = 0;
    let checkoutSynced = 0;
    let offset = 0;
    const batchSize = mode === "missing_xrs" ? 4 : 10;
    const modeLabel =
      mode === "pending"
        ? "pendentes (LogXRS rápido)"
        : mode === "missing_xrs"
          ? "faltantes no XRS + Check-out"
          : "todas via LogXRS";

    try {
      for (let i = 0; i < 400; i++) {
        if (stopBackfillRef.current) {
          setBackfillMsg(
            `Pausado pelo usuário após ${processedTotal} reservas (${fromLog} LogXRS · ${fromXrs} XRS · ${unavail} indisponíveis · ${checkoutSynced} check-outs atualizados).`
          );
          break;
        }

        setBackfillMsg(
          `Processando ${modeLabel}... ${processedTotal} analisadas | ${fromLog} LogXRS · ${fromXrs} XRS · ${unavail} indisponíveis · ${checkoutSynced} check-outs`
        );

        let d: any = null;
        let lastErr = "";

        for (let attempt = 1; attempt <= 3; attempt++) {
          if (stopBackfillRef.current) break;
          try {
            const res = await fetch("/api/admin/comissoes-xrs/backfill", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ mode, useXrsFallback, batchSize, offset }),
            });
            const body = await res.json().catch(() => null);
            if (res.ok && body && !body.error) {
              d = body;
              break;
            }
            lastErr = body?.error || `HTTP ${res.status}`;
            if (res.status < 500 && res.status !== 429) break;
          } catch (e: any) {
            lastErr = e?.message || "Erro de rede";
          }
          if (attempt < 3) {
            setBackfillMsg(`Instabilidade temporária (${lastErr}). Tentando novamente (${attempt}/3)...`);
            await sleep(2000);
          }
        }

        if (!d) {
          setBackfillMsg(
            `Interrompido após ${processedTotal} reservas (${lastErr}). Você pode retomar a qualquer momento.`
          );
          break;
        }

        processedTotal += d.processed || 0;
        fromLog += d.filledFromLog || 0;
        fromXrs += d.filledFromXrs || 0;
        unavail += d.markedUnavailable || 0;
        checkoutSynced += d.checkoutSynced || 0;
        offset = d.nextOffset || 0;

        if ((d.remaining || 0) <= 0 || (d.processed || 0) === 0) {
          setBackfillMsg(
            `Concluído (${modeLabel}): ${processedTotal} processadas (${fromLog} via LogXRS, ${fromXrs} via XRS, ${unavail} net indisponível, ${checkoutSynced} status de check-out sincronizados).`
          );
          break;
        }
      }
    } finally {
      setBackfilling(false);
      await Promise.all([fetchReport(), fetchBackfillStatus()]);
    }
  };

  const applyDatePreset = (preset: "today" | "7d" | "30d" | "month" | "lastMonth" | "all") => {
    const now = new Date();
    if (preset === "all") {
      setStartDate("");
      setEndDate("");
      return;
    }
    if (preset === "today") {
      const iso = toISODate(now);
      setStartDate(iso);
      setEndDate(iso);
      return;
    }
    if (preset === "7d") {
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      setStartDate(toISODate(start));
      setEndDate(toISODate(now));
      return;
    }
    if (preset === "30d") {
      const start = new Date(now);
      start.setDate(now.getDate() - 29);
      setStartDate(toISODate(start));
      setEndDate(toISODate(now));
      return;
    }
    if (preset === "month") {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      setStartDate(toISODate(start));
      setEndDate(toISODate(now));
      return;
    }
    if (preset === "lastMonth") {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      setStartDate(toISODate(start));
      setEndDate(toISODate(end));
    }
  };

  const exportCsv = () => {
    const params = buildFilterParams();
    params.set("export", "csv");
    window.location.href = `/api/admin/comissoes-xrs?${params.toString()}`;
  };

  const exportPoaCsv = () => {
    const params = buildFilterParams();
    params.set("export", "csv_poa");
    window.location.href = `/api/admin/comissoes-xrs?${params.toString()}`;
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const showingFrom = pagination.totalItems === 0 ? 0 : (pagination.page - 1) * pagination.pageSize + 1;
  const showingTo = Math.min(pagination.totalItems, pagination.page * pagination.pageSize);

  return (
    <div className="space-y-6 text-gray-100">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold text-white">Comissões XRS — Auditoria NET &amp; Markup Real</h1>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-medium">
              Valor Original XRS × Base c/ Markup × Cobrado Cielo
            </span>
          </div>
          <p className="text-sm text-gray-400 mt-1 max-w-4xl">
            <strong className="text-gray-200">Valor Original (NET XRS)</strong> ={" "}
            <code className="text-blue-300">totalRateEstimateInBookingCurrency</code> ·{" "}
            <strong className="text-gray-200">Base onde o Markup Aplicou</strong> = Valor Original menos extras/itens 0% margem ·{" "}
            <strong className="text-gray-200">Markup Real</strong> = <code className="text-emerald-300">Cielo − BA Online XRS</code> (POA sempre R$ 0,00) ·{" "}
            Comprovação lado a lado do <code className="text-amber-300">% Real × % Setado Admin</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => runBackfill("pending", false)}
            disabled={backfilling}
            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold transition cursor-pointer"
            title="Lê todas as reservas pendentes direto do XML salvo em LogXRS (rápido, sem chamar XRS externo)"
          >
            {backfilling ? "Sincronizando..." : `1. Carregar pendentes (${backfillCounts?.pending ?? "..."})`}
          </button>
          <button
            onClick={() => runBackfill("missing_xrs", true)}
            disabled={backfilling}
            className="px-3.5 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 border border-gray-600 disabled:opacity-50 text-gray-200 text-xs font-semibold transition cursor-pointer"
            title="Consulta no XRS (search.searchbyid) apenas reservas sem XML salvo e atualiza Check-out (CO)"
          >
            2. Buscar faltantes no XRS + Check-out
          </button>
          {backfilling && (
            <button
              onClick={() => {
                stopBackfillRef.current = true;
              }}
              className="px-3 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition cursor-pointer"
            >
              Parar
            </button>
          )}
          <button
            onClick={exportCsv}
            disabled={loading || pagination.totalItems === 0}
            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold transition cursor-pointer"
          >
            Exportar CSV ({totals?.count ?? pagination.totalItems})
          </button>
          <button
            onClick={exportPoaCsv}
            disabled={loading || (totals?.poaCount ?? 0) === 0}
            className="px-3.5 py-2 rounded-lg bg-cyan-700 hover:bg-cyan-600 disabled:opacity-40 text-white text-xs font-semibold transition cursor-pointer"
            title="Exporta relatório específico das reservas POA com Basic Rental (00001) e Comissão 10% da Europcar Brasil"
          >
            Relatório POA 10% ({totals?.poaCount ?? 0})
          </button>
        </div>
      </div>

      {/* Progresso do Backfill + Resumo do Banco */}
      {(backfillMsg || backfillCounts) && (
        <div className="bg-gray-900/90 border border-gray-800 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-gray-300">
            <span>
              Base total: <strong className="text-white">{totalRecordsInDb}</strong> reservas
            </span>
            {backfillCounts && (
              <>
                <span className="text-emerald-400">
                  XMLs XRS salvos: <strong>{backfillCounts.withNet}</strong>
                </span>
                <span className="text-amber-300">
                  Pendentes de leitura: <strong>{backfillCounts.pending}</strong>
                </span>
                <span className="text-gray-400">
                  Sem xrsBasePrice: <strong>{backfillCounts.netUnavailable}</strong>
                </span>
                <span className="text-purple-300">
                  Check-out feito (CO): <strong>{backfillCounts.checkedOutCount}</strong>
                </span>
              </>
            )}
          </div>
          {backfillMsg && <div className="text-emerald-300 font-medium">{backfillMsg}</div>}
        </div>
      )}

      {/* Barra de Filtros */}
      <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-[11px] uppercase tracking-wider text-gray-400 mb-1">Filtrar data por</label>
            <select
              value={dateField}
              onChange={(e) => setDateField(e.target.value as DateField)}
              className="w-full bg-gray-950 border border-gray-700 rounded-lg px-2.5 py-2 text-xs text-white"
            >
              <option value="createdAt">Data da reserva</option>
              <option value="pickupDate">Data de retirada (Check-out)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] uppercase tracking-wider text-gray-400 mb-1">Data inicial</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full bg-gray-950 border border-gray-700 rounded-lg px-2.5 py-2 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] uppercase tracking-wider text-gray-400 mb-1">Data final</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full bg-gray-950 border border-gray-700 rounded-lg px-2.5 py-2 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] uppercase tracking-wider text-gray-400 mb-1">Estação retirada</label>
            <select
              value={stationFilter}
              onChange={(e) => setStationFilter(e.target.value)}
              className="w-full bg-gray-950 border border-gray-700 rounded-lg px-2.5 py-2 text-xs text-white"
            >
              <option value="ALL">Todas as estações</option>
              {stations.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] uppercase tracking-wider text-gray-400 mb-1">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full bg-gray-950 border border-gray-700 rounded-lg px-2.5 py-2 text-xs text-white"
            >
              <option value="NOT_CANCELLED">Ativas (Sem canceladas)</option>
              <option value="ALL">Todos os status</option>
              <option value="CONFIRMED">Confirmadas (Site)</option>
              <option value="ON_REQUEST">On Request</option>
              <option value="PENDING_PIX">PIX Pendente</option>
              <option value="CANCELLED">Canceladas</option>
              <option value="CO">CO - Checked Out</option>
              <option value="S">S - Sold</option>
              <option value="CF">CF - Confirmed</option>
              <option value="R">R - On Request</option>
              <option value="CC">CC - Cancelled Client</option>
              <option value="CP">CP - Cancelled Prepaid</option>
              <option value="TD">TD - Turn Down</option>
              <option value="NS">NS - No Show</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] uppercase tracking-wider text-gray-400 mb-1">Disponibilidade NET</label>
            <select
              value={netStatusFilter}
              onChange={(e) => setNetStatusFilter(e.target.value as NetStatusFilter)}
              className="w-full bg-gray-950 border border-gray-700 rounded-lg px-2.5 py-2 text-xs text-white"
            >
              <option value="ALL">Todas</option>
              <option value="AVAILABLE">Com NET XRS</option>
              <option value="UNAVAILABLE">Net indisponível</option>
            </select>
          </div>
        </div>

        {/* Atalhos de data + Busca */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-gray-400 mr-1">Período rápido:</span>
            {[
              { id: "today", label: "Hoje" },
              { id: "7d", label: "7 dias" },
              { id: "30d", label: "30 dias" },
              { id: "month", label: "Este mês" },
              { id: "lastMonth", label: "Mês passado" },
              { id: "all", label: "Todo histórico" },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => applyDatePreset(p.id as any)}
                className="px-2.5 py-1 rounded-md bg-gray-800 hover:bg-gray-700 border border-gray-700 text-[11px] text-gray-200 cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="w-full lg:w-72">
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Buscar reserva, cliente, email ou estação..."
              className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder-gray-500"
            />
          </div>
        </div>

        {/* Pagamento, Check-out do carro e Auditoria */}
        <div className="flex flex-col gap-2.5 pt-2 border-t border-gray-800">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-gray-400 mr-1">Pagamento:</span>
              {PAYMENT_OPTIONS.map((opt) => {
                const active = paymentFilter === opt.key;
                return (
                  <button
                    key={opt.key}
                    onClick={() => setPaymentFilter(opt.key)}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition cursor-pointer ${
                      active ? opt.activeCls : opt.cls
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-gray-400 mr-1">Check-out do carro:</span>
              {CHECKOUT_OPTIONS.map((opt) => {
                const active = checkoutFilter === opt.key;
                return (
                  <button
                    key={opt.key}
                    onClick={() => setCheckoutFilter(opt.key)}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition cursor-pointer ${
                      active
                        ? "bg-purple-700 border-purple-400 text-white"
                        : "bg-gray-800/60 border-gray-700 text-gray-300 hover:bg-gray-800"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-gray-400 mr-1">Auditoria de Tarifa &amp; %:</span>
            {AUDIT_OPTIONS.map((opt) => {
              const active = auditFilter === opt.key;
              return (
                <button
                  key={opt.key}
                  onClick={() => setAuditFilter(opt.key)}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition cursor-pointer ${
                    active
                      ? "bg-indigo-700 border-indigo-400 text-white"
                      : "bg-gray-800/60 border-gray-700 text-gray-300 hover:bg-gray-800"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* KPIs respeitando os filtros */}
      {totals && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
            <div className="text-xs text-gray-400">Valor Original XRS (NET Real)</div>
            <div className="text-xl font-bold text-white mt-1">{fmtBrl(totals.totalOriginalXrsBrl)}</div>
            <div className="text-[11px] text-gray-400 mt-1">
              {totals.withNetCount} com NET · {totals.unavailableNetCount} indisponíveis
            </div>
          </div>

          <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
            <div className="text-xs text-gray-400">Base onde Markup Aplicou (ETO)</div>
            <div className="text-xl font-bold text-blue-300 mt-1">{fmtBrl(totals.totalMarkupBaseBrl)}</div>
            <div className="text-[11px] text-gray-400 mt-1">
              {totals.etoCount} ETO · {totals.poaCount} POA (0% markup)
            </div>
          </div>

          <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
            <div className="text-xs text-gray-400">Total Cobrado Cliente (c/ Markup)</div>
            <div className="text-xl font-bold text-white mt-1">{fmtBrl(totals.totalClientBrl)}</div>
            <div className="text-[11px] text-gray-400 mt-1">
              Cielo: {fmtBrl(totals.totalCieloPaidBrl)} · Balcão: {fmtBrl(totals.totalCounterXrsBrl)}
            </div>
          </div>

          <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
            <div className="text-xs text-gray-400">Markup Real Aplicado (Caixa)</div>
            <div className="text-xl font-bold text-emerald-400 mt-1">{fmtBrl(totals.totalMarkupRealBrl)}</div>
            <div className="text-[11px] text-emerald-300 mt-1">
              % médio: <strong>{fmtPct(totals.weightedMarkupPercent)}</strong> · ✓ {totals.matchCount} · ⚠ {totals.divergentCount}
            </div>
          </div>

          <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
            <div className="text-xs text-gray-400">Sua Comissão ({rate}%) · ETO</div>
            <div className="text-xl font-bold text-amber-300 mt-1">{fmtBrl(totals.totalComissaoBrl)}</div>
            <div className="text-[11px] text-purple-300 mt-1">
              Base: {fmtBrl(totals.totalBaseComissaoBrl)} · CO: <strong>{totals.checkedOutCount}/{totals.count}</strong>
            </div>
          </div>

          <div className="bg-gray-900 border border-cyan-800/70 rounded-xl p-4">
            <div className="text-xs text-cyan-200/90">Comissão Europcar POA (10%)</div>
            <div className="text-xl font-bold text-cyan-300 mt-1">{fmtBrl(totals.totalEuropcarPoaComissaoBrl)}</div>
            <div className="text-[11px] text-gray-300 mt-1">
              Basic Rental: {fmtBrl(totals.totalPoaBasicRentalBrl)}
            </div>
            <div className="text-[11px] text-cyan-300/80 mt-0.5">
              CO: {fmtBrl(totals.totalEuropcarPoaComissaoCoBrl)} ({totals.poaWithBasicRentalCount}/{totals.poaCount} POA)
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="bg-red-950/50 border border-red-700 text-red-200 px-4 py-3 rounded-xl text-sm flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            onClick={fetchReport}
            className="px-3 py-1 rounded bg-red-700 hover:bg-red-600 text-white text-xs font-semibold cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Card explicativo do ícone ⓘ no cabeçalho da auditoria */}
      {showAuditHelp && (
        <div className="bg-amber-950/35 border border-amber-700/50 rounded-xl p-4 text-xs text-gray-200 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="font-semibold text-amber-300 flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-bold">
                i
              </span>
              Por que o &quot;% Real&quot; pode divergir do &quot;% Setado&quot;?
            </div>
            <button
              type="button"
              onClick={() => setShowAuditHelp(false)}
              className="text-gray-400 hover:text-white text-xs px-2 py-0.5 rounded border border-gray-700 cursor-pointer"
            >
              Fechar
            </button>
          </div>
          <p className="text-gray-300">
            O <strong>Markup Real</strong> é sempre o dinheiro efetivo que ficou acima do custo XRS (<code>Cielo cobrada − BA Online XRS</code>), dividido pelo pacote total da locação. Ele pode ficar diferente do % atual do painel por 3 motivos normais:
          </p>
          <ul className="list-disc pl-5 space-y-1 text-gray-300">
            <li>
              <strong>1. Parte do Balcão sem markup:</strong> reservas onde os 25%/30% incidiram só sobre o valor pago <em>Online (BA)</em> — a parcela paga no balcão da Europcar entrou a 0%, derrubando a média sobre o pacote inteiro.
            </li>
            <li>
              <strong>2. Extras opcionais e equipamentos locais a 0%:</strong> itens como cadeirinha, condutor adicional ou correntes de neve obrigatórias (SNOW-IT) são repassados sem margem comercial.
            </li>
            <li>
              <strong>3. Regra por país, promoção ou câmbio do dia:</strong> margem específica configurada para aquele país/promoção na data da venda (diferente do % padrão geral), ou oscilação entre o valor fechado na Cielo e a resposta final do XRS.
            </li>
          </ul>
          <p className="text-[11px] text-amber-200/80">
            Clique no ícone <strong>ⓘ</strong> ao lado de qualquer reserva com ⚠ Diverge para ver o motivo e a conta exata daquela reserva.
          </p>
        </div>
      )}

      {/* Tabela principal */}
      <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-gray-950 border-b border-gray-800 text-gray-400 uppercase tracking-wider text-[11px]">
                <th className="py-3 px-3">Reserva / Datas / Estação</th>
                <th className="py-3 px-3">Cliente / Pgto / Check-out</th>
                <th className="py-3 px-3 text-right">Valor Original (NET XRS)</th>
                <th className="py-3 px-3 text-right">Base onde Markup Aplicou</th>
                <th className="py-3 px-3 text-right">Valor c/ Markup (Cliente)</th>
                <th className="py-3 px-3 text-right">Markup Real Aplicado</th>
                <th className="py-3 px-3 text-right">
                  <div className="inline-flex items-center justify-end gap-1.5">
                    <span>% Real × % Setado</span>
                    <button
                      type="button"
                      onClick={() => setShowAuditHelp((prev) => !prev)}
                      title="Entender por que o % Real pode divergir do % Setado"
                      aria-label="Explicar divergência percentual"
                      className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-amber-500/20 hover:bg-amber-500/40 text-amber-300 border border-amber-400/50 text-[10px] font-bold normal-case cursor-pointer"
                    >
                      i
                    </button>
                  </div>
                </th>
                <th className="py-3 px-3 text-right">Comissão ({rate}%)</th>
                <th className="py-3 px-3 text-right text-cyan-300">Comissão Europcar POA (10%)</th>
                <th className="py-3 px-3">Valores XRS Separados</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/80">
              {loading ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-gray-400">
                    Carregando reservas e auditoria XRS...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-gray-400">
                    Nenhuma reserva encontrada para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                rows.map((r) => {
                  const isOpen = !!expandedIds[r.id];
                  const opMeta = OP_STATUS_LABELS[r.operationalStatus] || {
                    label: r.operationalStatus,
                    cls: "bg-gray-800 text-gray-300 border-gray-700",
                  };

                  return (
                    <React.Fragment key={r.id}>
                      <tr className="hover:bg-gray-800/40 align-top">
                        {/* Reserva / Datas / Estação */}
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-bold text-white text-sm">{r.resNumber || "Sem resNumber"}</div>
                          <div className="text-[11px] text-gray-400">
                            Pedido: {r.merchantOrderId}
                          </div>
                          <div className="text-[11px] text-gray-400 mt-0.5">
                            Reserva: {formatDateBr(r.createdAtIsoBrt)}
                          </div>
                          <div className="text-[11px] text-blue-300">
                            Retirada: {formatDateBr(r.pickupDate)} → {formatDateBr(r.returnDate)}
                          </div>
                          <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                            {r.pickupStation && (
                              <span className="px-1.5 py-0.5 rounded bg-gray-800 text-gray-200 border border-gray-700 text-[10px] font-semibold">
                                {r.pickupStation}
                              </span>
                            )}
                            {r.tarifa && (
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                                  r.isPoa
                                    ? "bg-amber-950/50 text-amber-300 border-amber-700/40"
                                    : "bg-indigo-950/60 text-indigo-300 border-indigo-700/40"
                                }`}
                              >
                                {r.tarifa}
                              </span>
                            )}
                            {r.carCategory && (
                              <span className="text-[10px] text-gray-400">{r.carCategory}</span>
                            )}
                          </div>
                        </td>

                        {/* Cliente / Pagamento / Check-out */}
                        <td className="py-3 px-3 min-w-[185px]">
                          <div className="font-medium text-white truncate max-w-[210px]" title={r.customerName}>
                            {r.customerName}
                          </div>
                          <div className="text-[11px] text-gray-400 truncate max-w-[210px]" title={r.customerEmail}>
                            {r.customerEmail || "—"}
                          </div>
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                r.tipoPagamento === "CREDIT_CARD"
                                  ? "bg-blue-500/15 text-blue-300 border-blue-500/30"
                                  : r.tipoPagamento === "PIX"
                                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                    : r.tipoPagamento === "BALCAO"
                                      ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                                      : "bg-orange-500/15 text-orange-300 border-orange-500/30"
                              }`}
                            >
                              {r.tipoPagamento === "CREDIT_CARD"
                                ? "Cartão Crédito"
                                : r.tipoPagamento === "PIX"
                                  ? "PIX Pago"
                                  : r.tipoPagamento === "BALCAO"
                                    ? "Balcão"
                                    : "PIX Pendente"}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded text-[10px] border ${opMeta.cls}`}>
                              {opMeta.label}
                            </span>
                            {r.checkedOut && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] bg-purple-600/30 text-purple-200 border border-purple-400/50 font-semibold">
                                Check-out OK
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Valor Original (NET XRS) */}
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          {r.hasNet ? (
                            <>
                              <div className="font-semibold text-white">{fmtBrl(r.originalXrsBrl)}</div>
                              {r.originalXrsLocal !== null && r.netCurrency && r.netCurrency !== "BRL" && (
                                <div className="text-[11px] text-gray-400">
                                  {fmtMoney(r.originalXrsLocal, r.netCurrency)}
                                </div>
                              )}
                              {!r.isPoa && (r.onlineDueBrl !== null || r.counterDueBrl !== null) && (
                                <div className="text-[10px] text-gray-400 mt-0.5">
                                  BA: {fmtBrl(r.onlineDueBrl)} · Balc: {fmtBrl(r.counterDueBrl ?? 0)}
                                </div>
                              )}
                            </>
                          ) : (
                            <div>
                              <div className="text-gray-400 font-semibold">—</div>
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-gray-800 text-amber-300 border border-amber-500/30 text-[10px]">
                                net indisponível
                              </span>
                            </div>
                          )}
                        </td>

                        {/* Base onde o Markup Aplicou */}
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          {r.isPoa ? (
                            <div>
                              <div className="text-gray-400 font-medium">R$ 0,00</div>
                              <div className="text-[10px] text-amber-300/80">POA (sem markup)</div>
                            </div>
                          ) : r.hasNet && r.markupBaseBrl !== null ? (
                            <div>
                              <div className="font-semibold text-blue-300">{fmtBrl(r.markupBaseBrl)}</div>
                              {r.noMarkupItemsBrl > 0 ? (
                                <div className="text-[10px] text-amber-300 mt-0.5">
                                  Excluiu {fmtBrl(r.noMarkupItemsBrl)} (0%)
                                </div>
                              ) : (
                                <div className="text-[10px] text-gray-500 mt-0.5">100% do pacote</div>
                              )}
                            </div>
                          ) : (
                            <span className="text-gray-500">—</span>
                          )}
                        </td>

                        {/* Valor Cobrado com Markup (Cliente) */}
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          {r.clientTotalBrl !== null ? (
                            <div>
                              <div className="font-semibold text-white">{fmtBrl(r.clientTotalBrl)}</div>
                              {!r.isPoa && (
                                <div className="text-[10px] text-gray-400 mt-0.5">
                                  Cielo: {fmtBrl(r.cieloPaidBrl)}
                                  {r.counterDueBrl ? ` + Balc: ${fmtBrl(r.counterDueBrl)}` : ""}
                                </div>
                              )}
                              {r.couponCode && (
                                <div className="text-[10px] text-teal-300 mt-0.5">
                                  Cupom {r.couponCode} (−{fmtBrl(r.couponDiscountBrl)})
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-gray-500">—</span>
                          )}
                        </td>

                        {/* Markup Real Aplicado */}
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          {r.isPoa ? (
                            <div>
                              <div className="font-medium text-gray-400">R$ 0,00</div>
                              <div className="text-[10px] text-gray-500">Sem markup</div>
                            </div>
                          ) : r.hasNet && r.markupRealBrl !== null ? (
                            <div>
                              <div
                                className={`font-bold ${
                                  r.markupRealBrl > 0
                                    ? "text-emerald-300"
                                    : r.markupRealBrl < 0
                                      ? "text-red-300"
                                      : "text-gray-400"
                                }`}
                              >
                                {fmtBrl(r.markupRealBrl)}
                              </div>
                              {r.couponDiscountBrl > 0 && (
                                <div className="text-[10px] text-gray-400 mt-0.5">
                                  Pré-cupom: {fmtBrl(r.markupBeforeCouponBrl)}
                                </div>
                              )}
                              {r.expectedMarkupBrl !== null && (
                                <div className="text-[10px] text-gray-500 mt-0.5">
                                  Esperado: {fmtBrl(r.expectedMarkupBrl)}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-gray-500">—</span>
                          )}
                        </td>

                        {/* % Real vs % Setado Admin */}
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          {r.isPoa ? (
                            <span className="inline-block px-1.5 py-0.5 rounded bg-gray-800 text-gray-300 border border-gray-700 text-[10px]">
                              POA 0%
                            </span>
                          ) : r.hasNet ? (
                            <div className="space-y-0.5">
                              <div className="font-bold text-amber-300">
                                Real: {fmtPct(r.markupRealPercent)}
                              </div>
                              {r.couponDiscountBrl > 0 && (
                                <div className="text-[10px] text-teal-300">
                                  Pré-cupom: {fmtPct(r.markupBeforeCouponPercent)}
                                </div>
                              )}
                              <div className="text-[10px] text-gray-300">
                                Setado: {r.adminMarkupPercent !== null ? fmtPct(r.adminMarkupPercent) : "—"}
                              </div>
                              {r.auditStatus === "MATCH" && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold">
                                  ✓ Bate ({r.diffPercentPoints! >= 0 ? "+" : ""}
                                  {r.diffPercentPoints?.toFixed(2)} p.p.)
                                </span>
                              )}
                              {r.auditStatus === "DIVERGENT" && (
                                <div className="inline-flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setOpenDivergenceId((prev) => (prev === r.id ? null : r.id))
                                    }
                                    title={r.divergenceExplanation || "Clique para ver por que diverge"}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 text-[10px] font-semibold cursor-pointer transition"
                                  >
                                    <span>
                                      ⚠ Diverge ({r.diffPercentPoints! >= 0 ? "+" : ""}
                                      {r.diffPercentPoints?.toFixed(2)} p.p.)
                                    </span>
                                    <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-400/50 text-[9px] font-bold">
                                      i
                                    </span>
                                  </button>
                                </div>
                              )}
                              {r.auditStatus === "NO_ADMIN_RECORD" && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-gray-800 text-gray-400 border border-gray-700 text-[10px]">
                                  Sem % salvo
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-gray-500">—</span>
                          )}
                        </td>

                        {/* Comissão (7,5% ETO) */}
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          {r.isPoa ? (
                            <span className="text-gray-500">R$ 0,00</span>
                          ) : r.geraComissao && r.hasNet ? (
                            <div>
                              <div className="font-bold text-amber-300">{fmtBrl(r.comissaoBrl)}</div>
                              <div className="text-[10px] text-gray-400">
                                Base: {fmtBrl(r.baseComissaoBrl)}
                              </div>
                            </div>
                          ) : (
                            <span className="text-gray-500">{r.geraComissao ? "—" : "R$ 0,00"}</span>
                          )}
                        </td>

                        {/* Comissão Europcar Brasil POA (10% sobre Basic Rental 00001) */}
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          {r.isPoa ? (
                            r.hasBasicRental ? (
                              r.europcarPoaEligible ? (
                                <div>
                                  <div className="font-bold text-cyan-300">
                                    {fmtBrl(r.europcarPoaComissaoBrl)}
                                  </div>
                                  {r.europcarPoaComissaoLocal !== null &&
                                    r.netCurrency &&
                                    r.netCurrency !== "BRL" && (
                                      <div className="text-[10px] text-cyan-200/75">
                                        {fmtMoney(r.europcarPoaComissaoLocal, r.netCurrency)}
                                      </div>
                                    )}
                                  <div className="text-[10px] text-gray-400">
                                    Basic Rental: {fmtBrl(r.basicRentalBrl)}
                                  </div>
                                </div>
                              ) : (
                                <div>
                                  <div className="text-gray-500">R$ 0,00</div>
                                  <div className="text-[10px] text-gray-500">
                                    Cancelada/NS (BR: {fmtBrl(r.basicRentalBrl)})
                                  </div>
                                </div>
                              )
                            ) : (
                              <div>
                                <div className="text-gray-500">—</div>
                                <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-gray-800 text-amber-300 border border-amber-500/30 text-[10px]">
                                  Basic Rental indisponível
                                </span>
                              </div>
                            )
                          ) : (
                            <span className="text-gray-600 text-[11px]" title="Aplicável apenas a reservas POA">
                              —
                            </span>
                          )}
                        </td>

                        {/* Valores XRS Separados */}
                        <td className="py-3 px-3 min-w-[220px]">
                          <div className="space-y-1 text-[11px] text-gray-300">
                            <div>
                              Câmbio:{" "}
                              <strong className="text-white">
                                {r.exchangeRate !== null ? r.exchangeRate.toFixed(4) : "—"}
                              </strong>{" "}
                              · Opc. O:{" "}
                              <strong className="text-amber-300">{fmtBrl(r.optionalTotalBrl)}</strong>
                            </div>
                            {r.xrsBasePriceBrl !== null && (
                              <div className="text-[10px] text-gray-400">
                                xrsBasePrice (diária XRS): {fmtMoney(r.xrsBasePriceLocal, r.netCurrency)} ({fmtBrl(r.xrsBasePriceBrl)})
                              </div>
                            )}
                            <button
                              onClick={() => toggleExpand(r.id)}
                              className="mt-1 px-2 py-0.5 rounded bg-gray-800 hover:bg-gray-700 border border-gray-600 text-[11px] text-blue-300 font-medium cursor-pointer"
                            >
                              {isOpen ? "Ocultar detalhes XRS" : "Ver todos valores XRS"}
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Explicação simples do motivo de divergência da reserva */}
                      {openDivergenceId === r.id && r.auditStatus === "DIVERGENT" && (
                        <tr className="bg-amber-950/25 border-b border-amber-700/40">
                          <td colSpan={10} className="px-4 py-3">
                            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3 text-xs">
                              <div className="space-y-1.5 max-w-3xl">
                                <div className="flex items-center gap-2 font-semibold text-amber-300">
                                  <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-amber-500/25 border border-amber-400/50 text-amber-200 text-[10px] font-bold">
                                    i
                                  </span>
                                  <span>
                                    Por que a reserva {r.resNumber || r.merchantOrderId} diverge:{" "}
                                    {r.divergenceShortLabel || "Diferença de regra / base"}
                                  </span>
                                </div>
                                <p className="text-gray-200 leading-relaxed">
                                  {r.divergenceExplanation}
                                </p>
                              </div>

                              <div className="bg-gray-950/80 border border-gray-800 rounded-lg p-2.5 text-[11px] text-gray-300 space-y-1 shrink-0 min-w-[260px]">
                                <div className="font-semibold text-gray-200">Conferência rápida da conta:</div>
                                <div>
                                  Cielo ({fmtBrl(r.cieloPaidBrl)}) − BA Online ({fmtBrl(r.onlineDueBrl)}) ={" "}
                                  <strong className="text-emerald-300">{fmtBrl(r.markupRealBrl)}</strong>
                                </div>
                                {r.onlineDueBrl !== null && r.onlineDueBrl > 0 && r.markupBeforeCouponBrl !== null && (
                                  <div>
                                    % só sobre o BA Online:{" "}
                                    <strong className="text-blue-300">
                                      {fmtPct((r.markupBeforeCouponBrl / r.onlineDueBrl) * 100)}
                                    </strong>
                                  </div>
                                )}
                                <div>
                                  % sobre o pacote ({fmtBrl(r.markupBaseBrl)}):{" "}
                                  <strong className="text-amber-300">{fmtPct(r.markupRealPercent)}</strong> · Setado:{" "}
                                  <strong>{fmtPct(r.adminMarkupPercent)}</strong>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setOpenDivergenceId(null)}
                                  className="mt-1 text-[10px] text-gray-400 hover:text-white underline cursor-pointer"
                                >
                                  Fechar explicação
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}

                      {/* Detalhes expansíveis: TODOS os valores vindos do XRS separados */}
                      {isOpen && (
                        <tr className="bg-gray-950/90 border-b border-gray-800">
                          <td colSpan={10} className="p-4">
                            {!r.xrsBreakdown ? (
                              <div className="text-gray-400 text-xs">
                                Nenhum XML do XRS foi carregado para esta reserva ainda. Clique em &quot;1. Carregar pendentes&quot; ou &quot;2. Buscar faltantes no XRS&quot;.
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                {/* Bloco 1: Quote bruto XRS + PayerList */}
                                <div className="bg-gray-900 border border-gray-800 rounded-lg p-3 space-y-3">
                                  <div className="flex items-center justify-between">
                                    <h3 className="font-semibold text-white text-xs">
                                      1. Atributos Brutos do &lt;quote&gt; ({r.xrsBreakdown.source})
                                    </h3>
                                    <span className="text-[10px] text-gray-400">
                                      Status XRS: {r.xrsBreakdown.xrsStatusCode || "—"}
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                                    <div className="bg-gray-950 rounded p-2">
                                      <div className="text-gray-400">xrsBasePrice (bruto)</div>
                                      <div className="font-bold text-gray-200">
                                        {r.xrsBreakdown.quoteRaw?.xrsBasePrice || "— (ausente)"}
                                      </div>
                                    </div>
                                    <div className="bg-gray-950 rounded p-2">
                                      <div className="text-gray-400">totalRateEstimate</div>
                                      <div className="font-bold text-blue-300">
                                        {r.xrsBreakdown.quoteRaw?.totalRateEstimate || "—"}
                                      </div>
                                    </div>
                                    <div className="bg-gray-950 rounded p-2">
                                      <div className="text-gray-400">totalRateEstimateInBookingCurrency</div>
                                      <div className="font-bold text-white">
                                        {r.xrsBreakdown.quoteRaw?.totalRateEstimateInBookingCurrency || "—"}
                                      </div>
                                    </div>
                                    <div className="bg-gray-950 rounded p-2">
                                      <div className="text-gray-400">currency / bookingCurrency</div>
                                      <div className="font-semibold text-gray-200">
                                        {r.xrsBreakdown.quoteRaw?.currency || "—"} /{" "}
                                        {r.xrsBreakdown.quoteRaw?.bookingCurrencyOfTotalRateEstimate || "—"}
                                      </div>
                                    </div>
                                    <div className="bg-gray-950 rounded p-2">
                                      <div className="text-gray-400">exchangeRate (congelado)</div>
                                      <div className="font-semibold text-gray-200">
                                        {r.xrsBreakdown.quoteRaw?.exchangeRate || "—"}
                                      </div>
                                    </div>
                                    <div className="bg-gray-950 rounded p-2">
                                      <div className="text-gray-400">basePrice / isPrepaid</div>
                                      <div className="font-semibold text-gray-200">
                                        {r.xrsBreakdown.quoteRaw?.basePrice || "—"} ·{" "}
                                        {r.xrsBreakdown.quoteRaw?.isPrepaid || "—"}
                                      </div>
                                    </div>
                                  </div>

                                  <div>
                                    <h4 className="font-semibold text-gray-300 text-[11px] mb-1.5">
                                      2. Divisão &lt;payerList&gt; (Online BA × Balcão Condutor)
                                    </h4>
                                    {r.xrsBreakdown.payers.length === 0 ? (
                                      <div className="text-[11px] text-gray-500">Sem payerList no XML.</div>
                                    ) : (
                                      <div className="space-y-1">
                                        {r.xrsBreakdown.payers.map((p, idx) => (
                                          <div
                                            key={idx}
                                            className="flex items-center justify-between bg-gray-950 rounded px-2.5 py-1.5 text-[11px]"
                                          >
                                            <span>
                                              {p.side === "online"
                                                ? `Conta Empresarial (BA ${p.businessAccount})`
                                                : `Balcão Condutor (${p.dvrName || "Driver"})`}
                                            </span>
                                            <span className="font-semibold text-white">
                                              {fmtMoney(p.dueLocal, r.netCurrency)} | {fmtBrl(p.dueBrl)}
                                            </span>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {/* Bloco 2: ChargeLines separadas */}
                                <div className="bg-gray-900 border border-gray-800 rounded-lg p-3 space-y-2">
                                  <h3 className="font-semibold text-white text-xs">
                                    3. Linhas de Cobrança &lt;chargeList&gt; ({r.xrsBreakdown.chargeLines.length})
                                  </h3>
                                  {r.xrsBreakdown.chargeLines.length === 0 ? (
                                    <div className="text-[11px] text-gray-500">Sem chargeLines registradas.</div>
                                  ) : (
                                    <div className="max-h-56 overflow-y-auto divide-y divide-gray-800 text-[11px]">
                                      {r.xrsBreakdown.chargeLines.map((cl, idx) => {
                                        const isPoaBasicRentalLine =
                                          r.isPoa &&
                                          (String(cl.chrgTy || "").trim() === "00001" ||
                                            /^basic\s+rental$/i.test(String(cl.chrgTyDesc || "").trim()));
                                        return (
                                          <div
                                            key={idx}
                                            className={`py-1.5 flex items-center justify-between gap-2 ${
                                              isPoaBasicRentalLine
                                                ? "bg-cyan-950/35 px-2 rounded border border-cyan-700/50"
                                                : ""
                                            }`}
                                          >
                                            <div>
                                              <span className="text-white font-medium">{cl.chrgTyDesc || cl.chrgTy}</span>{" "}
                                              <span className="text-gray-500">
                                                ({cl.chrgTy}
                                                {cl.auxK ? `/${cl.auxK}` : ""})
                                              </span>{" "}
                                              <span
                                                className={`ml-1 px-1 py-0.5 rounded text-[10px] ${
                                                  cl.payerSide === "online"
                                                    ? "bg-teal-950 text-teal-300"
                                                    : "bg-amber-950 text-amber-300"
                                                }`}
                                              >
                                                {cl.payerSide === "online" ? `BA ${cl.businessAccount}` : "Balcão"}
                                              </span>
                                              {isPoaBasicRentalLine && (
                                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-cyan-900/70 text-cyan-200 border border-cyan-500/40 text-[10px] font-semibold">
                                                  Base 10% Europcar POA ({fmtBrl(r.europcarPoaComissaoBrl)})
                                                </span>
                                              )}
                                            </div>
                                            <div className="text-right whitespace-nowrap font-mono">
                                              {fmtMoney(cl.price, r.netCurrency)} · {fmtBrl(cl.priceInBookingCurrency)}
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>

                                {/* Bloco 3: Proteções separadas (I / M / O) */}
                                <div className="bg-gray-900 border border-gray-800 rounded-lg p-3 space-y-2 lg:col-span-2">
                                  <h3 className="font-semibold text-white text-xs">
                                    4. &lt;insuranceList&gt; separado — Inclusas (I), Mandatórias (M) e Opcionais (O - fora do Net/Total)
                                  </h3>
                                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
                                    <div className="bg-gray-950 rounded p-2.5">
                                      <div className="font-semibold text-emerald-300 mb-1.5">
                                        Inclusas type=&quot;I&quot; ({r.xrsBreakdown.includedInsurances.length})
                                      </div>
                                      {r.xrsBreakdown.includedInsurances.length === 0 ? (
                                        <div className="text-gray-500">Nenhuma</div>
                                      ) : (
                                        r.xrsBreakdown.includedInsurances.map((ins, i) => (
                                          <div key={i} className="border-t border-gray-800/70 py-1">
                                            <div className="font-semibold text-white">{ins.code}</div>
                                            <div className="text-gray-400">
                                              Diária: {fmtMoney(ins.dailyPrice, r.netCurrency)} | Franquia:{" "}
                                              {fmtMoney(ins.excessLocal, r.netCurrency)} ({fmtBrl(ins.excessBrl)})
                                            </div>
                                          </div>
                                        ))
                                      )}
                                    </div>

                                    <div className="bg-gray-950 rounded p-2.5">
                                      <div className="font-semibold text-blue-300 mb-1.5">
                                        Mandatórias type=&quot;M&quot; ({r.xrsBreakdown.mandatoryInsurances.length})
                                      </div>
                                      {r.xrsBreakdown.mandatoryInsurances.length === 0 ? (
                                        <div className="text-gray-500">Nenhuma</div>
                                      ) : (
                                        r.xrsBreakdown.mandatoryInsurances.map((ins, i) => (
                                          <div key={i} className="border-t border-gray-800/70 py-1">
                                            <div className="font-semibold text-white">
                                              {ins.code} {ins.descr ? `— ${ins.descr}` : ""}
                                            </div>
                                            <div className="text-gray-400">
                                              Diária (price): {fmtMoney(ins.dailyPrice, r.netCurrency)} ({fmtBrl(ins.dailyPriceBrl)})
                                            </div>
                                            <div className="text-gray-200">
                                              Total locação (rentalPriceAI): {fmtMoney(ins.rentalPriceAI, r.netCurrency)} (
                                              {fmtBrl(ins.rentalPriceBrlAI)})
                                            </div>
                                          </div>
                                        ))
                                      )}
                                    </div>

                                    <div className="bg-gray-950 rounded p-2.5 border border-amber-500/30">
                                      <div className="font-semibold text-amber-300 mb-1.5">
                                        Opcionais type=&quot;O&quot; ({r.xrsBreakdown.optionalInsurances.length}) — NÃO entram no Net/Total
                                      </div>
                                      {r.xrsBreakdown.optionalInsurances.length === 0 ? (
                                        <div className="text-gray-500">Nenhum opcional</div>
                                      ) : (
                                        r.xrsBreakdown.optionalInsurances.map((ins, i) => (
                                          <div key={i} className="border-t border-gray-800/70 py-1">
                                            <div className="font-semibold text-white">
                                              {ins.code} {ins.descr ? `— ${ins.descr}` : ""}
                                            </div>
                                            <div className="text-gray-400">
                                              Diária (price): {fmtMoney(ins.dailyPrice, r.netCurrency)} ({fmtBrl(ins.dailyPriceBrl)})
                                            </div>
                                            <div className="text-amber-200 font-semibold">
                                              Total locação (rentalPriceAI): {fmtMoney(ins.rentalPriceAI, r.netCurrency)} (
                                              {fmtBrl(ins.rentalPriceBrlAI)})
                                            </div>
                                          </div>
                                        ))
                                      )}
                                    </div>
                                  </div>

                                  {r.xrsBreakdown.equipments && r.xrsBreakdown.equipments.length > 0 && (
                                    <div className="pt-2 border-t border-gray-800">
                                      <div className="font-semibold text-gray-300 text-[11px] mb-1">
                                        5. Equipamentos &lt;equipmentList&gt; ({r.xrsBreakdown.equipments.length})
                                      </div>
                                      <div className="flex flex-wrap gap-2">
                                        {r.xrsBreakdown.equipments.map((eq, i) => (
                                          <div key={i} className="bg-gray-950 rounded px-2.5 py-1.5 text-[11px]">
                                            <strong className="text-white">
                                              {eq.qty}x {eq.code}
                                            </strong>{" "}
                                            ({eq.type || "O"}) — Diária: {fmtMoney(eq.dailyPrice, r.netCurrency)} · Total:{" "}
                                            {fmtMoney(eq.rentalPriceAI, r.netCurrency)} ({fmtBrl(eq.rentalPriceBrlAI)})
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>

            {/* Rodapé totalizador em BRL respeitando rigorosamente todas as reservas filtradas */}
            {totals && pagination.totalItems > 0 && (
              <tfoot>
                <tr className="bg-gray-950 border-t-2 border-gray-700 text-xs font-bold text-white">
                  <td className="py-3 px-3">
                    TOTAIS FILTRADOS ({totals.count} reservas)
                  </td>
                  <td className="py-3 px-3 text-[11px] font-normal text-gray-300">
                    {totals.etoCount} ETO · {totals.poaCount} POA · {totals.checkedOutCount} CO
                  </td>
                  <td className="py-3 px-3 text-right text-white whitespace-nowrap">
                    {fmtBrl(totals.totalOriginalXrsBrl)}
                  </td>
                  <td className="py-3 px-3 text-right text-blue-300 whitespace-nowrap">
                    {fmtBrl(totals.totalMarkupBaseBrl)}
                  </td>
                  <td className="py-3 px-3 text-right text-white whitespace-nowrap">
                    {fmtBrl(totals.totalClientBrl)}
                  </td>
                  <td className="py-3 px-3 text-right text-emerald-400 whitespace-nowrap">
                    {fmtBrl(totals.totalMarkupRealBrl)}
                  </td>
                  <td className="py-3 px-3 text-right text-amber-300 whitespace-nowrap">
                    <div>{fmtPct(totals.weightedMarkupPercent)}</div>
                    <div className="text-[10px] font-normal text-gray-400">
                      ✓ {totals.matchCount} · ⚠ {totals.divergentCount}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right text-amber-300 whitespace-nowrap">
                    <div>{fmtBrl(totals.totalComissaoBrl)}</div>
                    <div className="text-[10px] font-normal text-gray-400">
                      Base: {fmtBrl(totals.totalBaseComissaoBrl)}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right text-cyan-300 whitespace-nowrap">
                    <div>{fmtBrl(totals.totalEuropcarPoaComissaoBrl)}</div>
                    <div className="text-[10px] font-normal text-gray-400">
                      Basic Rental: {fmtBrl(totals.totalPoaBasicRentalBrl)}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-[11px] font-normal text-gray-300">
                    Cielo: <strong className="text-white">{fmtBrl(totals.totalCieloPaidBrl)}</strong> · Balcão:{" "}
                    <strong className="text-white">{fmtBrl(totals.totalCounterXrsBrl)}</strong>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Barra de Paginação */}
        {pagination.totalItems > 0 && (
          <div className="bg-gray-950/70 border-t border-gray-800 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-gray-300">
            <div>
              Mostrando <strong className="text-white">{showingFrom}</strong>–
              <strong className="text-white">{showingTo}</strong> de{" "}
              <strong className="text-white">{pagination.totalItems}</strong> reservas filtradas
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={pagination.page <= 1 || loading}
                className="px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 disabled:opacity-40 border border-gray-700 text-xs text-white cursor-pointer"
              >
                ← Anterior
              </button>
              <span className="text-gray-400">
                Página <strong className="text-white">{pagination.page}</strong> de{" "}
                <strong className="text-white">{pagination.totalPages}</strong>
              </span>
              <button
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                disabled={pagination.page >= pagination.totalPages || loading}
                className="px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 disabled:opacity-40 border border-gray-700 text-xs text-white cursor-pointer"
              >
                Próxima →
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
