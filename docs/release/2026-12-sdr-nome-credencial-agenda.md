# Release: SDR com o nome certo da credencial do Agenda (ADR 0034)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- O gerador do SDR grava o nome "24/7 · Google Calendar account" na credencial do Agenda, como o n8n a devolve. Com o nome antigo, a conferência pós-gravação do `n8n-aplicar-clientes.mjs` falhava no fluxo `24/7 · SDR · Agendar reunião` e o script o restaurava, deixando em produção a versão com o canal pendente.
- Arquivo `sdr-agendar-reuniao.json`: só o nome da credencial nos dois nós do Agenda muda.

## Alvo e precondição

- Alvo: o workflow `SdrAgendarReun001`. O `SdrAtendimento0001` já foi aplicado e conferido no release anterior (#296).
- Precondição provada: comparação nó a nó entre o fluxo em produção e o arquivo: só o canal e o nome da credencial diferem. `npm test` com 77 testes; `qualidade` e `integracao` verdes. Log de estado pendente da aplicação anterior renomeado para `.resolvido`.

## Como desfazer

Reverter o merge e rodar o deploy; o script guarda o JSON anterior em `/var/backups/tria-n8n`. Os fluxos do SDR estão inativos.

## Depois do deploy

1. Conferir no log da aplicação que os dois fluxos saíram "ok" ou "igual".
2. Cadastrar o webhook no Omni, ativar o atendimento e testar uma conversa.
