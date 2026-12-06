import type { Metadata } from 'next';
import Link from 'next/link';
import JsonLd from '@/components/seo/JsonLd';
import SeoBreadcrumbs from '@/components/seo/SeoBreadcrumbs';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { listPublishedStations } from '@/lib/seo/repository';
import { buildAutoRentalSchema, buildBreadcrumbSchema } from '@/lib/seo/schema';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = buildPageMetadata({
  title: 'Unidades Oficiais Europcar Brasil — Endereços e Aeroportos',
  description:
    'Consulte endereços, telefones, códigos oficiais de estação e orientações de retirada nas unidades Europcar Brasil (Guarulhos GRUT01 e Galeão GIGT01).',
  path: '/unidades',
});

export default async function StationsIndexPage() {
  const stations = await listPublishedStations();
  const breadcrumbs = [
    { name: 'Início', path: '/' },
    { name: 'Unidades', path: '/unidades' },
  ];

  return (
    <main className="min-h-screen bg-gray-50 py-10 px-4">
      <JsonLd data={[buildBreadcrumbSchema(breadcrumbs), ...stations.map(buildAutoRentalSchema)]} />
      <div className="max-w-5xl mx-auto">
        <SeoBreadcrumbs items={breadcrumbs} />
        <h1 className="text-3xl md:text-4xl font-black text-gray-900 mb-3">Unidades Oficiais Europcar Brasil</h1>
        <p className="text-gray-600 mb-8 max-w-3xl">
          Dados verificados de localização, contato e orientações operacionais para retirada e devolução.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {stations.map((s) => (
            <Link
              key={s.slug}
              href={`/unidades/${s.slug}`}
              className="bg-white rounded-2xl border border-gray-200 p-6 hover:border-[#008d36] transition-colors shadow-sm"
            >
              <span className="text-xs font-bold text-[#008d36] uppercase tracking-wider">
                Estação {s.stationCode} · {s.city}/{s.state}
              </span>
              <h2 className="text-xl font-black text-gray-900 mt-1 mb-2">{s.name}</h2>
              <p className="text-sm text-gray-700 mb-1">{s.address}</p>
              <p className="text-xs text-gray-500 mb-4">Tel.: {s.phone}</p>
              <span className="text-xs font-bold text-[#008d36]">Ver ficha completa e horários →</span>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
