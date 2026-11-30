# Release: pesquisador de mercado, sinais coletados e métricas internas do plano (ADR 0077, 24K-120)

Acompanha o merge `dev` → `main` que carregar a 24K-120. Segue o ADR 0034; não altera a ordem das camadas de infra dos outros roteiros.

## O que entra

- Pesquisador de mercado: dossiê versionado e rastreável por cliente, lido pelo planejador pelo provedor `market` do Brain. Seção "Mercado" no Contexto do cliente e configuração na área de IA.
- Foco no mercado: a pesquisa parte da descrição do negócio, não da marca nem do site (ADR 0077 §11).
- Coletores de sinais: Google Notícias (sem chave) e, só se a organização tiver conexão `apify` ativa, busca do Google e hashtag do Instagram agregada (sem dado pessoal).
- Métricas internas do plano: `nota_geral` de cada membro do comitê e tokens por passo, só em `core.strategy_plan_metricas`, sem leitura pela aplicação. Leitor de operador: `scripts/plano-metricas.ts`.
- Fluxo n8n `n8n/workflows/plataforma/market-avancar-execucoes.json` e rota de worker `POST /api/v0/market/execucoes/avancar`.

## Migrações (todas aditivas, nenhuma entra em `db/corte-gate.txt`)

`0155_market_pesquisador_de_mercado`, `0156_market_avanco_da_pesquisa`, `0157_strategy_metricas_internas`.

- A 0155 cria `core.market_research_runs` e `core.client_market_findings` e acrescenta colunas `pesquisa_*` em `core.ai_settings`. A 0156 acrescenta colunas de lease e tentativas e a função `core.market_runs_pendentes`. A 0157 cria `core.strategy_plan_metricas` (RLS forçada, só `INSERT` pelo app, sem `SELECT`).
- Banco novo ou existente: `migrar.sh` aplica na transação com a linha do livro-razão; o pre-flight lista as pendentes e tira o `pg_dumpall` antes.

## BigQuery (aditivo)

`scripts/bq/30_mercado.sql` cria `tria_dw.gov_apify_chamadas` (`CREATE TABLE IF NOT EXISTS`, vazia, sem dado pessoal). Já foi aplicada em produção em 2026-11-29 antes do merge, só esse arquivo, depois de `node scripts/bq-ddl.mjs --prod --dry-run`. Em outro ambiente: `node scripts/bq-ddl.mjs --projeto <p> --dataset <d> --dry-run` e depois sem `--dry-run`. Reverter é apagar a tabela vazia, decisão humana.

## O que não muda

- A pesquisa nasce **desligada** (`pesquisa_ligada = false`): nenhum egress nem custo novo até um owner ou admin ligar em `/config/ia`. Sem segredo novo e sem variável de ambiente obrigatória.
- Sem DDL novo no BigQuery.
- O Apify só é usado se a organização cadastrar a conexão `apify`; sem ela a coleta usa só o Google Notícias, que é gratuito.

## Depois do deploy (humano)

1. Smoke do `deploy.yml` verde. Conferir à mão que `/config/ia` mostra a seção de pesquisa desligada e que a página do cliente abre a seção Mercado.
2. Fluxo n8n, só agora (antes disso ele chamaria uma rota inexistente a cada minuto): `npm run n8n:sincronizar -- --criar --aplicar`, duas vezes (ADR 0009); ativar `ORLA · market · avançar execuções` com a credencial "ORLA · worker token".
3. Escolher modelo e ligar a pesquisa por organização em `/config/ia` só depois de aceitar o envio do briefing público ao fornecedor (ADR 0067) e os tetos por dossiê.
4. Primeiro dossiê num cliente de teste: conferir que termina `concluida` ou `parcial` com o motivo da lente na tela, e que o log `market.pesquisa.coleta` mostra sinais e zero corridas pagas quando não há conexão Apify.
5. Métricas: depois do primeiro plano com comitê, `node --experimental-strip-types scripts/plano-metricas.ts --url-env <VARIAVEL> --org <uuid>` mostra nota por membro e tokens. A nota de consumo só aparece com 3 ou mais outros planos da organização.

## Reversão

Migrações aditivas: a imagem anterior roda no esquema novo. Para parar só a pesquisa: `pesquisa_ligada = false` e desativar o fluxo n8n de mercado. Desfazer as tabelas exige decisão humana (ADR 0034 §6) e está descrito no ADR 0077 (Rollback).

## Não verificado antes deste release

- Anthropic e OpenAI com chave real: a busca nativa e o formato de `fontes` só foram provados no Google (Gemini).
- Tarifa de busca de cada fornecedor e o comportamento de `allowedDomains`/`blockedDomains` combinados.
- A hashtag do Instagram mostra os posts de maior alcance, não uma amostra representativa (indício, nota C).
- A nota do membro é opinião de modelo e a nota de consumo mede só custo: ambas são métricas internas, nunca decidem gate nem aparecem ao cliente.
