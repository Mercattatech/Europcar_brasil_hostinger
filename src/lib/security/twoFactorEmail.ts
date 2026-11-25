import nodemailer from 'nodemailer';
import { Resend } from 'resend';
import prisma from '@/lib/prisma';
import { sendEmail } from '@/lib/emailService';
import { escapeXml } from '@/lib/europcar/xmlEscape';
import { OWNER_EMAIL } from '@/lib/checkAdmin';

export interface TwoFactorEmailParams {
  to: string;
  recipientName?: string | null;
  code: string;
  purposeLabel: string;
  actionLabel?: string;
  expiresInMinutes: number;
  ipAddress?: string | null;
}

export interface SecurityAlertEmailParams {
  subject: string;
  actionLabel: string;
  actorEmail: string;
  details?: string;
  ipAddress?: string | null;
}

async function getFromAddress(): Promise<string> {
  try {
    const block = await prisma.contentBlock.findUnique({ where: { key: 'RESEND_FROM_EMAIL' } });
    return block?.value_ptBR?.trim() || process.env.RESEND_FROM_EMAIL || 'nao-responda@europcar.com.br';
  } catch {
    return process.env.RESEND_FROM_EMAIL || 'nao-responda@europcar.com.br';
  }
}

/**
 * Envio redundante em 3 camadas (DB primário -> DB secundário -> variáveis de ambiente Coolify)
 * para garantir que o código 2FA chegue mesmo se um provedor oscilar.
 */
async function deliverCriticalEmail(to: string, subject: string, html: string): Promise<{ success: boolean; error?: string }> {
  const fromEmail = await getFromAddress();

  // Camada 1 + 2: usa sendEmail oficial (já faz retry + fallback SMTP -> Resend)
  try {
    const primary = await sendEmail(fromEmail, to, subject, html);
    if (primary.success) return { success: true };
  } catch (err: any) {
    console.warn('[2FA Email] Falha no sendEmail primário:', err?.message);
  }

  // Caso EMAIL_PROVIDER esteja em RESEND e tenha falhado, tenta explicitamente SMTP do banco
  try {
    const keys = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_SECURE'];
    const blocks = await prisma.contentBlock.findMany({ where: { key: { in: keys } } });
    const cfg: Record<string, string> = {};
    for (const b of blocks) cfg[b.key] = b.value_ptBR || '';

    const host = cfg.SMTP_HOST || process.env.SMTP_HOST || '';
    const user = cfg.SMTP_USER || process.env.SMTP_USER || '';
    const pass = cfg.SMTP_PASS || process.env.SMTP_PASS || '';
    const port = parseInt(cfg.SMTP_PORT || process.env.SMTP_PORT || '587', 10) || 587;
    const secure = (cfg.SMTP_SECURE || process.env.SMTP_SECURE) === 'true' || port === 465;

    if (host && user && pass) {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
        tls: { rejectUnauthorized: false },
      });
      await transporter.sendMail({
        from: `Europcar Brasil <${user}>`,
        to,
        subject,
        html,
        envelope: { from: user, to },
      });
      return { success: true };
    }
  } catch (smtpErr: any) {
    console.warn('[2FA Email] Fallback SMTP falhou:', smtpErr?.message);
  }

  // Camada 3: Fallback direto via process.env.RESEND_API_KEY
  const envResendKey = (process.env.RESEND_API_KEY || '').trim();
  if (envResendKey) {
    try {
      const resend = new Resend(envResendKey);
      const { error } = await resend.emails.send({
        from: `Europcar Brasil <${fromEmail}>`,
        to,
        subject,
        html,
      });
      if (!error) return { success: true };
    } catch (envErr: any) {
      console.warn('[2FA Email] Fallback Resend ENV falhou:', envErr?.message);
    }
  }

  return { success: false, error: 'Não foi possível disparar o e-mail de verificação. Verifique SMTP/Resend.' };
}

export async function sendTwoFactorCodeEmail(params: TwoFactorEmailParams): Promise<{ success: boolean; error?: string }> {
  const safeName = params.recipientName ? escapeXml(params.recipientName) : '';
  const safePurpose = escapeXml(params.purposeLabel);
  const safeAction = params.actionLabel ? escapeXml(params.actionLabel) : '';
  const safeIp = params.ipAddress ? escapeXml(params.ipAddress) : 'Não identificado';
  const nowBrt = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });

  const subject = `🔐 Código ${params.code} — Verificação de Segurança Europcar Brasil`;

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1.0">
  <title>Código de Verificação</title>
</head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
  <div style="max-width:520px;margin:28px auto;background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 8px 28px rgba(0,0,0,0.08);border:1px solid #e5e7eb;">
    <div style="background:#008d36;padding:24px 28px;text-align:center;border-bottom:4px solid #FFD800;">
      <div style="font-size:26px;font-weight:900;font-style:italic;color:#ffffff;letter-spacing:-0.5px;">Europcar <span style="font-style:normal;font-size:13px;font-weight:700;opacity:0.9;">Brasil</span></div>
      <div style="color:rgba(255,255,255,0.88);font-size:12px;margin-top:4px;font-weight:600;">Verificação em Duas Etapas (2FA)</div>
    </div>

    <div style="padding:28px 28px 24px;">
      <p style="color:#111827;font-size:16px;font-weight:700;margin:0 0 8px;">
        Olá${safeName ? `, ${safeName}` : ''}!
      </p>
      <p style="color:#4b5563;font-size:14px;line-height:1.55;margin:0 0 18px;">
        Utilize o código de 6 dígitos abaixo para confirmar: <strong style="color:#111827;">${safePurpose}</strong>${safeAction ? ` (${safeAction})` : ''}.
      </p>

      <div style="background:#f0fdf4;border:2px dashed #16a34a;border-radius:12px;padding:20px 16px;text-align:center;margin:20px 0;">
        <div style="font-size:11px;font-weight:700;color:#15803d;text-transform:uppercase;letter-spacing:1.2px;margin-bottom:6px;">Seu código de segurança</div>
        <div style="font-family:'Courier New',Courier,monospace;font-size:36px;font-weight:900;letter-spacing:8px;color:#065f46;line-height:1.1;">
          ${escapeXml(params.code)}
        </div>
        <div style="font-size:12px;color:#4b5563;margin-top:8px;">
          Válido por <strong>${params.expiresInMinutes} minutos</strong> · Uso único
        </div>
      </div>

      <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;padding:12px 14px;font-size:12px;color:#6b7280;line-height:1.5;">
        <div><strong>Data/Hora (BRT):</strong> ${nowBrt}</div>
        <div><strong>IP da solicitação:</strong> ${safeIp}</div>
      </div>

      <p style="color:#b91c1c;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:10px 12px;font-size:12px;line-height:1.45;margin:16px 0 0;">
        <strong>Nunca compartilhe este código.</strong> A equipe Europcar Brasil jamais solicita códigos de segurança por WhatsApp, telefone ou e-mail. Se não foi você, altere sua senha imediatamente.
      </p>
    </div>

    <div style="background:#111827;padding:14px 24px;text-align:center;">
      <p style="color:#9ca3af;font-size:11px;margin:0;">© ${new Date().getFullYear()} Europcar Brasil · Segurança da Conta</p>
    </div>
  </div>
</body>
</html>`;

  return deliverCriticalEmail(params.to, subject, html);
}

export async function sendSecurityAlertEmail(params: SecurityAlertEmailParams): Promise<void> {
  try {
    const nowBrt = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,sans-serif;">
  <div style="max-width:540px;margin:24px auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #fecaca;">
    <div style="background:#991b1b;color:#fff;padding:18px 24px;">
      <div style="font-size:16px;font-weight:900;">🛡️ Alerta de Auditoria — Europcar Brasil</div>
    </div>
    <div style="padding:22px 24px;font-size:14px;color:#1f2937;line-height:1.6;">
      <p style="margin:0 0 12px;">Uma operação crítica foi registrada no sistema:</p>
      <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:12px 14px;font-size:13px;">
        <div><strong>Ação:</strong> ${escapeXml(params.actionLabel)}</div>
        <div><strong>Operador:</strong> ${escapeXml(params.actorEmail)}</div>
        <div><strong>Horário (BRT):</strong> ${nowBrt}</div>
        <div><strong>IP:</strong> ${escapeXml(params.ipAddress || 'Não identificado')}</div>
        ${params.details ? `<div style="margin-top:6px;"><strong>Detalhes:</strong> ${escapeXml(params.details)}</div>` : ''}
      </div>
    </div>
  </div>
</body>
</html>`;
    await deliverCriticalEmail(OWNER_EMAIL, `🛡️ [Segurança Europcar] ${params.subject}`, html);
  } catch (err: any) {
    console.warn('[SecurityAlertEmail] Erro não bloqueante:', err?.message);
  }
}
