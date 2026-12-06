import prisma from '@/lib/prisma';
import {
  SEED_DESTINATIONS,
  SEED_GEO_ARTICLES,
  SEED_STATIONS,
  type DestinationItem,
  type GeoArticleItem,
  type StationItem,
} from './catalog';
import {
  DEFAULT_CRAWLER_POLICY,
  SEO_CANONICAL_REDIRECT_ENABLED,
  SITE_CANONICAL_URL,
  type CrawlerRuleEntry,
} from './config';

export interface EffectiveSeoSettings {
  canonicalUrl: string;
  canonicalRedirectEnabled: boolean;
  defaultTitleTemplate: string;
  defaultDescription: string;
  crawlerPolicy: CrawlerRuleEntry[];
  llmsTxtEnabled: boolean;
  searchConsoleConfig: {
    verifiedProperty: string;
    ownerEmail: string;
    additionalProperties: string[];
  };
  updatedBy?: string | null;
  updatedAt?: string;
}

export async function getEffectiveSeoSettings(): Promise<EffectiveSeoSettings> {
  const defaults: EffectiveSeoSettings = {
    canonicalUrl: SITE_CANONICAL_URL,
    canonicalRedirectEnabled: SEO_CANONICAL_REDIRECT_ENABLED,
    defaultTitleTemplate: '%s | Europcar Brasil',
    defaultDescription:
      'Alugue seu carro no Brasil, Europa e outros destinos internacionais. Reserve pelo site oficial da Europcar Brasil e conheça as condições de pagamento.',
    crawlerPolicy: DEFAULT_CRAWLER_POLICY,
    llmsTxtEnabled: true,
    searchConsoleConfig: {
      verifiedProperty: 'https://europcar.com.br/',
      ownerEmail: 'grupomercatta@gmail.com',
      additionalProperties: ['https://www.europcar.com.br/', 'sc-domain:europcar.com.br'],
    },
  };

  try {
    const row = await prisma.seoSettings.findFirst({ orderBy: { updatedAt: 'desc' } });
    if (!row) return defaults;
    return {
      canonicalUrl: row.canonicalUrl || defaults.canonicalUrl,
      canonicalRedirectEnabled: row.canonicalRedirectEnabled,
      defaultTitleTemplate: row.defaultTitleTemplate || defaults.defaultTitleTemplate,
      defaultDescription: row.defaultDescription || defaults.defaultDescription,
      crawlerPolicy: Array.isArray(row.crawlerPolicyJson)
        ? (row.crawlerPolicyJson as unknown as CrawlerRuleEntry[])
        : defaults.crawlerPolicy,
      llmsTxtEnabled: row.llmsTxtEnabled,
      searchConsoleConfig:
        row.searchConsoleConfigJson && typeof row.searchConsoleConfigJson === 'object'
          ? (row.searchConsoleConfigJson as any)
          : defaults.searchConsoleConfig,
      updatedBy: row.updatedBy,
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch {
    return defaults;
  }
}

function mapDbDestination(row: any): DestinationItem {
  return {
    slug: row.slug,
    locale: (row.locale || 'pt-BR') as 'pt-BR' | 'en' | 'es',
    continent: row.continent,
    country: row.country,
    countryCode: row.countryCode,
    region: row.region || undefined,
    city: row.city || undefined,
    iataCode: row.iataCode || undefined,
    stationCode: row.stationCode || undefined,
    stationName: row.stationName || undefined,
    currency: row.currency || 'BRL',
    isInternational: Boolean(row.isInternational),
    h1: row.city ? `Aluguel de Carros em ${row.city}` : `Aluguel de Carros em ${row.country}`,
    commercialIntro: row.commercialIntro,
    touristGuide: row.touristGuide || '',
    pickupInfo: row.pickupInfo || '',
    returnInfo: row.returnInfo || '',
    documentationInfo: row.documentationInfo || '',
    trafficRules: row.trafficRules || '',
    tollsInfo: row.tollsInfo || '',
    parkingInfo: row.parkingInfo || '',
    vehicleCategories: Array.isArray(row.vehicleCategoriesJson) ? row.vehicleCategoriesJson : [],
    faqs: Array.isArray(row.faqsJson) ? row.faqsJson : [],
    sources: Array.isArray(row.sourcesJson) ? row.sourcesJson : [],
    metaTitle: row.metaTitle,
    metaDescription: row.metaDescription,
    updatedAt: (row.updatedAt || new Date()).toISOString(),
  };
}

export async function listPublishedDestinations(locale?: 'pt-BR' | 'en' | 'es'): Promise<DestinationItem[]> {
  const seed = locale ? SEED_DESTINATIONS.filter((d) => d.locale === locale) : SEED_DESTINATIONS;
  try {
    const dbRows = await prisma.seoDestination.findMany({
      where: {
        status: 'PUBLISHED',
        indexable: true,
        ...(locale ? { locale } : {}),
      },
      orderBy: { slug: 'asc' },
    });
    if (dbRows.length === 0) return seed;

    const merged = new Map<string, DestinationItem>();
    for (const s of seed) merged.set(`${s.locale}:${s.slug}`, s);
    for (const r of dbRows) merged.set(`${r.locale}:${r.slug}`, mapDbDestination(r));
    return Array.from(merged.values());
  } catch {
    return seed;
  }
}

export async function getPublishedDestination(
  slug: string,
  locale: 'pt-BR' | 'en' | 'es' = 'pt-BR'
): Promise<DestinationItem | null> {
  try {
    const dbRow = await prisma.seoDestination.findUnique({
      where: { locale_slug: { locale, slug } },
    });
    if (dbRow && dbRow.status === 'PUBLISHED') {
      return mapDbDestination(dbRow);
    }
  } catch {
    // fallback to seed catalog
  }
  return SEED_DESTINATIONS.find((d) => d.locale === locale && d.slug === slug) || null;
}

export async function listPublishedStations(): Promise<StationItem[]> {
  try {
    const dbRows = await prisma.seoStation.findMany({
      where: { status: 'PUBLISHED', indexable: true },
      orderBy: { name: 'asc' },
    });
    if (dbRows.length === 0) return SEED_STATIONS;

    const merged = new Map<string, StationItem>();
    for (const s of SEED_STATIONS) merged.set(s.slug, s);
    for (const r of dbRows) {
      merged.set(r.slug, {
        slug: r.slug,
        locale: 'pt-BR',
        stationCode: r.stationCode,
        name: r.name,
        address: r.address,
        city: r.city,
        state: r.state || '',
        postalCode: r.postalCode || undefined,
        country: r.country,
        phone: r.phone,
        openingHours: Array.isArray(r.openingHoursJson) ? (r.openingHoursJson as any) : [],
        latitude: r.latitude || 0,
        longitude: r.longitude || 0,
        services: Array.isArray(r.servicesJson) ? (r.servicesJson as any) : [],
        pickupInfo: r.pickupInfo || '',
        returnInfo: r.returnInfo || '',
        parkingInfo: r.parkingInfo || '',
        accessibilityInfo: r.accessibilityInfo || '',
        metaTitle: r.metaTitle,
        metaDescription: r.metaDescription,
        updatedAt: r.updatedAt.toISOString(),
      });
    }
    return Array.from(merged.values());
  } catch {
    return SEED_STATIONS;
  }
}

export async function getPublishedStation(slug: string): Promise<StationItem | null> {
  const all = await listPublishedStations();
  return all.find((s) => s.slug === slug) || null;
}

export async function listPublishedArticles(): Promise<GeoArticleItem[]> {
  try {
    const dbRows = await prisma.seoArticle.findMany({
      where: { status: 'PUBLISHED', indexable: true },
      orderBy: { publishedAt: 'desc' },
    });
    if (dbRows.length === 0) return SEED_GEO_ARTICLES;

    const merged = new Map<string, GeoArticleItem>();
    for (const s of SEED_GEO_ARTICLES) merged.set(s.slug, s);
    for (const r of dbRows) {
      merged.set(r.slug, {
        slug: r.slug,
        locale: 'pt-BR',
        clusterSlug: r.clusterSlug,
        clusterName: r.category,
        category: r.category,
        title: r.title,
        directAnswer: r.directAnswer,
        summary: r.summary,
        contentParagraphs: r.content.split(/\n\n+/).filter(Boolean),
        tableHeaders: (r.tableDataJson as any)?.headers,
        tableRows: (r.tableDataJson as any)?.rows,
        faqs: Array.isArray(r.faqsJson) ? (r.faqsJson as any) : [],
        sources: Array.isArray(r.sourcesJson) ? (r.sourcesJson as any) : [],
        relatedDestinations: Array.isArray(r.relatedDestinationsJson) ? (r.relatedDestinationsJson as any) : [],
        ctaLabel: r.ctaLabel || 'Simular reserva',
        ctaHref: r.ctaHref || '/',
        authorName: r.authorName || 'Equipe Editorial Europcar Brasil',
        reviewerName: r.reviewerName || 'Equipe Técnica Europcar Brasil',
        metaTitle: r.metaTitle,
        metaDescription: r.metaDescription,
        publishedAt: (r.publishedAt || r.createdAt).toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      });
    }
    return Array.from(merged.values());
  } catch {
    return SEED_GEO_ARTICLES;
  }
}

export async function getPublishedArticle(slug: string): Promise<GeoArticleItem | null> {
  const all = await listPublishedArticles();
  return all.find((a) => a.slug === slug) || null;
}

export async function listPublishedCmsPages(locale: string = 'pt-BR') {
  try {
    return await prisma.seoPage.findMany({
      where: { locale, status: 'PUBLISHED', indexable: true },
      orderBy: { updatedAt: 'desc' },
    });
  } catch {
    return [];
  }
}

export async function getPublishedCmsPage(slug: string, locale: string = 'pt-BR') {
  try {
    const row = await prisma.seoPage.findUnique({
      where: { locale_slug: { locale, slug } },
    });
    if (!row || row.status !== 'PUBLISHED') return null;
    return row;
  } catch {
    return null;
  }
}

export async function listActiveRedirects() {
  try {
    return await prisma.seoRedirect.findMany({
      where: { active: true },
      orderBy: { createdAt: 'desc' },
    });
  } catch {
    return [];
  }
}

export async function logSeoAction(params: {
  entityType: string;
  entityId: string;
  action: string;
  actorEmail: string;
  diffSummary?: string;
}) {
  try {
    await prisma.seoPublishLog.create({
      data: {
        entityType: params.entityType,
        entityId: params.entityId,
        action: params.action,
        actorEmail: params.actorEmail,
        diffSummary: params.diffSummary || null,
      },
    });
  } catch {
    // non-blocking audit log
  }
}
