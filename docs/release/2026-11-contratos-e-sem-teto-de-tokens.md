# Release: contratos entre as etapas e sem teto de tokens por etapa (24K-136)

Roteiro do ADR 0034. Este release sai de um PR direto para a `main` com os commits do 24K-136 aplicados sobre a `main` (cherry-pick), porque a `dev` já leva o pesquisador de mercado (24K-120, ADR 0078, migrações 0156 a 0158, BigQuery e n8n), que segue o roteiro próprio dele em `docs/release/2026-11-pesquisador-de-mercado.md`. A `dev` não recebe nada disto de novo: depois deste release, o merge de `dev` em `main` do 24K-120 traz o mesmo conteúdo sem conflito.

## O que entra
- **Sem teto de tokens de saída por etapa (ADR 0077):** `Orcamento` perde `tokensDeSaida`, o motor perde `tokensMaximos` e o fator elástico, a porta do AI SDK não envia `maxOutputTokens`. O limite é só o global da organização em `/config/ia`. A reserva por chamada é limitada à folga do teto; falha com saída medida registra os tokens gerados.
- **Instruções alinhadas aos esquemas e validadores** de plano, mídia Meta e Google, lacunas, ajuste, parecer, mesa, juiz, gate e Production Director, com `contratos.test.ts`.
- **Validadores e handoffs:** correção do Production Director com os erros reais do esquema; código de ref inexistente em `fontes` e `prova` descartado; gate `reprovado` exige um problema; `pendenciasDoGate` ignora `comite_completo`; correção fora do esquema registra os problemas; bloco duplicado da Meta removido.

## O que não muda
- Sem migração, sem mudança de infra, de n8n, de BigQuery nem de modelo configurado. `tests/ia-modelos.test.mjs` passa a esperar a reserva de 16.000 no "Testar modelo".

## Antes de mergear (agente)
1. `qualidade` e `integracao` verdes no head atual do PR.
2. `git diff origin/main..HEAD --name-only`: nada em `db/`, `infra/`, `n8n/` nem `.github/`; em `scripts/` só `ia-contrato.ts` (constante do orçamento de teste, sem efeito em produção).

## Depois do deploy
1. `/api/health` responde 200 e o smoke do deploy passa.
2. "Tentar de novo" no plano da Credaz: a etapa `ajustar` não pode falhar com `ia_falha` do `juiz` nem com `saida:truncada`, e `core.ai_usage` mostra o juiz no modelo configurado com resultado `ok`.
3. Medir pelo campo `uso` e por `core.ai_usage` quantos tokens cada etapa gera sem o teto.

## Reversão
- Subir a imagem anterior. Não há migração nem dado a desfazer.
