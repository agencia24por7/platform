# Release: negociação perdida da Credaz enviada à Meta

Roteiro do ADR 0034 para o merge de `dev` em `main`. A aplicação do fluxo segue o ADR 0053.

## O que entra
- `n8n/workflows/clientes/credaz/rd-para-meta-conversoes.json`, nó "Montar evento da Meta": negociação marcada como perdida no RD (`win: false`) passa a enviar o evento `Perdido` à API de Conversões, com `event_time` = `closed_at`. O motivo da perda **não** é enviado, por decisão da agência em 02/12.
- Perda com `closed_at` de mais de 6 dias não é enviada (`perda_antiga`): a Meta recusa evento com mais de 7 dias, e o erro viraria alerta de falha. Isso cobre as 11 perdidas antigas, caso sejam editadas.
- Objetivo: o funil de CRM no Gerenciador de Eventos passa a enxergar o status "Perdido", e lead perdido deixa de contar como lead em aberto.

## O que não muda
- Sem migração, infra, BigQuery, variável de ambiente nem código do app.
- Eventos de etapa, `Purchase` com valor e a deduplicação por `negociação:evento` ficam iguais. Cada negociação manda `Perdido` uma vez só.
- Negociação fora de anúncio e WhatsApp sem telefone continuam ignorados, como antes.

## Antes de mergear (agente)
1. `qualidade`, `testes` e `smoke` verdes no head do PR de release.
2. `git diff origin/main..origin/dev --stat`: só o JSON das conversões e este roteiro.

## Depois do deploy
1. O passo "Aplicar fluxos do n8n de clientes e da agência" fica verde.
2. Teste ponta a ponta (humano, no RD): criar uma negociação com nome começando por "Teste" e fonte Digital, e marcá-la como perdida com qualquer motivo. Em "Eventos de teste" do conjunto de dados da Credaz deve aparecer `Perdido`. Depois, apagar a negociação de teste.

## Reversão
- Reverter o PR em `dev` e fazer nova release. O deploy reaplica o JSON anterior.
