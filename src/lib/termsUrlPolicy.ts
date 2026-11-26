/**
 * Política de links permitidos para Termos e Condições / Política de Privacidade.
 * Arquivo "client-safe" (sem dependências de Node) — usado no servidor, no rodapé e no checkout.
 *
 * Somente HTTPS e somente domínios oficiais Europcar. Qualquer outro link (encurtadores,
 * domínios parecidos, javascript:, data:, http:) é recusado e nunca é exibido ao cliente.
 */
export const TRUSTED_TERMS_HOSTS = [
  'europcar.com',
  'europcar.com.br',
  'europcar.pt',
  'europcar.it',
  'europcar.es',
  'europcar.fr',
  'europcar.de',
  'europcar.co.uk',
];

export function isTrustedTermsUrl(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const value = raw.trim();
  if (!value) return false;

  // Links internos do próprio site (arquivos servidos pela API ou /uploads)
  if (/^\/(api\/terms\/(reserva|pais|brasil)|uploads\/[A-Za-z0-9._-]+\.pdf)$/.test(value)) return true;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.username || url.password) return false; // bloqueia https://europcar.com@site-falso.com
  if (url.port && url.port !== '443') return false;

  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  return TRUSTED_TERMS_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
}

/** Retorna o link se for confiável, senão o fallback interno. */
export function safeTermsHref(raw: string | null | undefined, fallback: string): string {
  return isTrustedTermsUrl(raw) ? String(raw).trim() : fallback;
}
