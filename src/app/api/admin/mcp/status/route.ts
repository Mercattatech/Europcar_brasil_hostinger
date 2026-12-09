import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import prisma from '@/lib/prisma';
import { authOptions } from '@/lib/authOptions';
import { checkAdmin } from '@/lib/checkAdmin';
import { isOwnerAccountEmail, writeSecurityAudit, getClientMeta } from '@/lib/security/twoFactor';
import { getPinHash, requireMcpPanel } from '@/lib/mcp/panelSession';
import { invalidateMcpCaches, isMcpEnabled, MCP_ENABLED_KEY } from '@/lib/mcp/tokens';

export const dynamic = 'force-dynamic';

// GET: estado da central (código configurado? sou o proprietário? MCP ligado?)
export async function GET() {
  if (!(await checkAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const session = await getServerSession(authOptions);
  return NextResponse.json({
    pinConfigured: Boolean(await getPinHash()),
    isOwner: isOwnerAccountEmail(session?.user?.email),
    enabled: await isMcpEnabled(),
  });
}

// POST: liga/desliga o MCP inteiro (exige central desbloqueada)
export async function POST(req: Request) {
  const panel = await requireMcpPanel(req);
  if (!panel.ok) return panel.res;
  const body = await req.json().catch(() => ({}));
  const enabled = Boolean(body.enabled);
  await prisma.contentBlock.upsert({
    where: { key: MCP_ENABLED_KEY },
    update: { value_ptBR: enabled ? 'true' : 'false' },
    create: { key: MCP_ENABLED_KEY, value_ptBR: enabled ? 'true' : 'false' },
  });
  invalidateMcpCaches();
  const { ipAddress, userAgent } = getClientMeta(req);
  await writeSecurityAudit({
    actorEmail: panel.email,
    event: enabled ? 'MCP_ENABLED' : 'MCP_DISABLED',
    scope: 'MCP_PANEL',
    ipAddress,
    userAgent,
  });
  return NextResponse.json({ enabled });
}
