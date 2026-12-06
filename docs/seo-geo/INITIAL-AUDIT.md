# Auditoria Técnica Inicial (Fase 0) — Evidências em Produção e Repositório

**Data:** 2026-12-06 | **Baseline verificada em produção (`https://europcar.com.br/`):**

## Achados Confirmados por Evidência

### P0 — Críticos
1. **`/sitemap.xml` inexistente (HTTP 404):** confirmado via `curl -sI https://europcar.com.br/sitemap.xml` retornando `HTTP/2 404`, sem descoberta estruturada de rotas públicas.
2. **Ausência de `canonical` individual e metadados por rota:** apenas `<title>Europcar Brasil - Aluguel de Carros</title>` genérico herdado de `src/app/layout.tsx`; `/` (`'use client'`) não exportava `metadata` nem `canonical`.
3. **Ausência de `X-Robots-Tag` no servidor para rotas transacionais:** `/checkout` retornava `HTTP/2 200` sem `X-Robots-Tag: noindex, nofollow`.

### P1 — Alta Prioridade
4. **Conflito potencial e falta de referência ao sitemap em `public/robots.txt`:** arquivo estático não listava `Sitemap:` nem diferenciava crawlers de busca IA (`OAI-SearchBot`, `PerplexityBot`) de treinamento (`GPTBot`, `ClaudeBot`, `Google-Extended`).
5. **Dualidade `europcar.com.br` vs. `www.europcar.com.br`:** ambos respondiam `HTTP/2 200` diretamente sem definição centralizada de domínio canônico (`http://` redirecionava via 307 para `https://`).
6. **Ausência de arquitetura comercial orgânica, SEO Local e multilíngue indexável:** `LanguageContext` alterava strings apenas no cliente via `localStorage`, impedindo indexação por idioma (`en`, `es`) e `hreflang`.
7. **Ausência de Schema.org (`Organization`, `AutoRental`, `FAQPage`, `Article`, `BreadcrumbList`).**
8. **Consulta síncrona não-cacheada de manutenção no `middleware.ts`:** cada requisição pública executava `fetch('/api/maintenance/status')` sem cache TTL, adicionando latência ao TTFB.

### P2 — Evolução Estratégica
9. Ausência de módulo administrativo `/painel/seo`, versionamento editorial, gerenciador de redirecionamentos, auditoria automatizada, `/llms.txt` e APIs de leitura para o Europcar Radar 2.0.
