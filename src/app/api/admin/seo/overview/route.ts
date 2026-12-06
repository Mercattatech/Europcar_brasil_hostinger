import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { STATIC_PUBLIC_ROUTES } from '@/lib/seo/config';
import { evaluateSeoHealth } from '@/lib/seo/auditEngine';
import { checkSeoPermission } from '@/lib/seo/rbac';
import {
  getEffectiveSeoSettings,
  listActiveRedirects,
  listPublishedArticles,
  listPublishedCmsPages,
  listPublishedDestinations,
  listPublishedStations,
} from '@/lib/seo/repository';
import { getSearchConsoleStatus } from '@/lib/seo/searchConsole';

export const dynamic = 'force-dynamic';

export async function GET() {
  const perm = await checkSeoPermission('seo.view');
  if (!perm.allowed) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const [settings, destinations, stations, articles, cmsPages, redirects, allDbPages, latestAudit, logs, gsc] =
      await Promise.all([
        getEffectiveSeoSettings(),
        listPublishedDestinations(),
        listPublishedStations(),
        listPublishedArticles(),
        listPublishedCmsPages(),
        listActiveRedirects(),
        prisma.seoPage.findMany({ orderBy: { updatedAt: 'desc' }, take: 100 }).catch(() => []),
        prisma.seoAudit.findFirst({ orderBy: { createdAt: 'desc' }, include: { issues: { take: 50 } } }).catch(() => null),
        prisma.seoPublishLog.findMany({ orderBy: { createdAt: 'desc' }, take: 25 }).catch(() => []),
        getSearchConsoleStatus(),
      ]);

    const liveAudit = latestAudit ? null : await evaluateSeoHealth();

    const totalPublicPages =
      STATIC_PUBLIC_ROUTES.length + destinations.length + stations.length + articles.length + cmsPages.length;
    const draftCount = allDbPages.filter((p) => p.status !== 'PUBLISHED' && p.status !== 'ARCHIVED').length;
    const noindexPages = allDbPages.filter((p) => !p.indexable).length;
    const withoutTranslation = destinations.filter((d) => d.locale === 'pt-BR' && !d.hreflangGroup).length;

    return NextResponse.json({
      stats: {
        totalPublicPages,
        eligibleForIndexation: totalPublicPages - noindexPages,
        noindexPages,
        draftCount,
        publishedCmsPages: cmsPages.length,
        destinationsCount: destinations.length,
        stationsCount: stations.length,
        articlesCount: articles.length,
        activeRedirects: redirects.length,
        withoutTranslation,
        healthScore: latestAudit?.healthScore ?? liveAudit?.healthScore ?? 100,
        p0Count: latestAudit?.p0Count ?? liveAudit?.p0Count ?? 0,
        p1Count: latestAudit?.p1Count ?? liveAudit?.p1Count ?? 0,
        p2Count: latestAudit?.p2Count ?? liveAudit?.p2Count ?? 0,
      },
      settings,
      searchConsole: gsc,
      latestAudit: latestAudit || liveAudit,
      recentLogs: logs,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao carregar overview SEO' }, { status: 500 });
  }
}
