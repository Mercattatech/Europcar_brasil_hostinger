import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkSeoPermission } from '@/lib/seo/rbac';
import { logSeoAction } from '@/lib/seo/repository';
import { sanitizeHtmlContent, sanitizePlainText, sanitizeSlug } from '@/lib/seo/sanitize';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const perm = await checkSeoPermission('seo.view');
  if (!perm.allowed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const page = await prisma.seoPage.findUnique({
    where: { id: params.id },
    include: { versions: { orderBy: { revision: 'desc' }, take: 20 } },
  });
  if (!page) return NextResponse.json({ error: 'Página não encontrada' }, { status: 404 });
  return NextResponse.json({ page });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const perm = await checkSeoPermission('seo.edit');
  if (!perm.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const existing = await prisma.seoPage.findUnique({ where: { id: params.id } });
    if (!existing) return NextResponse.json({ error: 'Página não encontrada' }, { status: 404 });

    const body = await req.json();

    // Restauração de versão anterior
    if (body.restoreRevision) {
      const targetRev = await prisma.seoPageVersion.findFirst({
        where: { pageId: existing.id, revision: Number(body.restoreRevision) },
      });
      if (!targetRev) {
        return NextResponse.json({ error: 'Revisão solicitada não encontrada' }, { status: 404 });
      }
      const snap: any = targetRev.snapshotJson || {};
      const nextRev = existing.revision + 1;
      const restored = await prisma.seoPage.update({
        where: { id: existing.id },
        data: {
          title: snap.title || existing.title,
          h1: snap.h1 || existing.h1,
          subtitle: snap.subtitle ?? existing.subtitle,
          content: sanitizeHtmlContent(snap.content ?? existing.content),
          metaTitle: snap.metaTitle || existing.metaTitle,
          metaDescription: snap.metaDescription || existing.metaDescription,
          revision: nextRev,
          updatedBy: perm.actorEmail,
          versions: {
            create: {
              revision: nextRev,
              snapshotJson: snap,
              changeNote: `Restaurada revisão #${targetRev.revision}`,
              createdBy: perm.actorEmail,
            },
          },
        },
      });
      await logSeoAction({
        entityType: 'SeoPage',
        entityId: existing.id,
        action: 'RESTORE_VERSION',
        actorEmail: perm.actorEmail || 'admin',
        diffSummary: `Restaurada revisão #${targetRev.revision} -> #${nextRev}`,
      });
      return NextResponse.json({ page: restored });
    }

    const nextStatus = body.status
      ? sanitizePlainText(body.status, 20).toUpperCase()
      : existing.status;
    if ((nextStatus === 'PUBLISHED' || nextStatus === 'SCHEDULED') && existing.status !== nextStatus) {
      const pubPerm = await checkSeoPermission('seo.publish');
      if (!pubPerm.allowed) {
        return NextResponse.json({ error: 'Sem permissão seo.publish para publicar.' }, { status: 403 });
      }
    }

    const nextRev = existing.revision + 1;
    const updatePayload = {
      slug: body.slug ? sanitizeSlug(body.slug) : existing.slug,
      adminName: body.adminName ? sanitizePlainText(body.adminName, 150) : existing.adminName,
      title: body.title ? sanitizePlainText(body.title, 160) : existing.title,
      h1: body.h1 ? sanitizePlainText(body.h1, 180) : existing.h1,
      subtitle: body.subtitle !== undefined ? sanitizePlainText(body.subtitle, 280) : existing.subtitle,
      content: body.content !== undefined ? sanitizeHtmlContent(body.content) : existing.content,
      metaTitle: body.metaTitle ? sanitizePlainText(body.metaTitle, 120) : existing.metaTitle,
      metaDescription:
        body.metaDescription !== undefined ? sanitizePlainText(body.metaDescription, 320) : existing.metaDescription,
      canonicalUrl:
        body.canonicalUrl !== undefined ? (body.canonicalUrl ? sanitizePlainText(body.canonicalUrl, 300) : null) : existing.canonicalUrl,
      indexable: body.indexable !== undefined ? Boolean(body.indexable) : existing.indexable,
      follow: body.follow !== undefined ? Boolean(body.follow) : existing.follow,
      faqsJson: body.faqsJson !== undefined ? body.faqsJson : existing.faqsJson,
      internalLinksJson: body.internalLinksJson !== undefined ? body.internalLinksJson : existing.internalLinksJson,
      ctaLabel: body.ctaLabel !== undefined ? sanitizePlainText(body.ctaLabel, 100) : existing.ctaLabel,
      bookingStationCode:
        body.bookingStationCode !== undefined
          ? (body.bookingStationCode ? sanitizePlainText(body.bookingStationCode, 12).toUpperCase() : null)
          : existing.bookingStationCode,
      status: nextStatus,
      scheduledAt:
        body.scheduledAt !== undefined ? (body.scheduledAt ? new Date(body.scheduledAt) : null) : existing.scheduledAt,
      publishedAt: nextStatus === 'PUBLISHED' && !existing.publishedAt ? new Date() : existing.publishedAt,
      revision: nextRev,
      updatedBy: perm.actorEmail,
    };

    const updated = await prisma.seoPage.update({
      where: { id: existing.id },
      data: {
        ...updatePayload,
        versions: {
          create: {
            revision: nextRev,
            snapshotJson: updatePayload as any,
            changeNote: sanitizePlainText(body.changeNote || `Atualização #${nextRev}`, 160),
            createdBy: perm.actorEmail,
          },
        },
      },
    });

    await logSeoAction({
      entityType: 'SeoPage',
      entityId: updated.id,
      action: `UPDATE:${nextStatus}`,
      actorEmail: perm.actorEmail || 'admin',
      diffSummary: `Página /p/${updated.slug} atualizada (rev ${nextRev})`,
    });

    return NextResponse.json({ page: updated });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao atualizar página SEO' }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const perm = await checkSeoPermission('seo.delete');
  if (!perm.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const archived = await prisma.seoPage.update({
    where: { id: params.id },
    data: { status: 'ARCHIVED', indexable: false, updatedBy: perm.actorEmail },
  });
  await logSeoAction({
    entityType: 'SeoPage',
    entityId: archived.id,
    action: 'ARCHIVE',
    actorEmail: perm.actorEmail || 'admin',
    diffSummary: `Arquivada página /p/${archived.slug}`,
  });
  return NextResponse.json({ ok: true, page: archived });
}
