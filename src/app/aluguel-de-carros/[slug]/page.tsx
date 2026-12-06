import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import JsonLd from '@/components/seo/JsonLd';
import SeoBreadcrumbs from '@/components/seo/SeoBreadcrumbs';
import DestinationBookingCta from '@/components/seo/DestinationBookingCta';
import { HREFLANG_MAP } from '@/lib/seo/catalog';
import { buildPageMetadata } from '@/lib/seo/metadata';
import {
  getPublishedDestination,
  listPublishedArticles,
  listPublishedDestinations,
} from '@/lib/seo/repository';
import { buildBreadcrumbSchema, buildFaqSchema, buildServiceSchema } from '@/lib/seo/schema';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const dest = await getPublishedDestination(params.slug, 'pt-BR');
  if (!dest) {
    return buildPageMetadata({
      title: 'Destino não encontrado | Europcar Brasil',
      description: 'Destino de aluguel de carros não encontrado.',
      path: `/aluguel-de-carros/${params.slug}`,
      indexable: false,
    });
  }

  return buildPageMetadata({
    title: dest.metaTitle,
    description: dest.metaDescription,
    path: `/aluguel-de-carros/${dest.slug}`,
    locale: 'pt-BR',
    alternatesLanguages: dest.hreflangGroup ? HREFLANG_MAP[dest.hreflangGroup] : undefined,
  });
}

export default async function DestinationDetailPage({ params }: { params: { slug: string } }) {
  const dest = await getPublishedDestination(params.slug, 'pt-BR');
  if (!dest) notFound();

  const [allDestinations, articles] = await Promise.all([
    listPublishedDestinations('pt-BR'),
    listPublishedArticles(),
  ]);

  const relatedDestinations = allDestinations
    .filter((d) => d.slug !== dest.slug && d.isInternational === dest.isInternational)
    .slice(0, 4);
  const relatedArticles = articles
    .filter((a) => a.relatedDestinations.includes(dest.slug) || (dest.isInternational && a.clusterSlug === 'europa'))
    .slice(0, 3);

  const breadcrumbs = [
    { name: 'Início', path: '/' },
    { name: 'Aluguel de Carros', path: '/aluguel-de-carros' },
    { name: dest.city || dest.country, path: `/aluguel-de-carros/${dest.slug}` },
  ];

  const faqSchema = buildFaqSchema(dest.faqs);

  return (
    <main className="min-h-screen bg-gray-50 py-10 px-4">
      <JsonLd
        data={[
          buildBreadcrumbSchema(breadcrumbs),
          buildServiceSchema({
            path: `/aluguel-de-carros/${dest.slug}`,
            name: dest.h1,
            description: dest.metaDescription,
            areaServed: dest.city ? `${dest.city}, ${dest.country}` : dest.country,
          }),
          faqSchema,
        ]}
      />
      <div className="max-w-5xl mx-auto space-y-8">
        <div>
          <SeoBreadcrumbs items={breadcrumbs} />
          <span className="inline-block text-xs font-bold uppercase tracking-wider bg-green-100 text-[#008d36] px-3 py-1 rounded-full mb-3">
            {dest.continent} · {dest.country} {dest.iataCode ? `(${dest.iataCode})` : ''}
          </span>
          <h1 className="text-3xl md:text-4xl font-black text-gray-900 mb-4">{dest.h1}</h1>
          <p className="text-lg text-gray-700 leading-relaxed">{dest.commercialIntro}</p>
        </div>

        <DestinationBookingCta
          stationCode={dest.stationCode}
          stationName={dest.stationName}
          label={`Simular reserva em ${dest.city || dest.country}`}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-lg font-black text-gray-900 mb-2">📄 Documentação Necessária</h2>
            <p className="text-sm text-gray-700 leading-relaxed">{dest.documentationInfo}</p>
          </section>
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-lg font-black text-gray-900 mb-2">🚗 Retirada e Devolução</h2>
            <p className="text-sm text-gray-700 leading-relaxed mb-2">{dest.pickupInfo}</p>
            <p className="text-sm text-gray-600 leading-relaxed">{dest.returnInfo}</p>
          </section>
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-lg font-black text-gray-900 mb-2">🚦 Regras Locais de Trânsito</h2>
            <p className="text-sm text-gray-700 leading-relaxed">{dest.trafficRules}</p>
          </section>
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-lg font-black text-gray-900 mb-2">🛣️ Pedágios e Estacionamento</h2>
            <p className="text-sm text-gray-700 leading-relaxed mb-2">{dest.tollsInfo}</p>
            <p className="text-sm text-gray-600 leading-relaxed">{dest.parkingInfo}</p>
          </section>
        </div>

        {dest.vehicleCategories.length > 0 && (
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-lg font-black text-gray-900 mb-3">🚙 Categorias Disponíveis na Consulta</h2>
            <p className="text-sm text-gray-600 mb-4">{dest.touristGuide}</p>
            <div className="flex flex-wrap gap-2">
              {dest.vehicleCategories.map((cat) => (
                <span key={cat} className="bg-gray-100 text-gray-800 text-xs font-bold px-3 py-1.5 rounded-lg">
                  {cat}
                </span>
              ))}
            </div>
          </section>
        )}

        {dest.faqs.length > 0 && (
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-xl font-black text-gray-900 mb-4">Perguntas Frequentes</h2>
            <div className="space-y-4">
              {dest.faqs.map((faq) => (
                <div key={faq.question} className="border-b border-gray-100 pb-4 last:border-none last:pb-0">
                  <h3 className="font-bold text-gray-900 text-sm mb-1">{faq.question}</h3>
                  <p className="text-sm text-gray-600 leading-relaxed">{faq.answer}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {(relatedDestinations.length > 0 || relatedArticles.length > 0) && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {relatedDestinations.length > 0 && (
              <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
                <h2 className="text-base font-black text-gray-900 mb-3">Destinos Relacionados</h2>
                <ul className="space-y-2 text-sm">
                  {relatedDestinations.map((r) => (
                    <li key={r.slug}>
                      <Link href={`/aluguel-de-carros/${r.slug}`} className="text-[#008d36] font-semibold hover:underline">
                        Aluguel de carros em {r.city || r.country} →
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {relatedArticles.length > 0 && (
              <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
                <h2 className="text-base font-black text-gray-900 mb-3">Guias Recomendados</h2>
                <ul className="space-y-2 text-sm">
                  {relatedArticles.map((a) => (
                    <li key={a.slug}>
                      <Link href={`/guias/${a.slug}`} className="text-[#008d36] font-semibold hover:underline">
                        {a.title} →
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
