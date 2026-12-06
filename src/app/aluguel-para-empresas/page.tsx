import type { Metadata } from 'next';
import Link from 'next/link';
import JsonLd from '@/components/seo/JsonLd';
import SeoBreadcrumbs from '@/components/seo/SeoBreadcrumbs';
import DestinationBookingCta from '@/components/seo/DestinationBookingCta';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { buildBreadcrumbSchema, buildServiceSchema } from '@/lib/seo/schema';

export const metadata: Metadata = buildPageMetadata({
  title: 'Aluguel de Carros para Empresas — Mobilidade Corporativa | Europcar',
  description:
    'Atendimento corporativo da Europcar Brasil para deslocamentos executivos nacionais e internacionais com transparência de pagamento e faturamento sob consulta.',
  path: '/aluguel-para-empresas',
});

export default function AluguelParaEmpresasPage() {
  const breadcrumbs = [
    { name: 'Início', path: '/' },
    { name: 'Aluguel para Empresas', path: '/aluguel-para-empresas' },
  ];

  return (
    <main className="min-h-screen bg-gray-50 py-10 px-4">
      <JsonLd
        data={[
          buildBreadcrumbSchema(breadcrumbs),
          buildServiceSchema({
            path: '/aluguel-para-empresas',
            name: 'Mobilidade Corporativa Europcar Brasil',
            description: 'Gestão de reservas executivas para viagens corporativas no Brasil e exterior.',
            areaServed: 'Brasil e Exterior',
          }),
        ]}
      />
      <div className="max-w-5xl mx-auto space-y-8">
        <div>
          <SeoBreadcrumbs items={breadcrumbs} />
          <h1 className="text-3xl md:text-4xl font-black text-gray-900 mb-3">
            Aluguel de Carros para Empresas e Viagens Corporativas
          </h1>
          <p className="text-lg text-gray-700 leading-relaxed">
            Centralize a mobilidade da sua equipe no Brasil e na rede internacional Europcar com reservas confirmadas em tempo real e atendimento comercial especializado.
          </p>
        </div>

        <DestinationBookingCta label="Fazer cotação corporativa" />

        <div className="bg-white rounded-2xl border border-gray-200 p-6 md:p-8 shadow-sm space-y-4">
          <h2 className="text-xl font-black text-gray-900">Como contratar atendimento corporativo</h2>
          <p className="text-sm text-gray-700 leading-relaxed">
            Para empresas com demanda recorrente, nossa equipe avalia condições operacionais de reserva para executivos no Brasil e na Europa pelo e-mail{' '}
            <a href="mailto:reservas@europcar.com.br" className="text-[#008d36] font-bold hover:underline">
              reservas@europcar.com.br
            </a>{' '}
            ou telefone <span className="font-bold">(11) 5542-0500</span>.
          </p>
          <div className="flex flex-wrap gap-4 pt-2 text-sm">
            <Link href="/guias/mobilidade-corporativa-e-aluguel-para-empresas" className="text-[#008d36] font-bold hover:underline">
              Ler guia corporativo completo →
            </Link>
            <Link href="/unidades" className="text-gray-700 font-semibold hover:underline">
              Ver unidades aeroportuárias →
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
