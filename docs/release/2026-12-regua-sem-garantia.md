# Release: redator e revisor da régua evitam as palavras que o validador recusa (ADR 0091)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- Os prompts do redator e do revisor passam a listar as palavras que a validação recusa mesmo negadas (garantia, garantir, garantimos, garantido, grátis, de graça, promoção, desconto, última chance, "mil" e "reais" por extenso), além de exclamação, porcentagem e endereço de site.
- Motivo: no teste manual de 2026-12-07, 2 de 3 e-mails foram barrados por `proibido_garantia`; o texto das etapas finais usava a palavra naturalmente. A regra do validador não muda.
- Teste novo em `tests/regua-nutricao.test.mjs`.

## Alvo e precondição

- Alvo: workflow `bJ2cLZEWvyO284lY` (régua), pelo deploy. O deploy não ativa fluxo.
- Precondição provada: `npm test` e `npm run ambiente:verificar` verdes; só `regua-nutricao.json` muda.

## Como desfazer

Reverter o merge e rodar o deploy. A cópia anterior do fluxo fica em `/var/backups/tria-n8n/` na VM.

## Depois do deploy

Rodar o teste manual da régua e ler `regua_eventos`: o esperado é 3 eventos `envio`. Reprovação com `proibido_<regra>` indica a próxima palavra a tratar.
