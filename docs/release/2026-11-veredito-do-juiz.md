# Release: teto do veredito do juiz mede a forma gravada (24K-120)

Roteiro do ADR 0034 para o merge de `dev` em `main`. Decisão no ADR 0079.

## O que entra
- **Juiz do Comitê:** o teto de tamanho do veredito mede a forma gravada (prova compacta `tipo:id`), a saída do modelo tem folga de 15 000 bytes e a releitura aceita o formato antigo.

## O que não muda
- Sem migração, sem mudança de infra, de n8n, de esquema do plano, de modelo ou de teto de IA.

## Antes de mergear (agente)
1. `qualidade` e `integracao` verdes no head atual do PR de release.
2. `git diff origin/main..origin/dev --stat`: só arquivos do juiz em `src/modules/strategy`, o ADR 0079 e este roteiro. Se vier mais (ADR 0078, mercado), conferir que já estava em `dev` por PR anterior aprovado.

## Depois do deploy
1. `/api/health` responde 200.
2. Pedir "Tentar de novo" no plano `2e45a758` (Credaz, rascunho): a etapa `ajustar` não pode trazer `ia:saida_invalida:esquema:raiz:custom` com "Veredito acima do tamanho máximo" na trilha de auditoria (`strategy.run.step`).
3. Conferir que o evento `veredito_juiz` foi gravado com `prova` em `tipo:id`.

## Reversão
- Subir a imagem anterior. Eventos gravados com prova compacta só valem em rascunho: o juiz roda de novo.
