# Release: título do banner e segunda tentativa de redação na régua (ADR 0091, adendo)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- Título do e-mail logo abaixo do banner, combinando com o assunto (campo `titulo` do redator e do revisor; sem título válido usa o assunto).
- Segunda tentativa automática de redação quando a validação recusa por regra de conteúdo ou tamanho, com a correção em palavras simples. Máximo de 2 tentativas.
- Prompts: valor só como "R$ 5.000 por mês", com algarismos, e instrução do título.
- Testes novos em `tests/regua-nutricao.test.mjs`.

## Alvo e precondição

- Alvo: workflow `bJ2cLZEWvyO284lY` (régua), pelo deploy. O deploy não ativa fluxo. 51 nós.
- Precondição provada: `npm test` (157) e `npm run ambiente:verificar` verdes; só `regua-nutricao.json` muda.

## Como desfazer

Reverter o merge e rodar o deploy. A cópia anterior do fluxo fica em `/var/backups/tria-n8n/` na VM.

## Depois do deploy

1. Rodar o teste manual da régua: o esperado são 3 e-mails `[TESTE]` com o título do banner.
2. Provar o laço: `test_workflow` com o Gemini fixado em texto com "garantia"; deve terminar em `reprovado` com `tentativa` 2, sem erro de pareamento.
