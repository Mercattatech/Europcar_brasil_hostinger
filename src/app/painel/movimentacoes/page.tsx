"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";

type PeriodPreset = "TODAY" | "YESTERDAY" | "7D" | "30D" | "THIS_MONTH" | "ALL";
type PaymentFilter = "ALL" | "CARD_PIX" | "CREDIT_CARD" | "PIX" | "BALCAO" | "PIX_PENDING";
type TariffFilter = "ALL" | "ETO_ALL" | "ETO" | "ETO_ZERO" | "POA";

interface EventRow {
  id: string;
  eventKey: string | null;
  eventType: string;
  eventAt: string;
  eventAtBrt: string;
  eventDateBrt: string;
  source: string;
  reason: string | null;
  reservationId: string | null;
  resNumber: string | null;
  merchantOrderId: string | null;
  previousStatus: string | null;
  newStatus: string | null;
  previousOpStatus: string | null;
  newOpStatus: string | null;
  customerName: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  customerDocument: string | null;
  pickupStation: string | null;
  returnStation: string | null;
  pickupDate: string | null;
  returnDate: string | null;
  carCategory: string | null;
  carName: string | null;
  contractId: string | null;
  tariffType: string | null;
  paymentMethod: string | null;
  currency: string | null;
  exchangeRate: number | null;
  originalXrsBrl: number | null;
  originalXrsLocal: number | null;
  markupBaseBrl: number | null;
  clientTotalBrl: number | null;
  cieloPaidBrl: number | null;
  onlineXrsBrl: number | null;
  counterXrsBrl: number | null;
  markupRealBrl: number | null;
  markupRealPercent: number | null;
  adminMarkupPercent: number | null;
  couponCode: string | null;
  couponDiscountBrl: number | null;
  commissionBrl: number | null;
  sellerId: string | null;
  metadata: Record<string, any> | null;
}

const EVENT_TYPE_META: Record<string, { label: string; cls: string }> = {
  EMITIDA: { label: "Emitida", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
  PIX_GERADO: { label: "PIX Gerado", cls: "bg-orange-500/15 text-orange-300 border-orange-500/30" },
  PIX_PAGO: { label: "PIX Pago", cls: "bg-teal-500/15 text-teal-300 border-teal-500/30" },
  ON_REQUEST_APROVADA: { label: "On-Request Aprovada", cls: "bg-blue-500/15 text-blue-300 border-blue-500/30" },
  ON_REQUEST_RECUSADA: { label: "On-Request Recusada", cls: "bg-rose-500/15 text-rose-300 border-rose-500/30" },
  ALTERADA: { label: "Alterada", cls: "bg-sky-500/15 text-sky-300 border-sky-500/30" },
  CANCELADA: { label: "Cancelada", cls: "bg-red-500/15 text-red-300 border-red-500/30" },
  CHECKOUT: { label: "Check-out (CO)", cls: "bg-purple-500/20 text-purple-300 border-purple-500/40" },
  NO_SHOW: { label: "No-Show", cls: "bg-gray-600/25 text-gray-300 border-gray-500/40" },
  STATUS_ATUALIZADO: { label: "Status Atualizado", cls: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30" },
};

const EVENT_FILTER_CHIPS: { key: string; label: string; isReactivation?: boolean }[] = [
  { key: "ALL", label: "Todos eventos" },
  { key: "REACTIVATION", label: "🔥 Fila de Reativação", isReactivation: true },
  { key: "EMITIDA", label: "Emitidas" },
  { key: "PIX_PAGO", label: "PIX Pago" },
  { key: "ALTERADA", label: "Alteradas" },
  { key: "CANCELADA", label: "Canceladas" },
  { key: "CHECKOUT", label: "Check-out (CO)" },
  { key: "NO_SHOW", label: "No-Show" },
  { key: "PIX_GERADO", label: "PIX Pendente" },
  { key: "ON_REQUEST_APROVADA", label: "On-Req Aprovada" },
  { key: "ON_REQUEST_RECUSADA", label: "On-Req Recusada" },
];

const PAYMENT_OPTIONS: { key: PaymentFilter; label: string }[] = [
  { key: "ALL", label: "Todos" },
  { key: "CARD_PIX", label: "Cartão + PIX" },
  { key: "CREDIT_CARD", label: "Cartão" },
  { key: "PIX", label: "PIX Pago" },
  { key: "BALCAO", label: "Balcão POA" },
  { key: "PIX_PENDING", label: "PIX Pendente" },
];

function toISODate(d: Date): string {
  const brt = new Date(d.getTime() - 3 * 60 * 60 * 1000);
  return brt.toISOString().slice(0, 10);
}

function default30DaysRange() {
  const now = new Date();
  const start = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000);
  return { start: toISODate(start), end: toISODate(now) };
}

function fmtBrl(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

function fmtDateBr(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

function buildWhatsAppUrl(phone: string | null | undefined, resNumber: string | null, customerName: string | null): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, "");
  if (!digits || digits.length < 8) return null;
  if (digits.length === 10 || digits.length === 11) {
    digits = `55${digits}`;
  }
  const firstName = (customerName || "").trim().split(/\s+/)[0] || "cliente";
  const ref = resNumber ? `reserva ${resNumber}` : "sua cotação na Europcar Brasil";
  const text = encodeURIComponent(`Olá ${firstName}! Aqui é da Europcar Brasil sobre ${ref}. Posso ajudar a retomar seu aluguel de carro?`);
  return `https://wa.me/${digits}?text=${text}`;
}

export default function PainelMovimentacoesPage() {
  const initialRange = default30DaysRange();
  const [startDate, setStartDate] = useState<string>(initialRange.start);
  const [endDate, setEndDate] = useState<string>(initialRange.end);
  const [preset, setPreset] = useState<PeriodPreset>("30D");
  const [eventFilter, setEventFilter] = useState<string>("ALL");
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>("ALL");
  const [tariffFilter, setTariffFilter] = useState<TariffFilter>("ALL");
  const [stationFilter, setStationFilter] = useState<string>("ALL");
  const [searchText, setSearchText] = useState<string>("");

  const [events, setEvents] = useState<EventRow[]>([]);
  const [stations, setStations] = useState<string[]>([]);
  const [kpis, setKpis] = useState<any>(null);
  const [coverage, setCoverage] = useState<{
    totalReservations: number;
    reservationsWithEvents: number;
    pendingBackfill: number;
    totalEventsInDb: number;
  } | null>(null);

  const [page, setPage] = useState<number>(1);
  const [pageSize] = useState<number>(25);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 25, totalItems: 0, totalPages: 1 });

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");

  // Backfill state
  const [backfilling, setBackfilling] = useState<boolean>(false);
  const [backfillMsg, setBackfillMsg] = useState<string>("");
  const stopBackfillRef = useRef<boolean>(false);

  const buildParams = useCallback(
    (overridePage?: number) => {
      const p = new URLSearchParams();
      if (startDate) p.set("startDate", startDate);
      if (endDate) p.set("endDate", endDate);
      if (eventFilter === "REACTIVATION") {
        p.set("reactivationOnly", "true");
      } else if (eventFilter !== "ALL") {
        p.set("eventType", eventFilter);
      }
      if (paymentFilter !== "ALL") p.set("paymentMethod", paymentFilter);
      if (tariffFilter !== "ALL") p.set("tariffType", tariffFilter);
      if (stationFilter !== "ALL") p.set("station", stationFilter);
      if (searchText.trim()) p.set("q", searchText.trim());
      p.set("page", String(overridePage ?? page));
      p.set("pageSize", String(pageSize));
      return p;
    },
    [startDate, endDate, eventFilter, paymentFilter, tariffFilter, stationFilter, searchText, page, pageSize]
  );

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/movimentacoes?${buildParams().toString()}`, { cache: "no-store" });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `Erro HTTP ${res.status}`);
      }
      const data = await res.json();
      setEvents(data.events || []);
      setKpis(data.kpis || null);
      setStations(data.stations || []);
      setCoverage(data.coverage || null);
      setPagination(data.pagination || { page: 1, pageSize: 25, totalItems: 0, totalPages: 1 });
    } catch (err: any) {
      setError(err?.message || "Falha ao carregar movimentações");
    } finally {
      setLoading(false);
    }
  }, [buildParams]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  useEffect(() => {
    setPage(1);
  }, [startDate, endDate, eventFilter, paymentFilter, tariffFilter, stationFilter, searchText]);

  const applyPreset = (key: PeriodPreset) => {
    setPreset(key);
    const now = new Date();
    const today = toISODate(now);
    if (key === "TODAY") {
      setStartDate(today);
      setEndDate(today);
    } else if (key === "YESTERDAY") {
      const yest = toISODate(new Date(now.getTime() - 24 * 60 * 60 * 1000));
      setStartDate(yest);
      setEndDate(yest);
    } else if (key === "7D") {
      setStartDate(toISODate(new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000)));
      setEndDate(today);
    } else if (key === "30D") {
      setStartDate(toISODate(new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000)));
      setEndDate(today);
    } else if (key === "THIS_MONTH") {
      setStartDate(`${today.slice(0, 7)}-01`);
      setEndDate(today);
    } else {
      setStartDate("");
      setEndDate("");
    }
  };

  const handleBackfill = async () => {
    if (backfilling) return;
    stopBackfillRef.current = false;
    setBackfilling(true);
    setError("");
    let totalProcessed = 0;
    let totalEventsCreated = 0;
    let retries = 0;

    try {
      while (!stopBackfillRef.current) {
        setBackfillMsg(
          `Carregando histórico para a base... (${totalProcessed} reservas processadas, ${totalEventsCreated} eventos gravados)`
        );
        const res = await fetch("/api/admin/movimentacoes/backfill", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ batchSize: 100 }),
        });
        if (!res.ok) {
          if (retries < 2 && res.status >= 500) {
            retries += 1;
            await new Promise((r) => setTimeout(r, 1200));
            continue;
          }
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || `Erro HTTP ${res.status}`);
        }
        retries = 0;
        const data = await res.json();
        totalProcessed += Number(data.processed || 0);
        totalEventsCreated += Number(data.eventsCreated || 0);

        if (data.done || Number(data.remaining || 0) === 0 || Number(data.processed || 0) === 0) {
          setBackfillMsg(
            `Histórico sincronizado! ${totalProcessed} reservas processadas (${totalEventsCreated} eventos criados). Total na base: ${data.totalEvents || 0}.`
          );
          break;
        }
      }
      if (stopBackfillRef.current) {
        setBackfillMsg(`Sincronização pausada (${totalProcessed} reservas processadas neste ciclo).`);
      }
      await fetchEvents();
    } catch (err: any) {
      setBackfillMsg(`Aviso no backfill: ${err?.message || "Erro inesperado"}`);
    } finally {
      setBackfilling(false);
    }
  };

  const handleExportCsv = () => {
    const params = buildParams(1);
    params.set("export", "csv");
    window.location.href = `/api/admin/movimentacoes?${params.toString()}`;
  };

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-[1600px] mx-auto text-gray-100">
      {/* Cabeçalho */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold text-white">Base de Movimentações de Reservas</h1>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-xs font-semibold">
              1 linha por evento · Append-Only
            </span>
          </div>
          <p className="text-xs text-gray-400 mt-1">
            Registro imutável de tudo o que acontece no dia (emissões, alterações, cancelamentos, check-outs, no-shows e PIX).
            Exportável em CSV/Excel para BI e reativação comercial.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleBackfill}
            disabled={backfilling}
            className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold transition cursor-pointer"
          >
            {backfilling ? "Sincronizando histórico..." : "Carregar Histórico (Backfill)"}
          </button>
          {backfilling && (
            <button
              type="button"
              onClick={() => {
                stopBackfillRef.current = true;
              }}
              className="px-3 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 border border-gray-600 text-xs text-amber-300 font-semibold cursor-pointer"
            >
              Parar
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition cursor-pointer"
          >
            Exportar CSV / Excel ({pagination.totalItems})
          </button>
        </div>
      </div>

      {/* Cobertura / Backfill banner */}
      {coverage && (
        <div className="bg-gray-900 border border-gray-800 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-gray-300">
            <span>
              Reservas na base: <strong className="text-white">{coverage.totalReservations}</strong>
            </span>
            <span>·</span>
            <span>
              Com histórico na ledger: <strong className="text-emerald-300">{coverage.reservationsWithEvents}</strong>
            </span>
            <span>·</span>
            <span>
              Pendentes de backfill:{" "}
              <strong className={coverage.pendingBackfill > 0 ? "text-amber-300" : "text-emerald-300"}>
                {coverage.pendingBackfill}
              </strong>
            </span>
            <span>·</span>
            <span>
              Total de linhas/eventos no banco: <strong className="text-blue-300">{coverage.totalEventsInDb}</strong>
            </span>
          </div>
          {backfillMsg && <div className="text-amber-300 font-medium">{backfillMsg}</div>}
        </div>
      )}

      {/* Filtros */}
      <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-gray-400 mr-1">Período rápido:</span>
            {(
              [
                ["TODAY", "Hoje"],
                ["YESTERDAY", "Ontem"],
                ["7D", "7 dias"],
                ["30D", "30 dias"],
                ["THIS_MONTH", "Este mês"],
                ["ALL", "Todo histórico"],
              ] as [PeriodPreset, string][]
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => applyPreset(k)}
                className={`px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer transition ${
                  preset === k
                    ? "bg-emerald-600 border-emerald-400 text-white"
                    : "bg-gray-800/70 border-gray-700 text-gray-300 hover:bg-gray-800"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setPreset("ALL");
                setStartDate(e.target.value);
              }}
              className="bg-gray-950 border border-gray-700 rounded-lg px-2.5 py-1.5 text-gray-200"
            />
            <span className="text-gray-500">até</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setPreset("ALL");
                setEndDate(e.target.value);
              }}
              className="bg-gray-950 border border-gray-700 rounded-lg px-2.5 py-1.5 text-gray-200"
            />
            <select
              value={stationFilter}
              onChange={(e) => setStationFilter(e.target.value)}
              className="bg-gray-950 border border-gray-700 rounded-lg px-2.5 py-1.5 text-gray-200"
            >
              <option value="ALL">Todas estações</option>
              {stations.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <select
              value={tariffFilter}
              onChange={(e) => setTariffFilter(e.target.value as TariffFilter)}
              className="bg-gray-950 border border-gray-700 rounded-lg px-2.5 py-1.5 text-gray-200"
            >
              <option value="ALL">Todas tarifas</option>
              <option value="ETO_ALL">Somente ETO (todas)</option>
              <option value="ETO">ETO Padrão</option>
              <option value="ETO_ZERO">ETO Franquia Zero</option>
              <option value="POA">POA (Balcão)</option>
            </select>
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Buscar reserva, cliente, telefone, cupom..."
              className="bg-gray-950 border border-gray-700 rounded-lg px-3 py-1.5 text-gray-200 w-64"
            />
          </div>
        </div>

        {/* Chips de tipo de evento */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-gray-400 mr-1">Evento:</span>
          {EVENT_FILTER_CHIPS.map((chip) => {
            const active = eventFilter === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => setEventFilter(chip.key)}
                className={`px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer transition ${
                  active
                    ? chip.isReactivation
                      ? "bg-rose-600 border-rose-400 text-white"
                      : "bg-blue-600 border-blue-400 text-white"
                    : chip.isReactivation
                      ? "bg-rose-950/40 border-rose-700/60 text-rose-300 hover:bg-rose-900/50"
                      : "bg-gray-800/60 border-gray-700 text-gray-300 hover:bg-gray-800"
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {/* Pagamento */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-gray-400 mr-1">Pagamento:</span>
          {PAYMENT_OPTIONS.map((opt) => {
            const active = paymentFilter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setPaymentFilter(opt.key)}
                className={`px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer transition ${
                  active
                    ? "bg-teal-600 border-teal-400 text-white"
                    : "bg-gray-800/60 border-gray-700 text-gray-300 hover:bg-gray-800"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* KPIs */}
      {kpis && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-3.5">
            <div className="text-[11px] text-gray-400">Emitidas + PIX Pagos</div>
            <div className="text-xl font-bold text-emerald-400 mt-1">{kpis.emitidasCount}</div>
            <div className="text-[11px] text-gray-400 mt-0.5">{fmtBrl(kpis.emitidasVolumeBrl)}</div>
          </div>

          <div className="bg-gray-900 border border-gray-800 rounded-xl p-3.5">
            <div className="text-[11px] text-gray-400">Canceladas</div>
            <div className="text-xl font-bold text-red-400 mt-1">{kpis.canceladasCount}</div>
            <div className="text-[11px] text-red-300/80 mt-0.5">{fmtBrl(kpis.canceladasVolumeBrl)}</div>
          </div>

          <div className="bg-gray-900 border border-gray-800 rounded-xl p-3.5">
            <div className="text-[11px] text-gray-400">Alteradas</div>
            <div className="text-xl font-bold text-sky-400 mt-1">{kpis.alteradasCount}</div>
            <div className="text-[11px] text-gray-400 mt-0.5">Datas / extras / voo</div>
          </div>

          <div className="bg-gray-900 border border-gray-800 rounded-xl p-3.5">
            <div className="text-[11px] text-gray-400">Check-outs (CO)</div>
            <div className="text-xl font-bold text-purple-300 mt-1">{kpis.checkoutsCount}</div>
            <div className="text-[11px] text-gray-400 mt-0.5">No-show: {kpis.noShowsCount}</div>
          </div>

          <div
            onClick={() => setEventFilter("REACTIVATION")}
            className="bg-rose-950/30 border border-rose-800/50 hover:border-rose-500 rounded-xl p-3.5 cursor-pointer transition"
          >
            <div className="text-[11px] text-rose-300 font-semibold">🔥 Fila de Reativação</div>
            <div className="text-xl font-bold text-white mt-1">{kpis.reativacaoCount}</div>
            <div className="text-[11px] text-rose-200/80 mt-0.5">{fmtBrl(kpis.reativacaoVolumeBrl)}</div>
          </div>

          <div className="bg-gray-900 border border-gray-800 rounded-xl p-3.5">
            <div className="text-[11px] text-gray-400">Markup Real (Emissões)</div>
            <div className="text-xl font-bold text-amber-300 mt-1">{fmtBrl(kpis.markupRealEmitidasBrl)}</div>
            <div className="text-[11px] text-gray-400 mt-0.5">Comissão: {fmtBrl(kpis.commissionEmitidasBrl)}</div>
          </div>
        </div>
      )}

      {error && (
        <div className="bg-red-950/50 border border-red-700 text-red-200 px-4 py-3 rounded-xl text-xs flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchEvents}
            className="px-3 py-1 rounded bg-red-700 hover:bg-red-600 text-white font-semibold cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Tabela */}
      <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-gray-950 border-b border-gray-800 text-gray-400 uppercase tracking-wider text-[11px]">
                <th className="py-3 px-3">Data / Evento / Origem</th>
                <th className="py-3 px-3">Reserva / Transição</th>
                <th className="py-3 px-3">Cliente / Reativação</th>
                <th className="py-3 px-3">Locação / Tarifa / Pgto</th>
                <th className="py-3 px-3 text-right">Original XRS</th>
                <th className="py-3 px-3 text-right">Markup Real</th>
                <th className="py-3 px-3 text-right">Total Cliente</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/80">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-gray-400">
                    Carregando movimentações...
                  </td>
                </tr>
              ) : events.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-gray-400">
                    Nenhuma movimentação encontrada para os filtros selecionados.
                    {coverage && coverage.pendingBackfill > 0 && (
                      <div className="mt-2 text-amber-300">
                        Há {coverage.pendingBackfill} reservas históricas aguardando carga — clique em &quot;Carregar Histórico (Backfill)&quot; acima.
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                events.map((ev) => {
                  const meta = EVENT_TYPE_META[ev.eventType] || {
                    label: ev.eventType,
                    cls: "bg-gray-800 text-gray-300 border-gray-700",
                  };
                  const waUrl = buildWhatsAppUrl(ev.customerPhone, ev.resNumber, ev.customerName);

                  return (
                    <tr key={ev.id} className="hover:bg-gray-800/40 align-top">
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-mono text-[11px] text-gray-200">{ev.eventAtBrt}</div>
                        <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${meta.cls}`}>
                            {meta.label}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-gray-800 text-gray-400 text-[10px]">
                            {ev.source}
                          </span>
                        </div>
                        {ev.reason && (
                          <div className="text-[11px] text-gray-400 mt-1 max-w-[240px] whitespace-normal">
                            {ev.reason}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-bold text-white text-sm">{ev.resNumber || "Sem resNumber"}</div>
                        <div className="text-[10px] text-gray-400">{ev.merchantOrderId || "—"}</div>
                        <div className="mt-1 text-[10px] text-gray-300">
                          {ev.previousStatus ? `${ev.previousStatus} → ` : ""}
                          <strong className="text-white">{ev.newStatus || "—"}</strong>
                          {(ev.previousOpStatus || ev.newOpStatus) && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-gray-800 text-blue-300 border border-gray-700">
                              {ev.previousOpStatus ? `${ev.previousOpStatus} → ` : ""}
                              {ev.newOpStatus || "—"}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 min-w-[220px]">
                        <div className="font-medium text-white">{ev.customerName || "—"}</div>
                        {ev.customerEmail && (
                          <div className="text-[11px] text-blue-300">
                            <a href={`mailto:${ev.customerEmail}`} className="hover:underline">
                              {ev.customerEmail}
                            </a>
                          </div>
                        )}
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                          {ev.customerPhone && (
                            <span className="text-[11px] text-gray-300">{ev.customerPhone}</span>
                          )}
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-1.5 py-0.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-500/40 text-[10px] font-semibold"
                            >
                              WhatsApp ↗
                            </a>
                          )}
                        </div>
                        {ev.customerDocument && (
                          <div className="text-[10px] text-gray-500 mt-0.5">Doc: {ev.customerDocument}</div>
                        )}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-1.5 py-0.5 rounded bg-gray-800 text-gray-200 border border-gray-700 text-[10px] font-semibold">
                            {ev.pickupStation || "—"}
                            {ev.returnStation && ev.returnStation !== ev.pickupStation ? ` → ${ev.returnStation}` : ""}
                          </span>
                          {ev.tariffType && (
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                                ev.tariffType === "POA"
                                  ? "bg-amber-950/50 text-amber-300 border-amber-700/40"
                                  : "bg-indigo-950/60 text-indigo-300 border-indigo-700/40"
                              }`}
                            >
                              {ev.tariffType}
                            </span>
                          )}
                          {ev.paymentMethod && (
                            <span className="px-1.5 py-0.5 rounded bg-gray-800 text-gray-300 text-[10px]">
                              {ev.paymentMethod}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-blue-300 mt-1">
                          {fmtDateBr(ev.pickupDate)} → {fmtDateBr(ev.returnDate)}
                        </div>
                        {(ev.carCategory || ev.carName) && (
                          <div className="text-[10px] text-gray-400 mt-0.5">
                            {ev.carCategory ? `${ev.carCategory} · ` : ""}
                            {ev.carName || ""}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="font-semibold text-white">{fmtBrl(ev.originalXrsBrl)}</div>
                        {ev.originalXrsLocal !== null && ev.currency && ev.currency !== "BRL" && (
                          <div className="text-[10px] text-gray-400">
                            {ev.currency} {ev.originalXrsLocal.toFixed(2)}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="font-bold text-emerald-300">{fmtBrl(ev.markupRealBrl)}</div>
                        <div className="text-[10px] text-gray-400">
                          Real: {fmtPct(ev.markupRealPercent)}
                          {ev.adminMarkupPercent !== null ? ` · Set: ${fmtPct(ev.adminMarkupPercent)}` : ""}
                        </div>
                        {ev.commissionBrl !== null && ev.commissionBrl > 0 && (
                          <div className="text-[10px] text-amber-300">Comissão: {fmtBrl(ev.commissionBrl)}</div>
                        )}
                      </td>

                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="font-semibold text-white">{fmtBrl(ev.clientTotalBrl)}</div>
                        {ev.couponCode && (
                          <div className="text-[10px] text-teal-300">
                            {ev.couponCode} (−{fmtBrl(ev.couponDiscountBrl)})
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Paginação */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-800 bg-gray-950/60 text-xs text-gray-400">
          <div>
            Página <strong className="text-white">{pagination.page}</strong> de{" "}
            <strong className="text-white">{pagination.totalPages}</strong> · {pagination.totalItems} movimentações
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 rounded bg-gray-800 hover:bg-gray-700 disabled:opacity-40 text-gray-200 border border-gray-700 cursor-pointer"
            >
              Anterior
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              className="px-3 py-1 rounded bg-gray-800 hover:bg-gray-700 disabled:opacity-40 text-gray-200 border border-gray-700 cursor-pointer"
            >
              Próxima
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
