# Auditoria Técnica Completa — Tracking, Conversões e Segurança (Europcar Brasil)

**Data da Auditoria:** 2026-12-06  
**Branch de Engenharia:** `mercatta/tracking-conversions`  
**Escopo:** Frontend Next.js 14, Backend API Routes, Checkout Cielo 3DS/PIX, Europcar XRS, Banco PostgreSQL/Prisma, Consentimento LGPD e Tags Google/Meta.

---

## 1. Resumo dos Achados no Código Existente

### Críticos
1. **Conversão baseada em parâmetros de URL sem verificação (`src/app/obrigado/page.tsx`)**
   - A página `/obrigado` lia `res`, `amount`, `method`, `currency`, `exchangeRate` direto da URL (`searchParams`) e disparava `purchase`.
   - **Risco:** qualquer visitante ou bot acessando `/obrigado?res=TESTE&amount=999900` registrava receita falsa; recarregar a página repetia a conversão.
2. **Duplicidade de eventos Google na página de agradecimento (`src/app/obrigado/page.tsx`)**
   - Disparava `window.gtag("event", "purchase", ...)` **e** `window.dataLayer.push({ event: "purchase", ... })` simultaneamente, dependendo apenas de `useState(false)` em memória (zerado ao recarregar F5).
3. **Ausência de diferenciação entre Sandbox e Produção na atribuição (`src/app/api/reservas/route.ts`)**
   - O sinal `cieloConfig.isSandbox` existia no fluxo de pagamento, mas não era propagado para uma camada de conversão ou persistido na reserva para bloqueio de receita sandbox.
4. **Endpoint `GET /api/reservas?resNumber=...` sem autenticação (`src/app/api/reservas/route.ts`)**
   - Permitia consulta direta de `LocalReservation` (incluindo `customerData`) por `resNumber` sem verificação de sessão ou token. Nenhum módulo cliente não-admin utilizava essa rota `GET`.

### Alta Prioridade
5. **Conversão Google Ads fixa em R$ 1,00 vinculada à URL `/obrigado`**
   - Impede otimização por ROAS real e distorce campanhas nacionais vs. internacionais.
6. **Dois Pixels Meta (`2293361004832895` oficial e `780092648130905` secundário) no GTM**
   - Chamadas genéricas `fbq('track', ...)` no GTM enviavam eventos para ambos os pixels; ausência total de Meta Conversions API (CAPI) server-side para contornar bloqueios de checkout e ITP.
7. **Consentimento LGPD simplificado (`src/components/CookieBanner.tsx`)**
   - Gravava apenas `localStorage` (`europcar_cookie_consent = accepted | rejected`), sem cookies legíveis pelo servidor, sem granularidade Analytics vs. Marketing, sem mecanismo de revogação e sem Google Consent Mode v2 (`ad_storage`, `analytics_storage`, `ad_user_data`, `ad_personalization`).
8. **Navegação SPA Next.js e scripts de terceiros (`src/components/GoogleTags.tsx`)**
   - `GoogleTags.tsx` bloqueava corretamente `/checkout`, `/pagar`, `/pix-retry` e `/painel` no carregamento direto, mas scripts carregados em páginas públicas anteriores podiam permanecer na memória do `window` após navegação client-side (`next/link` / `router.push`).

### Média Prioridade
9. **Abandono de checkout sem emissão de evento server-side (`src/lib/journey/abandonment.ts`)**
   - A rotina de 30 minutos marcava `CustomerJourney.status = 'ABANDONED'` no banco, mas não emitia `CheckoutAbandoned` com deduplicação por episódio nem excluía clientes reativados.
10. **Atribuição limitada ao fluxo `?ref=` (`src/middleware.ts`)**
    - UTMs só eram gravadas em cookies quando o parâmetro `?ref=` estava presente; `gclid`, `gbraid`, `wbraid`, `fbclid`, `_fbp`, `_fbc` e First-Touch/Last-Touch não eram capturados de forma centralizada.
11. **Página legada `src/app/checkout/CheckoutContent.tsx`**
    - Identificado arquivo legado não referenciado por `src/app/checkout/page.tsx` (que é a rota ativa de produção); mantido intocado para não introduzir risco lateral.

---

## 2. Fontes de Verdade Mapeadas no Sistema

| Domínio | Fonte de Verdade Oficial | Observação |
| --- | --- | --- |
| Existência e status da reserva | `prisma.localReservation` + resposta XRS `bookReservation` | `resNumber`, `merchantOrderId`, `status`, `operationalStatus` |
| Status efetivo de pagamento | Resposta Cielo API 3.0 (`Payment.Status`) | `2` = Capturado/Pago; `1` = Autorizado (não capturado em Crédito); `12` = PIX Pendente |
| Ambiente Sandbox vs. Produção | `cieloConfig.isSandbox === true` + `TRACKING_FORCE_SANDBOX` | Transações em site de produção com Cielo Sandbox marcado NUNCA contam como venda |
| Receita e Split Online × Balcão | `LocalReservation.amountInCents` + `paymentSplit` (`src/lib/europcar/paymentSplitBooking.ts` e `reservationMetrics.ts`) | Receita paga online atribuída ao `Purchase` NUNCA soma o saldo do balcão |
| Abandono de checkout | `CustomerJourney` + `markAbandonedJourneys(30)` (`src/lib/journey/abandonment.ts`) | Inatividade > 30 min em `currentStep >= 4` sem reserva confirmada |
| Consentimento LGPD | Cookie `europcar_consent_v2` (espelhado em `europcar_cookie_consent`) | Restritivo por padrão (`decided: false`) |
