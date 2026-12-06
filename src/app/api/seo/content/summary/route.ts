import { NextResponse } from 'next/server';
import { checkRadarReadAccess } from '@/lib/seo/rbac';
import {
  listPublishedArticles,
  listPublishedCmsPages,
  listPublishedDestinations,
  listPublishedStations,
} from '@/lib/seo/repository';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const access = await checkRadarReadAccess(request);
  if (!access.allowed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const [destinations, stations, articles, cmsPages] = await Promise.all([
    listPublishedDestinations(),
    listPublishedStations(),
    listPublishedArticles(),
    listPublishedCmsPages(),
  ]);

  return NextResponse.json({
    destinations: {
      total: destinations.length,
      nationalPt: destinations.filter((d) => d.locale === 'pt-BR' && !d.isInternational).length,
      internationalPt: destinations.filter((d) => d.locale === 'pt-BR' && d.isInternational).length,
      en: destinations.filter((d) => d.locale === 'en').length,
      es: destinations.filter((d) => d.locale === 'es').length,
    },
    stations: {
      total: stations.length,
      codes: stations.map((s) => s.stationCode),
    },
    geoArticles: {
      total: articles.length,
      clusters: Array.from(new Set(articles.map((a) => a.clusterSlug))),
    },
    cmsPages: {
      published: cmsPages.length,
    },
  });
}
