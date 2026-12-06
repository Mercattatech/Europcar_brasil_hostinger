# Modelo de Dados & Migrations — SEO & GEO Engine

**Migration:** `prisma/migrations/20261206200000_add_seo_geo_engine/migration.sql`  
**Garantia de Segurança:** 100% aditiva (`CREATE TABLE IF NOT EXISTS` e `CREATE INDEX IF NOT EXISTS`). Nenhuma tabela existente (`LocalReservation`, `User`, `CustomerJourney`, `TrackingEventOutbox`, etc.) foi alterada ou removida.

## Modelos Criados em `prisma/schema.prisma`
- **`SeoSettings`**: domínio canônico, flag de redirect 308, template de títulos, política de crawlers IA JSON e estado do `llms.txt`.
- **`SeoPage` & `SeoPageVersion`**: páginas comerciais dinâmicas (`/p/[slug]`), workflow editorial (`DRAFT`, `IN_REVIEW`, `APPROVED`, `SCHEDULED`, `PUBLISHED`, `ARCHIVED`), revisões completas e restauração.
- **`SeoDestination`**: destinos nacionais, internacionais e multilíngues (`@@unique([locale, slug])`), códigos IATA e estações XRS oficiais.
- **`SeoStation`**: unidades locais com NAP (`name`, `address`, `phone`), coordenadas e horários (`AutoRental`).
- **`SeoArticle`**: artigos da Central GEO (`/guias/*`) por cluster temático com `directAnswer`, tabelas, fontes e revisão.
- **`SeoRedirect`**: regras de redirecionamento validadas contra loops, cadeias e open redirects.
- **`SeoAudit` & `SeoAuditIssue`**: snapshots históricos de auditoria técnica (`P0`/`P1`/`P2`, SEO Health Score).
- **`SeoPerformanceSnapshot`**: cache local de métricas reais sincronizadas do Google Search Console.
- **`SeoPublishLog`**: trilha imutável de quem criou, editou, publicou, agendou ou restaurou.
