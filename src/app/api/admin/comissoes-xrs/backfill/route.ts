import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { checkAdmin } from '@/lib/checkAdmin';
import { readBooking } from '@/lib/europcar/xrsClient';
import { ensureXrsNetColumns } from '@/lib/commissions/ensureXrsNetColumns';
import {
  extractXrsNetFromReservationNode,
  extractXrsNetFromXml,
  toPrismaXrsNetData,
  type ExtractedXrsNetResult,
} from '@/lib/commissions/xrsNetExtractor';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const MAX_BATCH_MS = 14_000;

export async function GET() {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await ensureXrsNetColumns();

    const [totalWithResNumber, withNet, pending, netUnavailable, checkedOutCount] = await Promise.all([
      prisma.localReservation.count({ where: { resNumber: { not: null } } }),
      prisma.localReservation.count({ where: { resNumber: { not: null }, netAmount: { not: null } } }),
      prisma.localReservation.count({
        where: { resNumber: { not: null }, xrsQuoteBreakdown: { equals: Prisma.DbNull } },
      }),
      prisma.localReservation.count({
        where: {
          resNumber: { not: null },
          netAmount: null,
          NOT: { xrsQuoteBreakdown: { equals: Prisma.DbNull } },
        },
      }),
      prisma.localReservation.count({ where: { operationalStatus: 'CO' } }),
    ]);

    return NextResponse.json({
      total: totalWithResNumber,
      withNet,
      pending,
      netUnavailable,
      checkedOutCount,
    });
  } catch (error: any) {
    console.error('[comissoes-xrs/backfill GET] Erro:', error);
    return NextResponse.json({ error: 'Erro ao contar pendências de backfill XRS' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const startedAt = Date.now();

  try {
    await ensureXrsNetColumns();

    const body = await request.json().catch(() => ({}));
    const rawMode = String(body?.mode || 'pending');
    const mode: 'pending' | 'missing_xrs' | 'all' =
      rawMode === 'all' ? 'all' : rawMode === 'missing_xrs' ? 'missing_xrs' : 'pending';

    const defaultFallback = mode === 'missing_xrs';
    const useXrsFallback = body?.useXrsFallback !== undefined ? !!body.useXrsFallback : defaultFallback;
    const defaultBatchSize = mode === 'missing_xrs' ? 4 : 10;
    const batchSize = Math.min(25, Math.max(1, Number(body?.batchSize) || defaultBatchSize));
    const offset = Math.max(0, Number(body?.offset) || 0);

    const whereClause: Prisma.LocalReservationWhereInput =
      mode === 'pending'
        ? { resNumber: { not: null }, xrsQuoteBreakdown: { equals: Prisma.DbNull } }
        : mode === 'missing_xrs'
          ? { resNumber: { not: null }, netAmount: null }
          : { resNumber: { not: null } };

    const totalMatching = await prisma.localReservation.count({ where: whereClause });
    const useOffset = mode !== 'pending';
    const batch = await prisma.localReservation.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      skip: useOffset ? offset : 0,
      take: batchSize,
      select: {
        id: true,
        resNumber: true,
        status: true,
        operationalStatus: true,
        netAmount: true,
      },
    });

    const batchResNumbers = Array.from(
      new Set(batch.map((r) => String(r.resNumber || '').trim()).filter(Boolean))
    );

    // 1 única query em LogXRS para todo o lote (em vez de N varreduras individuais)
    const logsByRes = new Map<string, Array<{ action: string; xmlResponse: string }>>();
    if (batchResNumbers.length > 0 && mode !== 'missing_xrs') {
      const batchLogs = await prisma.logXRS.findMany({
        where: {
          action: { in: ['bookReservation', 'search.searchbyid'] },
          hasError: false,
          OR: batchResNumbers.map((rn) => ({ xmlResponse: { contains: rn } })),
        },
        orderBy: { createdAt: 'desc' },
        take: batchResNumbers.length * 4,
        select: { action: true, xmlResponse: true },
      });

      for (const rn of batchResNumbers) {
        const matched = batchLogs
          .filter((l) => l.xmlResponse && l.xmlResponse.includes(rn))
          .sort((a, b) => {
            if (a.action === 'bookReservation' && b.action !== 'bookReservation') return -1;
            if (a.action !== 'bookReservation' && b.action === 'bookReservation') return 1;
            return 0;
          });
        logsByRes.set(rn, matched);
      }
    }

    let processedCount = 0;
    let filledFromLog = 0;
    let filledFromXrs = 0;
    let markedUnavailable = 0;
    let checkoutSynced = 0;
    let timedOut = false;

    const results: Array<{
      resNumber: string;
      status: 'LOG_XRS' | 'XRS_SEARCHBYID' | 'NET_INDISPONIVEL' | 'ERRO';
      detail: string;
      operationalStatus?: string;
    }> = [];

    for (const row of batch) {
      if (processedCount > 0 && Date.now() - startedAt >= MAX_BATCH_MS) {
        timedOut = true;
        break;
      }

      const resNumber = String(row.resNumber || '').trim();
      if (!resNumber) {
        processedCount += 1;
        continue;
      }

      let extracted: ExtractedXrsNetResult | null = null;
      let syncedOpStatus: string | null = null;
      let sourceUsed: 'LOG_XRS' | 'XRS_SEARCHBYID' | null = null;

      try {
        // 1. Preferencial: buscar no cache em memória do lote do LogXRS
        const sortedLogs = logsByRes.get(resNumber) || [];
        let fallbackLogNoBase: ExtractedXrsNetResult | null = null;

        for (const log of sortedLogs) {
          const parsed = await extractXrsNetFromXml(log.xmlResponse, resNumber, 'LOG_XRS');
          if (!parsed) continue;
          if (parsed.hasValidNet) {
            extracted = parsed;
            sourceUsed = 'LOG_XRS';
            break;
          }
          if (!fallbackLogNoBase) {
            fallbackLogNoBase = parsed;
          }
        }

        // 2. Fallback: consultar search.searchbyid no XRS apenas quando não achou NET no LogXRS (respeitando budget de tempo)
        if (!extracted && useXrsFallback && Date.now() - startedAt < MAX_BATCH_MS) {
          const xrs = await readBooking(resNumber);
          if (xrs.found) {
            if (xrs.xrsStatusCode && xrs.xrsStatusCode !== row.operationalStatus) {
              syncedOpStatus = xrs.xrsStatusCode;
            }
            if (xrs.reservationNode) {
              const fromXrs = extractXrsNetFromReservationNode(xrs.reservationNode, 'XRS_SEARCHBYID');
              if (fromXrs && (fromXrs.hasValidNet || !fallbackLogNoBase)) {
                extracted = fromXrs;
                sourceUsed = 'XRS_SEARCHBYID';
              }
            }
          }
        }

        if (!extracted && fallbackLogNoBase) {
          extracted = fallbackLogNoBase;
          sourceUsed = 'LOG_XRS';
        }

        if (extracted) {
          const updateData: any = {
            ...toPrismaXrsNetData(extracted),
            ...(syncedOpStatus ? { operationalStatus: syncedOpStatus } : {}),
          };
          await prisma.localReservation.update({
            where: { id: row.id },
            data: updateData,
          });
          if (syncedOpStatus) checkoutSynced += 1;

          if (extracted.hasValidNet) {
            if (sourceUsed === 'LOG_XRS') filledFromLog += 1;
            else filledFromXrs += 1;
            results.push({
              resNumber,
              status: sourceUsed || 'LOG_XRS',
              detail: `NET ${extracted.netCurrency || ''} ${extracted.netAmount?.toFixed(2)} | Markup ${extracted.markupPercent?.toFixed(2)}%`,
              ...(syncedOpStatus ? { operationalStatus: syncedOpStatus } : {}),
            });
          } else {
            markedUnavailable += 1;
            results.push({
              resNumber,
              status: 'NET_INDISPONIVEL',
              detail: 'XML sem xrsBasePrice — marcado como net indisponível',
              ...(syncedOpStatus ? { operationalStatus: syncedOpStatus } : {}),
            });
          }
        } else {
          await prisma.localReservation.update({
            where: { id: row.id },
            data: {
              ...(syncedOpStatus ? { operationalStatus: syncedOpStatus } : {}),
              xrsQuoteBreakdown: {
                version: 1,
                source: 'NOT_FOUND',
                capturedAt: new Date().toISOString(),
                netAvailable: false,
                reason: 'Sem XML em LogXRS nem cotação retornada pelo XRS',
                resNumber,
                xrsStatusCode: syncedOpStatus || row.operationalStatus || null,
                quoteRaw: {
                  xrsBasePrice: null,
                  basePrice: null,
                  totalRateEstimate: null,
                  totalRateEstimateInBookingCurrency: null,
                  totalRateEstimateInRentingCurrency: null,
                  currency: null,
                  bookingCurrencyOfTotalRateEstimate: null,
                  rentingCurrencyOfTotalRateEstimate: null,
                  exchangeRate: null,
                  isPrepaid: null,
                  isPriceSecret: null,
                  areTaxesIncluded: null,
                },
                chargeLines: [],
                payers: [],
                onlineDueLocal: null,
                onlineDueBrl: null,
                counterDueLocal: null,
                counterDueBrl: null,
                includedInsurances: [],
                mandatoryInsurances: [],
                optionalInsurances: [],
                equipments: [],
              } as any,
            },
          });
          if (syncedOpStatus) checkoutSynced += 1;
          markedUnavailable += 1;
          results.push({
            resNumber,
            status: 'NET_INDISPONIVEL',
            detail: 'Sem XML no LogXRS nem quote no XRS — marcado como net indisponível',
            ...(syncedOpStatus ? { operationalStatus: syncedOpStatus } : {}),
          });
        }
      } catch (err: any) {
        results.push({
          resNumber,
          status: 'ERRO',
          detail: err?.message || 'Erro ao processar reserva',
        });
      }

      processedCount += 1;
    }

    const filledTotal = filledFromLog + filledFromXrs;
    const nextOffset =
      mode === 'pending'
        ? 0
        : mode === 'missing_xrs'
          ? offset + Math.max(0, processedCount - filledTotal)
          : offset + processedCount;
    const remaining =
      mode === 'pending'
        ? Math.max(0, totalMatching - processedCount)
        : mode === 'missing_xrs'
          ? Math.max(0, totalMatching - filledTotal - nextOffset)
          : Math.max(0, totalMatching - nextOffset);

    return NextResponse.json({
      mode,
      processed: processedCount,
      filledFromLog,
      filledFromXrs,
      markedUnavailable,
      checkoutSynced,
      remaining,
      nextOffset,
      timedOut,
      elapsedMs: Date.now() - startedAt,
      results,
    });
  } catch (error: any) {
    console.error('[comissoes-xrs/backfill POST] Erro:', error);
    return NextResponse.json({ error: 'Erro ao executar backfill XRS NET' }, { status: 500 });
  }
}
