# SEO Internacional e Hreflang (`pt-BR`, `en`, `es`)

## Arquitetura Implementada
- **Português (`pt-BR`):** `/`, `/aluguel-de-carros/*`, `/unidades/*`, `/guias/*` (foco: brasileiros alugando no Brasil e no exterior).
- **Inglês (`en`):** `/en`, `/en/car-rental/brazil`, `/en/car-rental/sao-paulo`, `/en/car-rental/rio-de-janeiro` (foco: estrangeiros alugando no Brasil com Passaporte, sem exigir CPF).
- **Espanhol (`es`):** `/es`, `/es/alquiler-de-autos/brasil`, `/es/alquiler-de-autos/sao-paulo`, `/es/alquiler-de-autos/rio-de-janeiro` (foco: turistas hispânicos no Brasil).
- **Preservação do `LanguageProvider`:** componente cliente preservado integralmente para a interface interativa do motor de reservas e checkout.

## Reciprocidade de `hreflang`
Controlada por `HREFLANG_MAP` em `src/lib/seo/catalog.ts` e emitida via Next.js `alternates.languages` (`pt-BR`, `en`, `es` e `x-default`). Nenhuma tag `hreflang` aponta para tradução inexistente. Não há redirecionamento forçado por IP ou `Accept-Language`.
