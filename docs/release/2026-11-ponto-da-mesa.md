# Release: ponto de divergência dito ao condutor da mesa (24K-136)

Roteiro do ADR 0034 para o merge de `dev` em `main`. Decisão no ADR 0076, seção 8.

## O que entra
- **Instrução da mesa:** uma linha a mais em `INSTRUCAO_BASE_DA_MESA`, com a regra do `pontoId` de divergência.

## O que não muda
- Sem migração, sem mudança de infra, de n8n, de esquema, da conferência da mesa, de modelo ou de teto.

## Antes de mergear (agente)
1. `qualidade` e `integracao` verdes no head atual do PR de release.
2. `git diff origin/main..origin/dev --stat`: só `instrucoes/mesa.ts`, o ADR 0076 e este roteiro.

## Depois do deploy
1. `/api/health` responde 200.
2. "Tentar de novo" no plano da Credaz; na trilha de auditoria, a etapa `comite` não pode trazer `mesa_invalida:ponto_desconhecido`.

## Reversão
- Subir a imagem anterior. Não há dado a desfazer.
