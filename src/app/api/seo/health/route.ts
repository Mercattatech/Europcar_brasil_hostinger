import { NextResponse } from 'next/server';
import { evaluateSeoHealth } from '@/lib/seo/auditEngine';
import { checkRadarReadAccess } from '@/lib/seo/rbac';
import { getSearchConsoleStatus } from '@/lib/seo/searchConsole';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const access = await checkRadarReadAccess(request);
  if (!access.allowed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const [audit, gsc] = await Promise.all([evaluateSeoHealth(), getSearchConsoleStatus()]);
  return NextResponse.json({
    engine: 'Europcar SEO & GEO Engine',
    healthScore: audit.healthScore,
    methodology: audit.methodology,
    pagesScanned: audit.pagesScanned,
    issuesSummary: { p0: audit.p0Count, p1: audit.p1Count, p2: audit.p2Count },
    searchConsoleConnected: gsc.connected,
    verifiedProperty: gsc.verifiedProperty,
    generatedAt: new Date().toISOString(),
  });
}
