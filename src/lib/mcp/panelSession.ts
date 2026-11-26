import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import prisma from '@/lib/prisma';
import { authOptions } from '@/lib/authOptions';
import { checkAdmin } from '@/lib/checkAdmin';
import { ensureSecurityTables } from '@/lib/security/twoFactor';

export const MCP_PIN_KEY = 'MCP_PANEL_PIN_HASH';
export const MCP_PANEL_HEADER = 'x-mcp-panel-session';
const PANEL_TTL_SECONDS = 20 * 60;

function secret(): string {
  const base = process.env.NEXTAUTH_SECRET || 'dev-fallback-secret-do-not-use-in-prod';
  return crypto.createHmac('sha256', base).update('europcar-mcp-panel').digest('hex');
}

export async function getPinHash(): Promise<string | null> {
  const block = await prisma.contentBlock.findUnique({ where: { key: MCP_PIN_KEY } }).catch(() => null);
  return block?.value_ptBR || null;
}

export function isValidPinFormat(pin: string): boolean {
  return /^\d{6,12}$/.test(pin) && !/^(\d)\1+$/.test(pin) && !'0123456789012345'.includes(pin) && !'9876543210987654'.includes(pin);
}

export async function savePin(pin: string): Promise<void> {
  const hash = await bcrypt.hash(pin, 12);
  await prisma.contentBlock.upsert({
    where: { key: MCP_PIN_KEY },
    update: { value_ptBR: hash },
    create: { key: MCP_PIN_KEY, value_ptBR: hash },
  });
}

/** Confere o código de acesso com limite de 5 erros por 15 minutos por e-mail. */
export async function checkPin(
  email: string,
  pin: string,
  ip: string
): Promise<{ ok: true } | { ok: false; status: number; error: string; failures?: number }> {
  await ensureSecurityTables();
  const since = new Date(Date.now() - 15 * 60_000);
  const failures = await prisma.securityAuditLog.count({
    where: { actorEmail: email, event: 'MCP_PIN_FAILED', createdAt: { gte: since } },
  });
  if (failures >= 5) {
    return { ok: false, status: 429, error: 'Código de acesso bloqueado por 15 minutos após 5 tentativas erradas.' };
  }

  const hash = await getPinHash();
  if (!hash) return { ok: false, status: 409, error: 'O código de acesso da central MCP ainda não foi definido.' };

  const match = await bcrypt.compare(String(pin || ''), hash);
  if (!match) {
    await prisma.securityAuditLog.create({
      data: { actorEmail: email, event: 'MCP_PIN_FAILED', scope: 'MCP_PANEL', ipAddress: ip },
    }).catch(() => {});
    const left = Math.max(0, 4 - failures);
    return { ok: false, status: 401, error: `Código de acesso incorreto. Restam ${left} tentativa${left === 1 ? '' : 's'}.`, failures: failures + 1 };
  }
  return { ok: true };
}

export function signPanelSession(email: string): { token: string; expiresAt: string } {
  const token = jwt.sign({ typ: 'mcp_panel', email: email.toLowerCase() }, secret(), { expiresIn: PANEL_TTL_SECONDS });
  return { token, expiresAt: new Date(Date.now() + PANEL_TTL_SECONDS * 1000).toISOString() };
}

/** Exige admin com 2FA + sessão desbloqueada da central MCP (código de acesso + código por e-mail). */
export async function requireMcpPanel(req: Request): Promise<{ ok: true; email: string } | { ok: false; res: NextResponse }> {
  if (!(await checkAdmin())) {
    return { ok: false, res: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  const session = await getServerSession(authOptions);
  const email = String(session?.user?.email || '').toLowerCase();
  const raw = req.headers.get(MCP_PANEL_HEADER) || '';
  try {
    const decoded = jwt.verify(raw, secret()) as any;
    if (decoded?.typ === 'mcp_panel' && decoded?.email === email) return { ok: true, email };
  } catch {}
  return {
    ok: false,
    res: NextResponse.json({ error: 'Central MCP bloqueada. Informe o código de acesso.', code: 'MCP_PANEL_LOCKED' }, { status: 401 }),
  };
}
