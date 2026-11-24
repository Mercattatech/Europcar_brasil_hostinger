import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';
import prisma from '@/lib/prisma';
import { isAdminRole } from '@/lib/sellerCommission';

/**
 * E-mails administrativos protegidos: NUNCA podem ser cadastrados por rotas públicas
 * (/api/auth/register ou criação automática em guestAccount).
 */
export const PROTECTED_ADMIN_EMAILS = [
  'grupomercatta@gmail.com',
  'matheus@grupomercatta.com.br',
  'matheusconti@gmail.com',
  'matheus@grupomercatta.com',
  'admin@mercatta.com.br',
];

// Mantido como alias para compatibilidade interna, sem conceder bypass automático de role
export const ADMIN_EMAILS = PROTECTED_ADMIN_EMAILS;

export const OWNER_EMAIL = 'grupomercatta@gmail.com';
export const OWNER_FALLBACK_CUTOFF = new Date('2026-11-22T00:00:00Z');

export function isProtectedAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return PROTECTED_ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

export { isAdminRole };

export async function checkAdmin(): Promise<boolean> {
  try {
    const session = await getServerSession(authOptions);
    const rawEmail = session?.user?.email?.trim();
    if (!rawEmail) return false;

    const dbUser =
      (await prisma.user.findUnique({ where: { email: rawEmail } })) ||
      (rawEmail !== rawEmail.toLowerCase()
        ? await prisma.user.findUnique({ where: { email: rawEmail.toLowerCase() } })
        : null);

    if (!dbUser || dbUser.status === 'BLOCKED') return false;

    if (isAdminRole(dbUser.role)) return true;

    if (rawEmail.toLowerCase() === OWNER_EMAIL && dbUser.createdAt < OWNER_FALLBACK_CUTOFF) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}
