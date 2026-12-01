# Release: conciliação da Credaz lê também o formulário v2

Roteiro do ADR 0034 para o merge de `dev` em `main`. A aplicação do fluxo segue o ADR 0053.

## O que entra
- `n8n/workflows/clientes/credaz/conciliacao-leads.json` (PR #250): a conciliação de hora em hora passa a listar os leads de dois formulários da Página Credaz (`2394588564644506`, o atual, e `1100619493022566`, o v2 das campanhas de dezembro). Cada lead leva o `form_id` devolvido pela Meta.
- Este roteiro.

## O que não muda
- Sem migração, infra, BigQuery, variável de ambiente nem código do app.
- Os outros três fluxos da Credaz e os dois da agência ficam iguais. Antes do PR, `main` e `dev` foram conferidos nó a nó contra a produção nos quatro fluxos da Credaz.
- O subfluxo "Credaz · Lead Meta → RD" não muda e continua ignorando lead já processado.

## Antes de mergear (agente)
1. `qualidade`, `testes` e `smoke` verdes no head do PR de release.
2. `git diff origin/main..origin/dev --stat`: só o JSON da conciliação e este roteiro.
3. O token de produção lê `/leads` dos dois formulários. Conferido em 30/11: o v2 tem 0 leads, então a primeira execução não reprocessa leva antiga.

## Depois do deploy
1. O passo "Aplicar fluxos do n8n de clientes e da agência" do `deploy.yml` termina verde e lista a conciliação como alterada.
2. No n8n, "Credaz · Conciliação de leads (de hora em hora)" mostra o nó "Formulários de lead" antes de "Listar leads do formulário" e segue publicado.
3. Na hora cheia seguinte não chega alerta de falha do "24/7 · Alertas de falha". Os fluxos da Credaz não guardam execução (`saveData*: none`), então o alerta é o sinal.

## Reversão
- Reverter o PR #250 em `dev` e fazer nova release. O deploy reaplica o JSON anterior.
- Emergência: o script de aplicação guarda o JSON anterior de cada fluxo no diretório de backup antes do `PUT` (ADR 0053), e ele pode ser restaurado.
