import { SITE_CANONICAL_URL, getAbsoluteCanonicalUrl } from './config';

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function buildOrganizationSchema(baseUrl: string = SITE_CANONICAL_URL) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${baseUrl}/#organization`,
    name: 'Europcar Brasil',
    url: `${baseUrl}/`,
    logo: {
      '@type': 'ImageObject',
      '@id': `${baseUrl}/#logo`,
      url: `${baseUrl}/logo.jpg`,
    },
    contactPoint: [
      {
        '@type': 'ContactPoint',
        telephone: '+55-11-5542-0500',
        contactType: 'customer service',
        email: 'reservas@europcar.com.br',
        availableLanguage: ['Portuguese', 'English', 'Spanish'],
      },
    ],
  };
}

export function buildWebSiteSchema(baseUrl: string = SITE_CANONICAL_URL) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${baseUrl}/#website`,
    name: 'Europcar Brasil',
    url: `${baseUrl}/`,
    publisher: {
      '@id': `${baseUrl}/#organization`,
    },
    inLanguage: ['pt-BR', 'en', 'es'],
  };
}

export function buildBreadcrumbSchema(items: Array<{ name: string; path: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: getAbsoluteCanonicalUrl(item.path),
    })),
  };
}

export function buildFaqSchema(faqs: Array<{ question: string; answer: string }>) {
  const valid = faqs.filter((f) => f.question?.trim() && f.answer?.trim());
  if (valid.length === 0) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: valid.map((f) => ({
      '@type': 'Question',
      name: f.question.trim(),
      acceptedAnswer: {
        '@type': 'Answer',
        text: f.answer.trim(),
      },
    })),
  };
}

export function buildAutoRentalSchema(station: {
  slug: string;
  name: string;
  address: string;
  city: string;
  state?: string | null;
  postalCode?: string | null;
  country: string;
  phone: string;
  latitude?: number | null;
  longitude?: number | null;
  openingHours?: Array<{ dayOfWeek: string[]; opens: string; closes: string }>;
}) {
  const url = getAbsoluteCanonicalUrl(`/unidades/${station.slug}`);
  return {
    '@context': 'https://schema.org',
    '@type': 'AutoRental',
    '@id': `${url}#autorental`,
    name: station.name,
    url,
    telephone: station.phone,
    parentOrganization: { '@id': `${SITE_CANONICAL_URL}/#organization` },
    address: {
      '@type': 'PostalAddress',
      streetAddress: station.address,
      addressLocality: station.city,
      ...(station.state ? { addressRegion: station.state } : {}),
      ...(station.postalCode ? { postalCode: station.postalCode } : {}),
      addressCountry: station.country,
    },
    ...(typeof station.latitude === 'number' && typeof station.longitude === 'number'
      ? {
          geo: {
            '@type': 'GeoCoordinates',
            latitude: station.latitude,
            longitude: station.longitude,
          },
        }
      : {}),
    ...(Array.isArray(station.openingHours) && station.openingHours.length > 0
      ? {
          openingHoursSpecification: station.openingHours.map((oh) => ({
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: oh.dayOfWeek,
            opens: oh.opens,
            closes: oh.closes,
          })),
        }
      : {}),
  };
}

export function buildArticleSchema(article: {
  slug: string;
  title: string;
  summary: string;
  authorName?: string | null;
  publishedAt?: string | Date | null;
  updatedAt?: string | Date | null;
}) {
  const url = getAbsoluteCanonicalUrl(`/guias/${article.slug}`);
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    '@id': `${url}#article`,
    headline: article.title,
    description: article.summary,
    url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    author: {
      '@type': 'Organization',
      name: article.authorName || 'Equipe Editorial Europcar Brasil',
    },
    publisher: { '@id': `${SITE_CANONICAL_URL}/#organization` },
    ...(article.publishedAt ? { datePublished: new Date(article.publishedAt).toISOString() } : {}),
    ...(article.updatedAt ? { dateModified: new Date(article.updatedAt).toISOString() } : {}),
  };
}

export function buildServiceSchema(params: {
  path: string;
  name: string;
  description: string;
  areaServed: string;
}) {
  const url = getAbsoluteCanonicalUrl(params.path);
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    '@id': `${url}#service`,
    name: params.name,
    description: params.description,
    url,
    provider: { '@id': `${SITE_CANONICAL_URL}/#organization` },
    areaServed: params.areaServed,
  };
}
