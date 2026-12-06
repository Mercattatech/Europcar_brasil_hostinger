# Manual Administrativo — Painel Marketing > SEO & GEO (`/painel/seo`)

Bem-vindo ao módulo **SEO & GEO Engine** no painel administrativo Europcar Brasil (menu lateral: **Conteúdo & Site → SEO & GEO Engine**).

## 1. Abas Principais
1. **Dashboard & GSC:** mostra o *SEO Health Score* técnico interno (0–100), contagem de páginas públicas elegíveis para indexação, status do Google Search Console (nunca exibe zeros fictícios quando a API não está conectada) e histórico de alterações.
2. **Gerenciador de Páginas (`/p/[slug]`):**
   - Preencha Título, Slug, H1, Meta Title (45–65 caracteres), Meta Description (120–160 caracteres), conteúdo HTML sanitizado e código de estação opcional para o botão de cotação.
   - Confira a **Prévia SERP Google** em tempo real antes de salvar.
   - Utilize o workflow (**Rascunho → Em revisão → Aprovado → Agendado → Publicado**).
   - Consulte e restaure qualquer **revisão anterior** com 1 clique.
   - Use **⬇ Exportar Inventário CSV** no topo para planilhas de acompanhamento.
3. **Destinos & Unidades:** lista todas as páginas de destinos nacionais, internacionais, versões em inglês (`/en`) e espanhol (`/es`), além das fichas locais (`/unidades/*`).
4. **Central GEO (Guias):** lista os artigos dos 8 Clusters Temáticos estruturados com Resposta Direta e Fontes.
5. **Redirecionamentos:** cadastre redirects `301`, `308`, `302` ou `410`. O sistema bloqueia automaticamente loops, cadeias e links para domínios externos não autorizados ou rotas de checkout/painel.
6. **Auditoria & Sitemap:** clique em **⚡ Executar Auditoria** para reavaliar títulos duplicados, descrições curtas, H1 ausente e proteção de rotas críticas.
7. **Config & Crawlers IA:** gerencie o status de `/llms.txt` e alterne permissões individuais para bots de pesquisa IA (`OAI-SearchBot`, `PerplexityBot`) vs. treinamento de modelos (`GPTBot`, `ClaudeBot`, `Google-Extended`).
