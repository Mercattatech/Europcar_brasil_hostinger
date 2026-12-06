# Procedimento de Rollback Imediato

A arquitetura foi projetada para permitir **desligamento em segundos sem deploy de código** e **reversão segura de código sem perda de reservas**.

## Nível 1 — Kill Switch Instantâneo (Sem Redeploy, < 30 segundos)
Alterar variáveis de ambiente no painel da hospedagem (Coolify / Hostinger) e reiniciar o container:
- **`TRACKING_ENABLED=false`**: interrompe imediatamente todos os envios para Meta CAPI e GA4 MP (outbox registra `SKIPPED`).
- **`TRACKING_DRY_RUN=true`**: mantém log interno para diagnóstico sem nenhuma chamada HTTP externa.
- **`META_CAPI_ENABLED=false`** ou **`GOOGLE_TRACKING_ENABLED=false`**: desliga seletivamente apenas uma plataforma.

## Nível 2 — Rollback via Git / Pull Request
1. Reverter o merge commit na branch de deploy (`git revert <commit_hash>`) mantendo o código do checkout intacto.
2. **Banco de Dados:** as tabelas `TrackingEventOutbox` e `TrackingAttribution` são puramente aditivas e **não alteram nenhuma coluna** de `LocalReservation`, `User`, `CustomerJourney` ou `PaymentLink`. Portanto, **não há necessidade de rollback destrutivo de banco** ao reverter código da aplicação.
