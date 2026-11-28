---
status: accepted
date: 2026-11-28
---
# ADR-0076: Contrato por etapa do motor e diagnóstico de falha na auditoria (24K-132)

Complementa os ADRs 0066 (telemetria por chamada), 0069 Estratégia (repetição por etapa e reparo guiado) e 0072 (comitês). Não muda a regra de privacidade: a auditoria continua sem conteúdo gerado, sem valor recusado e sem resposta bruta do modelo.

## Contexto
Execução real de 28/11 no Credaz: o redator do Comitê falhou três vezes com `mesa_invalida:ponto_desconhecido`. A linha de auditoria dizia o código e nada mais: faltavam a rodada, o id recusado, a chamada, a duração e o que fazer. A telemetria cortava em 8 chamadas por passo (a etapa `comite` faz até 69) e `tokensDeSaida` saía como `[redigido]`.

## Decisão
1. **Contrato por etapa** em `domain/contratoDoMotor.ts` (`CONTRATOS_DO_MOTOR`): para cada etapa, responsável, o que recebe, o que entrega, para quem passa e onde grava. É a fonte única de quem entrega o quê; mudar o encadeamento do motor muda este arquivo e o teste de encadeamento.
2. **Diagnóstico de falha** (`diagnosticoDaFalha`): a linha `strategy.run.step` de `adiada` e de `falhou` passa a levar `diagnostico` com `classe`, `onde` (etapa, responsável e tarefa), `porque` e `comoCorrigir`, mais `chamada` (chave de idempotência sem o id da execução) e `duracaoMs` da etapa. Falha sem regra no catálogo vira `nao_classificada` e aponta onde acrescentar a regra.
3. **Detalhe da mesa preservado, sem valor do modelo**: `falhaDaMesa` grava `problemas` com `mesa:<código>:<posição>` (rodada e onde: `divergencia`, `membro`, `reageA`, `esperadaN`), nunca o id ou a chave que o modelo escolheu (`detalheSeguroDaMesa`); `motivoDoComite` deixa de descartar `problemas` e `truncada`.
4. **Telemetria por chamada** ganha `chamada`, `duracaoMs` e `resultado` (`ok` ou `falha`); o teto sobe de 8 para 24 chamadas por passo.
5. **Exceção do executor** deixa de virar `ia_falha` mudo: o motivo passa a ser `ia_excecao:<nome>` só para nomes de lista fechada (`AbortError`, `TimeoutError`, `APICallError`, `RetryError`, `FetchError`), `ia_excecao_interna:<nome>` para `TypeError`, `RangeError`, `ReferenceError` e `SyntaxError` (bug de programação, classe `bug_interno_no_executor`) e `ia_excecao:outra` para o resto; nunca mensagem nem stack.
6. **Tarefa e chamada da falha** ficam dentro da própria `FalhaDaEtapa` (`tarefa`, `chamada`), preenchidas onde a IA é chamada, e não em estado compartilhado: com o comitê em paralelo e vários passos por reserva, o estado compartilhado apontaria a chamada errada. Falha que não passa pela IA sai sem tarefa.
7. **Redator de logs**: `tokensDeSaida`, `tokensDeEntrada`, `tokensMaximos` e `tetoDeSaida` passam a sair com o número quando o valor é numérico. Qualquer outra chave com `token` e qualquer valor não numérico continuam `[redigido]`.
8. **Mesa do comitê**: `pontoId` de divergência que não é ponto dos membros citados é descartado (campo opcional, sem uso na síntese) em vez de derrubar a etapa; a contagem vai para `pontosDeDivergenciaDescartados` no passo. A instrução da mesa manda omitir o campo na dúvida. As demais violações da mesa continuam falhando.

## Consequências
- Cada falha diz onde, por quê e como corrigir sem repetir a execução.
- O reparo guiado (`corrigir`) ainda cobre só a redação; estendê-lo a comitê, juiz e ajuste fica como próximo passo.
- Valor recusado e resposta bruta continuam fora da auditoria; guardá-los pede decisão do dono e novo adendo.

## Riscos residuais
- O catálogo de diagnóstico casa por texto do motivo; motivo novo sem regra aparece como `nao_classificada`.
- Teto de 24 chamadas aumenta o tamanho da linha de auditoria nas etapas longas; não há limite de tamanho do `metadata` no banco, mas convém medir em produção.
