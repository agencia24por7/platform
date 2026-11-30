---
status: accepted
date: 2026-11-30
---
# ADR-0079: Retomada da execução do Strategy Plan na etapa em que parou, com validade configurável (24K-136)

Complementa os ADRs 0065 (§9, execução do agente), 0069 e 0076. A migração é a 0159. Pedido do dono do produto em 2026-11-30: "Tentar de novo" não deve voltar ao início quando a execução falha, a retomada é configurável na UI e vale por 10 dias.

## Contexto
Medido em produção em 2026-11-30 (leitura em `core.strategy_plan_runs` e `core.ai_usage`): o plano da Credaz teve 9 execuções em 3 dias, todas terminadas em `falhou` ou `cancelada`, a maioria na etapa `ajustar`. Cada "Tentar de novo" criava uma execução nova com outro `agent_run_id` e refazia redação e comitê (cerca de 70 chamadas e 12 minutos), embora a execução anterior já tivesse gravado a versão rascunho, os pareceres e as deliberações.

O banco não deixa uma execução nova adotar esse trabalho: parecer, ajuste e gate de uma versão precisam ter o mesmo `agent_run_id` para a versão ser proposta (0145), e toda escrita do agente exige uma execução `rodando` com aquele `agent_run_id` (0147 e 0153). Afrouxar isso mudaria uma invariante de segurança de várias migrações.

## Decisão

### 1. Retomar a mesma execução
- "Tentar de novo" em uma execução `falhou` (erro repetível) ou `cancelada` de `criar` leva a mesma linha de volta a `pendente`, na mesma etapa, rodada e `tentativas`, com `falhas` zeradas e `erro_codigo` e `lease_until` nulos. O `agent_run_id` não muda.
- A retomada interna que já existia passa a valer: a redação pula se a execução já gravou versão (`versoesDaExecucao`) e o comitê reaproveita as deliberações e pareceres gravados (`deliberacoesDaVersao`, `eventosDaVersao`). Nenhuma invariante do banco muda.
- Regras que já valiam para repetir continuam: sem execução ativa, só a última execução do plano, erro repetível (`erroRepetivel`), nunca `corrigir_gate`, `criar` só se nenhuma versão é de pessoa ou vigente, `ajustar` e `revisar` só se a base é a mesma (`base_mudou`).
- `ajustar` que já gravou o próprio rascunho também se retoma: a base aceita é a versão aberta cujo `agent_run_id` é o da execução e que supersede a versão base do pedido. Rascunho de outra execução segue recusando com `base_mudou`.
- Fora da regra de retomada, "Tentar de novo" cria execução nova como antes (§3).

### 2. Configuração por organização
- `core.ai_settings.estagio_ligado` (padrão `true`) e `estagio_validade_dias` (1 a 90, padrão 10), editáveis em `/config/ia` ("Retomar execução do plano") por owner ou admin. O gatilho `ai_settings_estagio_escrita` impõe o papel e `app.user_id` (molde do ADR 0078 §10); o serviço do módulo `ia` impõe o mesmo e audita `ia.retomada_definida` só com número e booleano.
- Não existe preferência por usuário no sistema: a configuração é da organização, como os tetos de IA e da pesquisa.

### 3. Validade e quando recomeça do zero
- A validade conta de `created_at` da execução. Depois de `estagio_validade_dias` dias sem concluir, a próxima execução é criada do zero, com `agent_run_id` novo.
- Também recomeça do zero: retomada desligada, execução com mais de 14 reservas (`MAXIMO_DE_RESERVAS_PARA_RETOMAR`, para sobrar folga ao teto de 20 do worker), etapa `fim`, erro não repetível.
- Se o banco recusar a retomada (validade vencida no intervalo, plano removido), o serviço cai para a execução nova.
- **Membro com recorte de clientes nunca retoma.** A política de `core.ai_settings` só mostra a linha a quem tem `app.client_ids = '*'`; para os demais a configuração seria invisível e o padrão (ligada, 10 dias) passaria por cima de um "desligada" da organização. O gatilho recusa (falha fechada) e o serviço cria execução nova.

### 4. Banco (migração 0159)
- `strategy_plan_run_atualizacao` ganha uma exceção, e só ela, para estado final: pessoa com papel owner, admin ou operator, sem recorte de clientes, leva a última execução do plano que `falhou` (erro repetível, kind diferente de `corrigir_gate`, etapa diferente de `fim`, no máximo 14 reservas) ou que foi `cancelada` (só `criar`) a `pendente`, mudando apenas `status`, `falhas` (para 0), `erro_codigo` e `lease_until` (para nulos), com plano não removido, retomada ligada e idade dentro da validade. O worker não ressuscita execução. O resto do gatilho é o da 0147, sem mudança. `GRANT UPDATE (status, erro_codigo, falhas, lease_until)` ao papel do app (antes só `status`).
- O índice `strategy_plan_runs_uma_ativa` continua impedindo duas execuções ativas por plano.

### 5. Contagem de repetições
- O serviço grava `strategy.run.step` com `status: 'retomada'` (etapa e rodada da execução) ANTES de retomar e de forma estrita: se a gravação falha, não retoma e cria execução nova. Depois grava `strategy.run.resumed`. Como a retomada zera `falhas`, o motor lê o estado da etapa na auditoria também quando `tentativas > 1`, para a correção da última falha chegar ao primeiro passo retomado. `estadoDaEtapaNaAuditoria` passa a contar repetições só depois da última retomada da etapa e rodada, e a entregar à correção os problemas da última falha. Sem isso a execução retomada falharia no primeiro erro transitório por já ter gasto a cota de repetições.

### 6. Juiz
- O esquema do juiz aceita até 12 refs em `prova` e `conferirVereditos` entrega as 3 primeiras que existem no pacote; a instrução continua dizendo "até 3". Antes, um veredito com mais de 3 provas reprovava os 45 vereditos (`vereditos.N.prova too_big`).

## Consequências
- "Tentar de novo" depois de falha no `ajustar` ou nos Gates deixa de refazer redação e comitê: continua da etapa que parou.
- O custo da retomada é o da etapa restante. A medição por etapa (`uso`, ADR 0076 §4) soma na mesma execução.

## Riscos aceitos e não verificados
- **Brain mais novo que o rascunho.** A versão retomada pode ter sido redigida com um pacote do Brain anterior. O limite de 10 dias e o botão de desligar são a mitigação; não há comparação de hash do pacote.
- **Chamada em voo no cancelamento.** Cancelar não interrompe a chamada de IA já enviada (até o fim do passo, 90 s por chamada); o resultado é descartado pela ficha. A retomada reaproveita só o que foi gravado.
- **`ia_usage` em `reservada`.** Uma chamada interrompida por reinício do app (observado em 2026-11-30 às 14:55Z) fica `reservada` e pode contar no teto diário até a reconciliação. Não verificado.
- **Juiz `unavailable`.** Em 24 h, 7 chamadas do juiz terminaram `unavailable` (média 38 s, 0 token) com `gemini-3.1-pro-preview`. Causa não diagnosticada; independe desta decisão.

## Rollback
Voltar a imagem anterior: "Tentar de novo" volta a criar execução nova. A migração fica (as colunas e a exceção do gatilho não são usadas pela imagem anterior; uma execução retomada e ainda `pendente` é processada normalmente por ela).
