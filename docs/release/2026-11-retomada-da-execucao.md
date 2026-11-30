# Release: retomada da execução do Strategy Plan e juiz tolerante a provas longas (ADR 0079, 24K-136)

Acompanha o merge `dev` → `main` que carregar a 24K-136 (retomada). Segue o ADR 0034; não altera a ordem das camadas de infra dos outros roteiros.

## O que entra

- **Retomada na etapa em que parou:** "Tentar de novo" em uma execução `falhou` (erro repetível) ou `cancelada` de `criar`, dentro da validade, leva a mesma execução de volta a `pendente` na mesma etapa, sem refazer redação nem comitê. Fora da validade, desligada ou perto do teto de reservas, cria execução nova como antes.
- **Configuração em `/config/ia` ("Retomar execução do plano"):** ligada ou desligada e validade em dias (1 a 90, padrão 10). Por organização; muda owner ou admin.
- **Juiz:** o esquema aceita até 12 refs em `prova` e entrega as 3 primeiras que existem no pacote, em vez de reprovar os 45 vereditos por `prova too_big`.
- **Também na `dev` e ainda fora da `main`:** `4e56ef7`, prazo do ator do Apify de 80 para 100 s (24K-120). Sem migração.

## Migração (aditiva, não entra em `db/corte-gate.txt`)

`0159_strategy_retomada_da_execucao`:
- `core.ai_settings`: colunas `estagio_ligado` (padrão `true`) e `estagio_validade_dias` (padrão 10, 1 a 90) e o gatilho `ai_settings_estagio_escrita` (owner ou admin).
- `core.strategy_plan_run_atualizacao()` é substituída por inteiro: igual à da 0147, mais uma exceção para a pessoa (owner, admin ou operator) levar `falhou` ou `cancelada` a `pendente`, só em `status`, `falhas`, `erro_codigo` e `lease_until`, dentro das regras do ADR 0079 §4.
- `GRANT UPDATE (status, erro_codigo, falhas, lease_until)` ao papel do app na tabela de execuções (antes só `status`).
- Não há `DROP`, `TRUNCATE` nem `DELETE`. Banco novo ou existente: `migrar.sh` aplica na transação com a linha do livro-razão; o pre-flight lista as pendentes e tira o `pg_dumpall` antes.

## O que não muda

- Nenhuma execução existente muda sozinha: a retomada só acontece quando uma pessoa clica "Tentar de novo".
- Sem segredo novo, sem variável de ambiente, sem mudança de infra, de n8n ou de BigQuery.
- A imagem anterior roda no esquema novo.

## Depois do deploy (humano)

1. Smoke do `deploy.yml` verde. Conferir que `/config/ia` mostra a seção "Retomar execução do plano" ligada, com 10 dias.
2. Plano de teste da Credaz (`/clientes/663192d0-…/estrategia/2e45a758-…`): a última execução está `cancelada` na etapa `ajustar`, criada em 2026-11-30. "Tentar de novo" deve levar a mesma execução a `pendente` e retomar no `ajustar`, sem refazer redação e comitê. Observar em Auditoria: `strategy.run.resumed` e, no passo seguinte, `strategy.run.step`.
3. Se o `ajustar` falhar de novo por `unavailable` do juiz, o modelo `gemini-3.1-pro-preview` é a suspeita (7 chamadas `unavailable` em 24 h, média de 38 s, 0 token): trocar o modelo do `juiz` em `/config/ia`, sem novo release.

## Reversão

- Parar só a retomada: `/config/ia`, "Retomar execução do plano" em Desligada. "Tentar de novo" volta a criar execução nova.
- Imagem anterior: volta o comportamento antigo. Uma execução retomada e ainda `pendente` é processada normalmente.
- A migração é aditiva e fica; desfazê-la (remover colunas e restaurar o gatilho da 0147) exige decisão humana (ADR 0034 §6).

## Não verificado antes deste release

- `ia-modelos` e `strategy-juiz-correcao-lacunas` (integração) exigem app e porta publicada e não rodaram localmente; o CI `integracao` os cobre.
- O rascunho retomado pode ter sido redigido com um pacote do Brain mais antigo (ADR 0079, riscos aceitos).
- Causa do `unavailable` do juiz.
