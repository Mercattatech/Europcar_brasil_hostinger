/**
 * Sanitização de HTML de e-mail (conteúdo NÃO confiável) e extração de texto pesquisável.
 * Port 1:1 de `cio/sanitize.py` do projeto `cio-portal`.
 */
import crypto from 'crypto';

const ALLOWED_TAGS = new Set([
  'a', 'abbr', 'b', 'blockquote', 'br', 'caption', 'code', 'col', 'colgroup', 'dd', 'div', 'dl', 'dt',
  'em', 'font', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'li', 'ol', 'p', 'pre', 's',
  'small', 'span', 'strong', 'sub', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'u', 'ul',
]);

const GENERIC_ATTRS = new Set([
  'style', 'align', 'valign', 'width', 'height', 'colspan', 'rowspan', 'border',
  'cellpadding', 'cellspacing', 'bgcolor', 'color', 'title', 'dir', 'lang',
]);

const ALLOWED_CSS = new Set([
  'color', 'background-color', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-align',
  'text-decoration', 'vertical-align', 'padding', 'padding-top', 'padding-bottom', 'padding-left',
  'padding-right', 'margin', 'margin-top', 'margin-bottom', 'margin-left', 'margin-right', 'border',
  'border-top', 'border-bottom', 'border-left', 'border-right', 'border-collapse', 'border-radius',
  'width', 'max-width', 'min-width', 'height', 'line-height', 'white-space', 'display',
]);

const DATA_IMG_RE = /^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i;
export const MAX_INLINE_IMAGE = 3 * 1024 * 1024;

function sanitizeStyleValue(rawStyle: string): string {
  const safeDecls: string[] = [];
  const parts = String(rawStyle || '').split(';');
  for (const part of parts) {
    const colonIdx = part.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = part.slice(0, colonIdx).trim().toLowerCase();
    let val = part.slice(colonIdx + 1).trim();
    if (!ALLOWED_CSS.has(prop)) continue;
    // Defesa contra url(), expression(), javascript:
    if (/url\s*\(|expression\s*\(|javascript:|@import/i.test(val)) {
      val = val.replace(/url\s*\(/gi, 'blocked(');
    }
    if (val) safeDecls.push(`${prop}:${val}`);
  }
  return safeDecls.join(';');
}

function escapeAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Remove scripts, event handlers (on*), iframes, objetos, formulários, imagens externas e URLs perigosas.
 * Preserva apenas tags HTML seguras de formatação e tabelas e imagens inline data:image/...;base64.
 */
export function sanitizeHtml(raw: string): string {
  if (!raw) return '';
  let html = String(raw).replace(/\x00/g, '');

  // Remove comentários e blocos perigosos inteiros
  html = html.replace(/<!--[\s\S]*?-->/g, '');
  html = html.replace(/<(script|style|iframe|object|embed|form|input|button|textarea|select|meta|link|base|head|svg|math|applet)[^>]*>[\s\S]*?<\/\1>/gi, '');
  html = html.replace(/<(script|style|iframe|object|embed|form|input|button|textarea|select|meta|link|base|head|svg|math|applet)[^>]*\/?>/gi, '');

  // Processa todas as tags restantes aplicando allowlist estrita de tags e atributos
  html = html.replace(/<\/?([a-zA-Z0-9:-]+)([^>]*)>/g, (full, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return '';
    if (full.startsWith('</')) return `</${tag}>`;

    const cleanAttrs: string[] = [];
    const attrRegex = /([a-zA-Z0-9:-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let match: RegExpExecArray | null;
    while ((match = attrRegex.exec(rawAttrs)) !== null) {
      const attrName = match[1].toLowerCase();
      const attrVal = (match[2] ?? match[3] ?? match[4] ?? '').trim();
      if (attrName.startsWith('on')) continue; // bloqueia onclick, onload, onerror...

      if (attrName === 'style') {
        const cleanedStyle = sanitizeStyleValue(attrVal);
        if (cleanedStyle) cleanAttrs.push(`style="${escapeAttr(cleanedStyle)}"`);
        continue;
      }

      if (tag === 'a' && attrName === 'href') {
        const lower = attrVal.toLowerCase();
        if (lower.startsWith('https://') || lower.startsWith('mailto:')) {
          cleanAttrs.push(`href="${escapeAttr(attrVal)}"`);
          cleanAttrs.push('target="_blank"');
          cleanAttrs.push('rel="noopener noreferrer nofollow"');
        }
        continue;
      }

      if (tag === 'img') {
        if (attrName === 'src') {
          if (DATA_IMG_RE.test(attrVal) && attrVal.length <= MAX_INLINE_IMAGE) {
            cleanAttrs.push(`src="${escapeAttr(attrVal)}"`);
          } else {
            // Imagem externa bloqueada (proteção contra rastreio/SSRF)
            return '';
          }
          continue;
        }
        if (attrName === 'alt') {
          cleanAttrs.push(`alt="${escapeAttr(attrVal)}"`);
          continue;
        }
      }

      if (GENERIC_ATTRS.has(attrName) && attrVal) {
        cleanAttrs.push(`${attrName}="${escapeAttr(attrVal)}"`);
      }
    }

    const attrStr = cleanAttrs.length > 0 ? ' ' + cleanAttrs.join(' ') : '';
    return `<${tag}${attrStr}>`;
  });

  return html.replace(/url\s*\(/gi, 'blocked(');
}

/**
 * Extrai texto puro pesquisável de um HTML de e-mail ou relatório.
 */
export function htmlToText(raw: string): string {
  if (!raw) return '';
  let s = String(raw).replace(/\x00/g, '');
  s = s.replace(/<(script|style|head|title)[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  s = s.replace(/<(?:td|th)[^>]*>/gi, ' | ');
  s = s.replace(/<\/?(?:p|div|br|tr|li|h[1-6]|table|hr|blockquote)[^>]*>/gi, '\n');
  s = s.replace(/<[^>]+>/g, ' ');
  s = s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(parseInt(code, 10)));
  s = s.replace(/[ \t\u00A0]+/g, ' ');
  s = s.replace(/(\s*\|\s*)+/g, ' | ');
  s = s.replace(/\n\s*\n+/g, '\n');
  return s.trim();
}

/**
 * Hash SHA-256 do conteúdo normalizado (espaços colapsados) para idempotência e versionamento.
 */
export function contentHash(raw: string): string {
  const norm = String(raw || '').replace(/\s+/g, ' ').trim();
  return crypto.createHash('sha256').update(norm, 'utf8').digest('hex');
}

/**
 * Nome de arquivo seguro, sem path traversal nem caracteres especiais.
 */
export function safeFilename(name: string, maxLen = 120): string {
  const base = String(name || 'arquivo')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[/\\]/g, '_')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[.\-_]+|[.\-_]+$/g, '');
  return (base || 'arquivo').slice(0, maxLen);
}
