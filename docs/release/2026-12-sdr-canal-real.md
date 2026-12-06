# Release: SDR com o canal real do WhatsApp (ADR 0034)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- Os fluxos `24/7 · SDR · Atendimento (WhatsApp)` e `24/7 · SDR · Agendar reunião` passam a usar o canal `01A2470B078E754AA4C8208356B931D3` do Z-API Omni (WhatsApp de teste +55 81 99141277) no lugar do marcador `CANAL_PENDENTE`. Só essa linha muda nos dois arquivos.

## Alvo e precondição

- Alvo: os workflows `SdrAtendimento0001` e `SdrAgendarReun001`, pelo `scripts/n8n-aplicar-clientes.mjs` (`N8N_APLICAR_FLUXOS=true`).
- Precondição provada: gerador `n8n/geradores/sdr.py` e `npm test` verdes (77); credencial "24/7 · Z-API Omni" com o token do canal novo, validada no endpoint de envio (resposta 400 de validação com corpo vazio, nada enviado); `qualidade` e `integracao` verdes.
- Os fluxos continuam inativos depois do deploy. A ativação é um passo à parte, depois do webhook do Omni cadastrado e de um teste de conversa.

## Como desfazer

Reverter o merge e rodar o deploy; o script guarda o JSON anterior em `/var/backups/tria-n8n`. Os fluxos estão inativos: desativar é suficiente se já tiverem sido ativados.

## Depois do deploy

1. Conferir no log da aplicação que os dois fluxos saíram "ok".
2. Cadastrar o webhook no Omni, ativar o atendimento e testar uma conversa real.
