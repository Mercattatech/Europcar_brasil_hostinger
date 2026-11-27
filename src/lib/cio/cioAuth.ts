/**
 * Central de Inteligência Operacional (CIO) — Autenticação e Sessões.
 *
 * Suporta:
 *  1) Sessão CIO própria via cookie `cio_sid` (login Zoho OIDC ou login corporativo autorizado);
 *  2) Integração transparente com a sessão NextAuth do site Europcar Brasil:
 *     - Qualquer administrador ativo do site (`ADMIN` / `VENDEDOR_ADMIN`) entra automaticamente como `admin` na CIO;
 *     - Qualquer funcionário/franqueado logado cujo e-mail esteja ativo em `cio_users` entra automaticamente.
 */
import crypto from 'crypto';
import { cookies } from 'next/headers';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/authOptions';
import prisma from '@/lib/prisma';
import {
  ensureCioSchema,
  nowIso,
  visibleGroupIds,
  type CioUser,
} from './cioDb';

export const CIO_COOKIE_NAME = 'cio_sid';
const SESSION_IDLE_SECONDS = 8 * 3600;
const SESSION_MAX_SECONDS = 7 * 86400;

function sha256Hex(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

async function hydrateCioUser(row: any): Promise<CioUser> {
  const gid = row.group_id != null ? Number(row.group_id) : null;
  const vis = row.role === 'admin' ? [] : await visibleGroupIds(gid);
  return {
    id: Number(row.id),
    email: String(row.email).toLowerCase(),
    name: String(row.name || ''),
    role: row.role,
    active: Number(row.active),
    group_id: gid,
    visible_groups: vis,
    is_admin: row.role === 'admin',
  };
}

export async function createCioSession(userId: number): Promise<{ token: string; csrf: string }> {
  await ensureCioSchema();
  const token = crypto.randomBytes(32).toString('base64url');
  const idHash = sha256Hex(token);
  const csrf = crypto.randomBytes(24).toString('base64url');
  const nowSec = Date.now() / 1000;
  const expiresSec = nowSec + SESSION_MAX_SECONDS;

  await prisma.$executeRawUnsafe(
    `INSERT INTO cio_sessions(id_hash, user_id, csrf_token, created_at, last_seen_at, expires_at)
     VALUES ($1, $2, $3, $4, $4, $5)`,
    idHash,
    userId,
    csrf,
    nowSec,
    expiresSec,
  );
  await prisma.$executeRawUnsafe(
    `UPDATE cio_users SET last_login_at = $1 WHERE id = $2`,
    nowIso(),
    userId,
  );
  return { token, csrf };
}

export async function destroyCioSession(rawToken?: string | null): Promise<void> {
  if (!rawToken) return;
  await ensureCioSchema();
  const idHash = sha256Hex(rawToken);
  await prisma.$executeRawUnsafe(`DELETE FROM cio_sessions WHERE id_hash = $1`, idHash);
}

export async function getCurrentCioUser(): Promise<{ user: CioUser; csrf: string } | null> {
  await ensureCioSchema();

  // 1. Verifica cookie dedicado `cio_sid`
  try {
    const cookieStore = cookies();
    const rawSid = cookieStore.get(CIO_COOKIE_NAME)?.value;
    if (rawSid) {
      const idHash = sha256Hex(rawSid);
      const nowSec = Date.now() / 1000;
      const rows = await prisma.$queryRawUnsafe<Array<any>>(
        `SELECT s.csrf_token, s.last_seen_at, s.expires_at, u.*
         FROM cio_sessions s JOIN cio_users u ON u.id = s.user_id
         WHERE s.id_hash = $1 AND u.active = 1`,
        idHash,
      );
      if (rows[0]) {
        const s = rows[0];
        if (nowSec <= Number(s.expires_at) && nowSec - Number(s.last_seen_at) <= SESSION_IDLE_SECONDS) {
          await prisma.$executeRawUnsafe(
            `UPDATE cio_sessions SET last_seen_at = $1 WHERE id_hash = $2`,
            nowSec,
            idHash,
          );
          return {
            user: await hydrateCioUser(s),
            csrf: String(s.csrf_token),
          };
        } else {
          await prisma.$executeRawUnsafe(`DELETE FROM cio_sessions WHERE id_hash = $1`, idHash);
        }
      }
    }
  } catch { /* fallback para NextAuth */ }

  // 2. Verifica sessão NextAuth do portal Europcar Brasil
  try {
    const session = await getServerSession(authOptions);
    const email = (session?.user?.email || '').trim().toLowerCase();
    if (!email) return null;

    const uRows = await prisma.$queryRawUnsafe<Array<any>>(
      `SELECT * FROM cio_users WHERE email = $1`,
      email,
    );

    if (uRows[0]) {
      if (Number(uRows[0].active) !== 1) return null;
      const user = await hydrateCioUser(uRows[0]);
      const csrf = sha256Hex(`nextauth:${email}:${user.id}`).slice(0, 32);
      return { user, csrf };
    }

    // Se o usuário logado no NextAuth for ADMIN ou VENDEDOR_ADMIN do site, cadastra automaticamente como admin na CIO
    const siteUser = await prisma.user.findUnique({
      where: { email },
      select: { role: true, status: true, name: true },
    });
    if (siteUser && siteUser.status === 'ACTIVE' && (siteUser.role === 'ADMIN' || siteUser.role === 'VENDEDOR_ADMIN')) {
      const inserted = await prisma.$queryRawUnsafe<Array<any>>(
        `INSERT INTO cio_users(email, name, role, active, last_login_at)
         VALUES ($1, $2, 'admin', 1, $3)
         ON CONFLICT (email) DO UPDATE SET role = 'admin', active = 1
         RETURNING *`,
        email,
        (siteUser.name || session?.user?.name || 'Administrador').slice(0, 100),
        nowIso(),
      );
      if (inserted[0]) {
        const user = await hydrateCioUser(inserted[0]);
        const csrf = sha256Hex(`nextauth:${email}:${user.id}`).slice(0, 32);
        return { user, csrf };
      }
    }
  } catch { /* sem sessão */ }

  return null;
}

export async function canUserUploadToCio(user: CioUser): Promise<boolean> {
  if (user.is_admin) return true;
  if (!user.group_id) return false;
  const rows = await prisma.$queryRawUnsafe<Array<{ can_upload: number }>>(
    `SELECT can_upload FROM cio_groups WHERE id = $1 AND active = 1`,
    user.group_id,
  );
  return Number(rows[0]?.can_upload || 0) === 1;
}
