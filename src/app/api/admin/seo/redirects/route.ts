import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkSeoPermission } from '@/lib/seo/rbac';
import { logSeoAction } from '@/lib/seo/repository';
import { sanitizePlainText, validateRedirectRule } from '@/lib/seo/sanitize';

export const dynamic = 'force-dynamic';

export async function GET() {
  const perm = await checkSeoPermission('seo.view');
  if (!perm.allowed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const redirects = await prisma.seoRedirect.findMany({ orderBy: { createdAt: 'desc' } }).catch(() => []);
  return NextResponse.json({ redirects });
}

export async function POST(req: NextRequest) {
  const perm = await checkSeoPermission('seo.redirect.manage');
  if (!perm.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const body = await req.json();
    const existing = await prisma.seoRedirect.findMany().catch(() => []);
    const check = validateRedirectRule({
      sourcePath: body.sourcePath,
      targetUrl: body.targetUrl,
      statusCode: Number(body.statusCode || 301),
      existingRedirects: existing,
    });

    if (!check.valid || !check.normalizedSource) {
      return NextResponse.json({ error: check.error || 'Regra de redirecionamento inválida.' }, { status: 400 });
    }

    const saved = await prisma.seoRedirect.upsert({
      where: { sourcePath: check.normalizedSource },
      create: {
        sourcePath: check.normalizedSource,
        targetUrl: sanitizePlainText(body.targetUrl || '', 300),
        statusCode: Number(body.statusCode || 301),
        active: body.active !== false,
        reason: body.reason ? sanitizePlainText(body.reason, 200) : null,
        createdBy: perm.actorEmail,
        updatedBy: perm.actorEmail,
      },
      update: {
        targetUrl: sanitizePlainText(body.targetUrl || '', 300),
        statusCode: Number(body.statusCode || 301),
        active: body.active !== false,
        reason: body.reason ? sanitizePlainText(body.reason, 200) : null,
        updatedBy: perm.actorEmail,
      },
    });

    await logSeoAction({
      entityType: 'SeoRedirect',
      entityId: saved.id,
      action: 'UPSERT_REDIRECT',
      actorEmail: perm.actorEmail || 'admin',
      diffSummary: `${saved.sourcePath} -> ${saved.targetUrl} (${saved.statusCode})`,
    });

    return NextResponse.json({ redirect: saved });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao salvar redirect' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const perm = await checkSeoPermission('seo.redirect.manage');
  if (!perm.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id obrigatório' }, { status: 400 });

  await prisma.seoRedirect.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
