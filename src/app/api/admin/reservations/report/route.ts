import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkAdmin } from '@/lib/checkAdmin';
import {
  buildPreparedReportRow,
  filterAndSummarizeReportRows,
  type ReportRowItem,
} from '@/lib/europcar/reservationsReport';

export const dynamic = 'force-dynamic';

const CACHE_TTL_MS = 20_000;
let cachedRows: { data: ReportRowItem[]; expiresAt: number } | null = null;
let inflightLoad: Promise<ReportRowItem[]> | null = null;

interface ProjectedReportDbRow {
  id: string;
  resNumber: string | null;
  status: string;
  operationalStatus: string | null;
  amountInCents: number | null;
  createdAt: Date;
  cdSlim: any;
}

async function loadPreparedReportRows(): Promise<ReportRowItem[]> {
  try {
    // Projeção SQL enxuta: nunca carrega xrs_quote_breakdown, XMLs ou arrays de itens gigantes
    const rows = await prisma.$queryRaw<ProjectedReportDbRow[]>`
      WITH base AS (
        SELECT
          id,
          "resNumber",
          status,
          "operationalStatus",
          "amountInCents",
          "createdAt",
          CASE
            WHEN jsonb_typeof("customerData"::jsonb) = 'object' THEN "customerData"::jsonb
            WHEN jsonb_typeof("customerData"::jsonb) = 'string' AND left(("customerData"::jsonb #>> '{}'), 1) = '{'
              THEN ("customerData"::jsonb #>> '{}')::jsonb
            ELSE '{}'::jsonb
          END AS cd
        FROM "LocalReservation"
        ORDER BY "createdAt" DESC
      )
      SELECT
        id,
        "resNumber",
        status,
        "operationalStatus",
        "amountInCents",
        "createdAt",
        jsonb_build_object(
          'paymentMethod', cd->'paymentMethod',
          'paymentData', CASE WHEN jsonb_typeof(cd->'paymentData') = 'object' THEN jsonb_build_object('method', cd#>>'{paymentData,method}') ELSE NULL END,
          'creditCard', CASE WHEN cd->'creditCard' IS NOT NULL AND jsonb_typeof(cd->'creditCard') <> 'null' THEN true ELSE NULL END,
          'cardLastFour', cd->'cardLastFour',
          'cieloPaymentId', cd->'cieloPaymentId',
          'nome', cd->'nome',
          'sobrenome', cd->'sobrenome',
          'email', cd->'email',
          'cpf', cd->'cpf',
          'contractID', cd->'contractID',
          'taxaDevolucao', cd->'taxaDevolucao',
          'oneWayFee', cd->'oneWayFee',
          'amountCounter', cd->'amountCounter',
          'paymentSplit', CASE
            WHEN jsonb_typeof(cd->'paymentSplit') = 'object' THEN jsonb_build_object(
              'hasSplit', cd#>'{paymentSplit,hasSplit}',
              'currencyLocal', cd#>'{paymentSplit,currencyLocal}',
              'totalBRL', cd#>'{paymentSplit,totalBRL}',
              'totalLocal', cd#>'{paymentSplit,totalLocal}',
              'online', CASE WHEN jsonb_typeof(cd#>'{paymentSplit,online}') = 'object' THEN jsonb_build_object(
                'subtotalBRL', cd#>'{paymentSplit,online,subtotalBRL}',
                'subtotalLocal', cd#>'{paymentSplit,online,subtotalLocal}'
              ) ELSE NULL END,
              'counter', CASE WHEN jsonb_typeof(cd#>'{paymentSplit,counter}') = 'object' THEN jsonb_build_object(
                'subtotalBRL', cd#>'{paymentSplit,counter,subtotalBRL}',
                'subtotalLocal', cd#>'{paymentSplit,counter,subtotalLocal}'
              ) ELSE NULL END
            )
            ELSE NULL
          END,
          'bookingData', CASE
            WHEN jsonb_typeof(cd#>'{bookingData,paymentSplit}') = 'object' THEN jsonb_build_object(
              'paymentSplit', jsonb_build_object(
                'hasSplit', cd#>'{bookingData,paymentSplit,hasSplit}',
                'currencyLocal', cd#>'{bookingData,paymentSplit,currencyLocal}',
                'totalBRL', cd#>'{bookingData,paymentSplit,totalBRL}',
                'totalLocal', cd#>'{bookingData,paymentSplit,totalLocal}',
                'online', CASE WHEN jsonb_typeof(cd#>'{bookingData,paymentSplit,online}') = 'object' THEN jsonb_build_object(
                  'subtotalBRL', cd#>'{bookingData,paymentSplit,online,subtotalBRL}',
                  'subtotalLocal', cd#>'{bookingData,paymentSplit,online,subtotalLocal}'
                ) ELSE NULL END,
                'counter', CASE WHEN jsonb_typeof(cd#>'{bookingData,paymentSplit,counter}') = 'object' THEN jsonb_build_object(
                  'subtotalBRL', cd#>'{bookingData,paymentSplit,counter,subtotalBRL}',
                  'subtotalLocal', cd#>'{bookingData,paymentSplit,counter,subtotalLocal}'
                ) ELSE NULL END
              )
            )
            ELSE NULL
          END,
          'pricingSnapshot', CASE
            WHEN jsonb_typeof(cd#>'{pricingSnapshot,paymentSplit}') = 'object' THEN jsonb_build_object(
              'paymentSplit', jsonb_build_object(
                'hasSplit', cd#>'{pricingSnapshot,paymentSplit,hasSplit}',
                'currencyLocal', cd#>'{pricingSnapshot,paymentSplit,currencyLocal}',
                'totalBRL', cd#>'{pricingSnapshot,paymentSplit,totalBRL}',
                'totalLocal', cd#>'{pricingSnapshot,paymentSplit,totalLocal}',
                'online', CASE WHEN jsonb_typeof(cd#>'{pricingSnapshot,paymentSplit,online}') = 'object' THEN jsonb_build_object(
                  'subtotalBRL', cd#>'{pricingSnapshot,paymentSplit,online,subtotalBRL}',
                  'subtotalLocal', cd#>'{pricingSnapshot,paymentSplit,online,subtotalLocal}'
                ) ELSE NULL END,
                'counter', CASE WHEN jsonb_typeof(cd#>'{pricingSnapshot,paymentSplit,counter}') = 'object' THEN jsonb_build_object(
                  'subtotalBRL', cd#>'{pricingSnapshot,paymentSplit,counter,subtotalBRL}',
                  'subtotalLocal', cd#>'{pricingSnapshot,paymentSplit,counter,subtotalLocal}'
                ) ELSE NULL END
              )
            )
            ELSE NULL
          END,
          'booking', CASE
            WHEN jsonb_typeof(cd->'booking') = 'object' THEN jsonb_build_object(
              'pickupStation', cd#>'{booking,pickupStation}',
              'returnStation', cd#>'{booking,returnStation}',
              'stationCountry', cd#>'{booking,stationCountry}',
              'pickupDate', cd#>'{booking,pickupDate}',
              'pickupTime', cd#>'{booking,pickupTime}',
              'returnDate', cd#>'{booking,returnDate}',
              'returnTime', cd#>'{booking,returnTime}',
              'duration', cd#>'{booking,duration}',
              'days', cd#>'{booking,days}',
              'contractID', cd#>'{booking,contractID}',
              'exchangeRate', cd#>'{booking,exchangeRate}',
              'taxaDevolucao', cd#>'{booking,taxaDevolucao}',
              'oneWayFee', cd#>'{booking,oneWayFee}',
              'payerSplit', cd#>'{booking,payerSplit}',
              'xrsEquipment', cd#>'{booking,xrsEquipment}',
              'quoteInsurances', cd#>'{booking,quoteInsurances}',
              'paymentSplit', CASE
                WHEN jsonb_typeof(cd#>'{booking,paymentSplit}') = 'object' THEN jsonb_build_object(
                  'hasSplit', cd#>'{booking,paymentSplit,hasSplit}',
                  'currencyLocal', cd#>'{booking,paymentSplit,currencyLocal}',
                  'totalBRL', cd#>'{booking,paymentSplit,totalBRL}',
                  'totalLocal', cd#>'{booking,paymentSplit,totalLocal}',
                  'online', CASE WHEN jsonb_typeof(cd#>'{booking,paymentSplit,online}') = 'object' THEN jsonb_build_object(
                    'subtotalBRL', cd#>'{booking,paymentSplit,online,subtotalBRL}',
                    'subtotalLocal', cd#>'{booking,paymentSplit,online,subtotalLocal}'
                  ) ELSE NULL END,
                  'counter', CASE WHEN jsonb_typeof(cd#>'{booking,paymentSplit,counter}') = 'object' THEN jsonb_build_object(
                    'subtotalBRL', cd#>'{booking,paymentSplit,counter,subtotalBRL}',
                    'subtotalLocal', cd#>'{booking,paymentSplit,counter,subtotalLocal}'
                  ) ELSE NULL END
                )
                ELSE NULL
              END,
              'car', CASE
                WHEN jsonb_typeof(cd#>'{booking,car}') = 'object' THEN jsonb_build_object(
                  'carCategorySample', cd#>'{booking,car,carCategorySample}',
                  'carCategoryName', cd#>'{booking,car,carCategoryName}',
                  'carCategoryCode', cd#>'{booking,car,carCategoryCode}',
                  'currency', cd#>'{booking,car,currency}',
                  'bookingCurrencyOfTotalRateEstimate', cd#>'{booking,car,bookingCurrencyOfTotalRateEstimate}',
                  'exchangeRate', cd#>'{booking,car,exchangeRate}',
                  'totalRateEstimate', cd#>'{booking,car,totalRateEstimate}',
                  'totalRateEstimateInBookingCurrency', cd#>'{booking,car,totalRateEstimateInBookingCurrency}',
                  'quoteInsurances', cd#>'{booking,car,quoteInsurances}'
                )
                ELSE NULL
              END
            )
            ELSE NULL
          END,
          'bookingResponse', CASE
            WHEN jsonb_typeof(COALESCE(cd#>'{bookingResponse,reservation,quote}', cd#>'{bookingResponse,quote}')) = 'object'
              THEN jsonb_build_object(
                'quote', jsonb_build_object(
                  'isPrepaid', COALESCE(cd#>'{bookingResponse,reservation,quote,isPrepaid}', cd#>'{bookingResponse,quote,isPrepaid}'),
                  'currency', COALESCE(cd#>'{bookingResponse,reservation,quote,currency}', cd#>'{bookingResponse,quote,currency}'),
                  'exchangeRate', COALESCE(cd#>'{bookingResponse,reservation,quote,exchangeRate}', cd#>'{bookingResponse,quote,exchangeRate}'),
                  'totalRateEstimate', COALESCE(cd#>'{bookingResponse,reservation,quote,totalRateEstimate}', cd#>'{bookingResponse,quote,totalRateEstimate}'),
                  'totalRateEstimateInBookingCurrency', COALESCE(cd#>'{bookingResponse,reservation,quote,totalRateEstimateInBookingCurrency}', cd#>'{bookingResponse,quote,totalRateEstimateInBookingCurrency}')
                )
              )
            ELSE NULL
          END
        ) AS "cdSlim"
      FROM base
    `;

    return rows.map((r) =>
      buildPreparedReportRow(
        {
          id: r.id,
          resNumber: r.resNumber,
          status: r.status,
          operationalStatus: r.operationalStatus,
          amountInCents: r.amountInCents ? Number(r.amountInCents) : null,
          createdAt: r.createdAt,
        },
        r.cdSlim
      )
    );
  } catch (sqlErr) {
    console.warn('[reservations/report GET] Fallback para findMany:', (sqlErr as any)?.message);
    const rows = await prisma.localReservation.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        resNumber: true,
        status: true,
        operationalStatus: true,
        amountInCents: true,
        createdAt: true,
        customerData: true,
      },
    });
    return rows.map((r) => buildPreparedReportRow(r));
  }
}

async function getCachedPreparedRows(forceRefresh: boolean): Promise<{ rows: ReportRowItem[]; cached: boolean }> {
  const now = Date.now();
  if (!forceRefresh && cachedRows && cachedRows.expiresAt > now) {
    return { rows: cachedRows.data, cached: true };
  }
  if (!forceRefresh && inflightLoad) {
    const rows = await inflightLoad;
    return { rows, cached: true };
  }
  const p = loadPreparedReportRows()
    .then((data) => {
      cachedRows = { data, expiresAt: Date.now() + CACHE_TTL_MS };
      return data;
    })
    .finally(() => {
      if (inflightLoad === p) inflightLoad = null;
    });
  inflightLoad = p;
  const rows = await p;
  return { rows, cached: false };
}

export async function GET(req: Request) {
  const t0 = Date.now();
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const forceRefresh = searchParams.get('refresh') === '1';
    const status = searchParams.get('status') || 'ALL';
    const operationalStatus = searchParams.get('operationalStatus') || 'ALL';
    const startDate = searchParams.get('startDate') || '';
    const endDate = searchParams.get('endDate') || '';
    const page = parseInt(searchParams.get('page') || '1', 10) || 1;
    const pageSize = parseInt(searchParams.get('pageSize') || '50', 10) || 50;

    const { rows, cached } = await getCachedPreparedRows(forceRefresh);
    const result = filterAndSummarizeReportRows(rows, {
      status,
      operationalStatus,
      startDate,
      endDate,
      page,
      pageSize,
    });

    return NextResponse.json({
      items: result.items,
      summary: result.summary,
      pagination: {
        page: result.page,
        pageSize: result.pageSize,
        total: result.total,
        totalPages: result.totalPages,
      },
      cached,
      durationMs: Date.now() - t0,
    });
  } catch (error: any) {
    console.error('[reservations/report GET] Error:', error);
    return NextResponse.json({ error: 'Erro ao gerar relatório de reservas' }, { status: 500 });
  }
}
