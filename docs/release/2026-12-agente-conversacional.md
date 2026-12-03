# Release: agente conversacional de mídia e Estratégia como ferramenta (ADR 0082)

Acompanha o merge `dev` → `main` que carregar o agente da conversa. Segue o ADR 0034; não altera a ordem das camadas de infra dos outros roteiros.

## O que entra

- Tela `/chat` ("Agente" na navegação): conversas persistidas por pessoa, com zero, um ou vários clientes em foco, painel "O que o agente pode fazer" e diálogo de confirmação de ações.
- Módulo `src/modules/conversas` (conversa, portão de ações, subagentes especialistas) e `src/modules/midia` (leitura e escrita em Google Ads e Meta Ads com prévia validada na plataforma).
- Modo conversa na camada de IA (`executor.conversar`) e duas tarefas novas em `/config/ia`: `agente_conversacional` e `agente_especialista`.
- A aba Estratégia e as telas de plano saem; `/clientes/[id]/estrategia/**` redireciona para `/chat`. Os planos existentes continuam no banco e são lidos pelas ferramentas `estrategia_*`. O pipeline do worker e a configuração de comitês em `/config` não mudam.

## Migração (aditiva, não entra em `db/corte-gate.txt`)

`0160_agente_conversas`: cria `core.agent_conversations`, `core.agent_conversation_clients`, `core.agent_messages`, `core.agent_actions` e `core.agent_settings`, com RLS forçada, grants por coluna e o gatilho de transição da ação. Não toca tabela existente.

## O que não muda sem ação humana

- O modo automático nasce **desligado**: toda ação que altera conta pede confirmação.
- Google Ads: sem `GOOGLE_ADS_DEVELOPER_TOKEN` no ambiente do app, as ferramentas do Google respondem "não configurado". Nada é chamado.
- Meta: sem `META_ESCOPO_DE_GESTAO=true` o pedido de autorização é o de hoje. Os tokens atuais (`ads_read`) leem campanhas e desempenho; escrita responde "reautorize a conexão".
- Nenhuma tabela `core.strategy_*` é apagada.

## Depois do deploy (humano)

1. Smoke do `deploy.yml` verde. Abrir `/chat`, criar uma conversa e conferir o painel de ferramentas.
2. Em `/config/ia`, escolher o modelo das tarefas "Agente de mídia: conversa com ferramentas" e "Agente de mídia: especialistas". Sem isso o agente responde "sem modelo configurado".
3. Primeira conversa só de leitura num cliente de teste: listar clientes, consultar o Brain, listar contas. Conferir em `core.ai_usage` a linha da tarefa `agente_conversacional`.
4. Para ligar o Google Ads: criar o segredo do developer token no Terraform e a linha `read_optional_secret` em `infra/terraform/files/startup.sh.tftpl` (PR de infra), aplicar e reiniciar o app.
5. Para ligar a escrita na Meta: aprovar `ads_management` no app da Meta (e na configuração do Login for Business, se a Meta ignorar `scope` com `config_id`), definir `META_ESCOPO_DE_GESTAO=true` pelo mesmo caminho do item 4 e reautorizar as conexões.
6. **Primeira escrita real em cada plataforma, com a pessoa olhando a conta**: pedir uma campanha pausada de teste e confirmar no diálogo. Conferir na plataforma que a prévia (`validateOnly` / `validate_only`) não aplicou nada antes da confirmação. Só depois disso usar pausar, retomar e mudar orçamento.

## Reversão

Migração aditiva: a imagem anterior roda no esquema novo. Voltar a imagem devolve a aba Estratégia. Para parar só a escrita sem voltar a imagem: retirar o developer token e deixar `META_ESCOPO_DE_GESTAO=false`. Apagar as tabelas `core.agent_*` é decisão humana (ADR 0034 §6).

## Não verificado antes deste release

- Nenhuma chamada real a Google Ads ou Meta: os clientes das plataformas foram provados com respostas simuladas. Os nomes de campo das APIs (Google Ads `v26`, Graph `v27.0`), a estratégia de lance na criação de campanha e `validate_only` da Meta em mudança de status e de orçamento dependem do item 6 acima.
- O modo conversa foi provado com o Gemini real (`gemini-3.5-flash`): `scripts/ia-conversa-contrato.ts` 4 de 4 e a conversa pelo app com as ferramentas de clientes, Brain, contas e especialistas. Anthropic e OpenAI não foram provados no modo conversa.
- Consumo: cerca de 20 mil tokens de entrada por turno simples. Com o teto padrão de 2 milhões de tokens por dia, isso dá por volta de 100 turnos por organização; quem responde pela organização ajusta o teto em `/config/ia`.
- A tabela de moedas sem centavos da Meta. Conta fora de BRL sempre pede confirmação.
- `npm run build` não rodou no ambiente de desenvolvimento (sem rede para as fontes); a prova do build é o job `qualidade` do CI.
- Axe nas telas novas e conferência do layout em celular.
