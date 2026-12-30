import type { Metadata } from 'next';
import Link from 'next/link';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { listPublishedStations } from '@/lib/seo/repository';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = buildPageMetadata({
  title: 'Filiais e Estações de Retirada Europcar Brasil | Aeroportos',
  description:
    'Consulte as estações oficiais ativas da Europcar Brasil, além da rede internacional em mais de 140 países.',
  path: '/filiais',
});

export default async function Filiais() {
  const stations = await listPublishedStations();

  return (
    <div className="min-h-screen bg-gray-50 pt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <h1 className="text-4xl font-bold text-gray-900 mb-4">Filiais Europcar</h1>
        <p className="text-lg text-gray-600 mb-12">
          Consulte apenas as estações oficiais ativas no Brasil e a rede internacional em mais de 140 países.
        </p>

        <div className="flex flex-col md:flex-row gap-8">
          <div className="md:w-1/3 order-2 md:order-1 flex flex-col gap-4">
            {stations.length === 0 ? (
              <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200 text-gray-600 text-sm">
                Nenhuma estação nacional está listada no momento. Utilize o motor de reservas na página inicial para consultar disponibilidade em tempo real.
              </div>
            ) : (
              stations.map((station) => (
                <div
                  key={station.slug}
                  className="bg-white p-6 rounded-xl shadow-sm border border-europcar-green"
                >
                  <h3 className="text-xl font-bold text-gray-900">{station.name}</h3>
                  <p className="text-sm text-gray-500 mt-1">
                    Código Estação: {station.stationCode} · {station.city}/{station.state}
                  </p>
                  <p className="text-gray-600 mt-4">{station.address}</p>
                  <div className="mt-4 flex flex-wrap gap-4">
                    <Link
                      href={`/unidades/${station.slug}`}
                      className="text-europcar-green font-bold hover:underline"
                    >
                      Ver detalhes →
                    </Link>
                    <Link
                      href={`/?pickupStation=${encodeURIComponent(station.stationCode)}`}
                      className="text-europcar-green font-bold hover:underline"
                    >
                      Reservar Aqui
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="md:w-2/3 order-1 md:order-2">
            <div className="bg-gray-200 h-[500px] rounded-2xl w-full flex items-center justify-center relative overflow-hidden">
              <div className="absolute inset-0 bg-[url('https://images.unsplash.com/photo-1524661135-423995f22d0b?q=80&w=2074&auto=format&fit=crop')] bg-cover bg-center opacity-50"></div>
              <div className="absolute inset-0 bg-gray-900/10"></div>
              <div className="relative z-10 bg-white/90 backdrop-blur-sm p-4 rounded-lg font-bold text-gray-800 shadow-xl border border-white/20">
                🗺️ Rede Oficial Europcar — {stations.length} {stations.length === 1 ? 'unidade ativa' : 'unidades ativas'} no Brasil
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
