import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/authOptions';
import prisma from '@/lib/prisma';
import { buildReservationEmailVars } from '@/lib/email/reservationEmailVars';
import {
  enrichReservationEmailVars,
  loadEmailSummaryConfigFromDb,
  withReservationVarDefaults,
} from '@/lib/email/enrichReservationEmailVars';
import { fetchXrsSnapshot } from '@/lib/email/xrsReservationSnapshot';
import { filterEmailHtmlByConfig } from '@/lib/email/emailSummaryConfig';
import { upgradeTemplateWithCashSummary } from '@/lib/email/cashSummaryHtml';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

function normalizeVarKey(key: string): string {
  return key
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, '_');
}

async function getBaseTemplateForStatus(status: string): Promise<string> {
  const trigger =
    status === 'CANCELLED' || status === 'CANCELLED_GREENWAY'
      ? 'CANCELAMENTO'
      : status === 'ON_REQUEST'
      ? 'RESERVA_SOB_SOLICITACAO'
      : 'RESERVA_SUCESSO';

  try {
    const [triggersBlock, templatesBlock] = await Promise.all([
      prisma.contentBlock.findUnique({ where: { key: 'EMAIL_TRIGGERS' } }),
      prisma.contentBlock.findUnique({ where: { key: 'EMAIL_TEMPLATES' } }),
    ]);
    if (triggersBlock?.value_ptBR && templatesBlock?.value_ptBR) {
      const triggers = JSON.parse(triggersBlock.value_ptBR);
      const templates = JSON.parse(templatesBlock.value_ptBR);
      const tplId = triggers[trigger] || triggers['RESERVA_SUCESSO'];
      const found = templates.find((t: any) => t.id === tplId);
      if (found?.html) return found.html;
    }
  } catch { /* fallback para arquivo */ }

  try {
    const filePath = path.join(process.cwd(), 'docs', 'email-templates', `${trigger}.html`);
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath, 'utf-8');
    }
    const fallbackPath = path.join(process.cwd(), 'docs', 'email-templates', 'RESERVA_SUCESSO.html');
    if (fs.existsSync(fallbackPath)) {
      return fs.readFileSync(fallbackPath, 'utf-8');
    }
  } catch { /* ignora */ }

  return '';
}

/**
 * GET /api/customer/reserva-espelho/[resNumber]?email=...
 *
 * Retorna o espelho 100% idêntico ao e-mail de confirmação da reserva para exibição e impressão
 * na área do cliente (/reservas).
 */
export async function GET(
  req: Request,
  { params }: { params: { resNumber: string } },
) {
  try {
    const { resNumber } = params;
    const { searchParams } = new URL(req.url);
    const queryEmail = (searchParams.get('email') || '').trim().toLowerCase();

    const session = await getServerSession(authOptions);
    const sessionEmail = (session?.user?.email || '').trim().toLowerCase();
    const isAdmin = (session?.user as any)?.role === 'ADMIN' || (session?.user as any)?.role === 'VENDEDOR_ADMIN';

    const reservation = await prisma.localReservation.findFirst({
      where: {
        OR: [{ resNumber }, { merchantOrderId: resNumber }],
      },
    });

    if (!reservation) {
      return NextResponse.json({ error: 'Reserva não encontrada' }, { status: 404 });
    }

    let cd: any = {};
    try {
      cd =
        typeof reservation.customerData === 'string'
          ? JSON.parse(reservation.customerData)
          : reservation.customerData || {};
    } catch {
      cd = {};
    }

    const norm = (v: any) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
    const allowedEmails = [
      cd?.email,
      cd?.customer?.email,
      cd?.driver?.email,
      cd?.booking?.email,
      cd?.booking?.customer?.email,
      cd?.booking?.driver?.email,
    ]
      .map(norm)
      .filter(Boolean);

    const authorized =
      isAdmin ||
      (sessionEmail && allowedEmails.includes(sessionEmail)) ||
      (queryEmail && allowedEmails.includes(queryEmail));

    if (!authorized) {
      return NextResponse.json(
        { error: 'Não autorizado para visualizar o comprovante desta reserva.' },
        { status: 403 },
      );
    }

    const finalResNumber = reservation.resNumber || reservation.merchantOrderId || resNumber;
    const trigger =
      reservation.status === 'CANCELLED' || reservation.status === 'CANCELLED_GREENWAY'
        ? 'CANCELAMENTO'
        : reservation.status === 'ON_REQUEST'
        ? 'RESERVA_SOB_SOLICITACAO'
        : 'RESERVA_SUCESSO';

    const [emailCfg, xrsSnap, baseHtml] = await Promise.all([
      loadEmailSummaryConfigFromDb(),
      Promise.race([
        fetchXrsSnapshot(finalResNumber),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
      ]).catch(() => null),
      getBaseTemplateForStatus(reservation.status),
    ]);

    const built = buildReservationEmailVars({
      customerData: cd,
      resNumber: finalResNumber,
      amountInCents: reservation.amountInCents,
      paymentMethod: cd?.paymentMethod,
      xrs: xrsSnap,
      emailSummaryConfig: emailCfg,
    });

    const enriched = await enrichReservationEmailVars(trigger, built.vars);
    const dataVars = withReservationVarDefaults(enriched);

    let templateHtml = upgradeTemplateWithCashSummary(baseHtml);
    templateHtml = filterEmailHtmlByConfig(templateHtml, emailCfg);

    const normalizedVars: Record<string, string> = {};
    for (const [key, value] of Object.entries(dataVars)) {
      normalizedVars[normalizeVarKey(key)] = value || '';
    }

    const replaceVars = (text: string) =>
      text.replace(/\{\{([^}]+)\}\}/g, (_match, rawKey: string) => {
        const normalized = normalizeVarKey(rawKey);
        return normalized in normalizedVars ? normalizedVars[normalized] : _match;
      });

    const resolveConditionals = (text: string) =>
      text.replace(/\{\{#([^}]+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_m, rawKey: string, inner: string) =>
        normalizedVars[normalizeVarKey(rawKey)] ? inner : '',
      );

    let mirrorHtml = replaceVars(resolveConditionals(templateHtml));
    mirrorHtml = mirrorHtml.replace(/\{\{\/?#?[A-Za-z0-9_]+\}\}/g, '');

    return NextResponse.json({
      ok: true,
      resNumber: finalResNumber,
      status: reservation.status,
      vars: dataVars,
      mirrorHtml,
    });
  } catch (err: any) {
    console.error('[reserva-espelho] Erro:', err);
    return NextResponse.json({ error: 'Erro ao montar espelho da reserva' }, { status: 500 });
  }
}
