# Release: diagnóstico da regra que reprova a saída do modelo (24K-136)

Roteiro do ADR 0034 para o merge de `dev` em `main`.

## O que entra
- Quando a saída do modelo é reprovada por uma regra customizada do esquema (`custom`), a mensagem dessa regra (texto escrito no nosso código, higienizado e limitado a 160 caracteres) passa a ser gravada na trilha, em `problemas` do passo, e a ir ao modelo na repetição (`corrigir`). Antes só ficavam o caminho e o tipo (`raiz:custom`), o que não bastava para achar qual regra falhou.
- Mensagens de tipo, formato e limite do esquema e valores do modelo continuam sem sair.

## O que não muda
- Sem migração, sem mudança de infra, de n8n, de BigQuery, de modelo, de esquema ou de teto.

## Antes de mergear (agente)
1. `qualidade` e `integracao` verdes no head atual do PR de release.
2. `git diff origin/main..origin/dev --name-only`: só arquivos de `src/modules/ia`, `src/modules/strategy` e este roteiro.

## Depois do deploy
1. `/api/health` responde 200.
2. "Tentar de novo" no plano da Credaz; se o `ajustar` falhar de novo por `esquema:raiz:custom`, a trilha mostra em `problemas` a mensagem da regra violada.

## Reversão
- Subir a imagem anterior. Não há dado a desfazer.
