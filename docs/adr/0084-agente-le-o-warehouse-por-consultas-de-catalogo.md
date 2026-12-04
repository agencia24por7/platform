---
status: accepted
date: 2026-12-03
---
# ADR-0084: O agente lê o warehouse por consultas de catálogo, escopadas à pessoa

Complementa o ADR 0082 (ferramentas do agente) e o ADR 0015 (catálogo canônico do BigQuery em `scripts/bq/README.md`). Decidido em 2026-12-03 pelo dono do produto: o agente deve ter acesso de leitura a tudo que a pessoa logada alcança nas plataformas conectadas dos clientes.

## Contexto

Os coletores gravam no BigQuery (`tria_dw`) o que vem de Meta Ads, Google Ads, RD Station CRM, GA4, Search Console, YouTube e Perfil da Empresa. O agente só tinha ferramentas ao vivo de Google Ads e Meta Ads e o Brain; não lia o warehouse. Pedidos como funil de vendas, custo por lead ou CAC ficavam sem resposta, e o especialista só via texto do Brain.

## Decisão

1. **Duas ferramentas de leitura** no grupo `dados`: `dados_catalogo` (lista conjuntos e detalha colunas) e `dados_consultar` (agrupa, soma ou lista um conjunto). Classe `leitura`; o portão de ações não participa.
2. **Sem SQL livre.** O modelo escolhe um conjunto do catálogo (`src/modules/dados/domain/catalogo.ts`, 51 views `vw_*` de fatos e cadastros), colunas de agrupamento, métricas e filtros de igualdade. O servidor monta o SQL com identificadores vindos só do catálogo e todos os valores como parâmetros. Coluna ou métrica fora do catálogo é recusada.
3. **Escopo vem do servidor.** Toda consulta leva `organization_id = @org`, `cliente_atual_id IS NOT NULL` e, quando a pessoa não alcança todos os clientes, `cliente_atual_id IN UNNEST(@clientes)`, com a organização e os clientes tirados do escopo do agente. O BigQuery não tem RLS: este filtro é a única fronteira de inquilino, por isso o teste `consulta.test.ts` o cobre (escopo total, restrito, vazio, cliente fora do escopo, injeção).
4. **Só visão da equipe.** A visão de cliente (portal) não abre os dados.
5. **Sem dado pessoal nem linha por negociação.** O catálogo só inclui ids de conta, contagens e métricas. As views usadas não trazem nome, e-mail ou telefone de lead; um teste barra colunas com esses nomes. Os conjuntos do RD Station não expõem `deal_id`, `deal_produto_id` nem `responsavel_id` e recusam o modo de linhas brutas (`semLinhaBruta`): só devolvem agregados, com métricas de contagem (`negociacoes`, `entradas`, `itens`) montadas no servidor. Desempenho individual de vendedor e jornada de uma negociação ficam fora do alcance.
6. **Limites.** Período máximo de 400 dias (padrão: 30 dias até ontem), no máximo 3 agrupamentos, 5 filtros e 200 linhas (uma a mais é pedida só para saber se truncou), `maximumBytesBilled` de até 1 GB, tempo de 30 s e rótulo `origem=agente_dados`.
7. **Semântica explícita.** Conjuntos de foto (negociações do RD, produtos, formulários) devolvem o snapshot mais recente de cada conta (chave `conta_id`, ou `page_id` e `form_id`), dentro de uma janela fixa de 14 dias que poda a partição e evita custo crescente; conta sem coleta nesse prazo não aparece e a resposta avisa; cadastros, só a versão atual; conjuntos com `moeda` agrupam por moeda automaticamente para nunca somar moedas diferentes. A resposta traz período e observações.
8. **Especialistas.** Continuam sem ferramentas: o agente consulta os dados e envia os números no pedido ao especialista (a instrução do agente manda fazer isso).
9. **CAC.** A instrução manda calcular só quando os dados trazem venda ganha e chave de campanha em comum, e dizer o que falta caso contrário. Em 2026-12-03 as negociações do RD da Credaz não tinham campanha nem venda ganha; o agente responde isso em vez de estimar.

10. **Texto de terceiros.** Valores como nome de campanha, UTM, termo de busca, página e evento podem ter sido escritos por qualquer pessoa. A resposta limita cada texto a 120 caracteres, traz a observação de que são dado e nunca instrução, e a instrução do agente repete isso para qualquer ferramenta. O portão de ações continua pedindo confirmação humana antes de qualquer escrita, que é a defesa de fundo.
11. **Percentuais.** Parcela de impressões e percentual de espectadores agregam como média simples, e a resposta avisa que a média não é ponderada.
12. **Dono atual.** As views usam o dono atual da fonte (`cliente_atual_id`, ADR 0022): se uma conta mudou de cliente dentro da organização, quem só alcança o cliente novo vê o histórico dela. Fica dentro da organização e é o comportamento já adotado nas demais consultas.

## Alternativas rejeitadas

- **SQL livre escrito pelo modelo.** Rejeitada: sem RLS, um erro ou uma injeção por prompt vazaria dado de outra organização.
- **Ferramenta por conjunto (51 ferramentas).** Rejeitada: estoura o contexto do modelo; duas ferramentas com catálogo consultável bastam.
- **Ferramentas ao vivo de cada plataforma.** Mantidas só para Google Ads e Meta (escrita e leitura recente); o warehouse cobre o histórico e as demais plataformas sem novas credenciais.

## Consequências

- Leitura de plataforma nova entra acrescentando a view ao catálogo e conferindo no BigQuery (`--dry_run`). O catálogo não é gerado em tempo de execução, de propósito: mudar o que o agente enxerga é mudança de código revisada.
- A conta da VM precisa de `bigquery.jobs.create` e leitura em `tria_dw`. Sem BigQuery configurado (`BQ_PROJECT_ID` vazio) a ferramenta responde "não configurado".
- Custo: consultas leem views com deduplicação; o teto de bytes limita o gasto por consulta.

## Não verificado

- Execução pela conta da VM em produção (a prova local usou o `bq` do desenvolvedor); permissões da conta da VM sobre as views.
- Se `cliente_atual_id` de todas as views casa com `core.clients.id` para todos os clientes (confirmado para a Credaz).
- Colunas de texto livre como `consulta` (Search Console), `termo` (Perfil da Empresa e termos de pesquisa do Google Ads) e `campanha`/`pagina`/`evento` do GA4 podem conter texto digitado por pessoas, inclusive nome ou telefone num termo de busca; ficam registradas aqui como ponto de atenção e seguem limitadas a 120 caracteres.
