# Plano de Rollback — SEO & GEO Engine

1. **Desligamento imediato de redirect canônico (sem redeploy):** manter `SEO_CANONICAL_REDIRECT_ENABLED=false` (padrão).
2. **Desligamento de `/llms.txt`:** desativar em `/painel/seo` → *Config & Crawlers IA* em 1 clique.
3. **Rollback completo de código:** reverter o merge da branch `mercatta/seo-geo-engine` via `git revert <commit_merge>` na `main`.
4. **Banco de Dados:** as 11 tabelas `Seo*` são puramente aditivas — nenhuma tabela operacional foi modificada, portanto o rollback da aplicação não requer alterações destrutivas no banco.
