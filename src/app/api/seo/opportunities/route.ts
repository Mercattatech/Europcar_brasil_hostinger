import { NextResponse } from 'next/server';
import { evaluateSeoHealth } from '@/lib/seo/auditEngine';
import { checkRadarReadAccess } from '@/lib/seo/rbac';
import { listPublishedDestinations } from '@/lib/seo/repository';
import { getSearchConsoleStatus } from '@/lib/seo/searchConsole';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const access = await checkRadarReadAccess(request);
  if (!access.allowed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const [destinations, audit, gsc] = await Promise.all([
    listPublishedDestinations(),
    evaluateSeoHealth(),
    getSearchConsoleStatus(),
  ]);

  const missingIntlTranslations = destinations
    .filter((d) => d.locale === 'pt-BR' && !d.hreflangGroup)
    .map((d) => ({
      slug: d.slug,
      country: d.country,
      recommendation: 'Avaliar versão em EN/ES caso haja demanda receptiva.',
    }));

  return NextResponse.json({
    technicalOpportunities: audit.issues.slice(0, 20),
    translationOpportunities: missingIntlTranslations,
    searchConsoleOpportunities: gsc.latestSnapshot?.topQueries?.slice(0, 15) || null,
    searchConsoleAvailable: !gsc.unavailable,
  });
}
