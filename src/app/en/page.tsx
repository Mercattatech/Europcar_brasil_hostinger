import type { Metadata } from 'next';
import Link from 'next/link';
import JsonLd from '@/components/seo/JsonLd';
import SeoBreadcrumbs from '@/components/seo/SeoBreadcrumbs';
import DestinationBookingCta from '@/components/seo/DestinationBookingCta';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { listPublishedDestinations } from '@/lib/seo/repository';
import { buildBreadcrumbSchema, buildServiceSchema } from '@/lib/seo/schema';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = buildPageMetadata({
  title: 'Car Rental in Brazil for International Travelers | Europcar Brasil',
  description:
    'Official Europcar Brasil booking portal in English. Rent a car at São Paulo Guarulhos (GRU), Rio de Janeiro Galeão (GIG) and major hubs using your passport.',
  path: '/en',
  locale: 'en',
  alternatesLanguages: {
    'pt-BR': '/',
    en: '/en',
    es: '/es',
    'x-default': '/',
  },
});

export default async function EnglishHomePage() {
  const destinations = await listPublishedDestinations('en');
  const breadcrumbs = [
    { name: 'Home', path: '/' },
    { name: 'English (Brazil)', path: '/en' },
  ];

  return (
    <main lang="en" className="min-h-screen bg-gray-50 py-10 px-4">
      <JsonLd
        data={[
          buildBreadcrumbSchema(breadcrumbs),
          buildServiceSchema({
            path: '/en',
            name: 'Car Rental in Brazil — Europcar Brasil',
            description: 'Official real-time car rental booking in Brazil with international passport checkout.',
            areaServed: 'Brazil',
          }),
        ]}
      />
      <div className="max-w-5xl mx-auto space-y-8">
        <div>
          <SeoBreadcrumbs items={breadcrumbs} />
          <div className="flex gap-3 text-xs font-bold mb-4">
            <Link href="/" className="text-gray-500 hover:underline">Português</Link>
            <span className="text-[#008d36]">English</span>
            <Link href="/es" className="text-gray-500 hover:underline">Español</Link>
          </div>
          <h1 className="text-3xl md:text-4xl font-black text-gray-900 mb-3">
            Car Rental in Brazil for International Travelers
          </h1>
          <p className="text-lg text-gray-700 leading-relaxed">
            Book directly on the official Europcar Brasil platform. Foreign drivers do not need a Brazilian CPF at checkout — simply select Passport and pay via Credit Card or pay at the counter where eligible.
          </p>
        </div>

        <DestinationBookingCta
          locale="en"
          label="Check live rates & availability"
          stationCode="GRUT01"
          stationName="São Paulo Guarulhos Airport"
        />

        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {destinations.map((d) => (
            <Link
              key={d.slug}
              href={`/en/car-rental/${d.slug}`}
              className="bg-white rounded-2xl border border-gray-200 p-6 hover:border-[#008d36] transition-colors shadow-sm"
            >
              <span className="text-xs font-bold text-[#008d36] uppercase">{d.iataCode || d.country}</span>
              <h2 className="text-xl font-black text-gray-900 mt-1 mb-2">{d.city || d.country}</h2>
              <p className="text-sm text-gray-600 mb-3">{d.commercialIntro}</p>
              <span className="text-xs font-bold text-[#008d36]">Explore {d.city || d.country} →</span>
            </Link>
          ))}
        </section>
      </div>
    </main>
  );
}
