import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import JsonLd from '@/components/seo/JsonLd';
import SeoBreadcrumbs from '@/components/seo/SeoBreadcrumbs';
import DestinationBookingCta from '@/components/seo/DestinationBookingCta';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { getPublishedArticle, listPublishedArticles } from '@/lib/seo/repository';
import { buildArticleSchema, buildBreadcrumbSchema, buildFaqSchema } from '@/lib/seo/schema';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const article = await getPublishedArticle(params.slug);
  if (!article) {
    return buildPageMetadata({
      title: 'Guia não encontrado | Europcar Brasil',
      description: 'Artigo não encontrado.',
      path: `/guias/${params.slug}`,
      indexable: false,
    });
  }
  return buildPageMetadata({
    title: article.metaTitle,
    description: article.metaDescription,
    path: `/guias/${article.slug}`,
    type: 'article',
    publishedTime: article.publishedAt,
    modifiedTime: article.updatedAt,
  });
}

export default async function GuideDetailPage({ params }: { params: { slug: string } }) {
  const article = await getPublishedArticle(params.slug);
  if (!article) notFound();

  const all = await listPublishedArticles();
  const related = all.filter((a) => a.slug !== article.slug).slice(0, 3);

  const breadcrumbs = [
    { name: 'Início', path: '/' },
    { name: 'Guias', path: '/guias' },
    { name: article.category, path: `/guias/${article.slug}` },
  ];

  const faqSchema = buildFaqSchema(article.faqs);

  return (
    <main className="min-h-screen bg-gray-50 py-10 px-4">
      <JsonLd
        data={[
          buildBreadcrumbSchema(breadcrumbs),
          buildArticleSchema(article),
          faqSchema,
        ]}
      />
      <article className="max-w-4xl mx-auto space-y-8">
        <div>
          <SeoBreadcrumbs items={breadcrumbs} />
          <span className="inline-block text-xs font-bold uppercase tracking-wider bg-green-100 text-[#008d36] px-3 py-1 rounded-full mb-3">
            {article.clusterName}
          </span>
          <h1 className="text-3xl md:text-4xl font-black text-gray-900 mb-4">{article.title}</h1>
          <div className="text-xs text-gray-500 flex flex-wrap gap-4">
            <span>Autor: <strong>{article.authorName}</strong></span>
            <span>Revisor: <strong>{article.reviewerName}</strong></span>
            <span>Atualizado em: {new Date(article.updatedAt).toLocaleDateString('pt-BR')}</span>
          </div>
        </div>

        {/* Resposta Direta (otimizada para GEO / AI Overviews) */}
        <section className="bg-green-50 border-l-4 border-[#008d36] rounded-r-2xl p-6 shadow-sm">
          <p className="text-xs font-black uppercase tracking-wider text-[#008d36] mb-2">Resposta Direta</p>
          <p className="text-base text-gray-900 font-medium leading-relaxed">{article.directAnswer}</p>
        </section>

        <section className="bg-white rounded-2xl border border-gray-200 p-6 md:p-8 shadow-sm space-y-4">
          <h2 className="text-xl font-black text-gray-900">Resumo Executivo e Orientações</h2>
          <p className="text-sm text-gray-600 font-medium">{article.summary}</p>
          {article.contentParagraphs.map((para, idx) => (
            <p key={idx} className="text-base text-gray-800 leading-relaxed">
              {para}
            </p>
          ))}

          {article.tableHeaders && article.tableRows && (
            <div className="overflow-x-auto pt-4">
              <table className="w-full text-sm border border-gray-200 rounded-xl overflow-hidden">
                <thead className="bg-gray-100 text-gray-800 text-left">
                  <tr>
                    {article.tableHeaders.map((h) => (
                      <th key={h} className="p-3 font-bold border-b border-gray-200">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {article.tableRows.map((row, idx) => (
                    <tr key={idx} className="border-b border-gray-100 last:border-none">
                      {row.map((cell, ci) => (
                        <td key={ci} className="p-3 text-gray-700">{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <DestinationBookingCta label={article.ctaLabel} />

        {article.faqs.length > 0 && (
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-xl font-black text-gray-900 mb-4">Perguntas Frequentes</h2>
            <div className="space-y-4">
              {article.faqs.map((faq) => (
                <div key={faq.question} className="border-b border-gray-100 pb-4 last:border-none last:pb-0">
                  <h3 className="font-bold text-gray-900 text-sm mb-1">{faq.question}</h3>
                  <p className="text-sm text-gray-600 leading-relaxed">{faq.answer}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        <footer className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-sm font-black text-gray-900 uppercase mb-3">Fontes Verificáveis</h2>
            <ul className="space-y-2 text-xs">
              {article.sources.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-[#008d36] hover:underline font-medium">
                    {s.label} ↗
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-sm font-black text-gray-900 uppercase mb-3">Destinos e Outros Guias</h2>
            <ul className="space-y-2 text-xs">
              {article.relatedDestinations.slice(0, 3).map((dSlug) => (
                <li key={dSlug}>
                  <Link href={`/aluguel-de-carros/${dSlug}`} className="text-[#008d36] font-bold hover:underline">
                    Aluguel de carros: {dSlug} →
                  </Link>
                </li>
              ))}
              {related.slice(0, 2).map((r) => (
                <li key={r.slug}>
                  <Link href={`/guias/${r.slug}`} className="text-gray-700 hover:text-[#008d36] hover:underline">
                    {r.title} →
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </footer>
      </article>
    </main>
  );
}
