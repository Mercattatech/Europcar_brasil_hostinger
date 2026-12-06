# Taxonomia Oficial de Eventos — Meta, GA4 e DataLayer

| Prioridade | Etapa da Jornada | Evento Canônico | Meta (Pixel / CAPI) | GA4 | DataLayer | Regra Real de Disparo | Padrão de `event_id` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P1 | Visita | `PageView` | `PageView` | `page_view` | `page_view` | Carregamento de página pública consentida | Gerenciado por GTM/GA4 |
| P1 | Pesquisa de veículos | `Search` | `Search` | `search` | `mer_c_search` | `POST /api/journey/track` com `step = 1` | `search:{sessionId}:{pickupStation}` |
| P1 | Visualização de veículo | `ViewContent` | `ViewContent` | `view_item` | `mer_c_view_item` | `POST /api/journey/track` com `step = 2` | `view:{sessionId}:{carCode}` |
| P1 | Seleção de extras / pacote | `AddToCart` | `AddToCart` | `add_to_cart` | `mer_c_add_to_cart` | `POST /api/journey/track` com `step = 3` | `cart:{sessionId}:{carCode}` |
| **P0** | **Início de checkout** | **`InitiateCheckout`** | **`InitiateCheckout`** | **`begin_checkout`** | **`mer_c_checkout_started`** | `POST /api/journey/track` com `step = 4` (server-side; sem script em `/checkout`) | **`checkout:{journeyId}`** |
| P1 | Informação de pagamento | `AddPaymentInfo` | `AddPaymentInfo` | `add_payment_info` | `mer_c_add_payment_info` | Disponível na taxonomia server-side | `payinfo:{journeyId}` |
| P1 | Reserva confirmada | `ReservationConfirmed` | `ReservationConfirmed` (Custom) | `reservation_confirmed` | `mer_c_reservation_confirmed` | Reserva confirmada no XRS (`BALCAO`, `CREDIT` autorizado ou capturado, `PIX` confirmado) | `reservation:{resNumber}` |
| **P0** | **Pagamento confirmado** | **`Purchase`** | **`Purchase`** | **`purchase`** | **`mer_c_purchase_confirmed`** | **Exclusivamente** `CREDIT` com `Status=2` (capturado) ou `PIX` confirmado (`Status=1 ou 2`), fora de Sandbox, com valor > 0 | **`purchase:{merchantOrderId}`** |
| **P0** | **Abandono de checkout** | **`CheckoutAbandoned`** | **`CheckoutAbandoned`** (Custom) | **`checkout_abandoned`** | **`mer_c_checkout_abandoned`** | `markAbandonedJourneys(30)` em jornadas `currentStep >= 4` sem reserva paga | **`abandonment:{journeyId}:1`** |
| P2 | Cancelamento | `ReservationCancelled` | `ReservationCancelled` (Custom) | `reservation_cancelled` | `mer_c_reservation_cancelled` | Cancelamento confirmado em `/api/europcar/cancelReservation` | `cancellation:{resNumber}` |
| P2 | Reembolso confirmado | `RefundConfirmed` | `RefundConfirmed` (Custom) | `refund` | `mer_c_refund_confirmed` | Void/Estorno Cielo confirmado em `/api/admin/void-payment` | `refund:{paymentId}` |

---

## Regras de Receita e Payment Split

Para evitar dupla contagem ou inflação de ROAS:
- **`grossReservationBRL`**: Valor total bruto do pacote da locação (on-line + saldo a pagar no balcão).
- **`onlinePaidBRL`**: Valor efetivamente cobrado pela Cielo (Cartão capturado ou PIX pago) — **fonte oficial do campo `value` do evento `Purchase`**.
- **`counterDueBRL`**: Parcela a pagar no balcão da loja na retirada (em reservas ETO com split ou POA Balcão). **Nunca é somada ao `value` do `Purchase`**.
- **Reservas `BALCAO` (POA):** disparam `ReservationConfirmed` com `onlinePaidBRL = 0`. Só disparam `Purchase` caso a agência habilite explicitamente `TRACKING_COUNT_COUNTER_AS_PURCHASE=true` (desativado por padrão).
- **Transações Sandbox:** bloqueadas de `Purchase` e `ReservationConfirmed` comerciais e registradas no outbox como `SKIPPED (SANDBOX_EXCLUDED)`.
