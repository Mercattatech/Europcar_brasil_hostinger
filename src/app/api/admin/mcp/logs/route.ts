import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireMcpPanel } from '@/lib/mcp/panelSession';

export const dynamic = 'force-dynamic';

// GET: log de segurança do MCP (chamadas, ações, falhas de autenticação, tokens criados/revogados)
export async function GET(req: Request) {
  const panel = await requireMcpPanel(req);
  if (!panel.ok) return panel.res;

  const url = new URL(req.url);
  const tokenId = url.searchParams.get('tokenId');
  const where: any = {
    event: { startsWith: 'MCP_' },
    createdAt: { gte: new Date(Date.now() - 30 * 86400_000) },
  };
  if (tokenId) where.scope = `MCP:${tokenId}`;

  const rows = await prisma.securityAuditLog.findMany({ where, orderBy: { createdAt: 'desc' }, take: 300 });
  return NextResponse.json({
    logs: rows.map((r) => ({
      id: r.id,
      at: r.createdAt,
      email: r.actorEmail,
      event: r.event,
      scope: r.scope,
      ip: r.ipAddress,
      metadata: r.metadata,
    })),
  });
}
