import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkAdmin } from '@/lib/checkAdmin';
import { runAndPersistSeoAudit } from '@/lib/seo/auditEngine';
import { logSeoAction } from '@/lib/seo/repository';
import { syncSearchConsoleFromProxy } from '@/lib/seo/searchConsole';

export const dynamic = 'force-dynamic';

async function isAuthorizedCron(req: NextRequest): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim();
  const qs = new URL(req.url).searchParams.get('secret')?.trim();
  if (cronSecret && (auth === cronSecret || qs === cronSecret)) return true;
  return await checkAdmin().catch(() => false);
}

export async function GET(req: NextRequest) {
  if (!(await isAuthorizedCron(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let scheduledPublished = 0;
  try {
    const now = new Date();
    const due = await prisma.seoPage.findMany({
      where: { status: 'SCHEDULED', scheduledAt: { lte: now } },
    });
    for (const page of due) {
      await prisma.seoPage.update({
        where: { id: page.id },
        data: { status: 'PUBLISHED', publishedAt: now },
      });
      await logSeoAction({
        entityType: 'SeoPage',
        entityId: page.id,
        action: 'SCHEDULED_PUBLISH',
        actorEmail: 'cron/seo-jobs',
        diffSummary: `Publicação agendada de /p/${page.slug}`,
      });
      scheduledPublished++;
    }
  } catch {
    // resilient if table not yet migrated
  }

  const audit = await runAndPersistSeoAudit('cron/seo-jobs');
  const gscSync = await syncSearchConsoleFromProxy(28);

  return NextResponse.json({
    ok: true,
    scheduledPublished,
    auditScore: audit.healthScore,
    gscSync,
    executedAt: new Date().toISOString(),
  });
}

export async function POST(req: NextRequest) {
  return GET(req);
}
