# Relatório de Testes e Evidências — Tracking & Regressão Checkout

## 1. Suítes Executadas

1. **Typecheck (`npx tsc --noEmit`):** verificação estática TypeScript completa em todo o repositório.
2. **Testes de Regressão Checkout / Pagamento (`npm run test:payment`):** 30 testes unitários validando split online × balcão, markup ETO, tradução de extras, Franquia Zero, passaporte/CPF, templates de e-mail e comissões.
3. **Testes da Infraestrutura de Tracking (`npm run test:tracking`):** 14 blocos cobrindo integralmente os 23 cenários exigidos na Fase 14, utilizando **store em memória e mock de `fetch`** (zero pagamentos reais, zero reservas reais, zero envio de dados fictícios a datasets de produção).
4. **Build de Produção (`npm run build`):** compilação Next.js completa + validação de geração de todas as rotas e client/server boundaries.

## 2. Matriz dos 23 Cenários Testados (`tests/tracking.test.mjs`)

| # | Cenário | Resultado Esperado e Validado | Status |
| --- | --- | --- | --- |
| 1 | Checkout iniciado | 1 `InitiateCheckout` (`checkout:{journeyId}`) para Meta CAPI + GA4 MP | Passou |
| 2 | Checkout recarregado | Deduplicação persistente retorna `DUPLICATE`, 0 chamadas HTTP extras | Passou |
| 3 | Cartão capturado (`Status=2`) | 1 `Purchase` com `attributedRevenueBRL` verificado | Passou |
| 4 | Cartão recusado (`Status=3`) | Nem `Purchase` nem `ReservationConfirmed` elegíveis | Passou |
| 5 | Cartão apenas autorizado (`Status=1`) | Apenas `ReservationConfirmed`; `Purchase` bloqueado (`PAYMENT_AUTHORIZED_NOT_CAPTURED`) | Passou |
| 6 | PIX pendente (`Status=12` / `PENDING_PIX`) | Nenhum `Purchase` disparado | Passou |
| 7 | PIX confirmado (`Status=2`) | 1 `Purchase` (`purchase:{merchantOrderId}`) | Passou |
| 8 | PIX consultado novamente / cron concorrente | Deduplicação estrita (`DUPLICATE`), 0 duplicidade | Passou |
| 9 | Reserva no balcão (`BALCAO`) | Apenas `ReservationConfirmed`; `onlinePaidBRL = 0` por padrão | Passou |
| 10 | Transação Sandbox (`isSandbox=true`) | Excluída de conversão comercial e logada como `SKIPPED (SANDBOX_EXCLUDED)` | Passou |
| 11 | URL `/obrigado` manipulada | `verifyConversionToken` rejeita URL sem token ou `resNumber` adulterado | Passou |
| 12 | Página `/obrigado` recarregada | Verificação HMAC + registro `BROWSER_VERIFIED` bloqueia re-disparo | Passou |
| 13 | Abandono após 30 min | `abandonment:{journeyId}:1` deduplicado por episódio | Passou |
| 14 | Jornada reativada | `/api/journey/track` reabre `IN_PROGRESS` e limpa `abandonedAt` | Passou |
| 15 | Compra após abandono | `Purchase` emitido normalmente com `purchase:{merchantOrderId}` | Passou |
| 16 | Consentimento inicial / rejeitado | Bloqueio total CAPI & GA4 MP (`SKIPPED`), Consent Mode v2 `denied` | Passou |
| 17 | Consentimento parcial / revogado | Bloqueia destino não autorizado (`MARKETING_CONSENT_DENIED`) | Passou |
| 18 | API Meta indisponível (HTTP 500) | Checkout não falha; erro registrado na outbox com `nextRetryAt` | Passou |
| 19 | API Google indisponível (HTTP 500) + retry | Retry worker reprocessa após backoff exponencial e envia com sucesso | Passou |
| 20 | Proteção anti-skimmer / SPA | `/checkout`, `/pagar`, `/pix-retry`, `/painel` bloqueiam scripts e forçam isolamento | Passou |
| 21 | Reserva internacional + moeda | Dados internacionais preservados e consistentes com `BRL` | Passou |
| 22 | Pagamento dividido (Payment Split) | `Purchase` recebe apenas `onlinePaidBRL`, sem somar `counterDueBRL` | Passou |
| 23 | Cancelamento e Reembolso | `ReservationCancelled` e `RefundConfirmed` emitidos com `event_id` distintos | Passou |
