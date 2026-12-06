import type { Metadata } from 'next';
import { SITE_CANONICAL_URL, getAbsoluteCanonicalUrl } from './config';

export interface BuildPageMetadataOptions {
  title: string;
  description: string;
  path: string;
  locale?: 'pt-BR' | 'en' | 'es';
  indexable?: boolean;
  follow?: boolean;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  alternatesLanguages?: Record<string, string>;
  type?: 'website' | 'article';
  publishedTime?: string;
  modifiedTime?: string;
}

const OG_LOCALE_MAP: Record<string, string> = {
  'pt-BR': 'pt_BR',
  en: 'en_US',
  es: 'es_ES',
};

export function buildPageMetadata(opts: BuildPageMetadataOptions): Metadata {
  const canonical = getAbsoluteCanonicalUrl(opts.path);
  const indexable = opts.indexable !== false;
  const follow = opts.follow !== false;
  const locale = opts.locale || 'pt-BR';

  const languages: Record<string, string> | undefined = opts.alternatesLanguages
    ? Object.fromEntries(
        Object.entries(opts.alternatesLanguages).map(([lang, p]) => [
          lang,
          p.startsWith('http') ? p : getAbsoluteCanonicalUrl(p),
        ])
      )
    : undefined;

  return {
    metadataBase: new URL(SITE_CANONICAL_URL),
    title: opts.title,
    description: opts.description,
    alternates: {
      canonical,
      ...(languages ? { languages } : {}),
    },
    robots: {
      index: indexable,
      follow,
      googleBot: {
        index: indexable,
        follow,
      },
    },
    openGraph: {
      title: opts.ogTitle || opts.title,
      description: opts.ogDescription || opts.description,
      url: canonical,
      siteName: 'Europcar Brasil',
      locale: OG_LOCALE_MAP[locale] || 'pt_BR',
      type: opts.type || 'website',
      ...(opts.ogImage ? { images: [{ url: opts.ogImage }] } : {}),
      ...(opts.publishedTime ? { publishedTime: opts.publishedTime } : {}),
      ...(opts.modifiedTime ? { modifiedTime: opts.modifiedTime } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title: opts.ogTitle || opts.title,
      description: opts.ogDescription || opts.description,
    },
  };
}
