import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { isTrustedTermsUrl } from '@/lib/termsUrlPolicy';
import { detectKind, KIND_MIME } from '@/lib/termsSecurity';

export const dynamic = 'force-dynamic';

const typeToKey: Record<string, string> = {
  reserva: 'terms_doc_RESERVA',
  pais: 'terms_doc_PAIS',
  brasil: 'terms_doc_BRASIL_ONLINE',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
  'Cache-Control': 'no-cache, must-revalidate',
  'Referrer-Policy': 'no-referrer',
};

function blocked(message: string, status = 404) {
  return NextResponse.json({ error: message }, { status, headers: SECURITY_HEADERS });
}

// GET /api/terms/[type] — serve o documento somente se for PDF/DOC/DOCX verdadeiro ou link oficial Europcar
export async function GET(_req: Request, { params }: { params: { type: string } }) {
  try {
    const dbKey = typeToKey[params.type?.toLowerCase()];
    if (!dbKey) return blocked('Tipo inválido');

    const block = await prisma.contentBlock.findUnique({ where: { key: dbKey } });
    if (!block) return blocked('Documento não encontrado.');

    let parsed: any;
    try {
      parsed = JSON.parse(block.value_ptBR);
    } catch {
      return blocked('Documento indisponível.', 500);
    }

    if (parsed.mimeType === 'text/uri-list' || parsed.fileData === 'EXTERNAL_LINK') {
      if (!isTrustedTermsUrl(parsed.fileName)) {
        console.warn('[terms] Redirecionamento bloqueado para link não oficial:', parsed.fileName);
        return blocked('Documento temporariamente indisponível.');
      }
      return NextResponse.redirect(parsed.fileName, { status: 302, headers: SECURITY_HEADERS });
    }

    const buffer = Buffer.from(String(parsed.fileData || ''), 'base64');
    const kind = detectKind(buffer);
    if (!kind) {
      // Nunca servir HTML/SVG/JS disfarçado de termo a partir do domínio europcar.com.br
      console.warn('[terms] Arquivo bloqueado (assinatura inválida) em', dbKey);
      return blocked('Documento temporariamente indisponível.');
    }

    const realMime = KIND_MIME[kind];
    const baseName = String(parsed.fileName || `termos.${kind}`).replace(/[\r\n"]/g, '');
    const asciiName = baseName.replace(/[^\x20-\x7E]/g, '_');
    const disposition = kind === 'pdf' ? 'inline' : 'attachment';

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        ...SECURITY_HEADERS,
        'Content-Type': realMime,
        'Content-Disposition': `${disposition}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(baseName)}`,
        'Content-Length': buffer.length.toString(),
      },
    });
  } catch (e: any) {
    console.error('[GET /api/terms]', e?.message);
    return blocked('Erro ao carregar documento.', 500);
  }
}
