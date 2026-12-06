# Arquitetura do EUROPCAR SEO & GEO ENGINE

## Camadas da Solução

1. **Configuração, Indexabilidade e Segurança (`src/lib/seo/`):**
   - `config.ts`: `SITE_CANONICAL_URL`, matriz `NON_INDEXABLE_PREFIXES`, `classifyRouteIndexability`, política diferenciada para crawlers de busca vs treinamento IA (`DEFAULT_CRAWLER_POLICY`).
   - `rbacPolicy.ts` / `rbac.ts`: permissões `seo.*` integradas ao `User.role` + autenticação de leitura para Radar 2.0 (`RADAR_API_KEY` ou `McpToken`).
   - `sanitize.ts`: XSS sanitizer, slugger ASCII, prevenção de loops/cadeias/open redirect e guardião anti-SSRF.
   - `metadata.ts` / `schema.ts`: geração nativa Next.js `Metadata` (`alternates.canonical`, `hreflang`, `openGraph`, `twitter`) e builders JSON-LD (`Organization`, `WebSite`, `AutoRental`, `BreadcrumbList`, `FAQPage`, `Article`, `Service`).
   - `catalog.ts` / `repository.ts`: catálogo factual inicial combinado com persistência PostgreSQL via Prisma.
   - `auditEngine.ts` / `searchConsole.ts`: auditoria técnica automatizada (`P0`/`P1`/`P2`, SEO Health Score interno) e adaptador Search Console.

2. **Endpoints Técnicos de Rastreamento (`src/app/`):**
   - `sitemap.ts` → `/sitemap.xml` (somente URLs públicas, canônicas, publicadas e indexáveis).
   - `robots.ts` → `/robots.txt` (unificado com remoção de `public/robots.txt`).
   - `llms.txt/route.ts` → `/llms.txt` (identidade factual e rotas oficiais para LLMs).
   - `middleware.ts`: cache de 10s para manutenção, cabeçalho `X-Robots-Tag` em rotas não indexáveis e redirect canônico 308 opcional por flag.

3. **Camada Pública Renderizada no Servidor (SSR):**
   - `/`, `/frota`, `/filiais`, `/promocoes`, `/seja-um-franqueado` com metadados dedicados.
   - `/aluguel-de-carros` e `/aluguel-de-carros/[slug]` (Destinos Nacionais + Internacionais).
   - `/aluguel-mensal` e `/aluguel-para-empresas`.
   - `/unidades` e `/unidades/[slug]` (SEO Local `AutoRental`).
   - `/guias` e `/guias/[slug]` (Central de Conhecimento GEO — 8 Clusters).
   - `/en`, `/en/car-rental/[slug]`, `/es`, `/es/alquiler-de-autos/[slug]`.
   - `/p/[slug]` (Páginas comerciais dinâmicas gerenciadas em `/painel/seo`).

4. **Camada Administrativa e Integrações:**
   - `/painel/seo` e `/api/admin/seo/*`.
   - `/api/seo/*` (Europcar Radar 2.0).
   - `/api/cron/seo-jobs` (publicação agendada, auditoria e sync GSC).
