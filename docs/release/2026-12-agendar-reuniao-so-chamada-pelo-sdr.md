# Release: ferramenta de agendamento só chamada pelos fluxos do SDR (ADR 0094, ADR 0034)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- `n8n/geradores/sdr.py` e `sdr-agendar-reuniao.json`: `settings.callerPolicy = workflowsFromAList` e `callerIds` com os ids de `sdr-atendimento` e `sdr-chat-site`.
- `scripts/n8n-aplicar-clientes.mjs`: `callerIds` entra nas chaves de configuração comparadas na conferência do deploy.
- Teste em `tests/sdr-fluxos.test.mjs`.

## Alvo e precondição

- Alvo: o passo `Aplicar fluxos do n8n de clientes e da agência` do deploy, no fluxo `SdrAgendarReun001`. Precondição: `npm test` verde.
- Risco: se o n8n recusar `callerIds` na API, o deploy falha na conferência e restaura o JSON anterior (backup em `/var/backups/tria-n8n`), sem efeito em produção.

## Como conferir depois

1. Deploy verde e `callerPolicy`/`callerIds` presentes no fluxo vivo (conferência do próprio deploy).
2. Uma conversa de teste pelo site que marque reunião continua funcionando (os dois fluxos de conversa estão na lista).

## Como desfazer

Reverter o merge e rodar o deploy; a ferramenta volta a aceitar chamada de qualquer fluxo do mesmo dono.
