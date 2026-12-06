# Relatório de Testes — EUROPCAR SEO & GEO ENGINE

## Suítes Executadas
1. **`npx tsc --noEmit`:** verificação estática TypeScript em todo o projeto (0 erros).
2. **`npm run test:payment`:** regressão de checkout, split online × balcão, markup ETO, CPF/Passaporte e e-mails (**30/30 aprovados**).
3. **`npm run test:tracking`:** regressão de CAPI, GA4 MP, deduplicação, Consent Mode v2 e GTM SSR / Search Console (**15/15 aprovados**).
4. **`npm run test:seo`** (`tests/seoGeo.test.mjs`):
   - Matriz de indexabilidade (`noindex` em todas as rotas privadas/transacionais vs elegibilidade em rotas públicas).
   - `buildPageMetadata`, canonical individual, ausência de meta `keywords` e reciprocidade `hreflang` (`pt-BR`, `en`, `es`).
   - Builders Schema.org (`Organization`, `WebSite`, `AutoRental`, `BreadcrumbList`, `FAQPage`, `Article`) e blindagem XSS.
   - Sanitização HTML/Slug, bloqueio de open redirect/loops/cadeias e guardião anti-SSRF.
   - RBAC `seo.*` (bloqueia `USER` e `VENDEDOR`).
   - Presença dos 8 Topic Clusters GEO, diferenciação de crawlers IA e Auditoria automatizada (`p0Count = 0`, score `100/100`).
5. **`npm run build` + Smoke Test HTTP SSR ao vivo (servidor local compilado):** validado pós-build em todas as rotas estratégicas (`/`, `/sitemap.xml`, `/robots.txt`, `/llms.txt`, `/aluguel-de-carros/lisboa`, `/unidades/aeroporto-guarulhos-grut01`, `/guias`, `/en/car-rental/sao-paulo`, `/es/alquiler-de-autos/sao-paulo`, `/checkout` e `/painel`).
