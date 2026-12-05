# Release: coletor da Credaz a cada 3 horas e SDR com base de conhecimento (ADR 0034)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- Coletor da Credaz (PR #289): agenda a cada 3 horas no minuto 40 (fuso de Recife), etapas refeitas a cada rodada, trava de 150 min e limite de 2 h por execução. Motivo: o gasto do dia ficava congelado na leitura das 6h (R$ 333,63 na planilha contra R$ 384 na Meta).
- SDR (PRs #287 e #288): fluxos `24/7 · SDR · Atendimento (WhatsApp)` e `24/7 · SDR · Agendar reunião`, inativos, com base de conhecimento do site, RD CRM e Agenda. Gerador em `n8n/geradores/sdr.py`.

## Alvo e precondição

- Alvo: `n8n-app` na `tria-producao-vm`, pelo `scripts/n8n-aplicar-clientes.mjs` (ADR 0053).
- Precondição provada: `qualidade` e `integracao` verdes nos PRs; `security-reviewer` sem bloqueador no #289.
- O deploy recria só o `n8n-app`; não toca `n8n-postgres` nem volumes.

## Como desfazer

Reverter o merge em `main` e rodar o deploy. Os fluxos do SDR ficam inativos. O coletor volta à agenda diária das 6h.

## Depois do deploy

1. Conferir `n8n-app` saudável e o coletor da Credaz ativo com a agenda nova.
2. A primeira rodada sai no próximo minuto 40 de hora múltipla de 3. Conferir a linha de hoje na aba `meta_insights` e o gasto no dashboard.
3. Pendências conhecidas: `rd_funil_diario` pode manter contagem antiga de combinação que zerou no mesmo dia; falha persistente alerta até 8 vezes por dia.
