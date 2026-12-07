---
status: accepted
date: 2026-12-07
---
# ADR-0095: O fluxo RD → Meta da Credaz trava o reenvio pelo log de auditoria, com reserva antes de enviar

## Contexto

O fluxo `Credaz · RD → Meta (conversões)` decidia se um evento já tinha sido enviado olhando a memória interna do fluxo (`$getWorkflowStaticData('global').enviados`). O log `Credaz · eventos_enviados` só recebia gravação e nunca era consultado.

Entre 01/12 e 06/12/2026 o log registra 106 envios de `Perdido` para 59 negociações, e a Meta contou 113 eventos `Perdido`. Duas causas:

1. **Troca de servidor.** O fluxo foi recriado no n8n novo em 05/12 (ADR 0089) com a memória vazia. Os envios de 02 a 04/12 foram importados para o log (`status_http = migrado:memoria do n8n antigo`), mas o log não era trava. Às 11h54 de 05/12 o RD avisou de novo sobre 23 dessas negociações e o fluxo reenviou cada uma duas vezes.
2. **Execuções simultâneas.** O n8n lê a memória do fluxo no começo da execução e grava no fim. Dois avisos do RD com milissegundos de diferença (padrão visto nas negociações do formulário) passam os dois pela trava e enviam os dois. A gravação de uma execução pode ainda sobrescrever a da outra.

A Meta não desduplica eventos só de servidor com o mesmo `event_id`: a desduplicação documentada exige o par navegador + servidor, e a página diz que dois eventos de servidor consecutivos iguais não são descartados. Cada repetição conta, e infla o funil que a otimização por "leads de conversão" usaria.

## Decisão

1. A trava passa a ser o log `eventos_enviados`, pelo `event_id` (`rdcrm_<negociação>:<evento>`). Qualquer linha com o `event_id` (enviado, migrado ou reservado) impede novo envio.
2. Antes de enviar, a execução grava uma linha `status_http = reservado:<id da execução>`, espera 1 segundo para a gravação assentar, relê as linhas do `event_id` e só envia se a sua for a de menor `id`. É o mesmo padrão do fluxo `tarefas-por-etapa` (`Reservar etapa` → `Ver reservas` → `Sou o primeiro?`), com a espera a mais.
3. A execução que perde marca a própria linha como `descartado:<id da execução>`. A que envia atualiza a sua para `ok:eventos_recebidos=<n>`. As duas localizam a linha pelo `status_http` (`reservado:<id da execução>`, único por execução), nunca pela coluna de sistema `id`, que nenhum outro fluxo usa como filtro. O nó que grava o `ok` não tem `onError`: se falhar, o alerta de falha dispara.
4. A memória interna do fluxo deixa de ser usada.

## Riscos conhecidos e aceitos

- Se o envio à Meta falhar depois da reserva (as 3 tentativas do nó HTTP esgotadas), a linha fica `reservado:<execução>` e o evento não é reenviado sozinho. O fluxo de alertas de falha avisa; reenviar é apagar todas as linhas desse `event_id` no log (a reserva que falhou e as `descartado:`) e mover o card de novo no RD. Só `reservado:` sem execução em andamento indica falha; `descartado:` é a execução que perdeu a disputa.
- Se a atualização para `ok:` não casar linha nenhuma, o nó não dá erro. Por isso a primeira conferência depois do deploy é mover um card de teste e ver a linha virar `ok:`; uma linha `reservado:` de envio que deu certo seria lida como falha e levaria a reenvio duplicado.
- A nova tentativa do nó HTTP (`retryOnFail`) ainda pode duplicar se a Meta receber o evento e a resposta estourar o tempo. Vem de antes deste ADR e a reserva não cobre esse caso. Preferimos perder um evento com alerta a duplicar sem aviso.
- Duas leituras e uma escrita a mais na tabela por evento. O volume (dezenas por dia) não pesa.
- Os eventos já duplicados na Meta não são corrigidos; a API não permite apagar evento recebido.

## Consequências

- Um teste (`tests/credaz-rd-para-meta.test.mjs`) fixa que nenhum caminho chega à API de Conversões sem passar pela consulta e pela reserva, e que o fluxo não usa a memória interna.
- O deploy aplica o fluxo pelo manifesto (ADR 0053). Chaves de `settings` fora de `CHAVES_DE_CONFIGURACAO`, como `availableInMCP`, se perdem na aplicação.
