# Release: corrige o nó que impedia o agente da Credaz de responder (ADR 0034, ADR 0053)

## O que entra

- PR #369, de `dev` para `main`.
- `Credaz · Atendimento (WhatsApp)`: os nós `Guardar cópia da pausa` e `Guardar histórico em cache` passam a converter parâmetro vazio via `nullif`. Antes, `''::bigint` quebrava a execução antes da resposta ao lead.
- Só mudam essas 2 queries. Nenhuma credencial nova. Sem Terraform. O manifesto não muda.

## Antes de mergear

1. `npm test` e as verificações do #369 passando.

## Depois do deploy

1. Atendimento sai como `atualizado` e continua ativo.
2. Mandar uma nova mensagem de um celular de teste para (81) 9145-1419 e conferir:
   - a resposta com o aviso inicial;
   - a negociação no RD;
   - a execução sem erro no n8n.
3. Tentar fazer o agente prometer aprovação e conferir o bloqueio.

## Reversão

- Reverter o merge e rodar o deploy, ou desativar o Atendimento no n8n.
