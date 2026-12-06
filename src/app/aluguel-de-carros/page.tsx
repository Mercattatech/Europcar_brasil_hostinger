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
  title: 'Aluguel de Carros no Brasil e Exterior — Destinos Oficiais',
  description:
    'Consulte os destinos nacionais e internacionais atendidos pela Europcar Brasil: São Paulo, Guarulhos, Rio de Janeiro, Portugal, Itália, França, Espanha e mais.',
  path: '/aluguel-de-carros',
});

export default async function DestinationsIndexPage() {
  const destinations = await listPublishedDestinations('pt-BR');
  const national = destinations.filter((d) => !d.isInternational);
  const international = destinations.filter((d) => d.isInternational);

  const breadcrumbs = [
    { name: 'Início', path: '/' },
    { name: 'Aluguel de Carros', path: '/aluguel-de-carros' },
  ];

  return (
    <main className="min-h-screen bg-gray-50 py-10 px-4">
      <JsonLd
        data={[
          buildBreadcrumbSchema(breadcrumbs),
          buildServiceSchema({
            path: '/aluguel-de-carros',
            name: 'Aluguel de Carros Nacional e Internacional Europcar Brasil',
            description:
              'Reserva on-line oficial de automóveis para aeroportos e cidades no Brasil e no exterior.',
            areaServed: 'Brasil, Europa e Estados Unidos',
          }),
        ]}
      />
      <div className="max-w-6xl mx-auto">
        <SeoBreadcrumbs items={breadcrumbs} />
        <header className="mb-10">
          <h1 className="text-3xl md:text-4xl font-black text-gray-900 mb-3">
            Destinos de Aluguel de Carros — Brasil e Exterior
          </h1>
          <p className="text-gray-600 max-w-3xl text-base leading-relaxed">
            Explore informações operacionais, documentação exigida, regras locais de trânsito e realize cotações em tempo real no sistema oficial da Europcar Brasil.
          </p>
        </header>

        <section className="mb-12">
          <h2 className="text-2xl font-black text-gray-900 mb-4">Destinos Nacionais (Brasil)</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {national.map((d) => (
              <Link
                key={d.slug}
                href={`/aluguel-de-carros/${d.slug}`}
                className="bg-white rounded-2xl border border-gray-200 p-6 hover:border-[#008d36] transition-colors shadow-sm flex flex-col justify-between"
              >
                <div>
                  <span className="text-xs font-bold text-[#008d36] uppercase tracking-wider">
                    {d.stationCode ? `Estação ${d.stationCode}` : d.country}
                  </span>
                  <h3 className="text-xl font-black text-gray-900 mt-1 mb-2">{d.city || d.country}</h3>
                  <p className="text-sm text-gray-600 line-clamp-3">{d.commercialIntro}</p>
                </div>
                <span className="mt-4 text-xs font-bold text-[#008d36]">Ver detalhes do destino →</span>
              </Link>
            ))}
          </div>
        </section>

        <section className="mb-12">
          <h2 className="text-2xl font-black text-gray-900 mb-4">Destinos Internacionais (Europa e EUA)</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {international.map((d) => (
              <Link
                key={d.slug}
                href={`/aluguel-de-carros/${d.slug}`}
                className="bg-white rounded-2xl border border-gray-200 p-6 hover:border-[#008d36] transition-colors shadow-sm flex flex-col justify-between"
              >
                <div>
                  <span className="text-xs font-bold text-[#008d36] uppercase tracking-wider">
                    {d.country} {d.iataCode ? `· ${d.iataCode}` : ''}
                  </span>
                  <h3 className="text-xl font-black text-gray-900 mt-1 mb-2">{d.city || d.country}</h3>
                  <p className="text-sm text-gray-600 line-clamp-3">{d.commercialIntro}</p>
                </div>
                <span className="mt-4 text-xs font-bold text-[#008d36]">Conferir regras e reservar →</span>
              </Link>
            ))}
          </div>
        </section>

        <DestinationBookingCta />
      </div>
    </main>
  );
}
