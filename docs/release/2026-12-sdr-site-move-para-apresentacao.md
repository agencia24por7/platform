# Release: reunião marcada pelo site move a negociação para Apresentação (ADR 0094, ADR 0034)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- `n8n/geradores/sdr.py` e os três fluxos regenerados (`sdr-atendimento`, `sdr-chat-site`, `sdr-agendar-reuniao`): o nó "RD busca · contato" devolve os e-mails do contato; o plano do RD avalia a negociação existente no canal `site` só quando o dado do agendamento traz `exigeEmail: true` e o e-mail confere com o do contato.
- Só o fluxo de agendamento passa `exigeEmail: true`; a conversa do site e a do WhatsApp não mudam. Testes em `tests/sdr-fluxos.test.mjs` e ADR 0094.

## Alvo e precondição

- Alvo: o passo `Aplicar fluxos do n8n de clientes e da agência` do deploy (os três fluxos são `agencia`, ativos; `SdrAgendarReun001` tem `ativar: true`). Precondição: `npm test` verde (146).

## Como conferir depois

Cada teste deixa rastro real (evento na agenda, e-mail de confirmação, linha na tabela `Reuniões`, que bloqueia nova reunião do mesmo telefone até a data passar). Usar dois telefones de teste distintos e apagar o rastro depois.
1. Telefone A: criar o lead pelo site com o e-mail X, depois marcar a reunião na mesma conversa com o e-mail X. Conferir no RD que a negociação foi para Apresentação (e que o contato traz `emails`; se não trouxer, a negociação fica em Contato feito e a regra falha de forma segura).
2. Telefone B: criar o lead pelo site com o e-mail X e marcar a reunião em outra sessão com o e-mail Y. Conferir que a negociação continua em Contato feito.
3. Cancelar os dois eventos na agenda, apagar as linhas de teste de `Reuniões` e os contatos e negociações "TESTE SDR …" no RD.

## Como desfazer

Reverter o merge e rodar o deploy; o agendamento volta a deixar a negociação do site em Contato feito.
