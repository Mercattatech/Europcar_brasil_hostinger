import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import prisma from '@/lib/prisma';
import { authOptions } from '@/lib/authOptions';
import { checkAdmin, OWNER_EMAIL } from '@/lib/checkAdmin';
import { sendTwoFactorCodeEmail, sendSecurityAlertEmail } from '@/lib/security/twoFactorEmail';

export type TwoFactorPurpose =
  | 'LOGIN'
  | 'STEP_UP'
  | 'RESERVATION_ACTION'
  | 'PARTNER_PORTAL'
  | 'PROFILE_CHANGE';

export type StepUpScope =
  | 'CIELO_CONFIG'
  | 'XRS_CONFIG'
  | 'VOID_PAYMENT'
  | 'USERS_WRITE'
  | 'MAINTENANCE_WRITE'
  | 'TAGS_WRITE'
  | 'EMAIL_CONFIG'
  | 'EXPORT_DATA'
  | 'RESERVATIONS_WRITE'
  | 'COMMERCIAL_WRITE'
  | 'SITE_POPUP_WRITE'
  | 'TERMS_WRITE'
  | 'MCP_ADMIN'
  | 'PROFILE_CHANGE';

export interface StepUpScopePolicy {
  label: string;
  singleUse: boolean;
  ttlSeconds: number;
  notifyOwner: boolean;
  adminOnly: boolean;
}

export const STEP_UP_POLICIES: Record<StepUpScope, StepUpScopePolicy> = {
  CIELO_CONFIG: {
    label: 'Alteração de credenciais Cielo / 3DS',
    singleUse: true,
    ttlSeconds: 300,
    notifyOwner: true,
    adminOnly: true,
  },
  XRS_CONFIG: {
    label: 'Alteração de contratos e credenciais XRS Europcar',
    singleUse: true,
    ttlSeconds: 300,
    notifyOwner: true,
    adminOnly: true,
  },
  VOID_PAYMENT: {
    label: 'Estorno manual de pagamento na Cielo',
    singleUse: true,
    ttlSeconds: 300,
    notifyOwner: true,
    adminOnly: true,
  },
  USERS_WRITE: {
    label: 'Gestão de usuários, administradores e vendedores',
    singleUse: true,
    ttlSeconds: 300,
    notifyOwner: true,
    adminOnly: true,
  },
  MAINTENANCE_WRITE: {
    label: 'Alteração do Modo Manutenção / redirecionamento global',
    singleUse: true,
    ttlSeconds: 300,
    notifyOwner: true,
    adminOnly: true,
  },
  TAGS_WRITE: {
    label: 'Alteração de Tags & Rastreamento (GA4 / GTM)',
    singleUse: true,
    ttlSeconds: 300,
    notifyOwner: true,
    adminOnly: true,
  },
  EMAIL_CONFIG: {
    label: 'Configuração de servidor de e-mail, templates ou WhatsApp',
    singleUse: true,
    ttlSeconds: 300,
    notifyOwner: true,
    adminOnly: true,
  },
  EXPORT_DATA: {
    label: 'Exportação de base de dados / relatórios CSV (LGPD)',
    singleUse: true,
    ttlSeconds: 300,
    notifyOwner: true,
    adminOnly: true,
  },
  RESERVATIONS_WRITE: {
    label: 'Cancelamento, edição ou emissão administrativa de reservas',
    singleUse: false,
    ttlSeconds: 600, // Janela operacional de 10 minutos
    notifyOwner: false,
    adminOnly: true,
  },
  COMMERCIAL_WRITE: {
    label: 'Alteração de margens ETO, comissões, cupons ou parceiros',
    singleUse: false,
    ttlSeconds: 600, // Janela operacional de 10 minutos
    notifyOwner: true,
    adminOnly: true,
  },
  MCP_ADMIN: {
    label: 'Acesso à central MCP (tokens de integração com IA)',
    singleUse: true,
    ttlSeconds: 300,
    notifyOwner: true,
    adminOnly: true,
  },
  TERMS_WRITE: {
    label: 'Substituição de Termos e Condições / Política de Privacidade (arquivos e links)',
    singleUse: true,
    ttlSeconds: 300,
    notifyOwner: true,
    adminOnly: true,
  },
  SITE_POPUP_WRITE: {
    label: 'Publicação ou edição de alertas e popups do site/checkout',
    singleUse: false,
    ttlSeconds: 600, // Janela operacional de 10 minutos
    notifyOwner: true,
    adminOnly: true,
  },
  PROFILE_CHANGE: {
    label: 'Alteração de dados cadastrais ou senha da conta',
    singleUse: true,
    ttlSeconds: 300,
    notifyOwner: false,
    adminOnly: false,
  },
};

export const TRUSTED_DEVICE_COOKIE = 'europcar_trusted_2fa';
export const PARTNER_PORTAL_COOKIE = 'europcar_partner_2fa';

function getSecret(namespace: string): string {
  const base = process.env.NEXTAUTH_SECRET || 'dev-fallback-secret-do-not-use-in-prod';
  return crypto.createHmac('sha256', base).update(`europcar-2fa:${namespace}`).digest('hex');
}

export function maskEmail(email: string): string {
  const clean = String(email || '').trim();
  const [local, domain] = clean.split('@');
  if (!local || !domain) return '***@***';
  if (local.length <= 2) return `${local[0] || '*'}***@${domain}`;
  return `${local.slice(0, 2)}***${local.slice(-1)}@${domain}`;
}

export function getClientMeta(req: Request): { ipAddress: string; userAgent: string } {
  const fwd = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '';
  const ipAddress = fwd.split(',')[0]?.trim().slice(0, 80) || 'unknown';
  const userAgent = (req.headers.get('user-agent') || '').slice(0, 300);
  return { ipAddress, userAgent };
}

export function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

// ── Auto-criação segura das tabelas (evita downtime se prisma migrate não rodou antes do deploy) ──
let ensureTablesPromise: Promise<void> | null = null;

export async function ensureSecurityTables(): Promise<void> {
  if (ensureTablesPromise) return ensureTablesPromise;
  ensureTablesPromise = (async () => {
    try {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "TwoFactorChallenge" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "email" TEXT NOT NULL,
          "userId" TEXT,
          "purpose" TEXT NOT NULL,
          "actionScope" TEXT NOT NULL DEFAULT '',
          "codeHash" TEXT NOT NULL,
          "attempts" INTEGER NOT NULL DEFAULT 0,
          "maxAttempts" INTEGER NOT NULL DEFAULT 5,
          "expiresAt" TIMESTAMP(3) NOT NULL,
          "consumedAt" TIMESTAMP(3),
          "stepUpUsedAt" TIMESTAMP(3),
          "ipAddress" TEXT,
          "userAgent" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "TwoFactorChallenge_email_purpose_scope_idx"
        ON "TwoFactorChallenge"("email", "purpose", "actionScope");
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "TwoFactorChallenge_createdAt_idx"
        ON "TwoFactorChallenge"("createdAt");
      `);
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "SecurityAuditLog" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "actorEmail" TEXT NOT NULL,
          "actorUserId" TEXT,
          "event" TEXT NOT NULL,
          "scope" TEXT NOT NULL DEFAULT '',
          "metadata" JSONB,
          "ipAddress" TEXT,
          "userAgent" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "SecurityAuditLog_createdAt_idx"
        ON "SecurityAuditLog"("createdAt");
      `);
    } catch (err: any) {
      console.error('[2FA] Aviso ao garantir tabelas de segurança:', err?.message);
      ensureTablesPromise = null;
    }
  })();
  return ensureTablesPromise;
}

export function hashOtpCode(challengeId: string, code: string): string {
  return crypto
    .createHmac('sha256', getSecret('otp-code'))
    .update(`${challengeId}:${code.trim()}`)
    .digest('hex');
}

export async function writeSecurityAudit(params: {
  actorEmail: string;
  actorUserId?: string | null;
  event: string;
  scope?: string;
  metadata?: Record<string, any>;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<void> {
  try {
    await ensureSecurityTables();
    await prisma.securityAuditLog.create({
      data: {
        actorEmail: params.actorEmail.trim().toLowerCase(),
        actorUserId: params.actorUserId || null,
        event: params.event,
        scope: params.scope || '',
        metadata: params.metadata || undefined,
        ipAddress: params.ipAddress || null,
        userAgent: params.userAgent || null,
      },
    });
  } catch (err: any) {
    console.warn('[SecurityAudit] Falha ao gravar log:', err?.message);
  }
}

export async function createAndSendChallenge(opts: {
  email: string;
  recipientName?: string | null;
  userId?: string | null;
  purpose: TwoFactorPurpose;
  actionScope?: string;
  purposeLabel: string;
  actionLabel?: string;
  ttlSeconds?: number;
  ipAddress?: string;
  userAgent?: string;
}): Promise<
  | { ok: true; challengeId: string; maskedEmail: string; expiresAt: string }
  | { ok: false; status: number; error: string; retryAfterSec?: number }
> {
  await ensureSecurityTables();

  const cleanEmail = opts.email.trim().toLowerCase();
  const scope = opts.actionScope || '';
  const ttlSeconds = opts.ttlSeconds || 600;
  const now = new Date();

  // 1. Cooldown de 30s para evitar cliques duplos / flood na mesma ação
  const recentSame = await prisma.twoFactorChallenge.findFirst({
    where: {
      email: cleanEmail,
      purpose: opts.purpose,
      actionScope: scope,
      consumedAt: null,
      createdAt: { gte: new Date(now.getTime() - 30_000) },
    },
    orderBy: { createdAt: 'desc' },
  });

  if (recentSame) {
    const elapsedSec = Math.floor((now.getTime() - recentSame.createdAt.getTime()) / 1000);
    const waitSec = Math.max(5, 30 - elapsedSec);
    return {
      ok: false,
      status: 429,
      retryAfterSec: waitSec,
      error: `Um código acabou de ser enviado. Aguarde ${waitSec}s para solicitar outro ou use o código já recebido.`,
    };
  }

  // 2. Rate limit de 15 minutos por e-mail e por IP
  const window15m = new Date(now.getTime() - 15 * 60_000);
  const emailCount = await prisma.twoFactorChallenge.count({
    where: { email: cleanEmail, createdAt: { gte: window15m } },
  });
  if (emailCount >= 10) {
    return {
      ok: false,
      status: 429,
      error: 'Muitos códigos solicitados em pouco tempo. Aguarde alguns minutos e tente novamente.',
    };
  }

  if (opts.ipAddress && opts.ipAddress !== 'unknown') {
    const ipCount = await prisma.twoFactorChallenge.count({
      where: { ipAddress: opts.ipAddress, createdAt: { gte: window15m } },
    });
    if (ipCount >= 20) {
      return {
        ok: false,
        status: 429,
        error: 'Limite de solicitações atingido para sua conexão. Aguarde 15 minutos.',
      };
    }
  }

  // 3. Invalidar desafios anteriores pendentes do mesmo escopo
  await prisma.twoFactorChallenge.updateMany({
    where: {
      email: cleanEmail,
      purpose: opts.purpose,
      actionScope: scope,
      consumedAt: null,
    },
    data: { consumedAt: now },
  });

  // 4. Gerar código numérico de 6 dígitos com CSPRNG
  const challengeId = crypto.randomUUID();
  const code = String(crypto.randomInt(100000, 1000000));
  const codeHash = hashOtpCode(challengeId, code);
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);

  await prisma.twoFactorChallenge.create({
    data: {
      id: challengeId,
      email: cleanEmail,
      userId: opts.userId || null,
      purpose: opts.purpose,
      actionScope: scope,
      codeHash,
      maxAttempts: 5,
      expiresAt,
      ipAddress: opts.ipAddress || null,
      userAgent: opts.userAgent || null,
    },
  });

  const mailRes = await sendTwoFactorCodeEmail({
    to: cleanEmail,
    recipientName: opts.recipientName,
    code,
    purposeLabel: opts.purposeLabel,
    actionLabel: opts.actionLabel,
    expiresInMinutes: Math.max(1, Math.round(ttlSeconds / 60)),
    ipAddress: opts.ipAddress,
  });

  if (!mailRes.success) {
    // Invalida o desafio que não pôde ser entregue
    await prisma.twoFactorChallenge.update({
      where: { id: challengeId },
      data: { consumedAt: new Date() },
    }).catch(() => {});
    return {
      ok: false,
      status: 503,
      error: mailRes.error || 'Falha ao enviar o código por e-mail.',
    };
  }

  await writeSecurityAudit({
    actorEmail: cleanEmail,
    actorUserId: opts.userId,
    event: '2FA_SENT',
    scope: `${opts.purpose}:${scope}`,
    ipAddress: opts.ipAddress,
    userAgent: opts.userAgent,
  });

  return {
    ok: true,
    challengeId,
    maskedEmail: maskEmail(cleanEmail),
    expiresAt: expiresAt.toISOString(),
  };
}

export async function verifyChallengeCode(opts: {
  challengeId: string;
  email: string;
  code: string;
  expectedPurpose: TwoFactorPurpose;
  expectedScope?: string;
  ipAddress?: string;
  userAgent?: string;
  alertOnExhaustion?: boolean;
}): Promise<
  | { ok: true; challengeId: string; email: string; userId: string | null }
  | { ok: false; status: number; error: string }
> {
  await ensureSecurityTables();

  const cleanEmail = opts.email.trim().toLowerCase();
  const cleanCode = String(opts.code || '').replace(/\D/g, '');
  const expectedScope = opts.expectedScope || '';

  if (!opts.challengeId || cleanCode.length !== 6) {
    return { ok: false, status: 400, error: 'Informe o código numérico de 6 dígitos.' };
  }

  const row = await prisma.twoFactorChallenge.findUnique({
    where: { id: opts.challengeId },
  });

  if (
    !row ||
    row.email.toLowerCase() !== cleanEmail ||
    row.purpose !== opts.expectedPurpose ||
    row.actionScope !== expectedScope
  ) {
    return { ok: false, status: 400, error: 'Código inválido ou expirado. Solicite um novo código.' };
  }

  if (row.consumedAt) {
    return { ok: false, status: 400, error: 'Este código já foi utilizado ou substituído. Solicite um novo.' };
  }

  if (new Date() > row.expiresAt) {
    await prisma.twoFactorChallenge.update({
      where: { id: row.id },
      data: { consumedAt: new Date() },
    }).catch(() => {});
    return { ok: false, status: 400, error: 'Código expirado. Clique em reenviar para receber um novo código.' };
  }

  if (row.attempts >= row.maxAttempts) {
    return { ok: false, status: 429, error: 'Número máximo de tentativas excedido. Solicite um novo código.' };
  }

  const candidateHash = hashOtpCode(row.id, cleanCode);
  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(row.codeHash, 'hex');
  const matches = a.length === b.length && crypto.timingSafeEqual(a, b);

  if (!matches) {
    const nextAttempts = row.attempts + 1;
    const exhausted = nextAttempts >= row.maxAttempts;
    await prisma.twoFactorChallenge.update({
      where: { id: row.id },
      data: {
        attempts: nextAttempts,
        ...(exhausted ? { consumedAt: new Date() } : {}),
      },
    });

    await writeSecurityAudit({
      actorEmail: cleanEmail,
      actorUserId: row.userId,
      event: '2FA_FAILED',
      scope: `${opts.expectedPurpose}:${expectedScope}`,
      metadata: { attempts: nextAttempts, exhausted },
      ipAddress: opts.ipAddress,
      userAgent: opts.userAgent,
    });

    if (exhausted && opts.alertOnExhaustion) {
      sendSecurityAlertEmail({
        subject: `5 falhas consecutivas de código 2FA (${cleanEmail})`,
        actionLabel: `Bloqueio de código 2FA por excesso de tentativas (${opts.expectedPurpose})`,
        actorEmail: cleanEmail,
        ipAddress: opts.ipAddress,
      }).catch(() => {});
    }

    const remaining = Math.max(0, row.maxAttempts - nextAttempts);
    return {
      ok: false,
      status: 401,
      error: exhausted
        ? 'Código invalidado após 5 tentativas incorretas. Solicite um novo código.'
        : `Código incorreto. Você ainda tem ${remaining} tentativa${remaining === 1 ? '' : 's'}.`,
    };
  }

  await prisma.twoFactorChallenge.update({
    where: { id: row.id },
    data: { consumedAt: new Date() },
  });

  await writeSecurityAudit({
    actorEmail: cleanEmail,
    actorUserId: row.userId,
    event: '2FA_VERIFIED',
    scope: `${opts.expectedPurpose}:${expectedScope}`,
    ipAddress: opts.ipAddress,
    userAgent: opts.userAgent,
  });

  return { ok: true, challengeId: row.id, email: cleanEmail, userId: row.userId };
}

// ── Tokens assinados para Login MFA, Dispositivo Confiável (apenas USER), Step-Up, Reservas e Parceiros ──

export function signLoginMfaProof(params: { userId: string; email: string; challengeId: string }): string {
  return jwt.sign(
    {
      typ: 'login_mfa_ok',
      uid: params.userId,
      email: params.email.trim().toLowerCase(),
      cid: params.challengeId,
    },
    getSecret('login-mfa-proof'),
    { expiresIn: '90s' }
  );
}

export function verifyLoginMfaProof(token: string | undefined | null, userId: string, email: string): boolean {
  if (!token) return false;
  try {
    const decoded = jwt.verify(token, getSecret('login-mfa-proof')) as any;
    return (
      decoded?.typ === 'login_mfa_ok' &&
      decoded?.uid === userId &&
      String(decoded?.email || '').toLowerCase() === email.trim().toLowerCase()
    );
  } catch {
    return false;
  }
}

export function signTrustedDeviceToken(params: { userId: string; email: string }): string {
  return jwt.sign(
    {
      typ: 'trusted_2fa_device',
      uid: params.userId,
      email: params.email.trim().toLowerCase(),
    },
    getSecret('trusted-device'),
    { expiresIn: '30d' }
  );
}

export function verifyTrustedDeviceCookie(cookieHeader: string | null, userId: string, email: string): boolean {
  const token = parseCookieValue(cookieHeader, TRUSTED_DEVICE_COOKIE);
  if (!token) return false;
  try {
    const decoded = jwt.verify(token, getSecret('trusted-device')) as any;
    return (
      decoded?.typ === 'trusted_2fa_device' &&
      decoded?.uid === userId &&
      String(decoded?.email || '').toLowerCase() === email.trim().toLowerCase()
    );
  } catch {
    return false;
  }
}

export function signStepUpToken(params: {
  userId: string;
  email: string;
  scope: StepUpScope;
  challengeId: string;
}): { token: string; singleUse: boolean; expiresInSeconds: number } {
  const policy = STEP_UP_POLICIES[params.scope];
  const token = jwt.sign(
    {
      typ: 'step_up_2fa',
      uid: params.userId,
      email: params.email.trim().toLowerCase(),
      scope: params.scope,
      jti: params.challengeId,
      singleUse: policy.singleUse,
    },
    getSecret('step-up-token'),
    { expiresIn: policy.ttlSeconds }
  );
  return { token, singleUse: policy.singleUse, expiresInSeconds: policy.ttlSeconds };
}

/**
 * Exige confirmação Step-Up 2FA por e-mail em rotas sensíveis.
 * Se válido, retorna `null` (prosseguir). Se ausente/inválido, retorna `NextResponse` (HTTP 428 ou 401).
 */
export async function requireStepUp2FA(
  req: Request,
  scope: StepUpScope,
  actionDetails?: string
): Promise<NextResponse | null> {
  const policy = STEP_UP_POLICIES[scope];
  if (!policy) {
    return NextResponse.json({ error: 'Escopo de segurança inválido.' }, { status: 500 });
  }

  const session = await getServerSession(authOptions);
  const rawEmail = session?.user?.email?.trim().toLowerCase();
  if (!rawEmail) {
    return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
  }

  if (policy.adminOnly) {
    const isAdmin = await checkAdmin();
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
  }

  const url = new URL(req.url);
  const token =
    req.headers.get('x-step-up-token')?.trim() ||
    url.searchParams.get('stepUpToken')?.trim() ||
    '';

  const build428 = (reason?: string) =>
    NextResponse.json(
      {
        error: reason || `Confirmação de segurança por e-mail necessária para: ${policy.label}.`,
        code: 'STEP_UP_2FA_REQUIRED',
        scope,
        scopeLabel: policy.label,
        singleUse: policy.singleUse,
      },
      { status: 428 }
    );

  if (!token) {
    return build428();
  }

  let decoded: any;
  try {
    decoded = jwt.verify(token, getSecret('step-up-token'));
  } catch {
    return build428('Seu código de confirmação expirou. Confirme novamente por e-mail.');
  }

  if (
    decoded?.typ !== 'step_up_2fa' ||
    decoded?.scope !== scope ||
    String(decoded?.email || '').toLowerCase() !== rawEmail ||
    !decoded?.jti
  ) {
    return build428();
  }

  await ensureSecurityTables();

  if (policy.singleUse) {
    // Consumo atômico de uso único: garante que o mesmo token jamais seja reaproveitado
    const updated = await prisma.twoFactorChallenge.updateMany({
      where: {
        id: String(decoded.jti),
        email: rawEmail,
        purpose: 'STEP_UP',
        actionScope: scope,
        consumedAt: { not: null },
        stepUpUsedAt: null,
      },
      data: { stepUpUsedAt: new Date() },
    });

    if (updated.count === 0) {
      return build428('Este código de confirmação única já foi utilizado. Confirme um novo código.');
    }
  }

  const { ipAddress, userAgent } = getClientMeta(req);
  await writeSecurityAudit({
    actorEmail: rawEmail,
    actorUserId: (session?.user as any)?.id || null,
    event: 'STEP_UP_ACTION',
    scope,
    metadata: actionDetails ? { details: actionDetails } : undefined,
    ipAddress,
    userAgent,
  });

  if (policy.notifyOwner) {
    sendSecurityAlertEmail({
      subject: policy.label,
      actionLabel: policy.label,
      actorEmail: rawEmail,
      details: actionDetails,
      ipAddress,
    }).catch(() => {});
  }

  return null;
}

// ── Tokens para Ações Públicas em Reservas (Consulta sem login, Alteração e Cancelamento) ──

export function signReservationActionToken(params: { email: string; resNumber: string }): string {
  return jwt.sign(
    {
      typ: 'reservation_2fa_ok',
      email: params.email.trim().toLowerCase(),
      resNumber: params.resNumber.trim(),
    },
    getSecret('reservation-action'),
    { expiresIn: '10m' }
  );
}

export function verifyReservationActionToken(
  token: string | undefined | null,
  email: string,
  resNumber: string
): boolean {
  if (!token) return false;
  try {
    const decoded = jwt.verify(token, getSecret('reservation-action')) as any;
    return (
      decoded?.typ === 'reservation_2fa_ok' &&
      String(decoded?.email || '').toLowerCase() === email.trim().toLowerCase() &&
      String(decoded?.resNumber || '').trim() === resNumber.trim()
    );
  } catch {
    return false;
  }
}

// ── Cookie de Sessão 2FA do Portal do Parceiro (/parceiro/[token]) ──

export function signPartnerPortalToken(params: { partnerId: string; email: string }): string {
  return jwt.sign(
    {
      typ: 'partner_portal_2fa_ok',
      pid: params.partnerId,
      email: params.email.trim().toLowerCase(),
    },
    getSecret('partner-portal'),
    { expiresIn: '12h' }
  );
}

export function verifyPartnerPortalCookie(cookieHeader: string | null, partnerId: string): boolean {
  const token = parseCookieValue(cookieHeader, PARTNER_PORTAL_COOKIE);
  if (!token) return false;
  try {
    const decoded = jwt.verify(token, getSecret('partner-portal')) as any;
    return decoded?.typ === 'partner_portal_2fa_ok' && decoded?.pid === partnerId;
  } catch {
    return false;
  }
}

export function isOwnerAccountEmail(email: string | null | undefined): boolean {
  return String(email || '').trim().toLowerCase() === OWNER_EMAIL;
}
