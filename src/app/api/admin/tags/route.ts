import { NextResponse } from 'next/server';
import { checkAdmin } from '@/lib/checkAdmin';
import prisma from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';



// Chaves usadas para armazenar as configs no ContentBlock
const TAG_KEYS = {
   googleAnalyticsId: 'google_analytics_id',
   gtmId: 'google_tag_manager_id',
   customHeadScripts: 'custom_head_scripts',
   customBodyScripts: 'custom_body_scripts',
};

// GET — Retorna todas as tags cadastradas
export async function GET() {
   if (!(await checkAdmin())) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
   }

   try {
      const keys = Object.values(TAG_KEYS);
      const configs = await prisma.contentBlock.findMany({
         where: { key: { in: keys } }
      });

      const result: Record<string, string> = {};
      for (const key of keys) {
         const found = configs.find(c => c.key === key);
         result[key] = found?.value_ptBR || '';
      }

      return NextResponse.json(result);
   } catch (error: any) {
      console.error('Tags API error:', error);
      return NextResponse.json({ error: 'Erro ao carregar tags' }, { status: 500 });
   }
}

const GA_ID_RE = /^G-[A-Z0-9]{6,16}$/;
const GTM_ID_RE = /^GTM-[A-Z0-9]{5,12}$/;

// POST — Salva/atualiza as tags (com validação estrita anti-injeção de scripts)
export async function POST(request: Request) {
   if (!(await checkAdmin())) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
   }

   try {
      const body = await request.json();

      const rawGa = String(body.google_analytics_id ?? body.googleAnalyticsId ?? '').trim();
      const rawGtm = String(body.google_tag_manager_id ?? body.gtmId ?? '').trim();

      if (rawGa && !GA_ID_RE.test(rawGa)) {
         return NextResponse.json({ error: 'Google Analytics ID inválido (formato esperado: G-XXXXXXXXXX).' }, { status: 400 });
      }
      if (rawGtm && !GTM_ID_RE.test(rawGtm)) {
         return NextResponse.json({ error: 'Google Tag Manager ID inválido (formato esperado: GTM-XXXXXXX).' }, { status: 400 });
      }

      const safeValues: Record<string, string> = {
         google_analytics_id: rawGa,
         google_tag_manager_id: rawGtm,
         custom_head_scripts: '',
         custom_body_scripts: '',
      };

      const updates = Object.values(TAG_KEYS).map((dbKey) =>
         prisma.contentBlock.upsert({
            where: { key: dbKey },
            update: { value_ptBR: safeValues[dbKey] ?? '' },
            create: { key: dbKey, value_ptBR: safeValues[dbKey] ?? '' },
         })
      );

      await Promise.all(updates);

      return NextResponse.json({ success: true });
   } catch (error: any) {
      console.error('Tags API error:', error);
      return NextResponse.json({ error: 'Erro ao salvar tags' }, { status: 500 });
   }
}
