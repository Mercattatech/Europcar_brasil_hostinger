import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { SEED_STATIONS } from '@/lib/seo/catalog';
import { checkSeoPermission } from '@/lib/seo/rbac';
import { listAllAdminStations, logSeoAction } from '@/lib/seo/repository';
import { sanitizePlainText, sanitizeSlug } from '@/lib/seo/sanitize';

export const dynamic = 'force-dynamic';

export async function GET() {
  const perm = await checkSeoPermission('seo.view');
  if (!perm.allowed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const stations = await listAllAdminStations();
  return NextResponse.json({ stations });
}

export async function POST(req: NextRequest) {
  const perm = await checkSeoPermission('seo.edit');
  if (!perm.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const body = await req.json();
    const stationCode = sanitizePlainText(body.stationCode || '', 12).toUpperCase();
    const name = sanitizePlainText(body.name || '', 160);
    const address = sanitizePlainText(body.address || '', 240);
    const city = sanitizePlainText(body.city || '', 80);
    const state = sanitizePlainText(body.state || '', 20).toUpperCase();
    const postalCode = body.postalCode ? sanitizePlainText(body.postalCode, 20) : null;
    const country = sanitizePlainText(body.country || 'BR', 4).toUpperCase();
    const phone = sanitizePlainText(body.phone || '', 40);
    const slug = sanitizeSlug(body.slug || `${city}-${stationCode}` || name);

    if (!slug || !stationCode || !name || !address || !city || !phone) {
      return NextResponse.json(
        { error: 'Código XRS, nome, endereço, cidade e telefone são obrigatórios.' },
        { status: 400 }
      );
    }

    const status = sanitizePlainText(body.status || 'PUBLISHED', 20).toUpperCase();
    const indexable = body.indexable !== undefined ? Boolean(body.indexable) : status === 'PUBLISHED';

    const opens = sanitizePlainText(body.opens || '07:00', 10);
    const closes = sanitizePlainText(body.closes || '22:00', 10);
    const openingHoursJson = Array.isArray(body.openingHours)
      ? body.openingHours
      : [
          {
            dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
            opens,
            closes,
            label: sanitizePlainText(
              body.openingHoursLabel || 'Horários sujeitos à confirmação no motor de reservas em tempo real',
              160
            ),
          },
        ];

    const servicesJson = Array.isArray(body.services)
      ? body.services.map((s: any) => sanitizePlainText(String(s), 80)).filter(Boolean)
      : typeof body.servicesText === 'string' && body.servicesText.trim()
      ? body.servicesText
          .split(',')
          .map((s: string) => sanitizePlainText(s, 80))
          .filter(Boolean)
      : ['Retirada na Estação', 'Atendimento Europcar'];

    const pickupInfo = sanitizePlainText(
      body.pickupInfo || 'Apresente código da reserva, CNH física (ou passaporte) e cartão de crédito do titular.',
      1000
    );
    const returnInfo = sanitizePlainText(
      body.returnInfo || 'Realize a devolução no endereço e horário confirmados na sua reserva.',
      1000
    );
    const parkingInfo = body.parkingInfo ? sanitizePlainText(body.parkingInfo, 600) : null;
    const accessibilityInfo = body.accessibilityInfo ? sanitizePlainText(body.accessibilityInfo, 600) : null;
    const metaTitle = sanitizePlainText(body.metaTitle || `${name} | Unidade Oficial Europcar`, 140);
    const metaDescription = sanitizePlainText(
      body.metaDescription || `Endereço, telefone e orientações de retirada da unidade ${name} (${stationCode}) em ${city}.`,
      300
    );

    const saved = await prisma.seoStation.upsert({
      where: { locale_slug: { locale: 'pt-BR', slug } },
      create: {
        slug,
        locale: 'pt-BR',
        stationCode,
        name,
        address,
        city,
        state: state || null,
        postalCode,
        country,
        phone,
        openingHoursJson,
        latitude: body.latitude ? Number(body.latitude) : 0,
        longitude: body.longitude ? Number(body.longitude) : 0,
        servicesJson,
        pickupInfo,
        returnInfo,
        parkingInfo,
        accessibilityInfo,
        metaTitle,
        metaDescription,
        indexable,
        status,
        publishedAt: status === 'PUBLISHED' ? new Date() : null,
        createdBy: perm.actorEmail,
        updatedBy: perm.actorEmail,
      },
      update: {
        stationCode,
        name,
        address,
        city,
        state: state || null,
        postalCode,
        country,
        phone,
        openingHoursJson,
        servicesJson,
        pickupInfo,
        returnInfo,
        parkingInfo,
        accessibilityInfo,
        metaTitle,
        metaDescription,
        indexable,
        status,
        publishedAt: status === 'PUBLISHED' ? new Date() : null,
        updatedBy: perm.actorEmail,
      },
    });

    await logSeoAction({
      entityType: 'SeoStation',
      entityId: saved.id,
      action: 'UPSERT_STATION',
      actorEmail: perm.actorEmail || 'admin',
      diffSummary: `Unidade ${slug} (${stationCode}) — ${status}`,
    });

    return NextResponse.json({ station: saved });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao salvar unidade SEO' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const perm = await checkSeoPermission('seo.edit');
  if (!perm.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const body = await req.json();
    const slug = sanitizeSlug(body.slug || '');
    if (!slug) {
      return NextResponse.json({ error: 'Slug da unidade é obrigatório.' }, { status: 400 });
    }

    const nextStatus = sanitizePlainText(body.status || 'ARCHIVED', 20).toUpperCase();
    const nextIndexable = body.indexable !== undefined ? Boolean(body.indexable) : nextStatus === 'PUBLISHED';

    const existing = await prisma.seoStation.findUnique({
      where: { locale_slug: { locale: 'pt-BR', slug } },
    });

    if (existing) {
      const updated = await prisma.seoStation.update({
        where: { id: existing.id },
        data: {
          status: nextStatus,
          indexable: nextIndexable,
          publishedAt: nextStatus === 'PUBLISHED' ? existing.publishedAt || new Date() : null,
          updatedBy: perm.actorEmail,
        },
      });
      await logSeoAction({
        entityType: 'SeoStation',
        entityId: updated.id,
        action: nextStatus === 'PUBLISHED' ? 'ENABLE_STATION' : 'DISABLE_STATION',
        actorEmail: perm.actorEmail || 'admin',
        diffSummary: `Unidade ${slug} -> ${nextStatus}`,
      });
      return NextResponse.json({ station: updated });
    }

    const seed = SEED_STATIONS.find((s) => s.slug === slug);
    if (!seed) {
      return NextResponse.json({ error: 'Unidade não encontrada.' }, { status: 404 });
    }

    const created = await prisma.seoStation.create({
      data: {
        slug: seed.slug,
        locale: 'pt-BR',
        stationCode: seed.stationCode,
        name: seed.name,
        address: seed.address,
        city: seed.city,
        state: seed.state || null,
        postalCode: seed.postalCode || null,
        country: seed.country,
        phone: seed.phone,
        openingHoursJson: seed.openingHours as any,
        latitude: seed.latitude || 0,
        longitude: seed.longitude || 0,
        servicesJson: seed.services as any,
        pickupInfo: seed.pickupInfo,
        returnInfo: seed.returnInfo,
        parkingInfo: seed.parkingInfo,
        accessibilityInfo: seed.accessibilityInfo,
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
      entityType: 'SeoStation',
      entityId: created.id,
      action: nextStatus === 'PUBLISHED' ? 'ENABLE_STATION' : 'DISABLE_STATION',
      actorEmail: perm.actorEmail || 'admin',
      diffSummary: `Unidade seed ${slug} -> ${nextStatus}`,
    });

    return NextResponse.json({ station: created });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao atualizar status da unidade' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const perm = await checkSeoPermission('seo.edit');
  if (!perm.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const { searchParams } = new URL(req.url);
    let slug = sanitizeSlug(searchParams.get('slug') || '');
    if (!slug) {
      try {
        const body = await req.json();
        slug = sanitizeSlug(body?.slug || '');
      } catch {
        // ignore empty body
      }
    }
    if (!slug) {
      return NextResponse.json({ error: 'Slug da unidade é obrigatório.' }, { status: 400 });
    }

    const seed = SEED_STATIONS.find((s) => s.slug === slug);
    if (seed) {
      // Unidade vinda do seed: arquivar no banco para nunca ressuscitar no site
      const saved = await prisma.seoStation.upsert({
        where: { locale_slug: { locale: 'pt-BR', slug } },
        create: {
          slug: seed.slug,
          locale: 'pt-BR',
          stationCode: seed.stationCode,
          name: seed.name,
          address: seed.address,
          city: seed.city,
          state: seed.state || null,
          postalCode: seed.postalCode || null,
          country: seed.country,
          phone: seed.phone,
          openingHoursJson: seed.openingHours as any,
          latitude: seed.latitude || 0,
          longitude: seed.longitude || 0,
          servicesJson: seed.services as any,
          pickupInfo: seed.pickupInfo,
          returnInfo: seed.returnInfo,
          parkingInfo: seed.parkingInfo,
          accessibilityInfo: seed.accessibilityInfo,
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
      await logSeoAction({
        entityType: 'SeoStation',
        entityId: saved.id,
        action: 'ARCHIVE_SEED_STATION',
        actorEmail: perm.actorEmail || 'admin',
        diffSummary: `Unidade seed ${slug} arquivada (404)`,
      });
      return NextResponse.json({ success: true, archived: true, slug });
    }

    const deleted = await prisma.seoStation.deleteMany({
      where: { locale: 'pt-BR', slug },
    });
    await logSeoAction({
      entityType: 'SeoStation',
      entityId: slug,
      action: 'DELETE_STATION',
      actorEmail: perm.actorEmail || 'admin',
      diffSummary: `Unidade customizada ${slug} excluída (${deleted.count})`,
    });
    return NextResponse.json({ success: true, deleted: deleted.count, slug });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao excluir unidade SEO' }, { status: 500 });
  }
}
