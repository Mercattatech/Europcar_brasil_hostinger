# Estratégia Google Ads & Google Analytics 4 (GA4)

## 1. Identificadores Existentes Mapeados

- **Google Ads Conversion ID:** `AW-17435348042`
- **Google Tag:** `GT-WRDGH4GC`
- **Conversão legada identificada:** conversão por visualização da URL `/obrigado` com valor fixo de `R$ 1,00`.

## 2. Problema Encontrado & Estratégia de Migração Segura (Zero Perda de Histórico)

Manter uma conversão primária de `R$ 1,00` baseada apenas em URL (`/obrigado`):
1. Infla conversões quando alguém acessa/recarrega `/obrigado` sem transação válida.
2. Impede o Smart Bidding (tROAS / Maximize Conversion Value) de distinguir uma diária econômica de uma locação internacional de R$ 8.000+.

### Estratégia recomendada para o Google Ads (passo a passo sem choque de aprendizado)
1. **Fase 1 (Observação paralela — 14 a 21 dias):**
   - Criar / importar a nova ação de conversão **`Europcar - Compra Confirmada (Valor Real)`** alimentada pelo evento `purchase` do GA4 / `mer_c_purchase_confirmed` via GTM (com `transaction_id`, `value` real em `BRL` verificado pelo backend e `event_id`).
   - Classificá-la inicialmente como **Secundária** enquanto a conversão antiga fica ativa em observação comparativa.
   - Habilitar **Conversões Otimizadas (Enhanced Conversions)** somente para dados consentidos (`ad_user_data = granted`) — em `/obrigado`, apenas via GTM com dados não sensíveis ou hash autorizado.
2. **Fase 2 (Inversão de Primária):**
   - Após validar 100% de conciliação entre `tracking/health`, GA4 e Google Ads (mínimo 15–30 conversões reais sem divergência), promover **`Europcar - Compra Confirmada (Valor Real)`** para **Primária** e rebaixar a conversão antiga de URL (`/obrigado` R$ 1,00) para **Secundária** (ou pausar após 30 dias).
3. **Regra Anti-Duplicidade Google Ads × GA4:**
   - **NUNCA** habilitar simultaneamente como *Primária*: (a) importação do evento `purchase` do GA4 e (b) tag direta de conversão `AW-17435348042` no GTM para a mesma ação de compra. Escolha **uma única fonte primária** para lances (recomendado: tag Google Ads alimentada pelo `mer_c_purchase_confirmed` com `transaction_id`, mantendo o GA4 como fonte analítica / fallback).
4. **Reservas no Balcão (`ReservationConfirmed`):**
   - Configurar `reservation_confirmed` como conversão **Secundária** no Google Ads, permitindo acompanhar volume de solicitações no balcão sem contaminar o cálculo de receita antecipada (`Purchase`).
5. **Ajustes por Cancelamento e Reembolso:**
   - Os eventos `reservation_cancelled` e `refund` (`RefundConfirmed`) alimentam o GA4 Measurement Protocol e ficam disponíveis para importação/ajuste de conversão offline no Google Ads (Conversion Adjustments via `transaction_id`).

## 3. GA4 Measurement Protocol (`src/lib/tracking/google.ts`)

- Endpoint: `https://www.google-analytics.com/mp/collect`
- Variáveis exclusivas do servidor: `GA4_MEASUREMENT_ID` e `GA4_API_SECRET`.
- Eventos de ecommerce enviados com `client_id` real extraído de `_ga` (ou `sessionId`), `transaction_id`, `value`, `currency: 'BRL'`, `event_id` e `items`.
- `non_personalized_ads: true` é aplicado automaticamente sempre que `consent.marketing === false`.
