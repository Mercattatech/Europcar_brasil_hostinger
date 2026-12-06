# Implantação em Produção e Estratégia de Tráfego Pago

## 1. Variáveis de Ambiente Necessárias

Manter inicialmente as flags desativadas para validação em produção controlada:

```env
# Feature Flags (iniciar desativadas no deploy inicial)
TRACKING_ENABLED=false
TRACKING_DRY_RUN=true
META_CAPI_ENABLED=false
GOOGLE_TRACKING_ENABLED=false
TRACKING_COUNT_COUNTER_AS_PURCHASE=false
TRACKING_FORCE_SANDBOX=false

# Meta CAPI (NUNCA prefixar com NEXT_PUBLIC_)
META_PIXEL_ID=2293361004832895
META_CAPI_ACCESS_TOKEN=
META_GRAPH_API_VERSION=v22.0
META_TEST_EVENT_CODE=

# Google Analytics 4 Measurement Protocol (NUNCA prefixar com NEXT_PUBLIC_)
GA4_MEASUREMENT_ID=
GA4_API_SECRET=

# Segurança (opcional; faz fallback seguro para NEXTAUTH_SECRET)
TRACKING_SIGNING_SECRET=
CRON_SECRET=
```

---

## 2. Procedimento Passo a Passo de Implantação Controlada

1. **Backup e Identificação:** registrar tag/commit atual em `main` e snapshot do PostgreSQL antes do deploy.
2. **Revisão da Branch / Pull Request:** revisar `mercatta/tracking-conversions` com aprovação explícita do responsável.
3. **Migration Não-Destrutiva:** o deploy padrão (`npm run build:deploy`) executa `prisma migrate deploy`, aplicando `20261206180000_add_tracking_outbox_and_attribution` (`CREATE TABLE IF NOT EXISTS` para `TrackingEventOutbox` e `TrackingAttribution`).
4. **Deploy Inicial em Modo Dry-Run (`TRACKING_ENABLED=true`, `TRACKING_DRY_RUN=true`):**
   - Nenhuma requisição externa real vai para Meta ou Google.
   - Validar em `/painel/tags` ("Saúde do Tracking") se eventos chegam com `status = SENT` (`skipReason = DRY_RUN_LOGGED`), sem vazamento de PII e com exclusão de sandbox.
5. **Validação em Meta Test Events:**
   - Configurar `META_TEST_EVENT_CODE`, habilitar `META_CAPI_ENABLED=true` e `TRACKING_DRY_RUN=false` em janela de homologação, validar `Match Quality`, hashing e `event_id`.
   - **Remover `META_TEST_EVENT_CODE`** ao concluir os testes.
6. **Ativação em Produção:**
   - Habilitar `META_CAPI_ENABLED=true` e `GOOGLE_TRACKING_ENABLED=true` com `TRACKING_DRY_RUN=false`.
   - Agendar cron externo a cada 5 minutos para `GET /api/cron/process-tracking` com `Authorization: Bearer $CRON_SECRET` (processa abandonos > 30 min e retries com backoff).
7. **Ajuste GTM / Google Ads:** executar o plano descrito em `docs/tracking/GTM.md` e `docs/tracking/GOOGLE-ADS-GA4.md`.
8. **Conciliação Diária:** comparar `onlinePaidBRL` em `/api/admin/tracking/health` com Meta Events Manager e GA4 nas primeiras 2 semanas.

---

## 3. Estratégia de Tráfego Pago e Públicos Recomendados (Fase 15)

| Público | Evento Base | Janela Sugerida | Observação Operacional |
| --- | --- | --- | --- |
| Visitantes do site | `PageView` | 30 dias | Aquisição topo de funil e lookalike |
| Pesquisaram veículos | `Search` | 14 dias | Segmentar por `station_country` (Brasil vs. Europa/Internacional) |
| Visualizaram veículos | `ViewContent` | 14 dias | Dinâmico por categoria ACRISS |
| Iniciaram checkout | `InitiateCheckout` | 1 dia / 7 dias | Recuperação imediata de alta intenção (server-side) |
| Abandonaram checkout | `CheckoutAbandoned` | 14 dias | **Excluir obrigatoriamente compradores (`Purchase` 30d)** e `ReservationConfirmed` |
| Compradores | `Purchase` | 30 dias / 180 dias | Exclusão de campanhas de recuperação + seed de Públicos Semelhantes (Lookalike 1%–2%) |

- **Otimização de Campanha:** priorizar objetivo `Purchase` quando o dataset atingir volume estável (>= 30–50 conversões/semana por campanha). Em campanhas novas ou de menor volume inicial, usar `InitiateCheckout` como etapa intermediária justificada antes de migrar para `Purchase` por valor (VO / tROAS).
- **Nacionais vs. Internacionais:** utilizar os parâmetros `is_international` e `station_country` já enviados nos payloads Meta CAPI e GA4 para segmentar margens, prazos de reserva e criativos distintos para locações na Europa/EUA vs. Brasil.
