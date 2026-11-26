import { NextResponse } from 'next/server';
import { checkAdmin } from '@/lib/checkAdmin';
import prisma from '@/lib/prisma';
import { requireStepUp2FA } from '@/lib/security/twoFactor';
import { isTrustedTermsUrl } from '@/lib/termsUrlPolicy';

export const dynamic = 'force-dynamic';

const MASKED_SECRET_KEYS = new Set(['SMTP_PASS', 'RESEND_API_KEY']);

function isEmailInfraKey(key: string): boolean {
   const k = key.toUpperCase();
   return k.startsWith('SMTP_') || k.startsWith('RESEND_') || k.startsWith('EMAIL_');
}

function maskVal(val: string | null | undefined): string | null {
   if (!val) return null;
   if (val.length <= 6) return '••••••••';
   return '••••••••••••' + val.slice(-4);
}

export async function GET(request: Request) {
   if (!(await checkAdmin())) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
   }

   try {
      const { searchParams } = new URL(request.url);
      const key = searchParams.get('key');
      if (!key) return NextResponse.json({ error: 'Key is required' }, { status: 400 });

      const config = await prisma.contentBlock.findUnique({ where: { key } });
      const rawVal = config?.value_ptBR || null;
      return NextResponse.json({
         value: MASKED_SECRET_KEYS.has(key) ? maskVal(rawVal) : rawVal,
      });
   } catch (error: any) {
      console.error('Config API error:', error);
      return NextResponse.json({ error: 'Erro ao carregar configuração' }, { status: 500 });
   }
}

export async function POST(request: Request) {
   if (!(await checkAdmin())) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
   }

   try {
      const body = await request.json();
      const { key, value } = body;
      if (!key) return NextResponse.json({ error: 'Key is required' }, { status: 400 });

      // Link da Política de Privacidade: somente PDF interno (/uploads) ou domínio oficial Europcar
      if (String(key) === 'PRIVACY_POLICY_URL') {
         const v = String(value ?? '').trim();
         if (v && !isTrustedTermsUrl(v)) {
            return NextResponse.json(
               { error: 'Link da Política de Privacidade recusado: use o upload de PDF ou um link HTTPS de domínio oficial Europcar.' },
               { status: 400 }
            );
         }
      }

      const scope = String(key) === 'PRIVACY_POLICY_URL'
         ? 'TERMS_WRITE'
         : isEmailInfraKey(String(key)) ? 'EMAIL_CONFIG' : 'SITE_POPUP_WRITE';
      const stepUpErr = await requireStepUp2FA(request, scope, `Alteração de ContentBlock: ${key}`);
      if (stepUpErr) return stepUpErr;

      let nextVal = String(value ?? '');
      if (MASKED_SECRET_KEYS.has(String(key)) && nextVal.includes('••••')) {
         const existing = await prisma.contentBlock.findUnique({ where: { key: String(key) } });
         if (existing?.value_ptBR) nextVal = existing.value_ptBR;
      }

      const config = await prisma.contentBlock.upsert({
         where: { key: String(key) },
         update: { value_ptBR: nextVal },
         create: { key: String(key), value_ptBR: nextVal },
      });
      return NextResponse.json({
         success: true,
         value: MASKED_SECRET_KEYS.has(String(key)) ? maskVal(config.value_ptBR) : config.value_ptBR,
      });
   } catch (error: any) {
      console.error('Config API error:', error);
      return NextResponse.json({ error: 'Erro ao salvar configuração' }, { status: 500 });
   }
}
