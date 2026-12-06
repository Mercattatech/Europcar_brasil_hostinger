# Plano de Implementação Executado por Fases

| Fase | Escopo | Status na Branch `mercatta/seo-geo-engine` |
| --- | --- | --- |
| Fase 0 | Auditoria completa do repositório, rotas e respostas HTTP reais | Concluído |
| Fase 1 | Domínio canônico, `sitemap.ts`, `robots.ts`, `llms.txt`, `X-Robots-Tag`, cache middleware e `metadata` | Concluído |
| Fase 2 | Banco de dados (11 modelos aditivos), RBAC `seo.*`, Painel `/painel/seo`, versionamento e histórico | Concluído |
| Fase 3 | Destinos nacionais/internacionais (`/aluguel-de-carros/*`), Mensal/Empresas, SEO Local (`/unidades/*`) e JSON-LD | Concluído |
| Fase 4 | Rotas multilíngues (`/en/*`, `/es/*`), `hreflang` recíproco e Central GEO (`/guias/*`, 8 clusters) | Concluído |
| Fase 5 | Engine de Auditoria, Jobs (`/api/cron/seo-jobs`), Search Console e APIs Europcar Radar 2.0 (`/api/seo/*`) | Concluído (sync GSC ao vivo depende de credenciais env) |
| Fase 6 | Testes automatizados (`test:payment`, `test:tracking`, `test:seo`), `build`, smoke SSR e documentação | Concluído |
