import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import JsonLd from '@/components/seo/JsonLd';
import SeoBreadcrumbs from '@/components/seo/SeoBreadcrumbs';
import DestinationBookingCta from '@/components/seo/DestinationBookingCta';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { getPublishedCmsPage } from '@/lib/seo/repository';
import { sanitizeHtmlContent } from '@/lib/seo/sanitize';
import { buildBreadcrumbSchema, buildFaqSchema, buildServiceSchema } from '@/lib/seo/schema';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const page = await getPublishedCmsPage(params.slug, 'pt-BR');
  if (!page) {
    return buildPageMetadata({
      title: 'Página não encontrada | Europcar Brasil',
      description: 'Página comercial não encontrada.',
      path: `/p/${params.slug}`,
      indexable: false,
    });
  }

  return buildPageMetadata({
    title: page.metaTitle,
    description: page.metaDescription,
    path: page.canonicalUrl || `/p/${page.slug}`,
    indexable: page.indexable,
    follow: page.follow,
    ogTitle: page.ogTitle || page.metaTitle,
    ogDescription: page.ogDescription || page.metaDescription,
    ogImage: page.ogImageUrl || page.heroImageUrl || undefined,
    modifiedTime: page.updatedAt.toISOString(),
  });
}

export default async function CmsSeoPage({ params }: { params: { slug: string } }) {
  const page = await getPublishedCmsPage(params.slug, 'pt-BR');
  if (!page) notFound();

  const faqs = Array.isArray(page.faqsJson) ? (page.faqsJson as any[]) : [];
  const internalLinks = Array.isArray(page.internalLinksJson) ? (page.internalLinksJson as any[]) : [];
  const safeContent = sanitizeHtmlContent(page.content);
  const breadcrumbs = [
    { name: 'Início', path: '/' },
    { name: page.title, path: `/p/${page.slug}` },
  ];

  return (
    <main className="min-h-screen bg-gray-50 py-10 px-4">
      <JsonLd
        data={[
          buildBreadcrumbSchema(breadcrumbs),
          buildServiceSchema({
            path: `/p/${page.slug}`,
            name: page.h1,
            description: page.metaDescription,
            areaServed: 'Brasil e Exterior',
          }),
          buildFaqSchema(faqs),
        ]}
      />
      <article className="max-w-4xl mx-auto space-y-8">
        <div>
          <SeoBreadcrumbs items={breadcrumbs} />
          <h1 className="text-3xl md:text-4xl font-black text-gray-900 mb-3">{page.h1}</h1>
          {page.subtitle && <p className="text-lg text-gray-600">{page.subtitle}</p>}
        </div>

        <section className="bg-white rounded-2xl border border-gray-200 p-6 md:p-8 shadow-sm prose prose-sm max-w-none text-gray-800">
          <div dangerouslySetInnerHTML={{ __html: safeContent }} />
        </section>

        <DestinationBookingCta
          stationCode={page.bookingStationCode || undefined}
          stationName={page.bookingStationName || undefined}
          label={page.ctaLabel || 'Consultar disponibilidade'}
        />

        {faqs.length > 0 && (
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-xl font-black text-gray-900 mb-4">Perguntas Frequentes</h2>
            <div className="space-y-4">
              {faqs.map((faq: any, i: number) => (
                <div key={i}>
                  <h3 className="font-bold text-gray-900 text-sm mb-1">{faq.question}</h3>
                  <p className="text-sm text-gray-600">{faq.answer}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {internalLinks.length > 0 && (
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-base font-black text-gray-900 mb-3">Links Relacionados</h2>
            <ul className="space-y-2 text-sm">
              {internalLinks.map((lnk: any, i: number) => (
                <li key={i}>
                  <Link href={String(lnk.href || '/')} className="text-[#008d36] font-bold hover:underline">
                    {lnk.label || lnk.href} →
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>
    </main>
  );
}
