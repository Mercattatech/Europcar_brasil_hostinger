import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { isAdminRole } from '@/lib/sellerCommission';
import { getClientMeta, writeSecurityAudit } from '@/lib/security/twoFactor';
import { sendSecurityAlertEmail } from '@/lib/security/twoFactorEmail';
import { requireMcpPanel } from '@/lib/mcp/panelSession';
import { ensureMcpTables, generateMcpToken, invalidateMcpCaches, normalizeAllowedIps } from '@/lib/mcp/tokens';
import { mcpToolCatalog } from '@/lib/mcp/server';

export const dynamic = 'force-dynamic';

const SITE_ORIGIN = 'https://www.europcar.com.br';

// GET: lista tokens, usuários elegíveis e catálogo de ferramentas
export async function GET(req: Request) {
  const panel = await requireMcpPanel(req);
  if (!panel.ok) return panel.res;
  await ensureMcpTables();

  const [tokens, users] = await Promise.all([
    prisma.mcpToken.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }),
    prisma.user.findMany({
      where: { role: { in: ['ADMIN', 'VENDEDOR_ADMIN'] }, status: { not: 'BLOCKED' } },
      select: { id: true, name: true, email: true, role: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  return NextResponse.json({
    baseUrl: `${SITE_ORIGIN}/api/mcp`,
    tokens: tokens.map(({ tokenHash: _h, ...t }) => t),
    users,
    tools: mcpToolCatalog(),
  });
}

// POST: cria um token individual para um usuário (o link completo aparece UMA única vez)
export async function POST(req: Request) {
  const panel = await requireMcpPanel(req);
  if (!panel.ok) return panel.res;
  await ensureMcpTables();

  const body = await req.json().catch(() => ({}));
  const name = String(body.name || '').replace(/[<>]/g, '').trim().slice(0, 60);
  const scope = body.scope === 'WRITE' ? 'WRITE' : 'READ';
  const days = Number(body.expiresInDays);
  const ips = normalizeAllowedIps(String(body.allowedIps || ''));

  if (!name) return NextResponse.json({ error: 'Dê um nome ao token (ex.: "Claude do Matheus").' }, { status: 400 });
  if (!ips.ok) return NextResponse.json({ error: ips.error }, { status: 400 });
  if (![7, 30, 90, 180, 365, 0].includes(days)) {
    return NextResponse.json({ error: 'Validade inválida.' }, { status: 400 });
  }

  const user = await prisma.user.findUnique({ where: { id: String(body.userId || '') } });
  if (!user || !user.email || user.status === 'BLOCKED' || !isAdminRole(user.role)) {
    return NextResponse.json({ error: 'Selecione um usuário administrador ativo.' }, { status: 400 });
  }

  const { raw, hash, prefix } = generateMcpToken();
  const created = await prisma.mcpToken.create({
    data: {
      name,
      tokenHash: hash,
      tokenPrefix: prefix,
      userId: user.id,
      userEmail: user.email.toLowerCase(),
      createdBy: panel.email,
      scope,
      allowedIps: ips.value,
      expiresAt: days > 0 ? new Date(Date.now() + days * 86400_000) : null,
    },
  });

  const { ipAddress, userAgent } = getClientMeta(req);
  await writeSecurityAudit({
    actorEmail: panel.email,
    event: 'MCP_TOKEN_CREATED',
    scope: `MCP:${created.id}`,
    metadata: { token: name, prefixo: prefix, usuario: user.email, permissao: scope, validadeDias: days, ips: ips.value },
    ipAddress,
    userAgent,
  });
  sendSecurityAlertEmail({
    subject: `Novo token MCP: ${name}`,
    actionLabel: `Token MCP criado para ${user.email} (${scope === 'WRITE' ? 'leitura + ações' : 'somente leitura'})`,
    actorEmail: panel.email,
    details: `Prefixo ${prefix} · validade ${days > 0 ? `${days} dias` : 'sem expiração'} · IPs: ${ips.value || 'qualquer'}`,
    ipAddress,
  }).catch(() => {});

  return NextResponse.json({
    token: raw,
    link: `${SITE_ORIGIN}/api/mcp/${raw}`,
    id: created.id,
    prefix,
  });
}

// DELETE ?id=...: revoga um token imediatamente
export async function DELETE(req: Request) {
  const panel = await requireMcpPanel(req);
  if (!panel.ok) return panel.res;
  await ensureMcpTables();

  const id = new URL(req.url).searchParams.get('id') || '';
  const row = await prisma.mcpToken.findUnique({ where: { id } });
  if (!row) return NextResponse.json({ error: 'Token não encontrado.' }, { status: 404 });
  if (row.revokedAt) return NextResponse.json({ success: true });

  await prisma.mcpToken.update({ where: { id }, data: { revokedAt: new Date(), revokedBy: panel.email } });
  invalidateMcpCaches(id);
  const { ipAddress, userAgent } = getClientMeta(req);
  await writeSecurityAudit({
    actorEmail: panel.email,
    event: 'MCP_TOKEN_REVOKED',
    scope: `MCP:${id}`,
    metadata: { token: row.name, prefixo: row.tokenPrefix, usuario: row.userEmail },
    ipAddress,
    userAgent,
  });
  return NextResponse.json({ success: true });
}
