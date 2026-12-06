import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { DEFAULT_CRAWLER_POLICY } from '@/lib/seo/config';
import { checkSeoPermission } from '@/lib/seo/rbac';
import { getEffectiveSeoSettings, logSeoAction } from '@/lib/seo/repository';
import { sanitizePlainText } from '@/lib/seo/sanitize';

export const dynamic = 'force-dynamic';

export async function GET() {
  const perm = await checkSeoPermission('seo.view');
  if (!perm.allowed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const settings = await getEffectiveSeoSettings();
  return NextResponse.json({ settings });
}

export async function POST(req: NextRequest) {
  const perm = await checkSeoPermission('seo.settings.manage');
  if (!perm.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const body = await req.json();
    const existing = await prisma.seoSettings.findFirst();

    const payload = {
      canonicalUrl: sanitizePlainText(body.canonicalUrl || 'https://europcar.com.br', 120).replace(/\/+$/, ''),
      canonicalRedirectEnabled: Boolean(body.canonicalRedirectEnabled),
      defaultTitleTemplate: sanitizePlainText(body.defaultTitleTemplate || '%s | Europcar Brasil', 120),
      defaultDescription: body.defaultDescription ? sanitizePlainText(body.defaultDescription, 320) : null,
      crawlerPolicyJson: Array.isArray(body.crawlerPolicy) ? body.crawlerPolicy : DEFAULT_CRAWLER_POLICY,
      llmsTxtEnabled: body.llmsTxtEnabled !== false,
      updatedBy: perm.actorEmail,
    };

    const saved = existing
      ? await prisma.seoSettings.update({ where: { id: existing.id }, data: payload as any })
      : await prisma.seoSettings.create({ data: payload as any });

    await logSeoAction({
      entityType: 'SeoSettings',
      entityId: saved.id,
      action: 'UPDATE_SETTINGS',
      actorEmail: perm.actorEmail || 'admin',
      diffSummary: `Canonical=${saved.canonicalUrl}, llms.txt=${saved.llmsTxtEnabled}`,
    });

    return NextResponse.json({ settings: await getEffectiveSeoSettings() });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao salvar configurações SEO' }, { status: 500 });
  }
}
