import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkSeoPermission } from '@/lib/seo/rbac';
import { logSeoAction } from '@/lib/seo/repository';
import { sanitizeHtmlContent, sanitizePlainText, sanitizeSlug } from '@/lib/seo/sanitize';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const perm = await checkSeoPermission('seo.view');
  if (!perm.allowed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status') || '';
  const locale = searchParams.get('locale') || '';
  const q = searchParams.get('q') || '';

  try {
    const pages = await prisma.seoPage.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(locale ? { locale } : {}),
        ...(q
          ? {
              OR: [
                { title: { contains: q, mode: 'insensitive' } },
                { slug: { contains: q, mode: 'insensitive' } },
                { adminName: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      include: { _count: { select: { versions: true } } },
    });
    return NextResponse.json({ pages });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao listar páginas SEO' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const perm = await checkSeoPermission('seo.edit');
  if (!perm.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const body = await req.json();
    const slug = sanitizeSlug(body.slug || body.title || '');
    const locale = sanitizePlainText(body.locale || 'pt-BR', 10);
    if (!slug) {
      return NextResponse.json({ error: 'Slug inválido ou ausente.' }, { status: 400 });
    }

    const reqStatus = sanitizePlainText(body.status || 'DRAFT', 20).toUpperCase();
    if (reqStatus === 'PUBLISHED' || reqStatus === 'SCHEDULED') {
      const pubPerm = await checkSeoPermission('seo.publish');
      if (!pubPerm.allowed) {
        return NextResponse.json({ error: 'Sem permissão seo.publish para publicar diretamente.' }, { status: 403 });
      }
    }

    const safeData = {
      slug,
      locale,
      category: sanitizePlainText(body.category || 'commercial', 60),
      parentSlug: body.parentSlug ? sanitizeSlug(body.parentSlug) : null,
      adminName: sanitizePlainText(body.adminName || body.title, 150),
      title: sanitizePlainText(body.title, 160),
      h1: sanitizePlainText(body.h1 || body.title, 180),
      subtitle: body.subtitle ? sanitizePlainText(body.subtitle, 280) : null,
      content: sanitizeHtmlContent(body.content || ''),
      heroImageUrl: body.heroImageUrl ? sanitizePlainText(body.heroImageUrl, 500) : null,
      heroImageAlt: body.heroImageAlt ? sanitizePlainText(body.heroImageAlt, 200) : null,
      metaTitle: sanitizePlainText(body.metaTitle || body.title, 120),
      metaDescription: sanitizePlainText(body.metaDescription || '', 320),
      canonicalUrl: body.canonicalUrl ? sanitizePlainText(body.canonicalUrl, 300) : null,
      ogTitle: body.ogTitle ? sanitizePlainText(body.ogTitle, 120) : null,
      ogDescription: body.ogDescription ? sanitizePlainText(body.ogDescription, 320) : null,
      ogImageUrl: body.ogImageUrl ? sanitizePlainText(body.ogImageUrl, 500) : null,
      indexable: body.indexable !== false,
      follow: body.follow !== false,
      faqsJson: Array.isArray(body.faqsJson) ? body.faqsJson : [],
      internalLinksJson: Array.isArray(body.internalLinksJson) ? body.internalLinksJson : [],
      ctaLabel: body.ctaLabel ? sanitizePlainText(body.ctaLabel, 100) : null,
      ctaHref: body.ctaHref ? sanitizePlainText(body.ctaHref, 240) : null,
      bookingStationCode: body.bookingStationCode ? sanitizePlainText(body.bookingStationCode, 12).toUpperCase() : null,
      bookingStationName: body.bookingStationName ? sanitizePlainText(body.bookingStationName, 140) : null,
      authorName: sanitizePlainText(body.authorName || perm.actorEmail || 'Mercatta SEO', 120),
      reviewerName: body.reviewerName ? sanitizePlainText(body.reviewerName, 120) : null,
      status: reqStatus,
      scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : null,
      publishedAt: reqStatus === 'PUBLISHED' ? new Date() : null,
      createdBy: perm.actorEmail,
      updatedBy: perm.actorEmail,
    };

    const existing = await prisma.seoPage.findUnique({ where: { locale_slug: { locale, slug } } });
    if (existing) {
      return NextResponse.json({ error: `Já existe página com slug "${slug}" no idioma "${locale}".` }, { status: 409 });
    }

    const created = await prisma.seoPage.create({
      data: {
        ...safeData,
        versions: {
          create: {
            revision: 1,
            snapshotJson: safeData,
            changeNote: 'Criação inicial',
            createdBy: perm.actorEmail,
          },
        },
      },
    });

    await logSeoAction({
      entityType: 'SeoPage',
      entityId: created.id,
      action: reqStatus === 'PUBLISHED' ? 'CREATE_AND_PUBLISH' : 'CREATE_DRAFT',
      actorEmail: perm.actorEmail || 'admin',
      diffSummary: `Criada página /p/${slug} (${locale})`,
    });

    return NextResponse.json({ page: created }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao criar página SEO' }, { status: 500 });
  }
}
