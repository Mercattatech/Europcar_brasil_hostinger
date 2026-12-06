import { NextResponse } from 'next/server';
import { evaluateSeoHealth } from '@/lib/seo/auditEngine';
import { checkRadarReadAccess } from '@/lib/seo/rbac';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const access = await checkRadarReadAccess(request);
  if (!access.allowed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const audit = await evaluateSeoHealth();
  return NextResponse.json({
    healthScore: audit.healthScore,
    p0: audit.p0Count,
    p1: audit.p1Count,
    p2: audit.p2Count,
    issues: audit.issues,
  });
}
