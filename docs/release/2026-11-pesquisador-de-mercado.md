# Release: pesquisador de mercado, sinais coletados e métricas internas do plano (ADR 0078, 24K-120)

Acompanha o merge `dev` → `main` que carregar a 24K-120. Segue o ADR 0034; não altera a ordem das camadas de infra dos outros roteiros.

## O que entra

- Pesquisador de mercado: dossiê versionado e rastreável por cliente, lido pelo planejador pelo provedor `market` do Brain. Seção "Mercado" no Contexto do cliente e configuração na área de IA.
- Foco no mercado: a pesquisa parte da descrição do negócio, não da marca nem do site (ADR 0078 §11).
- Coletores de sinais: Google Notícias (sem chave) e, só se a organização tiver conexão `apify` ativa, busca do Google e hashtag do Instagram agregada (sem dado pessoal).
- Métricas internas do plano: `nota_geral` de cada membro do comitê e tokens por passo, só em `core.strategy_plan_metricas`, sem leitura pela aplicação. Leitor de operador: `scripts/plano-metricas.ts`.
- Fluxo n8n `n8n/workflows/plataforma/market-avancar-execucoes.json` e rota de worker `POST /api/v0/market/execucoes/avancar`.

## Também entra neste merge (PRs da dev sem roteiro próprio)

- **#228, sem teto de tokens de saída por etapa (ADR 0077, 24K-136):** `Orcamento` perde `tokensDeSaida`, o motor do Plano perde `tokensMaximos` e a porta de IA não envia `maxOutputTokens`. O limite passa a ser só o teto global da organização em `/config/ia`; a reserva por chamada é uma constante de 16.000 por passo, limitada à folga do teto. Sem migração, sem variável. Efeito para o operador: etapas não são mais cortadas por teto de etapa, e o gasto só para no teto da organização.
- **#229, contratos das instruções do Strategy Plan (24K-136):** as instruções dizem ao modelo as regras que os esquemas já aplicam (ids, trechos, limites, moeda, datas). Sem migração.

## Migrações (todas aditivas, nenhuma entra em `db/corte-gate.txt`)

`0156_market_pesquisador_de_mercado`, `0157_market_avanco_da_pesquisa`, `0158_strategy_metricas_internas`.

- A 0156 cria `core.market_research_runs` e `core.client_market_findings` e acrescenta colunas `pesquisa_*` em `core.ai_settings`. A 0157 acrescenta colunas de lease e tentativas e a função `core.market_runs_pendentes`. A 0158 cria `core.strategy_plan_metricas` (RLS forçada, só `INSERT` pelo app, sem `SELECT`).
- Banco novo ou existente: `migrar.sh` aplica na transação com a linha do livro-razão; o pre-flight lista as pendentes e tira o `pg_dumpall` antes.

## BigQuery (aditivo)

`scripts/bq/30_mercado.sql` cria `tria_dw.gov_apify_chamadas` (`CREATE TABLE IF NOT EXISTS`, vazia, sem dado pessoal). Já foi aplicada em produção em 2026-11-29 antes do merge, só esse arquivo, depois de `node scripts/bq-ddl.mjs --prod --dry-run`. Em outro ambiente: `node scripts/bq-ddl.mjs --projeto <p> --dataset <d> --dry-run` e depois sem `--dry-run`. Reverter é apagar a tabela vazia, decisão humana. **Antes de mergear**, conferir que ela existe: `bq show tria-platform:tria_dw.gov_apify_chamadas` (o pre-flight recusa antes de migrar se faltar).

## O que não muda

- A pesquisa nasce **desligada** (`pesquisa_ligada = false`): nenhum egress nem custo novo até um owner ou admin ligar em `/config/ia`. Sem segredo novo e sem variável de ambiente obrigatória.
- O Apify só é usado se a organização cadastrar a conexão `apify`; sem ela a coleta usa só o Google Notícias, que é gratuito.

## Depois do deploy (humano)

1. Smoke do `deploy.yml` verde. Conferir à mão que `/config/ia` mostra a seção de pesquisa desligada e que a página do cliente abre a seção Mercado.
2. Fluxo n8n, só agora (antes disso ele chamaria uma rota inexistente a cada minuto): `scripts/n8n-sincronizar-producao.sh --projeto tria-platform --vm tria-producao-vm --criar --aplicar`, duas vezes (ADR 0009; o wrapper abre o túnel e lê a chave sem eco, nunca exporte `N8N_API_KEY` à mão); ativar `ORLA · market · avançar execuções` (pelo mesmo wrapper, `--ativar <id> --aplicar`) com a credencial "ORLA · worker token".
3. Escolher modelo e ligar a pesquisa por organização em `/config/ia` só depois de aceitar o envio do briefing público ao fornecedor (ADR 0067) e os tetos por dossiê.
4. Primeiro dossiê num cliente de teste: conferir que termina `concluida` ou `parcial` com o motivo da lente na tela, e que o log `market.pesquisa.coleta` mostra sinais e zero corridas pagas quando não há conexão Apify.
5. Métricas: depois do primeiro plano com comitê, por SSH na VM, `node --experimental-strip-types scripts/plano-metricas.ts --container <nome-do-container-postgres> --org <uuid>` (usa `docker exec` como proprietário, sem senha; nunca monte URL com senha copiada do Secret Manager) mostra nota por membro e tokens. A nota de consumo só aparece com 3 ou mais outros planos da organização.

## Reversão

Migrações aditivas: a imagem anterior roda no esquema novo. Para parar só a pesquisa: `pesquisa_ligada = false` e desativar o fluxo n8n de mercado. Desfazer as tabelas exige decisão humana (ADR 0034 §6) e está descrito no ADR 0078 (Rollback).

## Não verificado antes deste release

- Anthropic e OpenAI com chave real: a busca nativa e o formato de `fontes` só foram provados no Google (Gemini).
- Tarifa de busca de cada fornecedor e o comportamento de `allowedDomains`/`blockedDomains` combinados.
- A hashtag do Instagram mostra os posts de maior alcance, não uma amostra representativa (indício, nota C).
- A nota do membro é opinião de modelo e a nota de consumo mede só custo: ambas são métricas internas, nunca decidem gate nem aparecem ao cliente.
