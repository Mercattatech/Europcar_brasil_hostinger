# Plano Estruturado de Google Tag Manager (GTM) — Integração Grupo Mercatta

**Container Público:** `GTM-WBGKGQJ6` (`Account ID: 6368348719`, `Container ID: 259572999`, `Versão publicada: 8`)  
**Workspace de Desenvolvimento:** `Mercatta | Meta Conversões` (`Workspace ID: 10`)  
**Workflow MCP n8n Mercatta:** `https://n8neditor.mercattatech.com.br/workflow/9aX6hYx2nuXI8zGT`

> **Nota de Execução:** O agente Antigravity não executa escrita direta no MCP n8n. Utilize este plano estruturado no agente da Mercatta para aplicar e testar em Workspace 10 antes de publicar.

---

## 1. Diagnóstico do Container Atual

1. `/checkout`, `/pagar`, `/pix-retry` e `/painel` possuem **bloqueio anti-skimmer** (`GoogleTags.tsx`): o GTM **não carrega nessas rotas**. Por isso, tags que dependem de eventos de browser nessas páginas **não disparam** no checkout — toda mensuração de `InitiateCheckout` e `CheckoutAbandoned` agora é feita **server-side** via CAPI + GA4 Measurement Protocol.
2. Em `/obrigado`, o site agora só dispara no `dataLayer` o evento **`mer_c_purchase_confirmed`** (ou `mer_c_reservation_confirmed` para Balcão) **após** verificação criptográfica no backend (`/api/tracking/verify-conversion`), contendo `event_id` idêntico ao da CAPI e `ecommerce.transaction_id` + `ecommerce.value`.

---

## 2. Plano de Ação Tag por Tag (Para Execução via MCP GTM)

### Tag ID 3 — `Tag Google` (`GT-WRDGH4GC` / GA4)
- **Ação:** **Atualizar / Manter**
- **Gatilho:** `All Pages` (Consent Initialization / Page View com Consent Mode v2 ativo no site).
- **Variáveis:** ID `GT-WRDGH4GC` / GA4 Measurement ID.
- **Configuração:** Garantir que respeite Consent Mode v2 (`analytics_storage`, `ad_storage`, `ad_user_data`, `ad_personalization`) já inicializado pelo `GoogleTags.tsx`.
- **Dependências:** `GoogleTags.tsx` + `CookieBanner.tsx`.
- **Justificativa:** Tag base do ecossistema Google em páginas públicas.
- **Procedimento de Teste:** GTM Preview na Home e `/reservation/vehicles`; validar aba *Consent* antes e depois de aceitar cookies.

### Tag ID 4 — `Conversor` (`AW-17435348042` — conversão legada em `/obrigado`)
- **Ação:** **Atualizar (em duas fases — não remover abruptamente)**
- **Gatilho atual:** Visualização de `/obrigado`. **Novo gatilho alvo (Fase 2):** Gatilho ID 13 (`mer_c_purchase_confirmed`).
- **Variáveis:** `DLV - ecommerce.value`, `DLV - ecommerce.currency` (`BRL`), `DLV - ecommerce.transaction_id`.
- **Configuração:**
  - Fase 1: Manter tag atual vinculada à ação antiga enquanto a nova ação **`Compra Confirmada (Valor Real)`** roda como Secundária.
  - Fase 2: Trocar gatilho para `mer_c_purchase_confirmed` passando `Valor da conversão = {{DLV - ecommerce.value}}`, `ID da transação = {{DLV - ecommerce.transaction_id}}`, `Moeda = BRL`.
- **Dependências:** API `/api/tracking/verify-conversion` + `/obrigado/page.tsx`.
- **Justificativa:** Substitui valor fixo de `R$ 1,00` por receita real verificada e elimina conversões em F5/URL manipulada.
- **Procedimento de Teste:** GTM Preview acessando `/obrigado?res=FAKE&amount=999` → tag **NÃO** pode disparar. Em compra real com token HMAC → tag dispara 1x com valor real e `transaction_id`.

### Tag ID 5 — `Rmkt Google`
- **Ação:** **Manter**
- **Gatilho:** `All Pages` (páginas públicas; checkout já isolado pelo site).
- **Variáveis:** Conversion ID `AW-17435348042`.
- **Configuração:** Respeita `ad_storage` / `ad_personalization` do Consent Mode v2.
- **Justificativa:** Mantém listas de remarketing de visitantes e pesquisa no Google Ads.
- **Procedimento de Teste:** Validar no Preview que só grava cookies de remarketing após consentimento de marketing.

### Tag ID 8 — `Meta Pixel - Europcar Brasil` (`2293361004832895`)
- **Ação:** **Atualizar**
- **Gatilho:** `All Pages` (excluindo páginas de checkout já isoladas no código).
- **Configuração:** Garantir carregamento apenas após consentimento `marketing = granted` (usando condição de consentimento no GTM ou variável de cookie `europcar_consent_v2`), disparando `fbq('init', '2293361004832895')` e `fbq('trackSingle', '2293361004832895', 'PageView')`.
- **Dependências:** Consentimento LGPD (`CookieBanner.tsx`).
- **Justificativa:** Pixel oficial prioritário; uso de `trackSingle` evita vazar eventos para o Pixel secundário.
- **Procedimento de Teste:** Meta Pixel Helper na Home; confirmar apenas `PageView` no Pixel `2293361004832895`.

### Tag ID 9 — `Meta Pixel - Europcar` (`780092648130905` — secundário)
- **Ação:** **Auditar propriedade e Pausar na Fase de Ativação (NÃO remover ainda)**
- **Gatilho:** Atual (`All Pages`).
- **Configuração:** Verificar junto à conta de anúncios antiga quem utiliza o dataset `780092648130905`. Enquanto não houver confirmação de desativação pela gestão de tráfego, **não remover**, mas impedir que receba `Purchase` genérico (`fbq('track', 'Purchase')`).
- **Dependências:** Definição comercial da Mercatta / Europcar sobre propriedade do Pixel `780092648130905`.
- **Justificativa:** Evita duplicidade de dados e vazamento de receita para conta secundária não oficial.
- **Procedimento de Teste:** Simular evento em `/obrigado` no Meta Pixel Helper e confirmar que `Purchase` vai **exclusivamente** para `2293361004832895`.

### Tag ID 11 — `Checkout - obrigado`
- **Ação:** **Pausar / Substituir pela Tag 16 (`Purchase` verificado)**
- **Gatilho:** Visualização simples de `/obrigado`.
- **Configuração:** Pausar assim que a Tag 16 (`mer_c_purchase_confirmed`) estiver validada em produção.
- **Justificativa:** Baseada apenas em URL, causava duplicidade com `gtag` + `dataLayer` e contava reloads como venda.
- **Procedimento de Teste:** Verificar no Preview que `Checkout - obrigado` não duplica `Purchase` junto com Tag 16.

---

## 3. Auditoria das Novas Tags do Workspace 10 (`Mercatta | Meta Conversões`)

### Tag ID 15 / Gatilho ID 12 — `InitiateCheckout` (`mer_c_checkout_started`)
- **Ação:** **Pausar no GTM Browser (Substituída pelo Server-Side CAPI + GA4 MP)**
- **Motivo Técnico Crítico:** O site bloqueia GTM em `/checkout` por segurança anti-skimmer (PCI/LGPD). Um evento de `InitiateCheckout` emitido pelo código já é enviado pelo servidor via `POST /api/journey/track` (step 4) diretamente para Meta CAPI e GA4 MP com `event_id = checkout:{journeyId}`. Caso seja disparada uma tag browser fora de `/checkout` (ex.: no clique de saída em `/reservation/vehicles`), atualizar seu `event_id` para `checkout:{journeyId}` para deduplicar com o servidor.
- **Procedimento de Teste:** Conferir em Events Manager / Outbox se `InitiateCheckout` chega 1x por `journeyId` quando usuário entra em `/checkout`.

### Tag ID 16 / Gatilho ID 13 — `Purchase` (`mer_c_purchase_confirmed`)
- **Ação:** **Manter / Atualizar com deduplicação e `transaction_id`**
- **Gatilho:** ID 13 (`Custom Event`: `mer_c_purchase_confirmed`).
- **Variáveis:**
  - `DLV - event_id` (`event_id`)
  - `DLV - ecommerce.transaction_id` (`ecommerce.transaction_id`)
  - `DLV - ecommerce.value` (`ecommerce.value`)
  - `DLV - ecommerce.currency` (`ecommerce.currency`)
- **Configuração:**
  - Se Meta Browser continuar via GTM: **remover disparo redundante ou garantir que usa `eventID = {{DLV - event_id}}`** exatamente igual ao enviado pelo servidor (`purchase:{merchantOrderId}`). Como o código `/obrigado/page.tsx` já dispara `trackMetaSinglePixel` diretamente **apenas** quando `fbq` existe, no GTM recomenda-se que a Tag 16 alimente **exclusivamente Google Ads (`AW-17435348042`) / GA4** (ou vice-versa, nunca dois `fbq('trackSingle', 'Purchase')` no mesmo browser).
- **Procedimento de Teste:** Em compra real em produção (Cartão capturado ou PIX pago), confirmar `EventsReceived = 1` deduplicado entre Browser e CAPI no Events Manager, e 1 conversão no Google Ads com valor exato.

### Tag ID 17 / Gatilho ID 14 — `CheckoutAbandoned` (`mer_c_checkout_abandoned`)
- **Ação:** **Remover / Pausar no GTM Browser (Substituída 100% por Server-Side)**
- **Motivo Técnico:** Abandono após 30 minutos de inatividade acontece com o usuário já fora do site ou com aba fechada — é tecnicamente impossível disparar via GTM Client-Side com precisão. O backend já dispara `CheckoutAbandoned` via `markAbandonedJourneys(30)` + `/api/cron/process-tracking` diretamente para Meta CAPI e GA4 MP.
- **Procedimento de Teste:** Executar `/api/cron/process-tracking` com jornada de checkout inativa > 30 min e verificar envio CAPI `CheckoutAbandoned`.

---

## 4. Verificação Google Search Console (`TAG_MANAGER` vs DNS)

### Causa Raiz do Erro HTTP 400 (`The necessary verification token could not be found on your site`)
- A verificação do Google Search Console pelo método **`TAG_MANAGER`** realiza uma requisição HTTP estática à página inicial (`https://europcar.com.br/` / `https://www.europcar.com.br/`) e inspeciona o **HTML inicial entregue pelo servidor (SSR)** buscando:
  1. O snippet JavaScript oficial do contêiner (`GTM-WBGKGQJ6`) dentro de `<head>`;
  2. O bloco `<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-WBGKGQJ6" ...></iframe></noscript>` **imediatamente após a abertura do `<body>`**.
- Antes da correção, `src/app/layout.tsx` não renderizava o GTM em SSR; o GTM era carregado apenas após a hidratação React no cliente via `useEffect` + `fetch('/api/tags')` em `src/components/GoogleTags.tsx`, resultando em **0 ocorrências de `GTM-WBGKGQJ6` no HTML inicial**.

### Correção Aplicada (Compatível com Anti-Skimmer e LGPD)
1. **`src/middleware.ts`:** propaga `x-europcar-pathname` no header da requisição interna.
2. **`src/lib/tracking/config.ts` (`shouldInjectSsrGtm`):** regra *fail-closed* que habilita SSR apenas em páginas públicas elegíveis e bloqueia `/checkout`, `/pagar`, `/pix-retry`, `/painel` e `/api`.
3. **`src/app/layout.tsx`:** emite em SSR (somente nas páginas públicas):
   - No `<head>`: `gtag('consent', 'default', ...)` restritivo (Consent Mode v2) seguido imediatamente pelo snippet oficial `GTM-WBGKGQJ6` (`data-gtm-id="GTM-WBGKGQJ6"`).
   - Imediatamente após `<body ...>`: o bloco `<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-WBGKGQJ6" ...></iframe></noscript>` sem nenhum elemento intermediário.
4. **`src/components/GoogleTags.tsx`:** detecta `script[data-gtm-id]` e `window.google_tag_manager[gtmId]` antes de injetar qualquer script, garantindo **zero duplicidade** mesmo mantendo compatibilidade com `/painel/tags`.
5. **Domínios com e sem `www`:** tanto `https://europcar.com.br/` quanto `https://www.europcar.com.br/` respondem diretamente com `HTTP/2 200` passando pelo mesmo `middleware.ts` e `RootLayout` — ambos entregam exatamente o mesmo HTML com `GTM-WBGKGQJ6`.

### Recomendação Operacional (Search Console & DNS)
- **Propriedade Prefixo de URL (`https://europcar.com.br/` ou `https://www.europcar.com.br/`):** passa a ser verificável diretamente via **`TAG_MANAGER`** após o deploy desta branch em produção.
- **Propriedade de Domínio (`sc-domain:europcar.com.br`):** o Google Search Console **não aceita** método `TAG_MANAGER` para propriedades de domínio (exige obrigatoriamente registro **TXT no DNS**). Adicionalmente, caso o Search Console ainda retorne restrição de usuário ou proxy/CDN cache em `TAG_MANAGER`, o **TXT no DNS** é a alternativa definitiva e recomendada pela documentação oficial do Google por cobrir simultaneamente `europcar.com.br`, `www.europcar.com.br` e todos os subdomínios, independente de cache ou scripts.

