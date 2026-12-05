# Release: SDR no n8n, coletor resiliente e API do Google Agenda (ADR 0034)

Acompanha o merge `dev` → `main`. Sem migração de banco e sem corte destrutivo.

## O que entra

- Fluxos `24/7 · SDR · Atendimento (WhatsApp)` e `24/7 · SDR · Agendar reunião`, inativos (ids no manifesto). Já importados no n8n de produção, também inativos.
- Coletor diário da Credaz com retomada, trava, expansão de capacidade da planilha e eventos recebidos pela Meta.
- Terraform: habilita `calendar-json.googleapis.com`. `plan` do PR #284: nenhum recurso destruído.

## Alvo e precondição

- Alvo: projeto `tria-platform` (API do Agenda) e `n8n-app` na `tria-producao-vm`.
- Precondição provada: CI `qualidade` e `integracao` verdes no head; os fluxos já estão no n8n de produção, inativos, com backup das definições anteriores (`bkp_wf_entity_20261205c`).
- O deploy recria só o `n8n-app`; não toca `n8n-postgres` nem volumes.

## Como desfazer

Reverter o merge em `main` e rodar o deploy. Os fluxos do SDR estão inativos: apagá-los no n8n não afeta nada. A API habilitada não precisa ser desfeita.

## Depois do deploy

1. Conferir `n8n-app` saudável e fluxos da Credaz ativos.
2. Autorizar a credencial do Google Agenda no n8n (passo do humano) e testar o SDR antes de ativar.
