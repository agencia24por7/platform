# Release: Credaz RD → Meta trava o reenvio pelo log, com reserva (ADR 0095)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- PR #343 (ADR 0095): o fluxo `Credaz · RD → Meta (conversões)` deixa a memória interna do n8n e trava o reenvio pelo log `eventos_enviados`, com reserva antes de enviar (`reservado:<execução>`), espera de 1 s, comparação pelo menor `id`, `descartado:<execução>` para quem perde e `ok:eventos_recebidos=<n>` para quem envia.
- Revisão do `security-reviewer` aplicada: a atualização localiza a linha pelo `status_http`, não pelo `id`; o nó do `ok` não tem `onError`.

## Alvo e precondição

- Alvo: workflow `iUGoUq53vrs8aQDO`, pelo deploy (`scripts/n8n-aplicar-clientes.mjs`, ADR 0053). O deploy não ativa fluxo.
- Precondição provada: `npm test` (161) e `npm run ambiente:verificar` verdes; `qualidade` e `integracao` verdes no head do #343. Só `rd-para-meta-conversoes.json`, seu teste e o ADR mudam.

## Como desfazer

Reverter o merge e rodar o deploy. A cópia anterior do fluxo fica em `/var/backups/tria-n8n/` na VM.

## Depois do deploy

1. Mover um card de teste ("TESTE…", vai com `test_event_code`) e conferir no log uma só linha para o `event_id`, com `status_http = ok:eventos_recebidos=1`. Linha que ficar `reservado:` num envio que deu certo indica que a atualização por `status_http` não casou: não apagar nem reenviar, avisar.
2. Mover o mesmo card de novo: nada deve ser enviado.
