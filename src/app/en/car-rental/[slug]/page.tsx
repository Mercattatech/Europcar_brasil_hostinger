import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import JsonLd from '@/components/seo/JsonLd';
import SeoBreadcrumbs from '@/components/seo/SeoBreadcrumbs';
import DestinationBookingCta from '@/components/seo/DestinationBookingCta';
import { HREFLANG_MAP } from '@/lib/seo/catalog';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { getPublishedDestination } from '@/lib/seo/repository';
import { buildBreadcrumbSchema, buildFaqSchema, buildServiceSchema } from '@/lib/seo/schema';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const dest = await getPublishedDestination(params.slug, 'en');
  if (!dest) {
    return buildPageMetadata({
      title: 'Destination Not Found | Europcar Brasil',
      description: 'Requested destination was not found.',
      path: `/en/car-rental/${params.slug}`,
      locale: 'en',
      indexable: false,
    });
  }
  return buildPageMetadata({
    title: dest.metaTitle,
    description: dest.metaDescription,
    path: `/en/car-rental/${dest.slug}`,
    locale: 'en',
    alternatesLanguages: dest.hreflangGroup ? HREFLANG_MAP[dest.hreflangGroup] : undefined,
  });
}

export default async function EnglishDestinationPage({ params }: { params: { slug: string } }) {
  const dest = await getPublishedDestination(params.slug, 'en');
  if (!dest) notFound();

  const breadcrumbs = [
    { name: 'English', path: '/en' },
    { name: dest.city || dest.country, path: `/en/car-rental/${dest.slug}` },
  ];

  return (
    <main lang="en" className="min-h-screen bg-gray-50 py-10 px-4">
      <JsonLd
        data={[
          buildBreadcrumbSchema(breadcrumbs),
          buildServiceSchema({
            path: `/en/car-rental/${dest.slug}`,
            name: dest.h1,
            description: dest.metaDescription,
            areaServed: dest.city ? `${dest.city}, ${dest.country}` : dest.country,
          }),
          buildFaqSchema(dest.faqs),
        ]}
      />
      <div className="max-w-5xl mx-auto space-y-8">
        <div>
          <SeoBreadcrumbs items={breadcrumbs} />
          <h1 className="text-3xl md:text-4xl font-black text-gray-900 mb-3">{dest.h1}</h1>
          <p className="text-lg text-gray-700 leading-relaxed">{dest.commercialIntro}</p>
        </div>

        <DestinationBookingCta
          locale="en"
          stationCode={dest.stationCode}
          stationName={dest.stationName}
          label={`Book in ${dest.city || dest.country}`}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-lg font-black text-gray-900 mb-2">Documentation &amp; Passport Checkout</h2>
            <p className="text-sm text-gray-700 leading-relaxed">{dest.documentationInfo}</p>
          </section>
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-lg font-black text-gray-900 mb-2">Pickup &amp; Driving Rules</h2>
            <p className="text-sm text-gray-700 leading-relaxed mb-2">{dest.pickupInfo}</p>
            <p className="text-sm text-gray-600 leading-relaxed">{dest.trafficRules}</p>
          </section>
        </div>

        {dest.faqs.length > 0 && (
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-xl font-black text-gray-900 mb-4">Frequently Asked Questions</h2>
            <div className="space-y-4">
              {dest.faqs.map((faq) => (
                <div key={faq.question}>
                  <h3 className="font-bold text-gray-900 text-sm mb-1">{faq.question}</h3>
                  <p className="text-sm text-gray-600">{faq.answer}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="text-sm">
          <Link href="/en" className="text-[#008d36] font-bold hover:underline">
            ← Back to all Brazil destinations (EN)
          </Link>
        </div>
      </div>
    </main>
  );
}
