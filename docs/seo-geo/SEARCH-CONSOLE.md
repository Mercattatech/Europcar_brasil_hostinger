# Integração Google Search Console

- **Propriedade Verificada:** `https://europcar.com.br/` (Proprietário: `grupomercatta@gmail.com`, Método: `GTM-WBGKGQJ6` via SSR).
- **Variantes Suportadas no Engine:** `https://europcar.com.br/`, `https://www.europcar.com.br/` e `sc-domain:europcar.com.br` (propriedade de domínio completo depende de registro **TXT no DNS**).
- **Camada de Integração (`src/lib/seo/searchConsole.ts`):**
  - Lê `GSC_N8N_PROXY_URL` (+ `GSC_N8N_PROXY_SECRET`) ou sinaliza indisponibilidade transparente (`unavailable: true`) sem inventar métricas ou zeros fictícios.
  - Sincronização periódica em `/api/cron/seo-jobs` armazenando histórico em `SeoPerformanceSnapshot`.
  - Nunca utiliza Google Indexing API fora dos tipos suportados nem envia tokens no cliente.
