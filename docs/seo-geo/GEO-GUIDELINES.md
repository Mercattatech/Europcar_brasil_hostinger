# Diretrizes GEO (Generative Engine Optimization) & `/llms.txt`

## 1. Central de Conhecimento (`/guias`) — 8 Topic Clusters
1. `europa` — Aluguel de carros na Europa
2. `brasil` — Aluguel de carros no Brasil
3. `documentacao-internacional` — CNH física vs. digital e PID
4. `pagamento-e-cambio` — Pagamento on-line em BRL vs. balcão em moeda local
5. `protecoes-e-caucao` — CDW, THW, Franquia Zero e pré-autorização
6. `aeroportos-e-estacoes` — Retirada e devolução em aeroportos oficiais
7. `viagens-de-carro` — Bagagem, quilometragem e fronteiras
8. `mobilidade-corporativa` — Aluguel mensal e empresas

Cada artigo inclui bloco **Resposta Direta**, resumo, tabela factual, FAQ estruturado em `FAQPage`, `Article` JSON-LD, autoria, revisão e fontes verificáveis.

## 2. Política de Crawlers & `/llms.txt`
- **Pesquisa/Recuperação IA (permitidos):** `OAI-SearchBot`, `ChatGPT-User`, `PerplexityBot`, `Googlebot`, `Bingbot`.
- **Treinamento de Modelos (padrão bloqueado em `/robots.txt`):** `GPTBot`, `ClaudeBot`, `Google-Extended` (alternável em `/painel/seo`).
- `/llms.txt` fornece sumário factual público de identidade, cobertura, destinos e políticas sem PII nem técnicas manipulativas.
