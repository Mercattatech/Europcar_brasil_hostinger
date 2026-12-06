# Changelog — EUROPCAR SEO & GEO ENGINE

- **2026-12-06 (`mercatta/seo-geo-engine`):**
  - Auditoria técnica inicial (produção + código).
  - Migration aditiva com 11 modelos Prisma (`SeoSettings`, `SeoPage`, `SeoPageVersion`, `SeoDestination`, `SeoStation`, `SeoArticle`, `SeoRedirect`, `SeoAudit`, `SeoAuditIssue`, `SeoPerformanceSnapshot`, `SeoPublishLog`).
  - Implementação de `sitemap.ts`, `robots.ts` (removido `public/robots.txt` conflitante), `/llms.txt`, cache de manutenção (10s TTL) + `X-Robots-Tag` no `middleware.ts`, `metadataBase` + JSON-LD em `layout.tsx` preservando `GTM-WBGKGQJ6` e anti-skimmer.
  - Criação de Landing Pages Nacionais/Internacionais (`/aluguel-de-carros/*`, `/aluguel-mensal`, `/aluguel-para-empresas`), Unidades Locais (`/unidades/*`), Central GEO (`/guias/*` com 8 clusters), rotas multilíngues (`/en/*`, `/es/*` com `hreflang` recíproco) e páginas CMS (`/p/*`).
  - Criação do módulo administrativo `/painel/seo`, APIs `/api/admin/seo/*`, endpoints Europcar Radar 2.0 `/api/seo/*`, cron `/api/cron/seo-jobs`, suíte `tests/seoGeo.test.mjs` e documentação completa em `docs/seo-geo/`.
