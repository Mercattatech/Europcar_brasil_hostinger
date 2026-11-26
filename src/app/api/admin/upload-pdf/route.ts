import { NextResponse } from 'next/server';
import crypto from 'crypto';
import prisma from '@/lib/prisma';
import { writeFile, mkdir } from 'fs/promises';
import path from 'path';
import { checkAdmin } from '@/lib/checkAdmin';
import { requireStepUp2FA } from '@/lib/security/twoFactor';
import { inspectTermsFile } from '@/lib/termsSecurity';

export const dynamic = 'force-dynamic';

// Upload da Política de Privacidade (PDF) — exige 2FA por e-mail e valida o conteúdo real do arquivo
export async function POST(request: Request) {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'Nenhum arquivo enviado' }, { status: 400 });
    }
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: 'Arquivo muito grande (máximo 10MB)' }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const insp = inspectTermsFile(buf);
    if (!insp.ok || insp.kind !== 'pdf') {
      return NextResponse.json({ error: insp.reason || 'Apenas PDFs verdadeiros são aceitos.' }, { status: 422 });
    }

    const stepUpErr = await requireStepUp2FA(request, 'TERMS_WRITE', `Upload do PDF da Política de Privacidade (sha256 ${insp.sha256.slice(0, 16)})`);
    if (stepUpErr) return stepUpErr;

    const uploadsDir = path.join(process.cwd(), 'public', 'uploads');
    await mkdir(uploadsDir, { recursive: true });

    const filename = `politica-privacidade-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.pdf`;
    await writeFile(path.join(uploadsDir, filename), buf);

    const url = `/uploads/${filename}`;
    await prisma.contentBlock.upsert({
      where: { key: 'PRIVACY_POLICY_URL' },
      update: { value_ptBR: url },
      create: { key: 'PRIVACY_POLICY_URL', value_ptBR: url },
    });

    return NextResponse.json({
      success: true,
      url,
      sha256: insp.sha256,
      untrustedLinks: insp.untrustedLinks.slice(0, 20),
    });
  } catch (error: any) {
    console.error('[upload-pdf] Error:', error.message);
    return NextResponse.json({ error: 'Erro ao salvar arquivo' }, { status: 500 });
  }
}
