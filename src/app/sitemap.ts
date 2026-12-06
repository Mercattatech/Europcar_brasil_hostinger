import type { MetadataRoute } from 'next';
import {
  classifyRouteIndexability,
  getAbsoluteCanonicalUrl,
  SITE_CANONICAL_URL,
  STATIC_PUBLIC_ROUTES,
} from '@/lib/seo/config';
import {
  getEffectiveSeoSettings,
  listPublishedArticles,
  listPublishedCmsPages,
  listPublishedDestinations,
  listPublishedStations,
} from '@/lib/seo/repository';

export const dynamic = 'force-dynamic';

const BASE_LAST_MODIFIED = new Date('2026-12-06T00:00:00.000Z');

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const settings = await getEffectiveSeoSettings();
  const baseUrl = settings.canonicalUrl || SITE_CANONICAL_URL;

  const [destinations, stations, articles, cmsPages] = await Promise.all([
    listPublishedDestinations(),
    listPublishedStations(),
    listPublishedArticles(),
    listPublishedCmsPages(),
  ]);

  const seen = new Set<string>();
  const entries: MetadataRoute.Sitemap = [];

  const pushEntry = (
    path: string,
    opts: { lastModified?: string | Date; changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency']; priority: number }
  ) => {
    const check = classifyRouteIndexability(path);
    if (!check.indexable) return;
    const url = getAbsoluteCanonicalUrl(path, baseUrl);
    if (seen.has(url)) return;
    seen.add(url);
    entries.push({
      url,
      lastModified: opts.lastModified ? new Date(opts.lastModified) : BASE_LAST_MODIFIED,
      changeFrequency: opts.changeFrequency,
      priority: opts.priority,
    });
  };

  // 1. Páginas públicas estáticas elegíveis
  for (const route of STATIC_PUBLIC_ROUTES) {
    pushEntry(route, {
      changeFrequency: route === '/' ? 'daily' : 'weekly',
      priority: route === '/' ? 1.0 : route.startsWith('/termos') ? 0.4 : 0.8,
    });
  }

  // 2. Destinos nacionais, internacionais e multilíngues (en / es)
  for (const d of destinations) {
    const path =
      d.locale === 'en'
        ? `/en/car-rental/${d.slug}`
        : d.locale === 'es'
        ? `/es/alquiler-de-autos/${d.slug}`
        : `/aluguel-de-carros/${d.slug}`;
    pushEntry(path, {
      lastModified: d.updatedAt,
      changeFrequency: 'weekly',
      priority: d.slug === 'europa' || d.slug === 'brasil' ? 0.9 : 0.85,
    });
  }

  // 3. Unidades / Filiais Locais (SEO Local)
  for (const s of stations) {
    pushEntry(`/unidades/${s.slug}`, {
      lastModified: s.updatedAt,
      changeFrequency: 'monthly',
      priority: 0.75,
    });
  }

  // 4. Central de Conhecimento GEO (/guias)
  for (const a of articles) {
    pushEntry(`/guias/${a.slug}`, {
      lastModified: a.updatedAt,
      changeFrequency: 'monthly',
      priority: 0.75,
    });
  }

  // 5. Páginas comerciais dinâmicas publicadas no /painel/seo
  for (const p of cmsPages) {
    pushEntry(`/p/${p.slug}`, {
      lastModified: p.updatedAt,
      changeFrequency: 'weekly',
      priority: 0.7,
    });
  }

  return entries;
}
