import crypto from 'crypto';
import { isTrustedTermsUrl } from '@/lib/termsUrlPolicy';

export const TERMS_TYPES = ['RESERVA', 'PAIS', 'BRASIL_ONLINE'] as const;
export type TermsType = (typeof TERMS_TYPES)[number];

export const MAX_TERMS_BYTES = 10 * 1024 * 1024;

export type DetectedKind = 'pdf' | 'docx' | 'doc';

export const KIND_MIME: Record<DetectedKind, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
};

export interface TermsFileInspection {
  ok: boolean;
  reason?: string;
  kind?: DetectedKind;
  mimeType?: string;
  sizeBytes: number;
  sha256: string;
  externalLinks: string[];
  untrustedLinks: string[];
}

/** Detecta o tipo REAL do arquivo pelos bytes iniciais (ignora extensão e MIME enviados pelo navegador). */
export function detectKind(buf: Buffer): DetectedKind | null {
  if (buf.length >= 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (
    buf.length >= 8 &&
    buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0 &&
    buf[4] === 0xa1 && buf[5] === 0xb1 && buf[6] === 0x1a && buf[7] === 0xe1
  ) return 'doc';
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
    // DOCX é um ZIP contendo "word/document.xml"
    const head = buf.subarray(0, Math.min(buf.length, 2 * 1024 * 1024)).toString('latin1');
    if (head.includes('word/') && head.includes('[Content_Types].xml')) return 'docx';
  }
  return null;
}

function extractLinks(buf: Buffer, kind: DetectedKind): string[] {
  const text = buf.toString('latin1');
  const found = new Set<string>();
  if (kind === 'pdf') {
    const re = /\/URI\s*\(([^)]{4,500})\)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) found.add(m[1].replace(/\\([()\\])/g, '$1').trim());
  }
  const reHttp = /https?:\/\/[A-Za-z0-9.\-]+(?::\d+)?(?:\/[^\s"'<>()\\\x00-\x1f]*)?/g;
  let h: RegExpExecArray | null;
  while ((h = reHttp.exec(text))) {
    if (found.size > 60) break;
    found.add(h[0]);
  }
  return Array.from(found).filter((u) => !/schemas\.openxmlformats\.org|purl\.org|www\.w3\.org|ns\.adobe\.com|schemas\.microsoft\.com/i.test(u));
}

/**
 * Inspeciona o arquivo antes de aceitar no sistema:
 *  - tipo real por assinatura binária (PDF / DOC / DOCX)
 *  - bloqueia PDF com JavaScript, ações automáticas, arquivos embutidos ou formulários com envio
 *  - bloqueia DOC/DOCX com macros (vbaProject)
 *  - lista todos os links encontrados e marca os que não são de domínios oficiais Europcar
 */
export function inspectTermsFile(buf: Buffer): TermsFileInspection {
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const base = { sizeBytes: buf.length, sha256, externalLinks: [] as string[], untrustedLinks: [] as string[] };

  if (buf.length === 0) return { ...base, ok: false, reason: 'Arquivo vazio.' };
  if (buf.length > MAX_TERMS_BYTES) return { ...base, ok: false, reason: 'Arquivo maior que 10MB.' };

  const kind = detectKind(buf);
  if (!kind) {
    return { ...base, ok: false, reason: 'O conteúdo do arquivo não é um PDF, DOC ou DOCX verdadeiro (arquivo renomeado ou adulterado).' };
  }

  const text = buf.toString('latin1');

  if (kind === 'pdf') {
    const dangerous: [RegExp, string][] = [
      [/\/JavaScript\b/, 'JavaScript embutido'],
      [/\/JS\s*[(<]/, 'código JS embutido'],
      [/\/Launch\b/, 'ação de executar programa (/Launch)'],
      [/\/EmbeddedFile\b/, 'arquivo escondido embutido'],
      [/\/SubmitForm\b/, 'formulário que envia dados para fora'],
      [/\/ImportData\b/, 'importação de dados externos'],
      [/\/RichMedia\b/, 'mídia interativa embutida'],
      [/\/XFA\b/, 'formulário XFA dinâmico'],
    ];
    for (const [re, label] of dangerous) {
      if (re.test(text)) {
        return { ...base, kind, ok: false, reason: `PDF bloqueado: contém ${label}. Gere o PDF novamente a partir do documento original (ex.: "Salvar como PDF").` };
      }
    }
  }

  if ((kind === 'docx' || kind === 'doc') && /vbaProject|_VBA_PROJECT|Macros\//i.test(text)) {
    return { ...base, kind, ok: false, reason: 'Documento Word bloqueado: contém macros. Envie a versão em PDF.' };
  }

  const externalLinks = extractLinks(buf, kind);
  const untrustedLinks = externalLinks.filter((u) => !isTrustedTermsUrl(u));

  return { ...base, ok: true, kind, mimeType: KIND_MIME[kind], externalLinks, untrustedLinks };
}

/** Limpa o nome do arquivo (sem caminhos, sem caracteres de controle, extensão coerente com o tipo real). */
export function sanitizeTermsFileName(raw: string, kind: DetectedKind): string {
  const baseName = String(raw || 'documento')
    .split(/[\\/]/).pop()!
    .replace(/[\x00-\x1f<>:"|?*]/g, '')
    .replace(/\.(pdf|docx?|html?|svg|js|exe|php)$/i, '')
    .trim()
    .slice(0, 120) || 'documento';
  return `${baseName}.${kind}`;
}

export interface StoredTermsValue {
  fileName: string;
  mimeType: string;
  fileData: string; // base64 ou 'EXTERNAL_LINK'
  updatedAt: string;
  sha256?: string;
  sizeBytes?: number;
  uploadedBy?: string;
  externalLinks?: string[];
  untrustedLinks?: string[];
}

export interface TermsIntegrity {
  status: 'OK' | 'WARNING' | 'BLOCKED';
  reason?: string;
  untrustedLinks?: string[];
}

/** Reavalia um documento já gravado no banco (inclusive os enviados antes desta proteção). */
export function evaluateStoredTerms(value: StoredTermsValue): TermsIntegrity {
  if (value.fileData === 'EXTERNAL_LINK' || value.mimeType === 'text/uri-list') {
    return isTrustedTermsUrl(value.fileName)
      ? { status: 'OK' }
      : { status: 'BLOCKED', reason: `Link fora dos domínios oficiais Europcar: ${value.fileName}` };
  }
  let buf: Buffer;
  try {
    buf = Buffer.from(value.fileData || '', 'base64');
  } catch {
    return { status: 'BLOCKED', reason: 'Arquivo corrompido no banco.' };
  }
  const insp = inspectTermsFile(buf);
  if (!insp.ok) return { status: 'BLOCKED', reason: insp.reason };
  if (insp.untrustedLinks.length > 0) {
    return { status: 'WARNING', reason: 'O documento contém links para sites que não são da Europcar.', untrustedLinks: insp.untrustedLinks.slice(0, 15) };
  }
  return { status: 'OK' };
}
