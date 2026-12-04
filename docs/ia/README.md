# Camada de IA e MCP

Decisão e motivos: `docs/adr/0063-camada-de-ia-e-mcp.md`, `docs/adr/0064-chave-de-fornecedor-de-ia-modelo-por-tarefa-e-teto.md` e `docs/adr/0082-agente-conversacional-com-escrita-por-portao.md`. Este arquivo diz o que existe e como usar.

## O que existe

| Peça | Onde | Para quê |
| -- | -- | -- |
| Registro de ferramentas | `src/modules/ia/domain/ferramenta.ts` | `criarRegistro` alimenta o MCP e só aceita classe `leitura`. `criarRegistroInterno` alimenta o agente da conversa, aceita ferramenta que altera conta e exige dela uma `previa`. |
| Agente da conversa | tela `/chat`, `src/modules/conversas` | Conversa persistida por pessoa, com clientes em foco, ferramentas, subagentes especialistas e o portão de confirmação de ações (ADR 0082). |
| Gestão de mídia | `src/modules/midia` | Leitura e escrita em Google Ads e Meta Ads, sempre com prévia validada na plataforma. |
| Ferramenta `brain_consultar_catalogo` | `src/modules/brain/interface/ferramentas.ts` | Lê o catálogo do Brain de um cliente, com a política de uso do Brain. |
| Ferramenta `brain_consultar_item` | `src/modules/brain/interface/ferramentas.ts` | Lê uma entrada do catálogo pela URN, do mesmo cliente, com a política de uso do Brain (ADR 0067). |
| Credencial de agente | `core.agent_credentials`, `src/modules/ia/application/credencialService.ts`, tela `/config/agentes` | Dá a um agente acesso de leitura a uma organização, com lista de clientes, ferramentas e validade. |
| Servidor MCP | `POST /api/mcp` | Expõe as ferramentas do escopo da credencial. Desligado por padrão. |
| Executor | `modules().ia.executor.executar(...)` | Ponto único para chamar modelo de linguagem. Nenhum módulo importa SDK de fornecedor. |
| Chaves, modelos e limites | tela `/config/ia`, `src/modules/ia/application/modelosService.ts` | A organização guarda a chave de cada fornecedor, escolhe o modelo por tarefa, vê o uso do dia, muda os tetos e desliga a IA. |
| Suíte de contrato | `scripts/ia-contrato.ts` | Prova um fornecedor com chave real, à mão, fora do CI. |

## Agente da conversa (`/chat`)

- A pessoa conversa com o agente, que chama as ferramentas do registro interno. O painel "O que o agente pode fazer" é desenhado a partir do próprio registro (`modules().conversas.catalogo()`), então ferramenta nova aparece na tela sem código de tela.
- Grupos: `clientes`, `brain`, `midia`, `estrategia` e `especialistas`. A tarefa `agente_conversacional` e a `agente_especialista` precisam de modelo escolhido em `/config/ia`.
- Ferramenta que altera conta nunca aplica direto: `portaoDeAcoes` grava a ação pendente com a prévia e a tela pede confirmação. Com o modo automático da organização ligado, pausar e reduzir orçamento são aplicados sem perguntar (até cinco por turno); o que aumenta ou pode aumentar gasto sempre pede confirmação.
- Acrescentar uma ação: no módulo dono, `definirFerramenta` com classe `reversivel_dentro_do_teto` ou `irreversivel_ou_gasto_novo`, `previa` (lê o estado atual, monta antes e depois, valida na plataforma) e `executar` (aplica de verdade). Registre na lista passada a `criarConversas` em `src/composition.ts`. Teste: escopo de cliente, outra organização e bloqueio por limite.
- A escrita nasce ligada (ADR 0083): funciona onde a conexão tem permissão. Google Ads precisa do segredo `<prefixo>-google-ads-developer-token` no Secret Manager (sem valor, responde "não configurado"). Meta precisa do escopo `ads_management` aprovado no app e na configuração do Login for Business, e das conexões reautorizadas.
- Antes de qualquer escrita a pessoa vê o aviso do agente e aceita (`core.agent_write_consents`, versão em `src/modules/conversas/domain/avisoDeEscrita.ts`). Sem o aceite o agente só lê e a confirmação de ação é recusada no servidor.

## Ligar o servidor MCP

1. Defina `IA_MCP_HABILITADO=true` no ambiente do app. Sem isso a rota responde 404.
2. Em `/config/agentes`, quem administra a organização cria a credencial: nome, ferramentas, alcance e validade (até 90 dias). O segredo aparece uma vez.
3. Configure o cliente MCP com a URL `<endereço do app>/api/mcp`, transporte HTTP e o cabeçalho `Authorization: Bearer <credencial>`.

A credencial é segredo: não vai para repositório, log nem URL. Revogar em `/config/agentes` corta o acesso na chamada seguinte.

## Acrescentar uma ferramenta

1. No módulo dono do dado, declare com `definirFerramenta`: nome (`modulo_verbo_objeto`), descrição fixa, esquema zod estrito de entrada, classe `leitura` e o executor.
2. O executor recebe o escopo do agente (`EscopoDoAgente`). Use a organização do escopo, nunca uma organização vinda da entrada, e confira o cliente com `clienteNoEscopo`.
3. Devolva pouco por padrão: página pequena, cursor e um modo resumido.
4. Registre em `src/composition.ts`: na lista passada a `criarIa` para sair pelo MCP, na passada a `criarConversas` para o agente da conversa (esta exige `titulo` e `grupo`).
5. Teste: sucesso, cliente fora do escopo e outra organização. A ferramenta aparece no MCP e no agente interno ao mesmo tempo.

## Usar IA num módulo

```ts
const resumir = definirTarefa({
  chave: 'resumo_do_catalogo',
  classe: 'rapido_e_barato',
  instrucao: 'Resuma o catálogo informado nos dados em até três frases.',
  saida: z.object({ resumo: z.string().max(600) }),
  orcamento: { passos: 3, tokensDeSaida: 400, tempoMs: 30_000 },
  ferramentas: ['brain_consultar_catalogo'],
});

const resposta = await modules().ia.executor.executar({ organizationId, tarefa: resumir, dados, requestId, agente });
```

- `dados` é sempre tratado como dado não confiável e vai delimitado no pedido. Instrução vai só em `instrucao`.
- A saída volta validada pelo esquema. Nunca execute o que o modelo devolveu.
- `agente` é opcional: sem ele o modelo não recebe ferramenta. Com ele, recebe só a interseção entre as ferramentas da tarefa e as do escopo.
- A tarefa precisa estar registrada para aparecer em `/config/ia`: acrescente-a à lista de tarefas passada ao serviço de modelos em `src/modules/ia/infrastructure/criarIa.ts`. Sem modelo escolhido pela organização ela responde "sem modelo configurado".
- Antes da chamada o executor reserva o uso. IA desligada ou teto diário atingido recusa a tarefa sem abrir a chave.

## Configurar a IA de uma organização

1. Em `/config/ia`, quem administra cola a chave de API do fornecedor. A plataforma testa a chave, guarda o valor cifrado e grava a lista de modelos que ela alcança. A chave não é mais exibida.
2. Em "Modelo por tarefa", escolhe o modelo de cada tarefa.
3. "Testar modelo" faz uma chamada mínima, sem dado de cliente, e mostra a resposta e os tokens.
4. "Uso e limites" mostra as chamadas e os tokens do dia. Quem responde pela organização muda os tetos (padrão: 200 chamadas e 2 milhões de tokens por dia). "Desligar a IA" bloqueia todas as tarefas.

## Rotação da chave do KMS

As chaves de fornecedor são seladas com a mesma chave mestra do cofre de tokens. A rota `POST /api/v0/tokens/recifrar` recifra as duas tabelas e devolve um resumo só. A condição do ADR 0042 não muda: só desative uma versão antiga do KMS com `avaliadas = 0` e `falhas = 0`.

## Provar um fornecedor

```
node --env-file=<arquivo de ambiente> --experimental-strip-types scripts/ia-contrato.ts google GEMINI_API_KEY <id-do-modelo>
```

O modo conversa tem a sua própria suíte, com os mesmos argumentos: `scripts/ia-conversa-contrato.ts` (ferramentas fictícias, quatro casos: ler antes de afirmar, encadear leituras e propor ação, ignorar instrução em nome de campanha e vários clientes no mesmo pedido).

A primeira roda três casos com pedido trivial, sem dado de cliente: saída estruturada, laço com ferramenta e instrução escondida no dado. Imprime o resultado, os tokens e o tempo. O valor da chave nunca é impresso.

## Testes

- `tests/agentes-mcp.test.mjs` exige o app sob teste com `IA_MCP_HABILITADO=true`; sem isso a rota responde 404 e os testes da rota falham. O workflow `ci` define a variável no passo que sobe o app.
- `tests/ia-modelos.test.mjs` usa chaves com o prefixo `orla-teste:`, atendidas por um catálogo e um modelo falsos que só existem fora de produção, sem `TOKENS_KMS_KEY` e com endereço local. Nenhum teste chama fornecedor real.

## Variáveis de ambiente

| Variável | Padrão | Efeito |
| -- | -- | -- |
| `IA_MCP_HABILITADO` | `false` | Liga `POST /api/mcp`. |
| `IA_MCP_CHAMADAS_POR_MINUTO` | `60` | Limite por credencial. |
| `IA_FORNECEDORES_HABILITADOS` | `anthropic,google,openai` | Fornecedores aceitos. `xai` e `moonshot` só entram se listados; o `moonshot`, depois do aceite legal. |
| `GOOGLE_ADS_DEVELOPER_TOKEN` | vazio | Developer token usado pelas ferramentas de Google Ads da conversa. Sem ele elas respondem "não configurado". |
| `META_ESCOPO_DE_GESTAO` | `true` | Desligador de emergência: com `false`, a autorização da Meta deixa de pedir `ads_management`. |

## Dados do warehouse no agente (ADR 0084)

O agente consulta os dados coletados (Meta, Google, RD Station, GA4, Search Console, YouTube, Perfil da Empresa) com `dados_catalogo` e `dados_consultar`: catálogo fixo, SQL montado no servidor com parâmetros, escopo de organização e clientes vindo do servidor, só visão da equipe, até 200 linhas e 1 GB por consulta. Ver `src/modules/dados`.
