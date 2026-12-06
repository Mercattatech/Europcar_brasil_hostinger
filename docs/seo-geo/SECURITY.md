# Segurança, Anti-Skimmer e LGPD

1. **Preservação Anti-Skimmer no Checkout:** `/checkout`, `/pagar`, `/pix-retry` e `/painel` continuam bloqueando GTM, GA4, JSON-LD e qualquer script de terceiros (`shouldInjectSsrGtm` + `GoogleTags.tsx`).
2. **Proteção contra Indexação Indevida:** todas as rotas privadas/transacionais listadas em `NON_INDEXABLE_PREFIXES` recebem `X-Robots-Tag: noindex, nofollow, noarchive` via `middleware.ts` e ficam bloqueadas no `robots.ts` / excluídas do `sitemap.ts`.
3. **XSS & JSON-LD:** `sanitizeHtmlContent` remove `<script>`, `<iframe>`, `on*=` e `javascript:` em páginas CMS; `serializeJsonLd` escapa `<` para `\u003c`.
4. **Anti-Open-Redirect, Anti-Loop & Anti-Cadeia:** `validateRedirectRule` bloqueia destinos externos fora de `europcar.com.br`, rotas críticas (`/checkout`, `/painel`, `/api`, `/login`) e saltos encadeados.
5. **Anti-SSRF:** `validateSafeAuditUrl` rejeita IPs privados/loopback (`127.0.0.1`, `169.254.169.254`, `10.*`, `192.168.*`, `172.16-31.*`).
6. **RBAC Granular:** `seo.view`, `seo.edit`, `seo.publish`, `seo.delete`, `seo.redirect.manage`, `seo.settings.manage`, `seo.integration.manage`, `seo.audit.view`, `seo.translation.manage`.
7. **Consentimento LGPD:** Consent Mode v2 padrão restritivo e outbox CAPI/GA4 intactos.
