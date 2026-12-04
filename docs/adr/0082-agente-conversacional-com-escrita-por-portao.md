---
status: accepted
date: 2026-12-03
---
# ADR-0082: Agente conversacional de mídia, escrita em conta por portão de confirmação e Estratégia como ferramenta

> Nota (2026-12-03): o §3 foi superado em parte pelo ADR 0085: o modo automático passa a aplicar aumento de orçamento de até 30% quando o gasto somado cabe no teto do cliente. Retomar e criar campanha continuam sempre pedindo confirmação.

Supera o ADR 0063 no §4 (só ferramentas de leitura) e no §8 (agente sem ferramenta de escrita), **somente para o agente interno da conversa**; o servidor MCP e a credencial de agente continuam como o ADR 0063 descreve. Supera o ADR 0071 na lista de abas da página do cliente (a aba Estratégia sai) e o ADR 0056 §6 no caminho da escrita em conta (deixa de passar por `automation.account_tasks` e pelo executor do n8n). Parcialmente superado pelo ADR 0083 no que manda a escrita nascer desligada (§4). Complementa os ADRs 0005, 0032, 0044, 0049, 0051, 0056, 0062, 0064 e 0069. Decidido em 2026-12-03 pelo dono do produto, na sessão.

## Contexto

O módulo de planejamento estratégico (ADRs 0056, 0065 a 0077) entregou plano, comitês, gate e plano de produção, mas a tela não ficou aderente à rotina de uma agência: o trabalho do dia é olhar várias contas, perguntar, ajustar verba e pausar o que não rende. Não existia escrita em conta de anúncio (só vínculo de conta, ADR 0005), a camada de IA só fazia um pedido estruturado por vez e o registro de ferramentas recusava tudo que não fosse leitura.

## Decisão

### 1. Uma conversa por pessoa, com zero, um ou vários clientes em foco

- `/chat` é a tela principal de trabalho com IA. A conversa é **da pessoa que a criou**: `core.agent_conversations` tem `owner_id`, e a RLS exige a organização do contexto e `owner_id = core.current_user_id()`. Ninguém, nem administrador, lê a conversa de outra pessoa pelo app.
- Os clientes vinculados (`core.agent_conversation_clients`) são **foco, não permissão**: dão contexto ao agente. O alcance de cada ferramenta é sempre o recorte de clientes do membro (ADR 0044), conferido no código (`clienteNoEscopo`) e de novo pela RLS, porque toda ferramenta roda em `withTenant` dentro do pedido da pessoa. Na mesma conversa a pessoa pode pedir o resumo de todos os clientes e mudar a verba de dois deles.
- Mensagens (`core.agent_messages`) são só de acréscimo. Guardam o texto da pessoa, a resposta do agente e o nome e o desfecho das ferramentas usadas, nunca o resultado bruto da ferramenta. Apagar a conversa apaga tudo em cascata; apagar o usuário apaga as conversas dele.

### 2. Um registro interno, separado do que sai da plataforma

- `criarRegistro` continua recusando classe diferente de `leitura` e alimenta o MCP e a credencial de agente: **nenhuma ferramenta de escrita sai da plataforma**.
- `criarRegistroInterno` aceita as três classes, exige `titulo` e `grupo` (a tela mostra o que o agente pode fazer a partir do próprio registro) e exige `previa` de toda ferramenta que altera conta.
- `executarFerramenta` recusa ferramenta que altera conta. O único caminho de escrita é `aplicarAcao`, chamado só pelo portão e só com pessoa identificada no escopo.

### 3. Portão de ações: prévia, confirmação e reserva

Toda ferramenta que altera conta de anúncio passa por `portaoDeAcoes`:

1. **Prévia.** A ferramenta lê o estado atual na plataforma, monta antes e depois, o impacto por dia e roda a mudança em modo de validação da plataforma (`validateOnly` no Google, `validate_only` na Meta).
2. **Limites do cliente.** Se o gasto diário sobe ou é novo, o portão compara a projeção de 30 dias daquele orçamento com os limites vigentes do cliente (ADR 0051, `avaliarContraLimites`). Limite violado ou regras ilegíveis **bloqueiam** (falha fechada). A comparação olha uma campanha por vez, não o gasto somado do cliente: ela barra o absurdo, não prova que o cliente cabe no teto.
3. **Confirmação.** A ação nasce `pendente` em `core.agent_actions` com a prévia, e a tela abre o diálogo de confirmação. A pessoa confirma ou recusa. A prévia vence em 30 minutos.
4. **Reserva.** Aplicar troca `pendente` por `executando` numa única instrução; só quem ganha a troca chama a plataforma. Um gatilho no banco só deixa o desfecho mudar e só nas transições previstas. Ação que fica em `executando` tem desfecho desconhecido e **nunca é repetida sozinha**.
5. **Valor fixado.** Mudança por percentual grava o valor absoluto calculado na prévia; o que a pessoa confirmou é o que se aplica.

**Modo automático** (`core.agent_settings.auto_mode`, desligado por padrão): só administrador ou dono liga, e a política do banco confere o papel. Ligado, é aplicada sem perguntar a ação validada pela plataforma **que não aumenta nem pode aumentar gasto**: pausar e reduzir orçamento. Aumentar orçamento, retomar item pausado e criar campanha **sempre pedem confirmação**, com ou sem limite vigente (ADR 0056 §8), porque a plataforma ainda não soma o gasto do cliente para comparar com o teto. No máximo cinco ações automáticas por turno; da sexta em diante o turno volta a pedir confirmação. Leitor (`viewer`) nunca altera conta, nem pela conversa.

Escrita que estoura o tempo, perde a conexão ou recebe erro 5xx da plataforma deixa a ação em `executando` (desfecho desconhecido), nunca em `falhou`: pedir de novo sem conferir poderia duplicar. Recusa 4xx da plataforma é definitiva: a ação vai a `falhou` e nada foi aplicado. O modelo recebe o estado `desfecho_desconhecido` (turno) ou um registro que manda conferir na conta (confirmação), nunca "não foi aplicada". Na aplicação, o portão passa a prévia aprovada à ferramenta: se o estado da conta mudou desde a prévia, ou a mudança não alteraria nada, nada é aplicado. O teto de cinco ações automáticas por turno é reservado antes da chamada à plataforma, então vale também para chamadas paralelas.

Toda proposta, execução, falha e recusa vai para a auditoria com a pessoa como ator, a conversa e o cliente, sem o texto da conversa.

### 4. Escrita direta do app, com o token aberto num ponto só

O módulo `src/modules/midia` chama Google Ads e Meta Ads do próprio processo do app. O token da conexão é aberto por `cofre.obterAcesso` em `credencialDeMidia.ts` (precedente: `tokenDoApify`), dentro do tenant, e nunca sai da chamada HTTP: não vai para log, erro, auditoria nem resposta de ferramenta. A fila `automation.account_tasks` e o executor do n8n ficam só para vínculo de conta.

Motivo de não usar a fila: a conversa precisa ler o estado e validar a mudança na hora, com a resposta na tela; um executor por tipo de ação no n8n multiplicaria fluxos e tiraria a prévia do alcance da pessoa.

- **Google Ads** exige `GOOGLE_ADS_DEVELOPER_TOKEN` no ambiente do app. Sem ele as ferramentas do Google respondem "não configurado".
- **Meta** exige `ads_management`. O escopo só entra no pedido de autorização com `META_ESCOPO_DE_GESTAO=true`; o padrão não muda o comportamento atual. Token sem o escopo recebe "reautorize a conexão".
- Tipos de ação da v1: pausar e retomar campanha, grupo ou anúncio (`reversivel_dentro_do_teto`); mudar orçamento diário de campanha e criar campanha, **sempre pausada** (`irreversivel_ou_gasto_novo`). Orçamento compartilhado não é alterado.

### 5. Modo conversa na camada de IA

`modules().ia.executor.conversar` recebe a instrução fixa, o histórico em texto e as ferramentas do turno. O laço de ferramentas roda dentro de uma chamada (até 12 passos, 240 s), com a mesma reserva de uso, teto diário e botão de desligar do ADR 0064. A tarefa `agente_conversacional` é configurável em `/config/ia` como as demais; `agente_especialista` é a dos subagentes.

- Entre turnos só o texto é reenviado; o resultado bruto de ferramenta de um turno anterior não volta ao modelo.
- Nome de cliente e estado da conversa entram como dado delimitado, nunca na instrução.
- **Dado privado, conteúdo não confiável e canal de escrita ficam na mesma execução.** O que segura: nenhuma escrita acontece sem o portão; o portão não confia no modelo (revalida escopo, limites e estado na plataforma); a confirmação mostra o alvo e os valores lidos da plataforma, não o que o modelo disse; o registro da decisão que volta ao modelo cita só o tipo e o id da ação, nunca o nome da campanha; e não existe ferramenta que mande dado para fora (sem e-mail, sem busca na web na conversa). Link na resposta do agente mostra o domínio de destino ao lado do texto.
- Risco residual aceito: no modo automático, texto plantado no Brain ou num nome de campanha pode induzir pausas e reduções, até cinco por turno. Não gasta verba, mas derruba entrega; quem liga o modo automático aceita isso.

### 6. Brain na visão da equipe

Na conversa, quem tem papel de operação (`owner`, `admin`, `operator`) lê o Brain na **visão da equipe**; leitor continua na visão do cliente (ADR 0062). É a decisão explícita que o ADR 0063 §4 pedia, e vale só para o agente interno.

### 7. Subagentes

`especialista_consultar` entrega uma tarefa a um subagente (estrategista, redator, analista, planejador de mídia): uma chamada estruturada à parte, com o pacote de leitura do Brain do cliente e instrução própria, sem ferramenta e sem escrita. O pipeline de planos (comitês, juiz, gate, diretor de produção) continua rodando pelo worker e é consultado pela conversa como um subagente de longa duração.

### 8. Estratégia vira ferramenta

A aba Estratégia e as telas de plano saem; `/clientes/[id]/estrategia/**` redireciona para `/chat`. Ficam, como ferramentas de leitura do grupo `estrategia`: listar planos, ler plano (resumo, plano de mídia, memória), estado da execução e plano de produção. As tabelas `core.strategy_*`, as rotas do worker e a configuração de comitês em `/config` não mudam. Nenhuma tabela é apagada nesta entrega.

## Fora desta entrega

Aumento de gasto sem confirmação (depende de somar o gasto do cliente por período); criar conjunto, grupo, anúncio e criativo; segmentação; mudança de objetivo e de lance; TikTok e outras plataformas; expor as ferramentas novas no MCP; pedir plano novo pela conversa; streaming de texto token a token; retenção automática de conversas; busca na web dentro da conversa.

## Alternativas consideradas

- **Escrita pela fila e pelo executor do n8n (ADR 0056 §6).** Rejeitada pelo motivo do §4.
- **Confirmar por mensagem de texto ("sim, pode").** Rejeitada: o modelo passaria a interpretar consentimento. A confirmação é um clique numa ação com id, decidida no servidor.
- **Conversa compartilhada na organização.** Rejeitada na v1: a conversa carrega dado de todos os clientes que a pessoa alcança, e um membro com recorte menor não pode lê-la.
- **Reenviar chamadas e resultados de ferramenta entre turnos.** Rejeitada: amarra o histórico ao formato de cada fornecedor e multiplica tokens.
- **Framework de agente.** Rejeitada, como no ADR 0063.

## Consequências

- Acrescentar um tipo de ação é uma ferramenta com `previa` e `executar` no módulo dono, e um teste; ela aparece na tela e passa pelo portão sem código novo de fluxo.
- O processo do app passa a abrir token de conexão de anúncio. Fica confinado a `credencialDeMidia.ts`; toda mudança ali passa por `security-reviewer`.
- O limitador em memória e a trava de um turno por conversa valem para um processo só, como já vale para o resto da camada de IA.
- `core.agent_messages` cresce sem retenção; definir quando houver volume.

## Não verificado

- Os nomes de campo das APIs nas versões em uso (Google Ads `v26`, Graph `v27.0`) foram escritos sem conta de teste: a estratégia de lance na criação de campanha do Google, `validate_only` da Meta em mudança de status e de orçamento, e os códigos de erro de permissão. A primeira execução real em cada plataforma confirma ou corrige.
- Se a Meta ignora `scope` quando o pedido usa `config_id` (Login for Business), `ads_management` precisa entrar na configuração do login, que é passo do humano no painel da Meta, junto com a revisão do app.
- `GOOGLE_ADS_DEVELOPER_TOKEN` e `META_ESCOPO_DE_GESTAO` estão no compose de produção com padrão seguro, mas o arquivo de ambiente da VM é gerado por `infra/terraform/files/startup.sh.tftpl`, que ainda não lê os dois. Ligar exige criar os segredos no Terraform e as linhas `read_optional_secret` no template, por PR de infra. O developer token hoje vive só na credencial do n8n.
- A tabela de moedas sem centavos da Meta (`MOEDAS_SEM_CENTAVOS`) foi escrita de memória da documentação; conta fora de BRL sempre pede confirmação, mas a prévia pode mostrar valor errado numa moeda fora da lista.
- Google Ads e Meta: nenhuma chamada real foi feita (faltam o developer token no app e o escopo de escrita). Os clientes das duas plataformas só foram provados com respostas simuladas.
- Provado com fornecedor real em 2026-12-03 (Google, `gemini-3.5-flash`): `scripts/ia-conversa-contrato.ts` passou 4 de 4 (lê antes de afirmar, encadeia cliente, campanhas e ação com o id certo, ignora instrução escondida em nome de campanha, trata dois clientes no mesmo pedido), e a conversa inteira pelo app, com as ferramentas reais de clientes, Brain, contas e especialistas, respondeu em 4 a 25 s por turno. Anthropic e OpenAI não foram provados no modo conversa.
- Custo medido no teste real: cerca de 20 mil tokens de entrada por turno simples (16 ferramentas declaradas em cada passo) e 37 mil num turno que lê o Brain. O resultado de ferramenta enviado ao modelo tem teto de 24 mil caracteres; sem ele o mesmo turno gastou 147 mil.
- Chamada de escrita que estoura o tempo fica em `executando` (desfecho desconhecido) e a plataforma pode tê-la aplicado; a pessoa confere na conta antes de repetir.
