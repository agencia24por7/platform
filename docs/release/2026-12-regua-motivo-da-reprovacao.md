# Release: a régua registra qual regra barrou o texto (ADR 0091)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- A validação do texto gerado deixa de devolver um único `conteudo_proibido` e passa a devolver `proibido_<regra>` (link, arroba, marcacao, garantia, percentual, gratis, urgencia, promocao, exclamacao, telefone, dominio, valor_por_extenso). O motivo vai para `regua_eventos`, no evento `reprovado`. Nenhum trecho do texto é gravado, só o nome da regra.
- Motivo: no teste manual de 2026-12-07, 2 de 3 e-mails de teste foram barrados sem dar para saber por quê. Com o nome da regra dá para ajustar o prompt do redator ou a regra.
- Teste novo em `tests/regua-nutricao.test.mjs` (146 no total).

## Alvo e precondição

- Alvo: workflow `bJ2cLZEWvyO284lY` (régua), pelo deploy. O deploy não ativa fluxo.
- Precondição provada: `npm test` e `npm run ambiente:verificar` verdes; só `regua-nutricao.json` muda (uma linha).

## Como desfazer

Reverter o merge e rodar o deploy volta ao código anterior. A cópia anterior do fluxo fica em `/var/backups/tria-n8n/` na VM. O deploy continua falhando no `coletor-diario` da Credaz (fora deste escopo); os demais fluxos são aplicados.

## Depois do deploy

Rodar o teste manual da régua e ler `regua_eventos`: os eventos `reprovado` passam a trazer `proibido_<regra>` em `negociacoes`.
