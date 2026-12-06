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
  title: 'Alquiler de Autos en Brasil para Turistas Hispanos | Europcar Brasil',
  description:
    'Portal oficial de Europcar Brasil en español. Reserva tu auto en São Paulo Guarulhos (GRU), Río de Janeiro Galeão (GIG) y destinos turísticos usando pasaporte.',
  path: '/es',
  locale: 'es',
  alternatesLanguages: {
    'pt-BR': '/',
    en: '/en',
    es: '/es',
    'x-default': '/',
  },
});

export default async function SpanishHomePage() {
  const destinations = await listPublishedDestinations('es');
  const breadcrumbs = [
    { name: 'Inicio', path: '/' },
    { name: 'Español (Brasil)', path: '/es' },
  ];

  return (
    <main lang="es" className="min-h-screen bg-gray-50 py-10 px-4">
      <JsonLd
        data={[
          buildBreadcrumbSchema(breadcrumbs),
          buildServiceSchema({
            path: '/es',
            name: 'Alquiler de Autos en Brasil — Europcar Brasil',
            description: 'Plataforma oficial de alquiler de autos en Brasil habilitada para reservas con pasaporte.',
            areaServed: 'Brasil',
          }),
        ]}
      />
      <div className="max-w-5xl mx-auto space-y-8">
        <div>
          <SeoBreadcrumbs items={breadcrumbs} />
          <div className="flex gap-3 text-xs font-bold mb-4">
            <Link href="/" className="text-gray-500 hover:underline">Português</Link>
            <Link href="/en" className="text-gray-500 hover:underline">English</Link>
            <span className="text-[#008d36]">Español</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-black text-gray-900 mb-3">
            Alquiler de Autos en Brasil para Viajeros Internacionales
          </h1>
          <p className="text-lg text-gray-700 leading-relaxed">
            Reserva directamente en el sitio oficial de Europcar Brasil sin necesidad de CPF brasileño: selecciona Pasaporte en el checkout y abona con tarjeta de crédito internacional o en el mostrador según tarifa.
          </p>
        </div>

        <DestinationBookingCta
          locale="es"
          label="Consultar disponibilidad y precios"
          stationCode="GRUT01"
          stationName="Aeropuerto de Guarulhos"
        />

        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {destinations.map((d) => (
            <Link
              key={d.slug}
              href={`/es/alquiler-de-autos/${d.slug}`}
              className="bg-white rounded-2xl border border-gray-200 p-6 hover:border-[#008d36] transition-colors shadow-sm"
            >
              <span className="text-xs font-bold text-[#008d36] uppercase">{d.iataCode || d.country}</span>
              <h2 className="text-xl font-black text-gray-900 mt-1 mb-2">{d.city || d.country}</h2>
              <p className="text-sm text-gray-600 mb-3">{d.commercialIntro}</p>
              <span className="text-xs font-bold text-[#008d36]">Ver {d.city || d.country} →</span>
            </Link>
          ))}
        </section>
      </div>
    </main>
  );
}
