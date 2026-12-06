import type { Metadata } from 'next';
import Link from 'next/link';
import JsonLd from '@/components/seo/JsonLd';
import SeoBreadcrumbs from '@/components/seo/SeoBreadcrumbs';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { listPublishedArticles } from '@/lib/seo/repository';
import { buildBreadcrumbSchema } from '@/lib/seo/schema';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = buildPageMetadata({
  title: 'Guia Europcar de Mobilidade e Viagens — Central GEO',
  description:
    'Respostas objetivas e guias verificados sobre aluguel de carros no Brasil e Europa: documentação, PID, pagamento on-line vs balcão, caução e proteções.',
  path: '/guias',
});

export default async function GuidesIndexPage() {
  const articles = await listPublishedArticles();
  const breadcrumbs = [
    { name: 'Início', path: '/' },
    { name: 'Guia Europcar', path: '/guias' },
  ];

  return (
    <main className="min-h-screen bg-gray-50 py-10 px-4">
      <JsonLd data={buildBreadcrumbSchema(breadcrumbs)} />
      <div className="max-w-6xl mx-auto">
        <SeoBreadcrumbs items={breadcrumbs} />
        <header className="mb-10">
          <span className="inline-block text-xs font-bold uppercase tracking-wider bg-green-100 text-[#008d36] px-3 py-1 rounded-full mb-3">
            Central de Conhecimento · 8 Clusters Temáticos
          </span>
          <h1 className="text-3xl md:text-4xl font-black text-gray-900 mb-3">
            Guia Europcar de Mobilidade e Viagens
          </h1>
          <p className="text-gray-600 max-w-3xl text-base leading-relaxed">
            Conteúdo especializado, factual e verificado para viajantes no Brasil e no exterior: documentação, câmbio, proteções, aeroportos e soluções corporativas.
          </p>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {articles.map((a) => (
            <Link
              key={a.slug}
              href={`/guias/${a.slug}`}
              className="bg-white rounded-2xl border border-gray-200 p-6 hover:border-[#008d36] transition-colors shadow-sm flex flex-col justify-between"
            >
              <div>
                <span className="text-[11px] font-bold text-[#008d36] uppercase tracking-wider">
                  {a.clusterName}
                </span>
                <h2 className="text-xl font-black text-gray-900 mt-1 mb-2">{a.title}</h2>
                <p className="text-sm text-gray-600 leading-relaxed mb-3">{a.summary}</p>
              </div>
              <div className="flex items-center justify-between text-xs text-gray-500 pt-3 border-t border-gray-100">
                <span>Revisão: {a.reviewerName}</span>
                <span className="font-bold text-[#008d36]">Ler guia →</span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
