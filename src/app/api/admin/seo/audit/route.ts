import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { runAndPersistSeoAudit } from '@/lib/seo/auditEngine';
import { checkSeoPermission } from '@/lib/seo/rbac';

export const dynamic = 'force-dynamic';

export async function GET() {
  const perm = await checkSeoPermission('seo.audit.view');
  if (!perm.allowed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const audits = await prisma.seoAudit
    .findMany({
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: { issues: { take: 100 } },
    })
    .catch(() => []);

  return NextResponse.json({ audits });
}

export async function POST() {
  const perm = await checkSeoPermission('seo.audit.view');
  if (!perm.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const audit = await runAndPersistSeoAudit(perm.actorEmail || 'admin');
  return NextResponse.json({ audit });
}
