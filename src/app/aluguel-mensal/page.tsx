import type { Metadata } from 'next';
import Link from 'next/link';
import JsonLd from '@/components/seo/JsonLd';
import SeoBreadcrumbs from '@/components/seo/SeoBreadcrumbs';
import DestinationBookingCta from '@/components/seo/DestinationBookingCta';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { buildBreadcrumbSchema, buildFaqSchema, buildServiceSchema } from '@/lib/seo/schema';

export const metadata: Metadata = buildPageMetadata({
  title: 'Aluguel Mensal de Carros no Brasil e Exterior | Europcar Brasil',
  description:
    'Simule períodos de locação prolongada e aluguel mensal com tarifas oficiais Europcar Brasil ou solicite cotação dedicada para contratos contínuos.',
  path: '/aluguel-mensal',
});

export default function AluguelMensalPage() {
  const breadcrumbs = [
    { name: 'Início', path: '/' },
    { name: 'Aluguel Mensal', path: '/aluguel-mensal' },
  ];
  const faqs = [
    {
      question: 'Como simular uma locação de longa duração no site?',
      answer:
        'Basta informar as datas de retirada e devolução na busca da página inicial para consultar em tempo real as tarifas elegíveis para o período solicitado.',
    },
    {
      question: 'Como solicitar atendimento para períodos acima de 30 dias?',
      answer:
        'Entre em contato com nossa equipe comercial pelo e-mail reservas@europcar.com.br ou telefone (11) 5542-0500 informando cidade de retirada e categoria desejada.',
    },
  ];

  return (
    <main className="min-h-screen bg-gray-50 py-10 px-4">
      <JsonLd
        data={[
          buildBreadcrumbSchema(breadcrumbs),
          buildServiceSchema({
            path: '/aluguel-mensal',
            name: 'Aluguel Mensal de Carros Europcar Brasil',
            description: 'Soluções de locação prolongada para pessoas físicas e viagens de média duração.',
            areaServed: 'Brasil e Exterior',
          }),
          buildFaqSchema(faqs),
        ]}
      />
      <div className="max-w-5xl mx-auto space-y-8">
        <div>
          <SeoBreadcrumbs items={breadcrumbs} />
          <h1 className="text-3xl md:text-4xl font-black text-gray-900 mb-3">
            Aluguel Mensal de Carros — Mobilidade Contínua sem Burocracia
          </h1>
          <p className="text-lg text-gray-700 leading-relaxed">
            Para temporadas prolongadas, projetos profissionais ou estadias no Brasil e exterior, consulte tarifas estendidas diretamente em nosso motor de reservas ou com nossa central de atendimento.
          </p>
        </div>

        <DestinationBookingCta label="Simular datas de locação" />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="font-black text-gray-900 mb-2">Transparência Tarifária</h2>
            <p className="text-sm text-gray-600">
              Visualização clara do valor total, quilometragem incluída e regras de proteção antes da confirmação.
            </p>
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="font-black text-gray-900 mb-2">Brasil e Exterior</h2>
            <p className="text-sm text-gray-600">
              Cobertura aeroportuária em Guarulhos (GRUT01), Galeão (GIGT01) e mais de 140 países da rede Europcar.
            </p>
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="font-black text-gray-900 mb-2">Atendimento Direto</h2>
            <p className="text-sm text-gray-600">
              Suporte em português pelo canal <a href="mailto:reservas@europcar.com.br" className="text-[#008d36] underline">reservas@europcar.com.br</a>.
            </p>
          </div>
        </div>

        <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
          <h2 className="text-xl font-black text-gray-900 mb-4">Perguntas Frequentes</h2>
          <div className="space-y-4">
            {faqs.map((f) => (
              <div key={f.question}>
                <h3 className="font-bold text-gray-900 text-sm mb-1">{f.question}</h3>
                <p className="text-sm text-gray-600">{f.answer}</p>
              </div>
            ))}
          </div>
          <div className="mt-6 pt-4 border-t border-gray-100 text-sm">
            Veja também: <Link href="/aluguel-para-empresas" className="text-[#008d36] font-bold hover:underline">Soluções para Empresas →</Link>
          </div>
        </section>
      </div>
    </main>
  );
}
