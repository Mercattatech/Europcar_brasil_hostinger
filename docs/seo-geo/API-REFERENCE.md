# Referência de APIs — Painel Admin & Europcar Radar 2.0

## 1. Endpoints Europcar Radar 2.0 (Somente Leitura + Autenticação Obrigatória)
Autenticação aceita via sessão Admin MFA, `Authorization: Bearer <RADAR_API_KEY>`, header `x-radar-api-key`, ou token válido cadastrado em `/painel/mcp` (`McpToken` SHA-256). Nenhum dado pessoal ou financeiro individualizado é exposto.

- `GET /api/seo/health` — Health Score interno, contagem de rotas públicas e resumo `P0`/`P1`/`P2`.
- `GET /api/seo/performance` — Último snapshot Search Console e status de disponibilidade.
- `GET /api/seo/opportunities` — Oportunidades técnicas, traduções faltantes e top consultas GSC quando sincronizadas.
- `GET /api/seo/issues` — Lista detalhada de apontamentos da auditoria técnica.
- `GET /api/seo/sitemap/status` — URL oficial e contagem de URLs por tipo no `/sitemap.xml`.
- `GET /api/seo/content/summary` — Resumo de destinos, unidades locais, artigos GEO e páginas CMS.

## 2. Endpoints Administrativos (`/api/admin/seo/*`)
Protegidos por `checkSeoPermission('seo.*')`:
- `GET /api/admin/seo/overview`
- `GET/POST /api/admin/seo/pages` e `GET/PATCH/DELETE /api/admin/seo/pages/[id]`
- `GET/POST /api/admin/seo/destinations`
- `GET/POST /api/admin/seo/articles`
- `GET/POST/DELETE /api/admin/seo/redirects`
- `GET/POST /api/admin/seo/audit`
- `GET/POST /api/admin/seo/settings`

## 3. Cron Interno
- `GET/POST /api/cron/seo-jobs` (protegido por `CRON_SECRET` ou Admin MFA): publica páginas `SCHEDULED` vencidas, persiste auditoria e sincroniza GSC se configurado.
