import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import prisma from '@/lib/prisma';
import { authOptions } from '@/lib/authOptions';
import { checkAdmin } from '@/lib/checkAdmin';
import { getClientMeta, requireStepUp2FA, writeSecurityAudit } from '@/lib/security/twoFactor';
import { sendSecurityAlertEmail } from '@/lib/security/twoFactorEmail';
import { checkPin, signPanelSession } from '@/lib/mcp/panelSession';

export const dynamic = 'force-dynamic';

// POST: desbloqueia a central MCP = código de acesso + código enviado por e-mail
export async function POST(req: Request) {
  if (!(await checkAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const session = await getServerSession(authOptions);
  const email = String(session?.user?.email || '').toLowerCase();
  const { ipAddress, userAgent } = getClientMeta(req);

  const body = await req.json().catch(() => ({}));
  const pinCheck = await checkPin(email, String(body.pin || ''), ipAddress);
  if (!pinCheck.ok) {
    if (pinCheck.failures && pinCheck.failures >= 3) {
      sendSecurityAlertEmail({
        subject: `${pinCheck.failures} erros no código de acesso do MCP`,
        actionLabel: 'Tentativas erradas de acesso à central MCP',
        actorEmail: email,
        ipAddress,
      }).catch(() => {});
    }
    return NextResponse.json({ error: pinCheck.error }, { status: pinCheck.status });
  }

  const stepUpErr = await requireStepUp2FA(req, 'MCP_ADMIN', 'Desbloqueio da central MCP');
  if (stepUpErr) return stepUpErr;

  await prisma.securityAuditLog.deleteMany({
    where: { actorEmail: email, event: 'MCP_PIN_FAILED', createdAt: { gte: new Date(Date.now() - 15 * 60_000) } },
  }).catch(() => {});
  await writeSecurityAudit({ actorEmail: email, event: 'MCP_PANEL_UNLOCKED', scope: 'MCP_PANEL', ipAddress, userAgent });

  const { token, expiresAt } = signPanelSession(email);
  return NextResponse.json({ panelSession: token, expiresAt });
}
