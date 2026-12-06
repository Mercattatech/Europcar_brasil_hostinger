import { NextResponse } from 'next/server';
import { checkRadarReadAccess } from '@/lib/seo/rbac';
import { getSearchConsoleStatus } from '@/lib/seo/searchConsole';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const access = await checkRadarReadAccess(request);
  if (!access.allowed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const gsc = await getSearchConsoleStatus();
  return NextResponse.json({
    available: !gsc.unavailable,
    connected: gsc.connected,
    verifiedProperty: gsc.verifiedProperty,
    reason: gsc.reason || null,
    snapshot: gsc.latestSnapshot || null,
    lastSyncedAt: gsc.lastSyncedAt || null,
  });
}
