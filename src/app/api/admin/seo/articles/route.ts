import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkSeoPermission } from '@/lib/seo/rbac';
import { listPublishedArticles, logSeoAction } from '@/lib/seo/repository';
import { sanitizePlainText, sanitizeSlug } from '@/lib/seo/sanitize';

export const dynamic = 'force-dynamic';

export async function GET() {
  const perm = await checkSeoPermission('seo.view');
  if (!perm.allowed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const articles = await listPublishedArticles();
  return NextResponse.json({ articles });
}

export async function POST(req: NextRequest) {
  const perm = await checkSeoPermission('seo.edit');
  if (!perm.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const body = await req.json();
    const slug = sanitizeSlug(body.slug || body.title || '');
    if (!slug || !body.title || !body.directAnswer || !body.summary) {
      return NextResponse.json({ error: 'Slug, título, resposta direta e resumo são obrigatórios.' }, { status: 400 });
    }

    const saved = await prisma.seoArticle.upsert({
      where: { locale_slug: { locale: 'pt-BR', slug } },
      create: {
        slug,
        locale: 'pt-BR',
        clusterSlug: sanitizeSlug(body.clusterSlug || 'geral'),
        category: sanitizePlainText(body.category || 'Guias', 60),
        title: sanitizePlainText(body.title, 180),
        directAnswer: sanitizePlainText(body.directAnswer, 1200),
        summary: sanitizePlainText(body.summary, 600),
        content: sanitizePlainText(body.content || body.summary, 8000),
        authorName: sanitizePlainText(body.authorName || perm.actorEmail || 'Mercatta SEO', 120),
        reviewerName: sanitizePlainText(body.reviewerName || 'Operações Europcar', 120),
        metaTitle: sanitizePlainText(body.metaTitle || body.title, 120),
        metaDescription: sanitizePlainText(body.metaDescription || body.summary, 300),
        status: sanitizePlainText(body.status || 'PUBLISHED', 20).toUpperCase(),
        publishedAt: new Date(),
        createdBy: perm.actorEmail,
        updatedBy: perm.actorEmail,
      },
      update: {
        title: sanitizePlainText(body.title, 180),
        directAnswer: sanitizePlainText(body.directAnswer, 1200),
        summary: sanitizePlainText(body.summary, 600),
        content: sanitizePlainText(body.content || body.summary, 8000),
        metaTitle: sanitizePlainText(body.metaTitle || body.title, 120),
        metaDescription: sanitizePlainText(body.metaDescription || body.summary, 300),
        updatedBy: perm.actorEmail,
      },
    });

    await logSeoAction({
      entityType: 'SeoArticle',
      entityId: saved.id,
      action: 'UPSERT_ARTICLE',
      actorEmail: perm.actorEmail || 'admin',
      diffSummary: `Artigo GEO /guias/${slug}`,
    });

    return NextResponse.json({ article: saved });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao salvar artigo GEO' }, { status: 500 });
  }
}
