# Release: formato de id dito ao redator do Strategy Plan (24K-136)

Roteiro do ADR 0034 para o merge de `dev` em `main`. Decisão no ADR 0076, seção 7.

## O que entra
- **Instrução do redator:** duas linhas a mais em `INSTRUCAO_DO_AGENTE_DE_PLANO`, com o formato de `id` e de `_id` e a regra do `teste` de tipo `publico_proibido`.

## O que não muda
- Sem migração, sem mudança de infra, de n8n, de esquema do plano, de modelo ou de teto.

## Antes de mergear (agente)
1. `qualidade` e `integracao` verdes no head atual do PR de release.
2. `git diff origin/main..origin/dev --stat`: só `src/modules/strategy/application/instrucoes/agenteDePlano.ts`, o ADR 0076 e este roteiro.

## Depois do deploy
1. `/api/health` responde 200.
2. Pedir "Tentar de novo" no plano travado da Credaz e criar um plano novo de teste; na trilha de auditoria, a etapa `redigir` não pode trazer `ia:saida_invalida:esquema:...:invalid_format` em campo de id.

## Reversão
- Subir a imagem anterior. Não há dado a desfazer.
