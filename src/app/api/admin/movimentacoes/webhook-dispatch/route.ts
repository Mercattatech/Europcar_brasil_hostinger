import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkAdmin } from '@/lib/checkAdmin';
import { ensureReservationEventTable } from '@/lib/reservations/ensureReservationEventTable';
import {
  isValidWebhookUrl,
  mergeRecoveryConfig,
  type RecoveryEventLike,
} from '@/lib/reservations/recoveryConfig';
import { dispatchRecoveryWebhook, loadRecoveryConfig } from '@/lib/reservations/recoveryWebhook';

export const dynamic = 'force-dynamic';

function buildSampleEvent(eventType: string): RecoveryEventLike {
  const nowIso = new Date().toISOString();
  return {
    id: 'test-event-preview',
    eventKey: 'test:preview',
    eventType: eventType || 'CANCELADA',
    eventAt: nowIso,
    source: 'TEST_WEBHOOK',
    reason: 'Teste de integração com n8n via painel Europcar Brasil',
    reservationId: 'test-res-uuid',
    resNumber: '1209999999',
    merchantOrderId: 'ORD_TESTE_N8N',
    previousStatus: 'CONFIRMED_PREPAID',
    newStatus: eventType === 'CANCELADA' ? 'CANCELLED' : 'CONFIRMED_PREPAID',
    previousOpStatus: 'S',
    newOpStatus: eventType === 'CANCELADA' ? 'CC' : eventType === 'CHECKOUT' ? 'CO' : eventType === 'NO_SHOW' ? 'NS' : 'S',
    customerName: 'Cliente Exemplo Europcar',
    customerEmail: 'cliente.teste@europcar.com.br',
    customerPhone: '(11) 99999-8888',
    customerDocument: '12345678900',
    pickupStation: 'FCOT01',
    returnStation: 'FCOT01',
    pickupDate: '2027-01-15',
    returnDate: '2027-01-22',
    carCategory: 'CDMR',
    carName: 'Volkswagen Golf ou similar',
    contractId: '56935466',
    tariffType: 'ETO',
    paymentMethod: 'CREDIT_CARD',
    currency: 'EUR',
    exchangeRate: 6.42,
    originalXrsBrl: 1850.0,
    originalXrsLocal: 288.16,
    markupBaseBrl: 1850.0,
    clientTotalBrl: 2312.5,
    cieloPaidBrl: 2012.5,
    onlineXrsBrl: 1550.0,
    counterXrsBrl: 300.0,
    markupRealBrl: 462.5,
    markupRealPercent: 25.0,
    adminMarkupPercent: 25.0,
    couponCode: null,
    couponDiscountBrl: 0,
    commissionBrl: 34.69,
    sellerId: null,
    metadata: { test: true },
  };
}

export async function POST(request: Request) {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await ensureReservationEventTable();
    const body = await request.json().catch(() => ({}));
    const mode = String(body?.mode || 'SINGLE').toUpperCase();
    const storedConfig = await loadRecoveryConfig(true);
    const effectiveConfig = body?.configOverride ? mergeRecoveryConfig(body.configOverride) : storedConfig;
    const targetUrl = String(body?.webhookUrl ?? effectiveConfig.webhookUrl ?? '').trim();
    const targetSecret = String(body?.webhookSecret ?? effectiveConfig.webhookSecret ?? '').trim();

    if (!isValidWebhookUrl(targetUrl)) {
      return NextResponse.json(
        { error: 'URL do webhook n8n não configurada ou inválida. Salve uma URL http(s) válida primeiro.' },
        { status: 400 }
      );
    }

    if (mode === 'TEST') {
      const eventType = String(body?.eventType || 'CANCELADA').trim().toUpperCase();
      const latestEvent = await prisma.reservationEvent.findFirst({
        where: { eventType },
        orderBy: [{ eventAt: 'desc' }],
      }).catch(() => null);

      const sample = latestEvent || buildSampleEvent(eventType);
      const result = await dispatchRecoveryWebhook({
        event: sample,
        config: effectiveConfig,
        trigger: 'TEST',
        overrideWebhookUrl: targetUrl,
        overrideWebhookSecret: targetSecret,
      });

      return NextResponse.json({
        ...result,
        usedRealSample: Boolean(latestEvent),
      });
    }

    if (mode === 'SINGLE') {
      const eventId = String(body?.eventId || '').trim();
      if (!eventId) {
        return NextResponse.json({ error: 'eventId é obrigatório' }, { status: 400 });
      }
      const ev = await prisma.reservationEvent.findUnique({ where: { id: eventId } });
      if (!ev) {
        return NextResponse.json({ error: 'Evento não encontrado' }, { status: 404 });
      }
      const result = await dispatchRecoveryWebhook({
        event: ev,
        config: effectiveConfig,
        trigger: 'MANUAL',
        overrideWebhookUrl: targetUrl,
        overrideWebhookSecret: targetSecret,
      });
      return NextResponse.json(result);
    }

    if (mode === 'BULK') {
      const rawIds: any[] = Array.isArray(body?.eventIds) ? body.eventIds : [];
      const ids: string[] = Array.from(
        new Set<string>(rawIds.map((x: any) => String(x || '').trim()).filter(Boolean))
      ).slice(0, 50);
      if (ids.length === 0) {
        return NextResponse.json({ error: 'Selecione ao menos 1 movimentação' }, { status: 400 });
      }

      const events = await prisma.reservationEvent.findMany({
        where: { id: { in: ids } },
      });

      let sent = 0;
      let failed = 0;
      const errors: { eventId: string; resNumber: string | null; error: string }[] = [];

      const CONCURRENCY = 5;
      for (let i = 0; i < events.length; i += CONCURRENCY) {
        const chunk = events.slice(i, i + CONCURRENCY);
        const results = await Promise.all(
          chunk.map(async (ev) => {
            const r = await dispatchRecoveryWebhook({
              event: ev,
              config: effectiveConfig,
              trigger: 'BULK',
              overrideWebhookUrl: targetUrl,
              overrideWebhookSecret: targetSecret,
            });
            return { ev, r };
          })
        );
        for (const { ev, r } of results) {
          if (r.ok) {
            sent += 1;
          } else {
            failed += 1;
            errors.push({
              eventId: ev.id,
              resNumber: ev.resNumber,
              error: `${r.status ?? ''} ${r.statusText}`.trim(),
            });
          }
        }
      }

      return NextResponse.json({
        ok: failed === 0,
        total: events.length,
        sent,
        failed,
        errors,
      });
    }

    return NextResponse.json({ error: 'Modo inválido (use TEST, SINGLE ou BULK)' }, { status: 400 });
  } catch (error: any) {
    console.error('[webhook-dispatch POST] Erro:', error);
    return NextResponse.json({ error: error?.message || 'Erro ao disparar webhook' }, { status: 500 });
  }
}
