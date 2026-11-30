---
status: accepted
date: 2026-11-30
---
# ADR-0077: Sem teto de tokens de saída por etapa: vale o limite global da organização (24K-136)

Supera em parte o ADR 0063 §7 (teto de tokens de saída por tarefa) e o ADR 0064 (reserva de tokens calculada a partir desse teto). Complementa o ADR 0076. Sem migração.

## Contexto
- Cada tarefa de IA declarava um teto de tokens de saída (de 200 a 8.000) e o motor do Plano repetia o número em `ORCAMENTO_DA_IA`, com um fator elástico de 1,6 na repetição só de `strategy_plan`.
- Em produção, em 2026-11-30, o juiz do Comitê (4.500 tokens) recebeu até 45 pontos, cortou a saída por tamanho três vezes seguidas com o mesmo teto e derrubou a etapa `ajustar`. O esquema do Production Director também aceita mais do que os 8.000 tokens do seu teto.
- O dono do produto decidiu que a etapa não deve limitar tokens: o limite é o global da organização, definido pelo cliente em `/config/ia` (chamadas e tokens por dia).

## Decisão
1. `Orcamento` da tarefa passa a ter só `passos` e `tempoMs`. `tokensDeSaida` sai de `Orcamento`, de `TETO_DO_ORCAMENTO`, das tarefas internas, de `ORCAMENTO_DA_IA` e de `PedidoDeIA.orcamento`. `TETO_ELASTICO_DE_SAIDA`, `FATOR_ELASTICO_DE_SAIDA` e a ramificação elástica do motor deixam de existir.
2. A porta do AI SDK não envia `maxOutputTokens`: vale o máximo do próprio modelo. O tempo por chamada e o número de passos continuam, porque protegem a execução e não o conteúdo.
3. O limite global é o único teto de custo: `core.ai_settings` (chamadas e tokens por dia, definidos pelo `owner`) com a reserva e a contagem do ADR 0064, que não mudam.
4. A reserva de tokens por chamada vira uma constante contábil, `RESERVA_DE_SAIDA_POR_PASSO` = 16.000, multiplicada pelos passos da tarefa, e é sempre limitada à folga que o teto do cliente ainda deixa (`reservaDentroDoTeto`). A chamada só é bloqueada quando o teto diário de tokens já foi atingido (`bloqueioDoDia`); nenhum piso é imposto ao teto que o cliente define. A reserva é trocada pelo consumo real quando a chamada termina.
5. Chamada que falha e já tinha saída medida (corte por tamanho, resposta inválida) passa a registrar esses tokens de saída: o livro conta o maior entre a reserva e o medido, e sem essa medida o consumo real de uma saída sem teto ficaria invisível. Falha sem medida (tempo esgotado, fornecedor fora) continua contando a reserva.
6. Saída cortada pelo limite do próprio modelo continua sendo `saida_invalida` com `[saida:truncada]`. A repetição da etapa segue pedindo concisão ao modelo (`corrigir`), sem mudar teto nenhum.
7. A telemetria da chamada perde o campo `tetoDeSaida` (não há teto a comparar).

## Consequências
- Nenhuma saída é cortada por um número escolhido no código; um plano grande, um juiz com muitos pontos ou um Production Director com 12 entregáveis cabem se o modelo os comporta.
- Uma chamada que falha sem medida conta 16.000 tokens por passo no teto do dia (antes, o teto da tarefa: de 200 a 8.000), limitado à folga restante. Com o teto padrão de 2 milhões por dia isso pesa mais; a organização que quiser outro limite o define em `/config/ia`.
- O teto diário é aproximado sob concorrência: chamadas simultâneas perto do teto podem, juntas, gerar mais que a folga restante, e o excesso é só o que elas geram além da reserva, limitado pelo tempo da chamada (115 s no máximo) e pelo máximo do modelo. O estouro é da própria organização; a trava continua por organização.
- Custo por chamada não tem mais um limite superior no código: um modelo que gere texto sem parar só é contido pelo máximo do modelo, pelo limite de tempo (115 s no máximo) e pelo teto diário.

## Não verificado
- Quantos tokens cada etapa passa a gerar em plano real sem o teto; medir pelo campo `uso` e por `core.ai_usage` no primeiro plano depois do deploy.
- Quanto o fornecedor cobra por saída gerada quando a chamada é abortada por tempo: o livro não tem a medida e conta só a reserva.
- Modelo da Anthropic desconhecido do SDK cai em 4.096 tokens de saída por padrão e corta de novo; os modelos em uso hoje são do Google.
- Se algum fornecedor exige um máximo de saída explícito: o AI SDK aplica o padrão do modelo quando o campo falta; o fornecedor em uso hoje é o Google (Gemini).

## Rollback
Voltar a imagem anterior. Não há migração nem dado a desfazer.
