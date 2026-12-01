---
status: accepted
date: 2026-11-30
---
# ADR-0080: A saída do juiz é normalizada, não rejeitada, quando o excesso é corrigível sem ambiguidade (24K-136)

Complementa os ADRs 0076 e 0079. Corrige uma regressão da correção "juiz tolerante a provas longas" do 0079.

## Contexto
Medido em produção em 2026-11-30 (leitura em `audit.audit_log`, `core.ai_usage` e `core.strategy_plan_runs`): depois da retomada, a execução `a1903d12` voltou à etapa `ajustar` e falhou em todas as tentativas do juiz com `ia_saida_invalida`, motivo `esquema:raiz:custom`, mensagem "Veredito acima do tamanho máximo.". O modelo respondia (`finishReason: stop`, cerca de 6 mil tokens de saída) e o código recusava a resposta.

A causa era a regra do esquema que limitava a resposta bruta a 16.384 bytes. O limite existe porque `strategy_plan_events.payload` tem `CHECK (pg_column_size(payload) <= 16384)` (migração 0143). Mas ele era aplicado antes do corte das provas para 3, e o esquema passou a aceitar até 12 provas por veredito. Com até 45 vereditos, uma resposta legítima passava de 16 KB. O modelo não conhecia a regra: ela só rodava localmente, depois da chamada.

## Decisão
1. O esquema da saída do juiz valida só os limites por campo (motivo até 160 caracteres, até 12 provas lidas, até 45 vereditos). A regra de tamanho total sai dele.
2. O limite de 16.384 bytes passa a valer sobre o que se grava. `conferirVereditos` corta a prova para 3 e `caberNoTamanhoDoEvento` retira provas dos últimos vereditos, só até caber. Sem prova, o pior caso (45 vereditos) tem cerca de 14,4 KB e cabe.
3. O prompt do juiz declara os limites reais: até 3 provas, as mais fortes; lista vazia quando não houver; no máximo 45 vereditos; resposta curta. O teste de contratos confere.
4. Princípio: quando o excesso da saída do modelo se corrige sem mudar o sentido (cortar lista, retirar campo opcional), normaliza-se. Rejeita-se só o que exigiria inventar ou reescrever conteúdo.

## Consequências
- Uma resposta longa do juiz deixa de derrubar a etapa `ajustar`. Uma prova pode ser descartada em vereditos do fim da lista; o veredito e o motivo nunca mudam.
- `esquemaAjuste` e `esquemaParecer` ainda recusam a resposta bruta acima de 16 KB. Eles não admitem corte determinístico sem alterar o texto das decisões; a defesa deles é o prompt declarar o limite. Fica como acompanhamento, sem mudança aqui.
- Teste de regressão em `juiz.test.ts`: 45 vereditos com 12 provas cada passam no esquema e a conferência entrega um evento dentro do teto.
