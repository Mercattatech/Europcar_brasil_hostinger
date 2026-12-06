# Arquitetura Definitiva de Tracking e Atribuição — Europcar Brasil

## 1. Princípios Arquiteturais

1. **Zero Dependência Bloqueante no Checkout:** toda emissão de evento e gravação de outbox é isolada em `try/catch` com timeout HTTP de `5000ms` e política de retry assíncrona. Se Meta ou Google estiverem fora do ar, a reserva continua normalmente.
2. **Segurança Anti-Skimmer Inegociável:** `/checkout`, `/pagar`, `/pix-retry` e `/painel` operam **100% livres de scripts de terceiros** (GTM, GA4, Meta Pixel). Em navegações client-side vindas de páginas públicas com scripts já carregados, `GoogleTags.tsx` força isolamento imediato (`window.location.replace`).
3. **Verificação Exclusiva no Backend:** eventos de receita (`Purchase`) e reserva (`ReservationConfirmed`) só são elegíveis mediante validação real do status Cielo, XRS, ambiente Sandbox e assinatura HMAC-SHA256 para a página `/obrigado`.
4. **Idempotência Persistente (`TrackingEventOutbox`):** índice único `dedupeKey = {destination}:{eventName}:{eventId}` garante que F5, polling repetido, cron concorrente ou retry de webhook nunca gerem conversão duplicada.

---

## 2. Mapa de Módulos Implementados

```text
src/lib/tracking/
├── types.ts          # Taxonomia canônica (P0/P1/P2), interfaces de consentimento, atribuição e outbox
├── config.ts         # Feature flags, IDs oficiais (Pixel 2293361004832895), rotas protegidas
├── consent.ts        # Parser Cookie v2 + legado, Google Consent Mode v2, gate por destino
├── attribution.ts    # Captura First-Touch/Last-Touch, sanitização de URLs, _fbp/_fbc/_ga
├── eventId.ts        # Geradores determinísticos de event_id + token HMAC para /obrigado
├── validation.ts     # Hashing SHA-256 Meta CAPI, redação PII, elegibilidade Purchase/Split/Sandbox
├── metaCapi.ts       # Cliente HTTP Graph API v22.0 (Bearer Auth, timeout 5s, test_event_code)
├── google.ts         # Cliente GA4 Measurement Protocol (API Secret exclusivamente no servidor)
├── dispatcher.ts     # Outbox persistente (PENDING/PROCESSING/SENT/FAILED/SKIPPED) + retry backoff
└── browser.ts        # Helper client-only (zero segredos) para Consent Banner e /obrigado
```

---

## 3. Fluxo Ponta a Ponta da Jornada

1. **Entrada no site (páginas públicas):**
   - `src/middleware.ts` preserva cookies de atribuição sanitizados (`europcar_attr_srv`) quando há consentimento prévio e UTMs/Click IDs.
   - `src/components/GoogleTags.tsx` aplica `gtag('consent', 'default', { ...denied })` ANTES de carregar GA4/GTM (apenas fora das rotas protegidas).
   - `src/components/CookieBanner.tsx` coleta consentimento granular (`analytics`, `marketing`) e dispara `gtag('consent', 'update', ...)` + `europcar_consent_v2`.
2. **Pesquisa / Veículos / Extras / Início do Checkout (`POST /api/journey/track`):**
   - Persiste atribuição First-Touch / Last-Touch em `TrackingAttribution`.
   - Enfileira/dispara server-side `Search`, `ViewContent`, `AddToCart` e `InitiateCheckout` (`checkout:{journeyId}`).
3. **Finalização de Reserva (`POST /api/reservas`, `GET /api/reservas/pix-status`, `GET /api/cron/sync-pix`):**
   - Avalia `evaluatePurchaseEligibility` (Cielo status, Sandbox, Payment Split, Balcão vs Pré-pago).
   - Dispara `ReservationConfirmed` e/ou `Purchase` (`purchase:{merchantOrderId}`) de forma idempotente para Meta CAPI e GA4 MP.
   - Emite `conversionToken` HMAC para uso único em `/obrigado`.
4. **Página `/obrigado` + `/api/tracking/verify-conversion`:**
   - `/obrigado` consulta `/api/tracking/verify-conversion?res=...&tk=...`.
   - Sem token válido, transação confirmada ou consentimento, **nenhum evento é enviado**.
   - Quando elegível e ainda não enviado (`BROWSER_VERIFIED`), dispara um único evento consolidado via `dataLayer` (+ `fbq('trackSingle', '2293361004832895', ...)` se marketing permitido) com o mesmo `event_id` do servidor, e grava `BROWSER_VERIFIED` no banco.
5. **Abandono (`markAbandonedJourneys(30)` + `/api/cron/process-tracking`):**
   - Jornadas inativas > 30 min em `currentStep >= 4` sem reserva confirmada são marcadas `ABANDONED` e disparam `CheckoutAbandoned` (`abandonment:{journeyId}:1`).
6. **Cancelamento e Reembolso (`cancelReservation` e `admin/void-payment`):**
   - Disparam `ReservationCancelled` e `RefundConfirmed` com IDs distintos para reconciliação e ajuste de conversão.
