# Meta Conversions API (CAPI) & Isolamento de Pixels

## 1. Direcionamento Oficial de Pixels

- **Pixel / Dataset Oficial Prioritário:** `2293361004832895` (`META_PIXEL_ID`).
- **Pixel Secundário Legado:** `780092648130905` — **não recebe** nenhum evento server-side da nova arquitetura e **não é acionado** por browser events novos, pois `trackMetaSinglePixel` em `src/lib/tracking/browser.ts` utiliza exclusivamente `fbq('trackSingle', '2293361004832895', ...)` / `fbq('trackSingleCustom', '2293361004832895', ...)`.

## 2. Configuração de Graph API e Segurança

- **Versão Graph API:** `v22.0` (configurável via `META_GRAPH_API_VERSION`, validado por regex `^v\d+\.\d+$`).
- **Endpoint:** `https://graph.facebook.com/{version}/{pixel_id}/events`.
- **Autenticação:** Header `Authorization: Bearer {META_CAPI_ACCESS_TOKEN}` exclusivamente no backend Node.js (`src/lib/tracking/metaCapi.ts`). **Nunca exposto ao cliente**.
- **Test Events:** `META_TEST_EVENT_CODE` (opcional; usado apenas em homologação no Events Manager; não usar como barreira de produção — transações sandbox já são filtradas antes pelo `isSandbox`).

## 3. Payload Oficial & Hashing LGPD (`user_data` / `custom_data`)

| Campo | Origem | Tratamento | Regra Meta CAPI |
| --- | --- | --- | --- |
| `em` | E-mail do condutor | `trim().toLowerCase()` → SHA-256 hex | Hash obrigatório |
| `ph` | Telefone normalizado (+55) | Apenas dígitos → SHA-256 hex | Hash obrigatório |
| `fn` / `ln` | Nome / Sobrenome | Minúsculo, sem acento/espaço → SHA-256 hex | Hash obrigatório |
| `external_id` | `journeyId` ou `sessionId` | Pseudonimizado → SHA-256 hex | Hash obrigatório |
| `country` | País de emissão (`br`, etc.) | ISO-2 minúsculo → SHA-256 hex | Hash obrigatório |
| `fbp` | Cookie `_fbp` | Texto plano **sem hash** | Exigido sem hash |
| `fbc` | Cookie `_fbc` ou `fbclid` (`fb.1.{ts}.{fbclid}`) | Texto plano **sem hash** | Exigido sem hash |
| `client_ip_address` / `client_user_agent` | Request headers (quando consentido) | Texto plano **sem hash** | Exigido sem hash |
| Dados de cartão / CVV / CPF / senha | — | **NUNCA enviados e explicitamente removidos no log da outbox** | Bloqueio PCI/LGPD |

### Campos `custom_data` para `Purchase`
- `value`: receita líquida online paga confirmada pela Cielo (`onlinePaidBRL`, nunca somando saldo de balcão).
- `currency`: `'BRL'`.
- `order_id`: `merchantOrderId` (identificador único da transação).
- `content_ids`: código da categoria ACRISS do veículo (ex.: `["SGAR"]`).
- `content_type`: `'product'`.
- `payment_method`, `pickup_station`, `station_country`, `is_international`.

## 4. Deduplicação Browser × Server-Side

- Em `/obrigado`, o browser (quando consentido para Marketing) envia `fbq('trackSingle', '2293361004832895', 'Purchase', ..., { eventID: 'purchase:{merchantOrderId}' })`.
- O servidor envia via CAPI exatamente o mesmo `event_name: 'Purchase'` e `event_id: 'purchase:{merchantOrderId}'`.
- Eventos de checkout (`InitiateCheckout`, `CheckoutAbandoned`) rodam **exclusivamente server-side** para preservar a blindagem anti-skimmer em `/checkout`.
