import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkSeoPermission } from '@/lib/seo/rbac';
import { listPublishedDestinations, listPublishedStations, logSeoAction } from '@/lib/seo/repository';
import { sanitizePlainText, sanitizeSlug } from '@/lib/seo/sanitize';

export const dynamic = 'force-dynamic';

export async function GET() {
  const perm = await checkSeoPermission('seo.view');
  if (!perm.allowed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const [destinations, stations] = await Promise.all([
    listPublishedDestinations(),
    listPublishedStations(),
  ]);
  return NextResponse.json({ destinations, stations });
}

export async function POST(req: NextRequest) {
  const perm = await checkSeoPermission('seo.edit');
  if (!perm.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const body = await req.json();
    const slug = sanitizeSlug(body.slug || body.city || body.country || '');
    const locale = sanitizePlainText(body.locale || 'pt-BR', 10);
    if (!slug || !body.country || !body.commercialIntro) {
      return NextResponse.json({ error: 'Slug, país e introdução comercial são obrigatórios.' }, { status: 400 });
    }

    const status = sanitizePlainText(body.status || 'PUBLISHED', 20).toUpperCase();
    const saved = await prisma.seoDestination.upsert({
      where: { locale_slug: { locale, slug } },
      create: {
        slug,
        locale,
        continent: sanitizePlainText(body.continent || 'Europa', 60),
        country: sanitizePlainText(body.country, 80),
        countryCode: sanitizePlainText(body.countryCode || 'BR', 4).toUpperCase(),
        city: body.city ? sanitizePlainText(body.city, 80) : null,
        iataCode: body.iataCode ? sanitizePlainText(body.iataCode, 6).toUpperCase() : null,
        stationCode: body.stationCode ? sanitizePlainText(body.stationCode, 12).toUpperCase() : null,
        stationName: body.stationName ? sanitizePlainText(body.stationName, 140) : null,
        currency: sanitizePlainText(body.currency || 'BRL', 6).toUpperCase(),
        isInternational: Boolean(body.isInternational),
        commercialIntro: sanitizePlainText(body.commercialIntro, 2000),
        documentationInfo: body.documentationInfo ? sanitizePlainText(body.documentationInfo, 1500) : null,
        metaTitle: sanitizePlainText(body.metaTitle || `Aluguel de Carros em ${body.city || body.country}`, 120),
        metaDescription: sanitizePlainText(body.metaDescription || body.commercialIntro, 300),
        indexable: body.indexable !== false,
        status,
        publishedAt: status === 'PUBLISHED' ? new Date() : null,
        createdBy: perm.actorEmail,
        updatedBy: perm.actorEmail,
      },
      update: {
        country: sanitizePlainText(body.country, 80),
        commercialIntro: sanitizePlainText(body.commercialIntro, 2000),
        metaTitle: sanitizePlainText(body.metaTitle || `Aluguel de Carros em ${body.city || body.country}`, 120),
        metaDescription: sanitizePlainText(body.metaDescription || body.commercialIntro, 300),
        status,
        updatedBy: perm.actorEmail,
      },
    });

    await logSeoAction({
      entityType: 'SeoDestination',
      entityId: saved.id,
      action: 'UPSERT_DESTINATION',
      actorEmail: perm.actorEmail || 'admin',
      diffSummary: `Destino ${locale}:${slug}`,
    });

    return NextResponse.json({ destination: saved });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao salvar destino SEO' }, { status: 500 });
  }
}
