# Release: saída do juiz normalizada e margem do jsonb (24K-120, 24K-136)

Roteiro do ADR 0034 para o merge de `dev` em `main`. Decisões nos ADRs 0080 e 0081.

## O que entra
- **Juiz do Comitê:** a saída longa deixa de ser rejeitada por tamanho; as provas são cortadas na gravação até caber em 15 000 bytes de texto (ADR 0080, 0081). Corrige a falha `ia_saida_invalida` / "Veredito acima do tamanho máximo" da etapa `ajustar`.

## O que não muda
- Sem migração, infra, n8n, esquema do plano, modelo ou teto de IA.

## Antes de mergear (agente)
1. `qualidade` e `integracao` verdes no head atual do PR de release.
2. `git diff origin/main..origin/dev --stat`: só arquivos do juiz em `src/modules/strategy`, os ADRs 0080 e 0081 e este roteiro.

## Depois do deploy
1. `/api/health` responde 200.
2. "Tentar de novo" no plano `2e45a758` (Credaz, rascunho): `ajustar` não pode trazer `esquema:raiz:custom` na trilha `strategy.run.step`.
3. O evento `veredito_juiz` deve existir com até 45 vereditos.

## Reversão
- Subir a imagem anterior. Sem dado a desfazer.
