# Limitações Conhecidas & Pendências Externas

1. **Verificação `sc-domain:europcar.com.br`:** requer inserção de registro TXT no provedor de DNS fora do escopo de código.
2. **Redirect definitivo `www` ↔ apex:** configurado com `SEO_CANONICAL_REDIRECT_ENABLED=false` por padrão até aprovação explícita entre `https://europcar.com.br` e `https://www.europcar.com.br` (mantendo consistência com propriedade Search Console verificada atualmente em `https://europcar.com.br/`).
3. **Dados ao vivo do Search Console:** dependem da configuração das variáveis `GSC_N8N_PROXY_URL` / `GSC_N8N_PROXY_SECRET` no servidor de produção; enquanto ausentes, a interface informa indisponibilidade em vez de inventar zeros.
4. **Google Business Profile & Bing/IndexNow:** mantidos desacoplados e prontos para conexão futura mediante credenciais autorizadas.
5. **Escopo de Indexação:** a engenharia assegura 100% de elegibilidade técnica das rotas públicas; indexação efetiva, ranqueamento e citações em IAs dependem dos algoritmos de busca.
6. **ESLint global legado:** alguns arquivos legados pré-existentes fora do módulo SEO possuem avisos/erros pré-existentes de `react/jsx-key`, enquanto todos os novos módulos SEO & GEO passam sem erros no ESLint e `tsc --noEmit`.
