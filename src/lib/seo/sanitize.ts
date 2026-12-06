import { SITE_CANONICAL_URL } from './config';

const ALLOWED_REDIRECT_CODES = new Set([301, 302, 307, 308, 410]);
const CRITICAL_RESERVED_PREFIXES = [
  '/api',
  '/checkout',
  '/pagar',
  '/pix-retry',
  '/painel',
  '/obrigado',
  '/login',
];

const ALLOWED_REDIRECT_HOSTS = new Set([
  'europcar.com.br',
  'www.europcar.com.br',
  new URL(SITE_CANONICAL_URL).hostname.toLowerCase(),
]);

export function sanitizeSlug(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
}

export function sanitizePlainText(raw: unknown, maxLen: number = 500): string {
  return String(raw || '')
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Remove tags perigosas (<script>, <iframe>, <object>, event handlers on*, javascript: URIs)
 * para prevenir XSS em páginas editadas no painel SEO.
 */
export function sanitizeHtmlContent(raw: unknown): string {
  const html = String(raw || '');
  return html
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?>[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '')
    .replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, '')
    .replace(/javascript\s*:/gi, 'blocked:')
    .replace(/data\s*:\s*text\/html/gi, 'blocked:')
    .trim();
}

export function normalizeInternalPath(rawPath: string): string {
  const trimmed = String(rawPath || '').trim().split('?')[0].split('#')[0];
  if (!trimmed) return '/';
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading === '/' ? '/' : withLeading.replace(/\/+$/, '');
}

export function validateRedirectRule(params: {
  sourcePath: string;
  targetUrl: string;
  statusCode: number;
  existingRedirects?: Array<{ sourcePath: string; targetUrl: string; active: boolean }>;
}): { valid: boolean; normalizedSource?: string; error?: string } {
  const source = normalizeInternalPath(params.sourcePath);
  const target = String(params.targetUrl || '').trim();
  const code = Number(params.statusCode);

  if (!ALLOWED_REDIRECT_CODES.has(code)) {
    return { valid: false, error: 'Status HTTP inválido (permitido: 301, 302, 307, 308 ou 410).' };
  }

  for (const reserved of CRITICAL_RESERVED_PREFIXES) {
    if (source === reserved || source.startsWith(`${reserved}/`)) {
      return { valid: false, error: `Rota crítica protegida não pode ser redirecionada: ${reserved}` };
    }
  }

  if (code !== 410) {
    if (!target) {
      return { valid: false, error: 'URL de destino obrigatória para redirecionamento.' };
    }

    if (target.startsWith('//') || /^javascript:/i.test(target) || /^data:/i.test(target)) {
      return { valid: false, error: 'Destino bloqueado por proteção contra open redirect / XSS.' };
    }

    if (/^https?:\/\//i.test(target)) {
      try {
        const parsed = new URL(target);
        if (!ALLOWED_REDIRECT_HOSTS.has(parsed.hostname.toLowerCase())) {
          return {
            valid: false,
            error: `Domínio externo não autorizado para redirecionamento: ${parsed.hostname}`,
          };
        }
        const normTargetPath = normalizeInternalPath(parsed.pathname);
        if (normTargetPath === source) {
          return { valid: false, error: 'Loop detectado: origem e destino apontam para o mesmo caminho.' };
        }
      } catch {
        return { valid: false, error: 'URL absoluta de destino inválida.' };
      }
    } else if (target.startsWith('/')) {
      const normTarget = normalizeInternalPath(target);
      if (normTarget === source) {
        return { valid: false, error: 'Loop detectado: origem e destino são idênticos.' };
      }
      // Verifica cadeia/ciclo de 1 salto nos redirects existentes
      const existing = params.existingRedirects || [];
      const reverseHop = existing.find(
        (r) => r.active && normalizeInternalPath(r.sourcePath) === normTarget
      );
      if (reverseHop) {
        return {
          valid: false,
          error: `Cadeia de redirecionamento detectada: ${normTarget} já redireciona para ${reverseHop.targetUrl}.`,
        };
      }
    } else {
      return { valid: false, error: 'O destino deve iniciar com / ou https://europcar.com.br.' };
    }
  }

  return { valid: true, normalizedSource: source };
}

/**
 * Guardião anti-SSRF para auditorias SEO: aceita apenas URLs oficiais da Europcar Brasil.
 */
export function validateSafeAuditUrl(rawUrl: string): { valid: boolean; normalizedUrl?: string; error?: string } {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, error: 'Protocolo não permitido.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '::1' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return { valid: false, error: 'Endereço interno ou privado bloqueado (anti-SSRF).' };
    }
    if (!ALLOWED_REDIRECT_HOSTS.has(host)) {
      return { valid: false, error: `Host fora do escopo oficial Europcar: ${host}` };
    }
    return { valid: true, normalizedUrl: parsed.toString() };
  } catch {
    return { valid: false, error: 'URL inválida.' };
  }
}
