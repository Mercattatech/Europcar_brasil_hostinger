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

  try {
    await ensureXrsNetColumns();

    const body = await request.json().catch(() => ({}));
    const mode: 'pending' | 'all' = body?.mode === 'all' ? 'all' : 'pending';
    const useXrsFallback = body?.useXrsFallback !== false;
    const batchSize = Math.min(40, Math.max(1, Number(body?.batchSize) || (useXrsFallback ? 12 : 25)));
    const offset = Math.max(0, Number(body?.offset) || 0);

    const whereClause: Prisma.LocalReservationWhereInput =
      mode === 'pending'
        ? { resNumber: { not: null }, xrsQuoteBreakdown: { equals: Prisma.DbNull } }
        : { resNumber: { not: null } };

    const totalMatching = await prisma.localReservation.count({ where: whereClause });
    const batch = await prisma.localReservation.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      skip: mode === 'all' ? offset : 0,
      take: batchSize,
      select: {
        id: true,
        resNumber: true,
        status: true,
        operationalStatus: true,
        netAmount: true,
      },
    });

    let filledFromLog = 0;
    let filledFromXrs = 0;
    let markedUnavailable = 0;
    let checkoutSynced = 0;

    const results: Array<{
      resNumber: string;
      status: 'LOG_XRS' | 'XRS_SEARCHBYID' | 'NET_INDISPONIVEL' | 'ERRO';
      detail: string;
      operationalStatus?: string;
    }> = [];

    for (const row of batch) {
      const resNumber = String(row.resNumber || '').trim();
      if (!resNumber) continue;

      let extracted: ExtractedXrsNetResult | null = null;
      let syncedOpStatus: string | null = null;
      let sourceUsed: 'LOG_XRS' | 'XRS_SEARCHBYID' | null = null;

      try {
        // 1. Preferencial: buscar XML bruto armazenado no LogXRS
        const logs = await prisma.logXRS.findMany({
          where: {
            action: { in: ['bookReservation', 'search.searchbyid'] },
            hasError: false,
            xmlResponse: { contains: resNumber },
          },
          orderBy: { createdAt: 'desc' },
          take: 8,
          select: { action: true, xmlResponse: true },
        });

        // Prioriza bookReservation com o snapshot original da venda
        const sortedLogs = [...logs].sort((a, b) => {
          if (a.action === 'bookReservation' && b.action !== 'bookReservation') return -1;
          if (a.action !== 'bookReservation' && b.action === 'bookReservation') return 1;
          return 0;
        });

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

        // 2. Fallback: consultar search.searchbyid no XRS quando não achou NET no LogXRS (ou para checar checkout CO em modo 'all')
        if ((!extracted || mode === 'all') && useXrsFallback) {
          const xrs = await readBooking(resNumber);
          if (xrs.found) {
            if (xrs.xrsStatusCode && xrs.xrsStatusCode !== row.operationalStatus) {
              syncedOpStatus = xrs.xrsStatusCode;
            }
            if (!extracted && xrs.reservationNode) {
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
    }

    const nextOffset = mode === 'all' ? offset + batch.length : 0;
    const remaining = mode === 'all'
      ? Math.max(0, totalMatching - nextOffset)
      : Math.max(0, totalMatching - batch.length);

    return NextResponse.json({
      mode,
      processed: batch.length,
      filledFromLog,
      filledFromXrs,
      markedUnavailable,
      checkoutSynced,
      remaining,
      nextOffset,
      results,
    });
  } catch (error: any) {
    console.error('[comissoes-xrs/backfill POST] Erro:', error);
    return NextResponse.json({ error: 'Erro ao executar backfill XRS NET' }, { status: 500 });
  }
}
