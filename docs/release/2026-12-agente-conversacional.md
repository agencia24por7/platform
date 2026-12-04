# Release: agente conversacional de mídia e Estratégia como ferramenta (ADR 0082 e 0083)

Acompanha o merge `dev` → `main` que carregar o agente da conversa. Segue o ADR 0034; não altera a ordem das camadas de infra dos outros roteiros.

## O que entra

- Tela `/chat` ("Agente" na navegação): conversas persistidas por pessoa, com zero, um ou vários clientes em foco, painel "O que o agente pode fazer" e diálogo de confirmação de ações.
- Módulo `src/modules/conversas` (conversa, portão de ações, subagentes especialistas) e `src/modules/midia` (leitura e escrita em Google Ads e Meta Ads com prévia validada na plataforma).
- Modo conversa na camada de IA (`executor.conversar`) e duas tarefas novas em `/config/ia`: `agente_conversacional` e `agente_especialista`.
- **Escrita ligada por padrão (ADR 0083)**: onde a conexão da conta tem permissão de gestão, o agente propõe e, com a confirmação da pessoa, aplica. Antes de qualquer escrita, quem opera contas vê um aviso na tela do agente e dá o aceite (uma vez por pessoa e por versão do aviso, gravado com autor e data). Sem o aceite o agente só lê e a confirmação de ação é recusada no servidor.
- A autorização da Meta passa a pedir `ads_management` por padrão. `META_ESCOPO_DE_GESTAO=false` é o desligador de emergência.
- Segredo `google-ads-developer-token` no Secret Manager (Terraform), lido pelo startup da VM e por `completar-env.sh` a cada deploy, sem reiniciar a VM.
- A aba Estratégia e as telas de plano saem; `/clientes/[id]/estrategia/**` redireciona para `/chat`. Os planos existentes continuam no banco e são lidos pelas ferramentas `estrategia_*`. O pipeline do worker e a configuração de comitês em `/config` não mudam.

- **Modo automático com aumento dentro do teto (ADR 0085)**: aumento de orçamento de até 30% é aplicado sem perguntar quando gasto real recente + aumentos automáticos de 24 h + o aumento cabem no teto do cliente; o aviso de escrita sobe para a versão 2 e todo operador aceita de novo.
- **Leitura ao vivo das plataformas (ADR 0086)**: `midia_relatorio_ao_vivo` lê relatórios de catálogo direto do Google Ads (GAQL fixo) e da Meta (insights com recorte, conjuntos com segmentação, criativos), com guarda de cota por conta, minuto, pergunta e dia, cache de dois minutos e pausa quando a plataforma pede (inclui os cabeçalhos de uso da Meta). Primeira consulta real de cada relatório deve ser acompanhada.
- **Dados do warehouse (ADR 0084)**: ferramentas `dados_catalogo` e `dados_consultar` leem 51 views do `tria_dw`, só nos clientes que a pessoa alcança, só visão da equipe. A conta da VM precisa de `bigquery.jobs.create` e leitura em `tria_dw` (conferir no primeiro uso).

## Migrações (aditivas, nenhuma entra em `db/corte-gate.txt`)

- `0160_agente_conversas`: cria `core.agent_conversations`, `core.agent_conversation_clients`, `core.agent_messages`, `core.agent_actions` e `core.agent_settings`, com RLS forçada, grants por coluna e o gatilho de transição da ação.
- `0161_agente_aviso_de_escrita`: cria `core.agent_write_consents` (aceite por pessoa e versão do aviso; a pessoa só lê e grava o próprio; o app não atualiza nem apaga).

- `0162_agente_aumentos_automaticos_da_organizacao`: uma política de leitura em `core.agent_actions` (ações automáticas em curso ou aplicadas, no recorte de clientes de quem lê), usada para somar aumentos de gasto entre autores (ADR 0085).

Nenhuma tabela existente muda; a 0162 só acrescenta uma política.

## Infra (Terraform, `infra.yml` no merge em `main`)

`google_secret_manager_secret` novo `<prefixo>-google-ads-developer-token`, com acesso de leitura da VM; o secret nasce **sem versão**. Enquanto ele não tiver versão as ferramentas de Google Ads respondem "não configurado" e nada é chamado. A versão entra por pipe sem eco (ver "Depois do deploy").

## O que continua desligado até haver permissão

- **Modo automático**: nasce desligado; só administrador liga. Mesmo ligado, aumento de gasto, retomada e criação de campanha sempre pedem confirmação.
- **Google Ads**: depende do valor do developer token no Secret Manager.
- **Meta**: depende de `ads_management` aprovado no app da Meta e na configuração do Login for Business (com `config_id` a Meta usa as permissões da configuração, não o parâmetro `scope`), e de as conexões serem reautorizadas. Conexões antigas (`ads_read`) leem campanhas e desempenho; a escrita responde "reautorize a conexão".
- Nenhuma tabela `core.strategy_*` é apagada por este release.

## Depois do deploy (humano e agente)

1. Smoke do `deploy.yml` verde. Abrir `/chat` e conferir o aviso de escrita (para operador, administrador e dono) e o painel de ferramentas.
2. Developer token do Google Ads, pelo seu terminal e sem eco: `grep '^GOOGLE_ADS_DEVELOPER_TOKEN=' <arquivo> | cut -d= -f2- | tr -d '\r\n' | gcloud secrets versions add <prefixo>-google-ads-developer-token --data-file=- --project=<projeto>`. O próximo deploy (ou `sudo sh /opt/tria/completar-env.sh /opt/tria/.env` seguido de `docker compose up -d app` na VM) leva o valor ao app.
3. Em `/config/ia`, guardar a chave do fornecedor e escolher o modelo das tarefas "Agente de mídia: conversa com ferramentas" e "Agente de mídia: especialistas". Sem isso o agente responde "sem modelo configurado".
4. Meta: aprovar `ads_management` no painel da Meta, incluir a permissão na configuração do Login for Business e reautorizar as conexões em `/integracoes`.
5. Primeira conversa só de leitura num cliente de teste: listar clientes, consultar o Brain, listar contas. Conferir em `core.ai_usage` a linha da tarefa `agente_conversacional`.
6. **Primeira escrita real em cada plataforma, com a pessoa olhando a conta** (ADR 0056 §6): pedir uma campanha pausada de teste e confirmar no diálogo. Conferir na plataforma que a prévia (`validateOnly` / `validate_only`) não aplicou nada antes da confirmação. Só depois disso usar pausar, retomar e mudar orçamento.

## Reversão

Migrações aditivas: a imagem anterior roda no esquema novo e devolve a aba Estratégia. Para parar só a escrita sem voltar a imagem: `META_ESCOPO_DE_GESTAO=false` no ambiente do app e uma versão vazia/desabilitada do segredo do developer token. Apagar as tabelas `core.agent_*` é decisão humana (ADR 0034 §6).

## Não verificado antes deste release

- Nenhuma chamada real a Google Ads ou Meta: os clientes das plataformas foram provados com respostas simuladas. Os nomes de campo das APIs (Google Ads `v26`, Graph `v27.0`), a estratégia de lance na criação de campanha e `validate_only` da Meta em mudança de status e de orçamento dependem do item 6 acima.
- Se a Meta recusa pedidos de autorização com `ads_management` enquanto o escopo não estiver aprovado no app: o desligador é `META_ESCOPO_DE_GESTAO=false`.
- O modo conversa foi provado com o Gemini real (`gemini-3.5-flash`): `scripts/ia-conversa-contrato.ts` 4 de 4 e a conversa pelo app com as ferramentas de clientes, Brain, contas e especialistas. Anthropic e OpenAI não foram provados no modo conversa.
- Consumo: cerca de 20 mil tokens de entrada por turno simples. Com o teto padrão de 2 milhões de tokens por dia, isso dá por volta de 100 turnos por organização; quem responde pela organização ajusta o teto em `/config/ia`.
- A tabela de moedas sem centavos da Meta. Conta fora de BRL sempre pede confirmação.
- `npm run build` não rodou no ambiente de desenvolvimento (sem rede para as fontes); a prova do build é o job `qualidade` do CI.
- Axe nas telas novas e conferência do layout em celular.
