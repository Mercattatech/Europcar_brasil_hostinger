import crypto from 'node:crypto';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';
import prisma from '@/lib/prisma';
import { checkAdmin } from '@/lib/checkAdmin';
import { hasSeoPermissionForRole, type SeoPermission } from './rbacPolicy';

export { hasSeoPermissionForRole, type SeoPermission };

export async function checkSeoPermission(
  permission: SeoPermission
): Promise<{ allowed: boolean; actorEmail?: string; role?: string }> {
  try {
    if (await checkAdmin()) {
      const session = await getServerSession(authOptions);
      return {
        allowed: true,
        actorEmail: session?.user?.email || 'admin@europcar.com.br',
        role: 'ADMIN',
      };
    }

    const session = await getServerSession(authOptions);
    if (!(session as any)?.mfaVerified) {
      return { allowed: false };
    }
    const rawEmail = session?.user?.email?.trim().toLowerCase();
    if (!rawEmail) return { allowed: false };

    const user = await prisma.user.findFirst({
      where: { email: { equals: rawEmail, mode: 'insensitive' } },
      select: { role: true, status: true },
    });
    if (!user || user.status === 'BLOCKED') return { allowed: false };

    return {
      allowed: hasSeoPermissionForRole(user.role, permission),
      actorEmail: rawEmail,
      role: user.role,
    };
  } catch {
    return { allowed: false };
  }
}

export async function checkRadarReadAccess(request: Request): Promise<{ allowed: boolean; actor: string }> {
  try {
    if (await checkAdmin()) {
      return { allowed: true, actor: 'admin_session' };
    }

    const authHeader = request.headers.get('authorization') || '';
    const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
    const xKey = request.headers.get('x-radar-api-key')?.trim() || '';
    const token = bearer || xKey;

    if (!token) return { allowed: false, actor: 'anonymous' };

    const radarKey = process.env.RADAR_API_KEY?.trim();
    if (radarKey && token.length === radarKey.length) {
      const a = Buffer.from(token, 'utf8');
      const b = Buffer.from(radarKey, 'utf8');
      if (crypto.timingSafeEqual(a, b)) {
        return { allowed: true, actor: 'radar_api_key' };
      }
    }

    const tokenHash = crypto.createHash('sha256').update(token, 'utf8').digest('hex');
    const mcp = await prisma.mcpToken.findUnique({
      where: { tokenHash },
      select: { id: true, userEmail: true, revokedAt: true, expiresAt: true },
    });
    if (
      mcp &&
      !mcp.revokedAt &&
      (!mcp.expiresAt || mcp.expiresAt.getTime() > Date.now())
    ) {
      return { allowed: true, actor: `mcp:${mcp.userEmail}` };
    }
  } catch {
    // fail closed
  }
  return { allowed: false, actor: 'unauthorized' };
}
