# Consentimento, Cookies e Conformidade LGPD

## 1. Modelo de Consentimento Implementado

- **Cookie Oficial v2:** `europcar_consent_v2` (validade 180 dias, `Path=/`, `SameSite=Lax`, `Secure` em HTTPS).
- **Espelho de Compatibilidade Legado:** `europcar_cookie_consent` (`accepted` | `rejected`) em `localStorage` e cookie.
- **Estado Inicial Padrão (antes de ação do usuário):**
  ```json
  {
    "version": "2.0",
    "essential": true,
    "analytics": false,
    "marketing": false,
    "decided": false,
    "source": "default"
  }
  ```

## 2. Integração Google Consent Mode v2

Antes de injetar qualquer script GA4 ou GTM fora de rotas protegidas, `src/components/GoogleTags.tsx` executa:
```js
gtag('consent', 'default', {
  ad_storage: 'denied',
  analytics_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  functionality_storage: 'granted',
  security_storage: 'granted',
  wait_for_update: 500
});
```
Quando o usuário interage com `CookieBanner.tsx` (*Aceitar todos*, *Apenas essenciais* ou *Personalizar → Salvar preferências*), `saveBrowserConsent` executa `gtag('consent', 'update', ...)` com os sinais granulares correspondentes.

## 3. Regras no Backend (Server-Side)

- `canDispatchForDestination(consent, destination)` verifica:
  - `decided === false`: bloqueia CAPI, GA4 MP e eventos verificados no browser (`CONSENT_NOT_DECIDED`).
  - `META_CAPI`: exige `consent.marketing === true` (`MARKETING_CONSENT_DENIED`).
  - `GA4_MP`: exige `consent.analytics === true` (`ANALYTICS_CONSENT_DENIED`).
- `revokeBrowserConsent()` permite revogação futura disparando atualização imediata de Consent Mode e bloqueando novos envios server-side para a sessão.
- **Nenhum erro ou ausência de consentimento impede ou atrasa o checkout ou criação de reserva.**
