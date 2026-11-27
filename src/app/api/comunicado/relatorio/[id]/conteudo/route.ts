import { NextResponse } from 'next/server';
import { getCurrentCioUser } from '@/lib/cio/cioAuth';
import { getCioReport } from '@/lib/cio/cioDb';

export const dynamic = 'force-dynamic';

const CONTENT_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'self'; sandbox allow-popups allow-popups-to-escape-sandbox";

export async function GET(
  _req: Request,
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

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<style>
  body { font-family: Arial, sans-serif; margin: 16px; color: #1a1a1a; line-height: 1.55; overflow-wrap: anywhere; }
  table { max-width: 100%; border-collapse: collapse; }
  td, th { padding: 6px 8px; }
  a { color: #0B6B3A; }
</style>
</head>
<body>${r.body_html_sanitized || ''}</body>
</html>`;

  return new NextResponse(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': CONTENT_CSP,
      'X-Frame-Options': 'SAMEORIGIN',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    },
  });
}
