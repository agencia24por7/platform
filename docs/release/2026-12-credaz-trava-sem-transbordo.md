# Release: a trava de promessa da Credaz não passa mais a conversa para o time (ADR 0034, ADR 0102)

## O que entra

- PR #371, de `dev` para `main`.
- `Credaz · Atendimento (WhatsApp)`:
  - um bloqueio da trava troca a frase vetada por um texto fixo ("quem decide é a Crefaz") mais a próxima pergunta segura, e o atendimento segue;
  - `chamar_humano` só quando o lead pede uma pessoa, ou nos casos de sistema;
  - a tarefa no RD diz o motivo (pedido do lead ou falha técnica);
  - nenhum texto promete retorno "em instantes".
- Nenhuma credencial nova. Sem Terraform. O manifesto não muda.

## Antes de mergear

1. `npm test` e as verificações do #371 passando.

## Depois do deploy

1. Atendimento sai como `atualizado` e continua ativo.
2. Religar o agente no número de teste: mandar `#bot` a partir do WhatsApp da Credaz.
3. Pedir garantia de aprovação e conferir que o agente explica e segue com a próxima pergunta, sem tarefa nem pausa.
4. Pedir "quero falar com uma pessoa" e conferir a tarefa com o motivo certo.

## Reversão

- Reverter o merge e rodar o deploy.
