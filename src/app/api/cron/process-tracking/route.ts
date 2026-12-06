import { NextRequest, NextResponse } from 'next/server';
import { checkAdmin } from '@/lib/checkAdmin';
import { markAbandonedJourneys } from '@/lib/journey/abandonment';
import { processPendingOutbox } from '@/lib/tracking/dispatcher';

export const dynamic = 'force-dynamic';

async function isAuthorizedCron(req: NextRequest): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim();
  const querySecret = new URL(req.url).searchParams.get('secret')?.trim();

  if (cronSecret && (authHeader === cronSecret || querySecret === cronSecret)) {
    return true;
  }
  return await checkAdmin().catch(() => false);
}

export async function GET(req: NextRequest) {
  if (!(await isAuthorizedCron(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const abandonedMarked = await markAbandonedJourneys(30);
  const outboxResult = await processPendingOutbox(50);

  return NextResponse.json({
    ok: true,
    abandonedMarked,
    outbox: outboxResult,
    executedAt: new Date().toISOString(),
  });
}

export async function POST(req: NextRequest) {
  return GET(req);
}
