import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
export const dynamic = 'force-dynamic';

const EVENT_RE = /^[A-Za-z0-9_.\-]{1,64}$/;
const ORDER_ID_RE = /^ORD\d{10,16}$/;
const PATH_TRAVERSAL_RE = /(\.\.|%2e%2e|%2f|%5c|[\\/])/i;

// Rate limit leve em memória por IP (máx. 15 logs por minuto)
const ipBuckets = new Map<string, { count: number; resetAt: number }>();
function allowIp(ip: string): boolean {
  const now = Date.now();
  if (ipBuckets.size > 2000) {
    for (const [k, v] of ipBuckets) if (v.resetAt <= now) ipBuckets.delete(k);
  }
  const cur = ipBuckets.get(ip);
  if (!cur || cur.resetAt <= now) {
    ipBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (cur.count >= 15) return false;
  cur.count += 1;
  return true;
}

function cleanText(val: unknown, maxLen: number, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.replace(/[\x00-\x1F\x7F]/g, ' ').trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

/**
 * POST /api/cielo/log-error
 * Registra erros de client-side 3DS (ex: falha ao carregar script, recusa do banco no 3DS,
 * timeout de rede, pop-up bloqueado) na tabela LogCielo do banco de dados para visibilidade no Painel Admin,
 * trazendo o Nome do Cliente, WhatsApp, E-mail, BIN do cartão e o motivo exato.
 */
export async function POST(request: Request) {
  try {
    const forwardedFor = request.headers.get("x-forwarded-for");
    const ip = (forwardedFor ? forwardedFor.split(',')[0] : 'Desconhecido').trim().slice(0, 64);

    if (!allowIp(ip)) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    const body = await request.json();
    const {
      event,
      details,
      cardBin,
      userAgent,
      orderId,
      customerName,
      customerEmail,
      customerPhone
    } = body || {};

    const rawEvent = typeof event === 'string' ? event.trim() : 'UNKNOWN_3DS_EVENT';
    const rawOrderId = typeof orderId === 'string' ? orderId.trim() : '';

    // Bloqueia imediatamente payloads de probing / path traversal (ex.: "../../public/...")
    if (
      PATH_TRAVERSAL_RE.test(rawEvent) ||
      PATH_TRAVERSAL_RE.test(rawOrderId) ||
      !EVENT_RE.test(rawEvent) ||
      (rawOrderId && !ORDER_ID_RE.test(rawOrderId))
    ) {
      return NextResponse.json({ error: 'Payload inválido.' }, { status: 400 });
    }

    const cleanBinDigits = cardBin ? String(cardBin).replace(/\D/g, '').slice(0, 6) : '';
    const rawDetailsStr = typeof details === 'string' ? details : JSON.stringify(details || {});
    if (rawDetailsStr.length > 4000 || /(\.\.\/|\.\.\\|%2e%2e)/i.test(rawDetailsStr)) {
      return NextResponse.json({ error: 'Detalhes inválidos.' }, { status: 400 });
    }
    const detailsStr = rawDetailsStr.replace(/[\x00-\x1F\x7F]/g, ' ').slice(0, 2000);

    const safePayload = {
      event: rawEvent,
      customerName: cleanText(customerName, 120, 'Não Informado'),
      customerEmail: cleanText(customerEmail, 160, 'Não Informado'),
      customerPhone: cleanText(customerPhone, 40, 'Não Informado'),
      cardBin: cleanBinDigits.length === 6 ? `${cleanBinDigits}******` : null,
      orderId: rawOrderId || null,
      clientIp: ip,
      userAgent: cleanText(userAgent || request.headers.get('user-agent'), 250, 'Unknown Browser'),
      details: detailsStr,
      timestamp: new Date().toISOString()
    };

    const responseSummary = `Cliente: ${safePayload.customerName} | Whats: ${safePayload.customerPhone} | Email: ${safePayload.customerEmail} | Detalhes: ${detailsStr}`;

    await prisma.logCielo.create({
      data: {
        endpoint: `[3DS Client Error] ${safePayload.event}`,
        payload: JSON.stringify(safePayload),
        response: responseSummary
      }
    });

    // Registra na nova central de recusas /painel/logs (transaction_rejection_logs)
    const { registerFailedTransaction } = await import('@/lib/rejectionService');
    await registerFailedTransaction({
      provider: 'Cielo / 3DS Lynx',
      paymentMethod: 'CREDIT',
      amount: 0,
      customerName: safePayload.customerName !== 'Não Informado' ? safePayload.customerName : undefined,
      customerEmail: safePayload.customerEmail !== 'Não Informado' ? safePayload.customerEmail : undefined,
      customerPhone: safePayload.customerPhone !== 'Não Informado' ? safePayload.customerPhone : undefined,
      merchantOrderId: safePayload.orderId || undefined,
      endpoint: `[3DS Client Error] ${safePayload.event}`,
      rawPayload: safePayload,
      returnCode: safePayload.event === 'AbortedByCardVerification' ? '33' : safePayload.event,
      returnMessage: detailsStr || 'Falha ou desafio 3DS recusado pelo emissor/portador',
      is3dsError: true
    }).catch(console.error);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('[log-error] Falha ao gravar log 3DS:', error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
