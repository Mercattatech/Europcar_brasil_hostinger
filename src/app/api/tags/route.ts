import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

const TAG_KEYS = [
   'google_analytics_id',
   'google_tag_manager_id',
];

const GA_ID_RE = /^G-[A-Z0-9]{6,16}$/;
const GTM_ID_RE = /^GTM-[A-Z0-9]{5,12}$/;

function extractCleanId(raw: string, re: RegExp, prefixRe: RegExp): string {
   const trimmed = (raw || '').trim();
   if (re.test(trimmed)) return trimmed;
   const match = trimmed.match(prefixRe);
   return match && re.test(match[0]) ? match[0] : '';
}

// Force dynamic rendering — this route must query the DB at runtime
export const dynamic = 'force-dynamic';

// GET — Endpoint público para carregar apenas IDs validados de GA4 e GTM.
// NUNCA retorna scripts inline arbitrários do banco (proteção anti-skimmer / PCI).
export async function GET() {
   try {
      const configs = await prisma.contentBlock.findMany({
         where: { key: { in: [...TAG_KEYS, 'custom_head_scripts'] } }
      });

      const rawGa = configs.find(c => c.key === 'google_analytics_id')?.value_ptBR || '';
      let rawGtm = configs.find(c => c.key === 'google_tag_manager_id')?.value_ptBR || '';
      if (!rawGtm) {
         const rawHead = configs.find(c => c.key === 'custom_head_scripts')?.value_ptBR || '';
         rawGtm = rawHead;
      }

      const result: Record<string, string> = {
         google_analytics_id: extractCleanId(rawGa, GA_ID_RE, /G-[A-Z0-9]{6,16}/),
         google_tag_manager_id: extractCleanId(rawGtm, GTM_ID_RE, /GTM-[A-Z0-9]{5,12}/),
         custom_head_scripts: '',
         custom_body_scripts: '',
      };

      return NextResponse.json(result, {
         headers: {
            'Cache-Control': 'no-store, max-age=0',
         }
      });
   } catch (error: any) {
      console.error('Tags public API error:', error?.message || error);
      return NextResponse.json({
         google_analytics_id: '',
         google_tag_manager_id: '',
         custom_head_scripts: '',
         custom_body_scripts: '',
      });
   }
}

