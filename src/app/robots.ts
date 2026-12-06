import type { MetadataRoute } from 'next';
import { getAbsoluteCanonicalUrl, NON_INDEXABLE_PREFIXES, SITE_CANONICAL_URL } from '@/lib/seo/config';
import { getEffectiveSeoSettings } from '@/lib/seo/repository';

export const dynamic = 'force-dynamic';

export default async function robots(): Promise<MetadataRoute.Robots> {
  const settings = await getEffectiveSeoSettings();
  const baseDisallows = [
    ...NON_INDEXABLE_PREFIXES.map((p) => (p === '/api' || p === '/pagar' || p === '/pix-retry' ? `${p}/` : p)),
    '/seja-um-franqueado/obrigado',
  ];

  const rules: MetadataRoute.Robots['rules'] = [
    {
      userAgent: '*',
      allow: ['/', '/_next/static/', '/_next/image'],
      disallow: baseDisallows,
    },
  ];

  for (const policy of settings.crawlerPolicy) {
    if (policy.userAgent === '*') continue;
    rules.push({
      userAgent: policy.userAgent,
      ...(policy.allowed
        ? { allow: ['/'], disallow: baseDisallows }
        : { disallow: ['/'] }),
    });
  }

  return {
    rules,
    sitemap: getAbsoluteCanonicalUrl('/sitemap.xml', settings.canonicalUrl || SITE_CANONICAL_URL),
  };
}
