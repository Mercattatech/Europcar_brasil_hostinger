import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';
import { checkAdmin } from '@/lib/checkAdmin';
import prisma from '@/lib/prisma';
import { requireStepUp2FA } from '@/lib/security/twoFactor';
import { isTrustedTermsUrl } from '@/lib/termsUrlPolicy';
import {
  evaluateStoredTerms,
  inspectTermsFile,
  sanitizeTermsFileName,
  TERMS_TYPES,
  type StoredTermsValue,
  type TermsType,
} from '@/lib/termsSecurity';

export const dynamic = 'force-dynamic';

// Armazenamento no ContentBlock:
//  terms_doc_<TYPE>       → versão ativa
//  terms_doc_<TYPE>_prev  → versão anterior completa (permite restaurar em 1 clique)
//  terms_history_<TYPE>   → histórico (metadados) das últimas 20 alterações
const typeKey = (type: string) => `terms_doc_${type}`;
const prevKey = (type: string) => `terms_doc_${type}_prev`;
const historyKey = (type: string) => `terms_history_${type}`;

interface HistoryEntry {
  at: string;
  action: 'UPLOAD' | 'LINK' | 'RESTORE';
  by: string;
  fileName: string;
  kind: 'file' | 'link';
  sha256?: string;
  sizeBytes?: number;
  untrustedLinks?: string[];
}

function parseValue(raw: string | null | undefined): StoredTermsValue | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function appendHistory(type: TermsType, entry: HistoryEntry) {
  const block = await prisma.contentBlock.findUnique({ where: { key: historyKey(type) } });
  let list: HistoryEntry[] = [];
  try {
    list = block?.value_ptBR ? JSON.parse(block.value_ptBR) : [];
  } catch {}
  const next = [entry, ...(Array.isArray(list) ? list : [])].slice(0, 20);
  await prisma.contentBlock.upsert({
    where: { key: historyKey(type) },
    update: { value_ptBR: JSON.stringify(next) },
    create: { key: historyKey(type), value_ptBR: JSON.stringify(next) },
  });
}

// GET: público (rodapé/checkout) retorna somente metadados seguros.
//      Admin autenticado recebe também integridade, hash, autor, histórico e versão anterior.
export async function GET() {
  try {
    const isAdmin = await checkAdmin().catch(() => false);
    const keys = TERMS_TYPES.flatMap((t) =>
      isAdmin ? [typeKey(t), prevKey(t), historyKey(t)] : [typeKey(t)]
    );
    const blocks = await prisma.contentBlock.findMany({ where: { key: { in: keys } } });
    const byKey = new Map(blocks.map((b) => [b.key, b]));

    const docs = TERMS_TYPES.map((type) => {
      const block = byKey.get(typeKey(type));
      const value = parseValue(block?.value_ptBR);
      if (!block || !value) return null;

      const integrity = evaluateStoredTerms(value);
      const isLink = value.fileData === 'EXTERNAL_LINK' || value.mimeType === 'text/uri-list';

      // Público: nunca expõe documento bloqueado nem link não oficial
      if (!isAdmin) {
        if (integrity.status === 'BLOCKED') return null;
        return {
          id: block.id,
          type,
          fileName: value.fileName,
          mimeType: isLink ? 'text/uri-list' : value.mimeType,
          updatedAt: value.updatedAt || block.updatedAt,
        };
      }

      const prev = parseValue(byKey.get(prevKey(type))?.value_ptBR);
      let history: HistoryEntry[] = [];
      try {
        history = JSON.parse(byKey.get(historyKey(type))?.value_ptBR || '[]');
      } catch {}

      return {
        id: block.id,
        type,
        fileName: value.fileName,
        mimeType: isLink ? 'text/uri-list' : value.mimeType,
        updatedAt: value.updatedAt || block.updatedAt,
        dbUpdatedAt: block.updatedAt,
        sha256: value.sha256 || null,
        sizeBytes: value.sizeBytes || null,
        uploadedBy: value.uploadedBy || 'desconhecido (enviado antes da proteção)',
        integrity,
        previous: prev
          ? {
              fileName: prev.fileName,
              updatedAt: prev.updatedAt,
              uploadedBy: prev.uploadedBy || 'desconhecido',
              isLink: prev.fileData === 'EXTERNAL_LINK' || prev.mimeType === 'text/uri-list',
              integrity: evaluateStoredTerms(prev),
            }
          : null,
        history: Array.isArray(history) ? history : [],
      };
    }).filter(Boolean);

    return NextResponse.json(docs, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e: any) {
    console.error('[GET /api/admin/terms]', e?.message);
    return NextResponse.json({ error: 'Erro ao carregar termos.' }, { status: 500 });
  }
}

// POST: enviar arquivo, salvar link (PAIS) ou restaurar versão anterior — exige 2FA por e-mail
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const type = String(body.type || '') as TermsType;

    if (!TERMS_TYPES.includes(type)) {
      return NextResponse.json({ error: `Tipo inválido. Use: ${TERMS_TYPES.join(', ')}` }, { status: 400 });
    }

    const action: 'upload' | 'link' | 'restore' =
      body.action === 'restore' ? 'restore' : body.externalUrl ? 'link' : 'upload';

    // Validações baratas ANTES de pedir o código 2FA (evita gastar o código com arquivo inválido)
    let inspected: ReturnType<typeof inspectTermsFile> | null = null;
    let fileBuf: Buffer | null = null;
    if (action === 'link') {
      if (type !== 'PAIS') {
        return NextResponse.json({ error: 'Link externo só é permitido para os Termos do País de Destino.' }, { status: 400 });
      }
      if (!isTrustedTermsUrl(String(body.externalUrl || ''))) {
        return NextResponse.json(
          { error: 'Link recusado: apenas endereços HTTPS de domínios oficiais Europcar são permitidos (ex.: https://www.europcar.com/...).' },
          { status: 400 }
        );
      }
    } else if (action === 'upload') {
      const fileData = String(body.fileData || '');
      if (!fileData || !/^[A-Za-z0-9+/=\s]+$/.test(fileData)) {
        return NextResponse.json({ error: 'Arquivo não enviado ou inválido.' }, { status: 400 });
      }
      fileBuf = Buffer.from(fileData, 'base64');
      inspected = inspectTermsFile(fileBuf);
      if (!inspected.ok || !inspected.kind || !inspected.mimeType) {
        return NextResponse.json({ error: inspected.reason || 'Arquivo recusado.' }, { status: 422 });
      }
      if (inspected.untrustedLinks.length > 0 && body.acceptUntrustedLinks !== true) {
        return NextResponse.json(
          {
            error: 'O documento contém links para sites que não são da Europcar. Confira antes de publicar.',
            code: 'UNTRUSTED_LINKS',
            untrustedLinks: inspected.untrustedLinks.slice(0, 20),
          },
          { status: 409 }
        );
      }
    }

    const stepUpErr = await requireStepUp2FA(
      req,
      'TERMS_WRITE',
      action === 'restore'
        ? `Restauração da versão anterior dos Termos (${type})`
        : action === 'link'
        ? `Alteração do link dos Termos (${type}) para ${String(body.externalUrl).slice(0, 200)}`
        : `Substituição do arquivo dos Termos (${type}): ${String(body.fileName || '').slice(0, 120)} (sha256 ${inspected?.sha256.slice(0, 16)})`
    );
    if (stepUpErr) return stepUpErr;

    const session = await getServerSession(authOptions);
    const actor = (session?.user?.email || 'admin').toLowerCase();
    const now = new Date().toISOString();

    const currentBlock = await prisma.contentBlock.findUnique({ where: { key: typeKey(type) } });
    const current = parseValue(currentBlock?.value_ptBR);

    let nextValue: StoredTermsValue;
    let historyEntry: HistoryEntry;

    if (action === 'restore') {
      const prevBlock = await prisma.contentBlock.findUnique({ where: { key: prevKey(type) } });
      const prev = parseValue(prevBlock?.value_ptBR);
      if (!prev) {
        return NextResponse.json({ error: 'Não há versão anterior salva para restaurar.' }, { status: 404 });
      }
      const integrity = evaluateStoredTerms(prev);
      if (integrity.status === 'BLOCKED') {
        return NextResponse.json({ error: `A versão anterior também está bloqueada: ${integrity.reason}` }, { status: 422 });
      }
      nextValue = { ...prev, updatedAt: now, uploadedBy: `${actor} (restaurado)` };
      historyEntry = {
        at: now,
        action: 'RESTORE',
        by: actor,
        fileName: prev.fileName,
        kind: prev.fileData === 'EXTERNAL_LINK' ? 'link' : 'file',
        sha256: prev.sha256,
      };
    } else if (action === 'link') {
      const url = String(body.externalUrl || '').trim();
      nextValue = { fileName: url, mimeType: 'text/uri-list', fileData: 'EXTERNAL_LINK', updatedAt: now, uploadedBy: actor };
      historyEntry = { at: now, action: 'LINK', by: actor, fileName: url, kind: 'link' };
    } else {
      const insp = inspected!;
      const fileName = sanitizeTermsFileName(String(body.fileName || 'documento'), insp.kind!);
      nextValue = {
        fileName,
        mimeType: insp.mimeType!,
        fileData: fileBuf!.toString('base64'),
        updatedAt: now,
        sha256: insp.sha256,
        sizeBytes: insp.sizeBytes,
        uploadedBy: actor,
        externalLinks: insp.externalLinks.slice(0, 40),
        untrustedLinks: insp.untrustedLinks.slice(0, 20),
      };
      historyEntry = {
        at: now,
        action: 'UPLOAD',
        by: actor,
        fileName,
        kind: 'file',
        sha256: insp.sha256,
        sizeBytes: insp.sizeBytes,
        untrustedLinks: insp.untrustedLinks.slice(0, 10),
      };
    }

    // Guarda a versão atual como "anterior" (para restauração) antes de substituir
    if (current && action !== 'restore') {
      await prisma.contentBlock.upsert({
        where: { key: prevKey(type) },
        update: { value_ptBR: JSON.stringify(current) },
        create: { key: prevKey(type), value_ptBR: JSON.stringify(current) },
      });
    }

    const block = await prisma.contentBlock.upsert({
      where: { key: typeKey(type) },
      update: { value_ptBR: JSON.stringify(nextValue) },
      create: { key: typeKey(type), value_ptBR: JSON.stringify(nextValue) },
    });

    await appendHistory(type, historyEntry).catch(() => {});

    return NextResponse.json({
      id: block.id,
      type,
      fileName: nextValue.fileName,
      mimeType: nextValue.mimeType,
      updatedAt: nextValue.updatedAt,
      sha256: nextValue.sha256 || null,
    });
  } catch (e: any) {
    console.error('[POST /api/admin/terms]', e?.message);
    return NextResponse.json({ error: 'Erro ao salvar termos.' }, { status: 500 });
  }
}
