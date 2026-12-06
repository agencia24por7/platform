# Release: cancelamento nos e-mails da régua e registro no RD (ADR 0091, adendo)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- Rodapé de todo e-mail da régua com o link "cancele o recebimento aqui" (além de responder SAIR).
- Fluxo novo `24/7 · Régua · Cancelamento` (`OrDflbWed8zVASj6`), sempre ativo: webhook público em `/webhook/regua-sair-7c2e9a41b5`, `GET` (mostra o botão de confirmar) e `POST` (cancela). Só vale com o id do contato e o token aleatório que a régua gravou no envio, é idempotente e grava por `update`. Verificadores de link não cancelam, porque não enviam formulário.
- Registro do cancelamento no RD, pelo link e pela resposta SAIR: campo de contato "Opt-out de e-mail" (`6b15e58df9a038001d6fb92d`, já criado) e anotação nas negociações abertas.
- Resposta que não pede saída passa a gravar só a data da resposta; só pedido explícito de saída escreve no RD. E-mail de produção sem id de contato ou token válidos é recusado.
- Nó Crypto gera o token por contato; o envio passa a gravar `token_saida` e `email_hash` em `regua_estado` (colunas já criadas).
- Testes novos em `tests/regua-nutricao.test.mjs` (138 no total).

## Alvo e precondição

- Alvo: workflows `bJ2cLZEWvyO284lY` (régua) e `OrDflbWed8zVASj6` (cancelamento), pelo deploy. O deploy não ativa fluxo.
- Precondição provada: os dois fluxos existem, inativos; colunas `email_hash` e `token_saida` e o campo de contato do RD existem; `npm test` e `npm run ambiente:verificar` verdes.

## Como desfazer

Desativar a régua (`bJ2cLZEWvyO284lY`) para a pausar. **Não desative o cancelamento** enquanto houver e-mail enviado: o link deixa de responder (404 do n8n). Reverter o merge e rodar o deploy volta o rodapé anterior. Cancelamentos gravados ficam em `regua_estado` e no RD.

## Depois do deploy (nesta ordem)

1. Ativar o fluxo de cancelamento primeiro e abrir `https://n8n.agencia24por7.com/webhook/regua-sair-7c2e9a41b5?c=000000000000000000000000&t=00000000000000000000000000000000`: deve mostrar a página de erro (contato que a régua nunca enviou).
2. Rodar o teste manual da régua (3 e-mails `[TESTE]` para o endereço interno) e conferir o rodapé. O link dos e-mails de teste leva `c=teste-N` e cai na página de erro, de propósito. Confirmar também que o nó Crypto gera o token e que `Estado · envio` grava `token_saida` e `email_hash`.
3. Teste de ponta a ponta do cancelamento **sem usar lead real**: criar no RD um contato com e-mail interno (alias da agência) e uma negociação aberta em "Entrar em contato", deixar a régua enviar para ele, abrir o link do e-mail (aparece o botão), confirmar, e conferir a página, o evento em `regua_eventos`, o campo "Opt-out de e-mail" no contato (com os outros campos preservados) e a anotação na negociação. Depois marcar a negociação como perdida. Esse passo também confirma que o `update` e o `limit 1` do data table se comportam como esperado.
4. Só então ativar a régua para todos.
