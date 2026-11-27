import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getCurrentCioUser } from '@/lib/cio/cioAuth';
import { auditCio, getCioReport } from '@/lib/cio/cioDb';

export const dynamic = 'force-dynamic';

const FILE_CSP =
  "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'; frame-ancestors 'self'";

export async function GET(
  req: Request,
  { params }: { params: { id: string } },
) {
  const auth = await getCurrentCioUser();
  if (!auth) {
    return new NextResponse('Não autenticado', { status: 401 });
  }

  const reportId = parseInt(params.id, 10);
  if (!reportId) {
    return new NextResponse('Não encontrado', { status: 404 });
  }

  const r = await getCioReport(auth.user, reportId);
  if (!r) {
    return new NextResponse('Não encontrado', { status: 404 });
  }

  const { searchParams } = new URL(req.url);
  const anexoId = parseInt(searchParams.get('anexoId') || '0', 10);
  const asDownload = searchParams.get('download') === '1';

  // 1. Download de anexo específico
  if (anexoId > 0) {
    if (Number(r.download_allowed) !== 1) {
      return new NextResponse('Não encontrado', { status: 404 });
    }
    const aRows = await prisma.$queryRawUnsafe<Array<any>>(
      `SELECT * FROM cio_attachments WHERE id = $1 AND report_id = $2`,
      anexoId,
      reportId,
    );
    if (!aRows[0] || !aRows[0].file_data_base64) {
      return new NextResponse('Anexo não encontrado', { status: 404 });
    }
    await auditCio('download_anexo', auth.user.id, `${reportId}/${anexoId}`);
    const buf = Buffer.from(aRows[0].file_data_base64, 'base64');
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${aRows[0].filename}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  }

  // 2. Arquivo manual (PDF / imagem) ou download do original
  if (!r.file_data_base64) {
    return new NextResponse('Arquivo não disponível', { status: 404 });
  }

  const buf = Buffer.from(r.file_data_base64, 'base64');
  if (asDownload) {
    if (Number(r.download_allowed) !== 1) {
      return new NextResponse('Download não permitido', { status: 404 });
    }
    await auditCio('download', auth.user.id, String(reportId));
    const ext = r.source === 'manual' ? (r.file_mime === 'application/pdf' ? '.pdf' : r.file_mime === 'image/png' ? '.png' : '.jpg') : '.html';
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="relatorio-${reportId}${ext}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  }

  await auditCio('leitura_arquivo', auth.user.id, String(reportId));
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      'Content-Type': r.file_mime || 'application/octet-stream',
      'Content-Disposition': `inline; filename="${r.file_path || `relatorio-${reportId}`}"`,
      'Content-Security-Policy': FILE_CSP,
      'X-Frame-Options': 'SAMEORIGIN',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    },
  });
}
