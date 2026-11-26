import crypto from 'crypto';
import prisma from '@/lib/prisma';
import { isAdminRole } from '@/lib/sellerCommission';
import { ensureSecurityTables } from '@/lib/security/twoFactor';

export type McpScope = 'READ' | 'WRITE';

export const MCP_TOKEN_PREFIX = 'ecmcp_';
export const MCP_ENABLED_KEY = 'MCP_ENABLED';

let ensurePromise: Promise<void> | null = null;

/** Cria a tabela McpToken automaticamente (sem depender de migration no deploy). */
export async function ensureMcpTables(): Promise<void> {
  if (ensurePromise) return ensurePromise;
  ensurePromise = (async () => {
    try {
      await ensureSecurityTables();
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "McpToken" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "name" TEXT NOT NULL,
          "tokenHash" TEXT NOT NULL UNIQUE,
          "tokenPrefix" TEXT NOT NULL,
          "userId" TEXT NOT NULL,
          "userEmail" TEXT NOT NULL,
          "createdBy" TEXT NOT NULL,
          "scope" TEXT NOT NULL DEFAULT 'READ',
          "allowedIps" TEXT NOT NULL DEFAULT '',
          "expiresAt" TIMESTAMP(3),
          "revokedAt" TIMESTAMP(3),
          "revokedBy" TEXT,
          "lastUsedAt" TIMESTAMP(3),
          "lastUsedIp" TEXT,
          "useCount" INTEGER NOT NULL DEFAULT 0,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "McpToken_userId_idx" ON "McpToken"("userId");`);
    } catch (err: any) {
      console.error('[MCP] Aviso ao garantir tabela McpToken:', err?.message);
      ensurePromise = null;
    }
  })();
  return ensurePromise;
}

export function generateMcpToken(): { raw: string; hash: string; prefix: string } {
  const raw = MCP_TOKEN_PREFIX + crypto.randomBytes(32).toString('base64url');
  return { raw, hash: hashMcpToken(raw), prefix: raw.slice(0, MCP_TOKEN_PREFIX.length + 6) };
}

export function hashMcpToken(raw: string): string {
  return crypto.createHash('sha256').update(String(raw).trim()).digest('hex');
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    const v = Number(p);
    if (!/^\d{1,3}$/.test(p) || v > 255) return null;
    n = (n << 8) + v;
  }
  return n >>> 0;
}

/** Aceita IP exato (IPv4/IPv6) ou faixa IPv4 em CIDR (ex.: 177.20.10.0/24). Lista vazia = qualquer IP. */
export function ipAllowed(allowedIps: string, ip: string): boolean {
  const list = String(allowedIps || '').split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
  if (list.length === 0) return true;
  const clean = ip.replace(/^::ffff:/, '');
  for (const entry of list) {
    if (!entry.includes('/')) {
      if (entry === clean) return true;
      continue;
    }
    const [base, bitsStr] = entry.split('/');
    const bits = Number(bitsStr);
    const baseInt = ipv4ToInt(base);
    const ipInt = ipv4ToInt(clean);
    if (baseInt === null || ipInt === null || !(bits >= 0 && bits <= 32)) continue;
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    if ((baseInt & mask) === (ipInt & mask)) return true;
  }
  return false;
}

export function normalizeAllowedIps(raw: string): { ok: boolean; value: string; error?: string } {
  const list = String(raw || '').split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
  for (const e of list) {
    const [base, bits] = e.split('/');
    const isV4 = ipv4ToInt(base) !== null;
    const isV6 = /^[0-9a-fA-F:]+$/.test(base) && base.includes(':');
    if (!isV4 && !isV6) return { ok: false, value: '', error: `IP inválido: ${e}` };
    if (bits !== undefined && (!isV4 || !(Number(bits) >= 8 && Number(bits) <= 32))) {
      return { ok: false, value: '', error: `Faixa inválida: ${e} (use IPv4 com /8 a /32)` };
    }
  }
  return { ok: true, value: list.slice(0, 20).join(', ') };
}

export async function isMcpEnabled(): Promise<boolean> {
  try {
    const block = await prisma.contentBlock.findUnique({ where: { key: MCP_ENABLED_KEY } });
    return block?.value_ptBR !== 'false';
  } catch {
    return false;
  }
}

export interface McpAuthContext {
  tokenId: string;
  tokenName: string;
  tokenPrefix: string;
  scope: McpScope;
  userId: string;
  userEmail: string;
  ip: string;
}

/** Valida o token do link MCP: existe, não revogado, não expirado, IP liberado e usuário ainda é admin ativo. */
export async function authenticateMcpToken(
  raw: string | null | undefined,
  ip: string
): Promise<{ ok: true; ctx: McpAuthContext } | { ok: false; status: number; error: string; tokenId?: string; userEmail?: string }> {
  await ensureMcpTables();
  const token = String(raw || '').trim();
  if (!token.startsWith(MCP_TOKEN_PREFIX) || token.length < 30 || token.length > 120) {
    return { ok: false, status: 401, error: 'Token MCP ausente ou inválido.' };
  }

  const row = await prisma.mcpToken.findUnique({ where: { tokenHash: hashMcpToken(token) } });
  if (!row) return { ok: false, status: 401, error: 'Token MCP inválido.' };
  if (row.revokedAt) return { ok: false, status: 401, error: 'Token MCP revogado.', tokenId: row.id, userEmail: row.userEmail };
  if (row.expiresAt && row.expiresAt < new Date()) {
    return { ok: false, status: 401, error: 'Token MCP expirado. Gere um novo no painel.', tokenId: row.id, userEmail: row.userEmail };
  }
  if (!ipAllowed(row.allowedIps, ip)) {
    return { ok: false, status: 403, error: `IP ${ip} não liberado para este token.`, tokenId: row.id, userEmail: row.userEmail };
  }

  const user = await prisma.user.findUnique({ where: { id: row.userId }, select: { email: true, role: true, status: true } });
  if (!user || user.status === 'BLOCKED' || !isAdminRole(user.role)) {
    return { ok: false, status: 403, error: 'O usuário dono deste token não tem mais acesso administrativo.', tokenId: row.id, userEmail: row.userEmail };
  }

  // Limite de 90 chamadas por minuto por token
  const recent = await prisma.securityAuditLog.count({
    where: { scope: `MCP:${row.id}`, createdAt: { gte: new Date(Date.now() - 60_000) } },
  });
  if (recent >= 90) {
    return { ok: false, status: 429, error: 'Limite de chamadas por minuto atingido para este token.', tokenId: row.id, userEmail: row.userEmail };
  }

  await prisma.mcpToken.update({
    where: { id: row.id },
    data: { lastUsedAt: new Date(), lastUsedIp: ip, useCount: { increment: 1 } },
  }).catch(() => {});

  return {
    ok: true,
    ctx: {
      tokenId: row.id,
      tokenName: row.name,
      tokenPrefix: row.tokenPrefix,
      scope: row.scope === 'WRITE' ? 'WRITE' : 'READ',
      userId: row.userId,
      userEmail: (user.email || row.userEmail).toLowerCase(),
      ip,
    },
  };
}
