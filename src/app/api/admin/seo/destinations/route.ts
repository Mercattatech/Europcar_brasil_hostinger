import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { SEED_DESTINATIONS } from '@/lib/seo/catalog';
import { checkSeoPermission } from '@/lib/seo/rbac';
import { listAllAdminDestinations, listAllAdminStations, logSeoAction } from '@/lib/seo/repository';
import { sanitizePlainText, sanitizeSlug } from '@/lib/seo/sanitize';

export const dynamic = 'force-dynamic';

export async function GET() {
  const perm = await checkSeoPermission('seo.view');
  if (!perm.allowed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const [destinations, stations] = await Promise.all([
    listAllAdminDestinations(),
    listAllAdminStations(),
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
    const indexable = body.indexable !== undefined ? Boolean(body.indexable) : status === 'PUBLISHED';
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
        indexable,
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
        indexable,
        status,
        publishedAt: status === 'PUBLISHED' ? new Date() : null,
        updatedBy: perm.actorEmail,
      },
    });

    await logSeoAction({
      entityType: 'SeoDestination',
      entityId: saved.id,
      action: 'UPSERT_DESTINATION',
      actorEmail: perm.actorEmail || 'admin',
      diffSummary: `Destino ${locale}:${slug} — ${status}`,
    });

    return NextResponse.json({ destination: saved });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao salvar destino SEO' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const perm = await checkSeoPermission('seo.edit');
  if (!perm.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const body = await req.json();
    const slug = sanitizeSlug(body.slug || '');
    const locale = sanitizePlainText(body.locale || 'pt-BR', 10);
    if (!slug) {
      return NextResponse.json({ error: 'Slug do destino é obrigatório.' }, { status: 400 });
    }

    const nextStatus = sanitizePlainText(body.status || 'ARCHIVED', 20).toUpperCase();
    const nextIndexable = body.indexable !== undefined ? Boolean(body.indexable) : nextStatus === 'PUBLISHED';

    const existing = await prisma.seoDestination.findUnique({
      where: { locale_slug: { locale, slug } },
    });

    if (existing) {
      const updated = await prisma.seoDestination.update({
        where: { id: existing.id },
        data: {
          status: nextStatus,
          indexable: nextIndexable,
          publishedAt: nextStatus === 'PUBLISHED' ? existing.publishedAt || new Date() : null,
          updatedBy: perm.actorEmail,
        },
      });
      await logSeoAction({
        entityType: 'SeoDestination',
        entityId: updated.id,
        action: nextStatus === 'PUBLISHED' ? 'ENABLE_DESTINATION' : 'DISABLE_DESTINATION',
        actorEmail: perm.actorEmail || 'admin',
        diffSummary: `Destino ${locale}:${slug} -> ${nextStatus}`,
      });
      return NextResponse.json({ destination: updated });
    }

    const seed = SEED_DESTINATIONS.find((d) => d.locale === locale && d.slug === slug);
    if (!seed) {
      return NextResponse.json({ error: 'Destino não encontrado.' }, { status: 404 });
    }

    const created = await prisma.seoDestination.create({
      data: {
        slug: seed.slug,
        locale: seed.locale,
        continent: seed.continent,
        country: seed.country,
        countryCode: seed.countryCode,
        region: seed.region || null,
        city: seed.city || null,
        iataCode: seed.iataCode || null,
        stationCode: seed.stationCode || null,
        stationName: seed.stationName || null,
        currency: seed.currency || 'BRL',
        isInternational: Boolean(seed.isInternational),
        commercialIntro: seed.commercialIntro,
        touristGuide: seed.touristGuide || null,
        pickupInfo: seed.pickupInfo || null,
        returnInfo: seed.returnInfo || null,
        documentationInfo: seed.documentationInfo || null,
        trafficRules: seed.trafficRules || null,
        tollsInfo: seed.tollsInfo || null,
        parkingInfo: seed.parkingInfo || null,
        vehicleCategoriesJson: seed.vehicleCategories as any,
        faqsJson: seed.faqs as any,
        sourcesJson: seed.sources as any,
        metaTitle: seed.metaTitle,
        metaDescription: seed.metaDescription,
        indexable: nextIndexable,
        status: nextStatus,
        publishedAt: nextStatus === 'PUBLISHED' ? new Date() : null,
        createdBy: perm.actorEmail,
        updatedBy: perm.actorEmail,
      },
    });

    await logSeoAction({
      entityType: 'SeoDestination',
      entityId: created.id,
      action: nextStatus === 'PUBLISHED' ? 'ENABLE_DESTINATION' : 'DISABLE_DESTINATION',
      actorEmail: perm.actorEmail || 'admin',
      diffSummary: `Destino seed ${locale}:${slug} -> ${nextStatus}`,
    });

    return NextResponse.json({ destination: created });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao atualizar status do destino' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const perm = await checkSeoPermission('seo.edit');
  if (!perm.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const { searchParams } = new URL(req.url);
    const slug = sanitizeSlug(searchParams.get('slug') || '');
    const locale = sanitizePlainText(searchParams.get('locale') || 'pt-BR', 10);
    const allLocales = searchParams.get('allLocales') === '1';

    if (!slug) {
      return NextResponse.json({ error: 'Slug do destino é obrigatório.' }, { status: 400 });
    }

    const targets = allLocales ? ['pt-BR', 'en', 'es'] : [locale];
    const results: any[] = [];

    for (const loc of targets) {
      const seed = SEED_DESTINATIONS.find((d) => d.locale === loc && d.slug === slug);
      if (seed) {
        const saved = await prisma.seoDestination.upsert({
          where: { locale_slug: { locale: loc, slug } },
          create: {
            slug: seed.slug,
            locale: seed.locale,
            continent: seed.continent,
            country: seed.country,
            countryCode: seed.countryCode,
            region: seed.region || null,
            city: seed.city || null,
            iataCode: seed.iataCode || null,
            stationCode: seed.stationCode || null,
            stationName: seed.stationName || null,
            currency: seed.currency || 'BRL',
            isInternational: Boolean(seed.isInternational),
            commercialIntro: seed.commercialIntro,
            touristGuide: seed.touristGuide || null,
            pickupInfo: seed.pickupInfo || null,
            returnInfo: seed.returnInfo || null,
            documentationInfo: seed.documentationInfo || null,
            trafficRules: seed.trafficRules || null,
            tollsInfo: seed.tollsInfo || null,
            parkingInfo: seed.parkingInfo || null,
            vehicleCategoriesJson: seed.vehicleCategories as any,
            faqsJson: seed.faqs as any,
            sourcesJson: seed.sources as any,
            metaTitle: seed.metaTitle,
            metaDescription: seed.metaDescription,
            indexable: false,
            status: 'ARCHIVED',
            publishedAt: null,
            createdBy: perm.actorEmail,
            updatedBy: perm.actorEmail,
          },
          update: {
            indexable: false,
            status: 'ARCHIVED',
            publishedAt: null,
            updatedBy: perm.actorEmail,
          },
        });
        results.push({ locale: loc, archived: true, id: saved.id });
      } else {
        const del = await prisma.seoDestination.deleteMany({
          where: { locale: loc, slug },
        });
        if (del.count > 0) results.push({ locale: loc, deleted: del.count });
      }
    }

    await logSeoAction({
      entityType: 'SeoDestination',
      entityId: slug,
      action: 'DELETE_DESTINATION',
      actorEmail: perm.actorEmail || 'admin',
      diffSummary: `Destino ${slug} (${targets.join(',')}) desativado/excluído`,
    });

    return NextResponse.json({ success: true, slug, results });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao excluir destino SEO' }, { status: 500 });
  }
}
