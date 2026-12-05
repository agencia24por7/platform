# Release: repositório só n8n e coletor da Credaz (ADR 0089, fase 2)

Acompanha o merge `dev` → `main`. Segue o ADR 0034. Sem migração de banco e sem corte destrutivo.

## O que entra

- `main` passa a conter só o n8n e o que é dele. O projeto completo está preservado na branch `arquivo/orla-app` (criada de `main` em `508155d`, antes deste merge).
- `ci.yml` com os jobs `qualidade` e `integracao`; `deploy.yml` só do n8n (não recria o `n8n-postgres`, não apaga volume, não sobe o proxy sem `N8N_VIRADA=true`).
- Fluxos da Credaz e da agência exportados do n8n novo, coletor diário (Meta + RD para Google Sheets) e o log de eventos enviados no fluxo RD→Meta.
- Terraform: habilita `sheets.googleapis.com`. `plan` revisado no PR: nenhum recurso é destruído.

## Alvo e precondição

- Alvo: projeto `tria-platform`, VM `tria-producao-vm`, contêineres `n8n-app`, `n8n-postgres` e `n8n-proxy`.
- Precondição provada: os fluxos novos já foram aplicados no n8n de produção com backup (`bkp_wf_entity_20261205b`); `/opt/n8n/ambiente` existe na VM.
- O deploy recria só o `n8n-app` (segundos fora do ar; a Meta reenvia avisos e a conciliação de hora em hora recupera lacunas). `orla-app` e `orla-postgres` não são tocados: pará-los e apagar volumes pede confirmação nomeada em etapa própria.

## Como desfazer

Reverter o merge em `main` e rodar o deploy. Para os fluxos, restaurar `nodes` e `settings` de `bkp_wf_entity_20261205b` e reiniciar o `n8n-app`. A API do Sheets habilitada não precisa ser desfeita.

## Depois do deploy (nesta ordem, cada passo com relato)

1. Conferir `n8n-app` saudável, webhooks da Credaz respondendo e fluxos ativos.
2. Com a API do Sheets habilitada, aplicar o coletor com a credencial real e rodar o backfill.
3. Publicar o coletor (agenda diária às 06h).
4. Etapa separada, com confirmação nomeada: remover do Terraform os recursos exclusivos do app e parar `orla-app` e `orla-postgres`.
