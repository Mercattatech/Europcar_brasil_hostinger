import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import JsonLd from '@/components/seo/JsonLd';
import SeoBreadcrumbs from '@/components/seo/SeoBreadcrumbs';
import DestinationBookingCta from '@/components/seo/DestinationBookingCta';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { getPublishedStation } from '@/lib/seo/repository';
import { buildAutoRentalSchema, buildBreadcrumbSchema } from '@/lib/seo/schema';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const station = await getPublishedStation(params.slug);
  if (!station) {
    return buildPageMetadata({
      title: 'Unidade não encontrada | Europcar Brasil',
      description: 'Estação não encontrada.',
      path: `/unidades/${params.slug}`,
      indexable: false,
    });
  }
  return buildPageMetadata({
    title: station.metaTitle,
    description: station.metaDescription,
    path: `/unidades/${station.slug}`,
  });
}

export default async function StationDetailPage({ params }: { params: { slug: string } }) {
  const station = await getPublishedStation(params.slug);
  if (!station) notFound();

  const breadcrumbs = [
    { name: 'Início', path: '/' },
    { name: 'Unidades', path: '/unidades' },
    { name: station.city, path: `/unidades/${station.slug}` },
  ];

  return (
    <main className="min-h-screen bg-gray-50 py-10 px-4">
      <JsonLd data={[buildBreadcrumbSchema(breadcrumbs), buildAutoRentalSchema(station)]} />
      <div className="max-w-5xl mx-auto space-y-8">
        <div>
          <SeoBreadcrumbs items={breadcrumbs} />
          <span className="inline-block text-xs font-bold uppercase tracking-wider bg-green-100 text-[#008d36] px-3 py-1 rounded-full mb-3">
            Código Oficial: {station.stationCode}
          </span>
          <h1 className="text-3xl md:text-4xl font-black text-gray-900 mb-3">{station.name}</h1>
          <p className="text-gray-700 text-base">
            <strong>Endereço:</strong> {station.address} — {station.city}/{station.state}
            {station.postalCode ? ` · CEP ${station.postalCode}` : ''}
          </p>
          <p className="text-gray-700 text-base mt-1">
            <strong>Telefone oficial:</strong> {station.phone}
          </p>
        </div>

        <DestinationBookingCta
          stationCode={station.stationCode}
          stationName={station.name}
          label={`Reservar em ${station.stationCode}`}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-2">
            <h2 className="text-lg font-black text-gray-900">🕒 Horário de Atendimento</h2>
            {station.openingHours.map((oh, i) => (
              <p key={i} className="text-sm text-gray-700">
                {oh.opens} – {oh.closes} <span className="block text-xs text-gray-500 mt-1">{oh.label}</span>
              </p>
            ))}
          </section>
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-2">
            <h2 className="text-lg font-black text-gray-900">🚘 Serviços Disponíveis</h2>
            <div className="flex flex-wrap gap-2">
              {station.services.map((srv) => (
                <span key={srv} className="bg-gray-100 text-gray-800 text-xs font-bold px-3 py-1 rounded-lg">
                  {srv}
                </span>
              ))}
            </div>
          </section>
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-lg font-black text-gray-900 mb-2">Retirada e Devolução</h2>
            <p className="text-sm text-gray-700 mb-2">{station.pickupInfo}</p>
            <p className="text-sm text-gray-600">{station.returnInfo}</p>
          </section>
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-lg font-black text-gray-900 mb-2">Estacionamento e Acessibilidade</h2>
            <p className="text-sm text-gray-700 mb-2">{station.parkingInfo}</p>
            <p className="text-sm text-gray-600">{station.accessibilityInfo}</p>
          </section>
        </div>

        <div className="text-sm">
          <Link href="/unidades" className="text-[#008d36] font-bold hover:underline">
            ← Voltar para todas as unidades
          </Link>
        </div>
      </div>
    </main>
  );
}
