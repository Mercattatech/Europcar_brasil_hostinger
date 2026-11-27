import { NextResponse } from 'next/server';
import { getCioSettings } from '@/lib/cio/cioDb';
import { runCioIngestOnce } from '@/lib/cio/cioZohoAndIngest';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const force = searchParams.get('force') === '1';
    const settings = await getCioSettings();

    if (!force && settings.ingest_enabled !== 'true') {
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason: 'INGEST_ENABLED está desativado nas configurações da Central de Inteligência.',
      });
    }

    const result = await runCioIngestOnce({ mode: 'normal' });
    return NextResponse.json({ ok: true, result });
  } catch (err: any) {
    console.error('[cron/sync-comunicado]', err);
    return NextResponse.json({ ok: false, error: err?.message || 'Erro na sincronização' }, { status: 500 });
  }
}
