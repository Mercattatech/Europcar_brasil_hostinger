import { NextResponse } from 'next/server';
import { getAbsoluteCanonicalUrl, SITE_CANONICAL_URL, STATIC_PUBLIC_ROUTES } from '@/lib/seo/config';
import { checkRadarReadAccess } from '@/lib/seo/rbac';
import {
  getEffectiveSeoSettings,
  listPublishedArticles,
  listPublishedCmsPages,
  listPublishedDestinations,
  listPublishedStations,
} from '@/lib/seo/repository';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const access = await checkRadarReadAccess(request);
  if (!access.allowed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const [settings, destinations, stations, articles, cmsPages] = await Promise.all([
    getEffectiveSeoSettings(),
    listPublishedDestinations(),
    listPublishedStations(),
    listPublishedArticles(),
    listPublishedCmsPages(),
  ]);

  const totalUrls =
    STATIC_PUBLIC_ROUTES.length + destinations.length + stations.length + articles.length + cmsPages.length;

  return NextResponse.json({
    sitemapUrl: getAbsoluteCanonicalUrl('/sitemap.xml', settings.canonicalUrl || SITE_CANONICAL_URL),
    robotsUrl: getAbsoluteCanonicalUrl('/robots.txt', settings.canonicalUrl || SITE_CANONICAL_URL),
    llmsTxtUrl: settings.llmsTxtEnabled
      ? getAbsoluteCanonicalUrl('/llms.txt', settings.canonicalUrl || SITE_CANONICAL_URL)
      : null,
    totalEligibleUrls: totalUrls,
    breakdown: {
      staticPublic: STATIC_PUBLIC_ROUTES.length,
      destinations: destinations.length,
      stations: stations.length,
      geoArticles: articles.length,
      cmsPages: cmsPages.length,
    },
  });
}
