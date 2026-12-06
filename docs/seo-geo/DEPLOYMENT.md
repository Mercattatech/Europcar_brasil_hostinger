# Guia de Deploy & Homologação Controlada

## 1. Variáveis de Ambiente
```env
# Domínio canônico oficial (padrão seguro: https://europcar.com.br)
SITE_CANONICAL_URL=https://europcar.com.br

# Feature flag para redirect 308 apex <-> www em rotas públicas GET (iniciar false)
SEO_CANONICAL_REDIRECT_ENABLED=false

# Google Search Console Proxy n8n (opcional — quando ausente, exibe "Indisponível")
GSC_N8N_PROXY_URL=
GSC_N8N_PROXY_SECRET=

# Europcar Radar 2.0 (leitura autenticada de /api/seo/* — opcional além de McpToken)
RADAR_API_KEY=
```

## 2. Sequência Recomendada para Produção
1. Revisar PR da branch `mercatta/seo-geo-engine` contra `main`.
2. Após merge autorizado, o `Dockerfile` executa automaticamente a migration idempotente `20261206200000_add_seo_geo_engine/migration.sql` antes de subir o servidor Node.
3. Validar `/sitemap.xml`, `/robots.txt`, `/llms.txt`, `/aluguel-de-carros`, `/unidades`, `/guias`, `/en`, `/es` e `/painel/seo`.
4. Submeter `https://europcar.com.br/sitemap.xml` no Google Search Console.
5. Agendar cron externo para `GET /api/cron/seo-jobs` (com `Authorization: Bearer $CRON_SECRET`) 1x ao dia.
6. Somente após confirmar verificação DNS da propriedade `sc-domain:europcar.com.br` e decisão entre apex vs `www`, habilitar `SEO_CANONICAL_REDIRECT_ENABLED=true`.
