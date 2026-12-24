# Agente de atendimento da Credaz (crédito na conta de luz)

Decisões: ADR 0100, 0101, 0102 e 0103. Três fluxos em `n8n/workflows/clientes/credaz/`, gerados por `n8n/geradores/credaz_atendimento.py` (não edite o JSON à mão). A base do agente é `n8n/conhecimento/credaz.md`.

## Ponta a ponta

1. O lead preenche o formulário de luz na Meta. O fluxo `Credaz · Lead Meta → RD` cria o negócio com titular, conta em dia e ocupação.
2. Na tela final do formulário, o botão abre o WhatsApp da Credaz com uma mensagem pronta. O Z-API Omni entrega a mensagem ao webhook do `Credaz · Atendimento (WhatsApp)`.
3. O fluxo:
   - descarta mensagem repetida e mensagem de grupo;
   - grava a mensagem na auditoria;
   - espera a vez do número;
   - guarda foto ou PDF;
   - acha o negócio pelo telefone. Se não houver negócio, cria um com a fonte Digital e o produto conta de luz, reaproveitando o contato que já existe.

   Depois lê o estado e a conversa e chama o agente. Na primeira resposta a um número, o sistema manda antes o aviso fixo: assistente virtual e uso dos dados pela LGPD.
4. O agente segue o passo a passo da API e usa as ferramentas:

| Ferramenta | Rota da API | Grava |
|---|---|---|
| criar_pre_analise | POST propostas/pre-analise (assíncrona) | nº da proposta no RD na hora, etapa Análise de crédito, nome do titular na negociação e campo `Titular da conta de luz`; exige nome completo, `titular=sim` e `pedido_para`. Pedido próprio: grava o nome no contato. Pedido para outra pessoa: exige vínculo, celular e autorização do titular, cria ou vincula o contato do titular e manda o celular dele à financeira (ADR 0103) |
| listar_ofertas | GET propostas/{id}/produtos-ofertados | convênio, tabela e renda presumida (estado); todos os produtos liberados e negados, com motivo, numa anotação do RD e no CONTEXTO |
| calcular_vencimento | POST propostas/{id}/calculo-vencimento | vencimento |
| consultar_limite | POST propostas/{id}/limite-credito | limite |
| simular_oferta | POST propostas/{id}/simulacao-credito | simulação com o valor ajustado à tabela da financeira; o agente mostra todas as opções numeradas; valor diferente invalida a oferta e volta para Condições comerciais |
| selecionar_oferta | PUT propostas/{id}/produtos-ofertados/{produto} (assíncrona) | oferta, unidade consumidora e "Valor" no RD; registra o aceite do lead |
| listar_documentos | POST Propostas/tipos-documentos | lista de documentos |
| enviar_documento | PUT propostas/{id}/documento | documento enviado, etapa Coleta de dados |
| finalizar_proposta | PUT propostas/{id}/proposta-credito (assíncrona) | etapa Proposta no banco; exige profissão da tabela da Crefaz e conta no nome do lead |
| consultar_proposta | GET propostas/{id}/proposta-credito | só lê; lê o CRM antes, a API no máximo a cada 10 min; se a situação mudou, aciona o retorno |
| novo_pedido | só RD | negociação nova ("Novo pedido · …") para outro titular, ligada ao contato do WhatsApp e marcada como pedido ativo; se o pedido atual ainda está vazio, reaproveita ele |
| trocar_pedido | só RD | muda o pedido ativo do WhatsApp entre as negociações abertas |

Cada marco vira uma anotação "Agente IA:" no histórico da negociação, sem CPF (ADR 0103).

Antes de selecionar, enviar documento ou finalizar, a ferramenta relê a situação na Crefaz e recusa fora da fase permitida (ADR 0102).

5. O `Credaz · CFZ · Retorno da financeira` recebe o webhook, relê processamento e proposta na API e então age. Ele atualiza o RD, encerra a negociação quando é o caso, cria tarefa para o time em caso de pendência, avisa o lead no WhatsApp e grava tudo na auditoria. O evento só fica como `feito` depois desses passos. Se algum falhar, o evento é tentado de novo e um alerta é disparado.
6. Situação da financeira e etapa do RD:

| Situação | Etapa |
|---|---|
| Pré-análise | Análise de crédito |
| Seleção Oferta | Condições comerciais |
| Aguard. Cadastro | Coleta de dados |
| Aguard. Análise, Em Análise, Proposta Pendente, Fila Contato | Proposta no banco |
| Aguard. Assinatura, Aguard. Efetivação, Fila Pagamento | Aprovado |
| Operação Paga | Ganha, com "Valor liberado (R$)" |
| Negada, Cancelada | Perdida ("Crédito não aprovado") |

## O time no controle

- **Pelo card (preferido):** o campo `Agente IA - pausado até` manda. Escreva uma data futura (`dd/mm/aaaa hh:mm`, ou só a data, que vale até 23:59) para pausar; apague para religar. Vale a partir da próxima mensagem do lead.
- **Pelo WhatsApp:** `#pausar` enviado pelo WhatsApp da Credaz, dentro da conversa com o lead, pausa o agente para aquele número por 7 dias. `#bot` religa. O comando vai para o card na próxima mensagem do lead.

## O RD é a fonte da verdade (ADR 0101)

| Campo da negociação | Quem decide | O que acontece se o time editar |
|---|---|---|
| `Valor` | time e lead | um valor novo derruba a oferta, volta para "Condições comerciais" e o agente simula de novo com o lead |
| `Agente IA - pausado até` | time | pausa ou religa o agente |
| `CFZ - Proposta`, `CFZ - Situação`, `CFZ - Oferta`, `CFZ - Unidade consumidora`, `CFZ - Pré-análise`, `CFZ - Limite (R$)`, `CFZ - Vencimento`, `CFZ - Prazo (meses)`, `CFZ - Parcela (R$)`, `CFZ - Documentos` | Crefaz (espelho) | nada; o fluxo regrava o valor certo no passo seguinte |

`Valor`, `CFZ - Limite (R$)`, `CFZ - Prazo (meses)` e `CFZ - Parcela (R$)` são "Número simples" no RD: só aceitam inteiro, e o tipo não muda depois de criado. Um valor com centavos faz o RD recusar a gravação inteira da negociação, inclusive situação e etapa. Por isso o fluxo só manda inteiros: o limite vai arredondado para baixo, e a parcela com centavos não vai para o campo numérico (o valor exato fica em `CFZ - Oferta`). Se o RD recusar a gravação, o motivo fica em `erro_crm` na auditoria da ferramenta.

Antes de responder, o agente confere todos os contatos do RD com aquele WhatsApp, lista os pedidos abertos do número (um por titular) e lê até 3 negociações encerradas (ganhas e perdidas). A conversa usa o pedido ativo (`credaz.wa_pedido_ativo`) ou, sem ele, o aberto mais recente.

## Quem pede e quem é o titular (ADR 0103)

- Quem conversa pode ser o titular ou alguém pedindo por ele. O agente confirma de quem é a conta de luz antes da pré-análise: pergunta se o CRM não diz, ou só confirma o que o formulário diz.
- Para outra pessoa, a ocupação é a do titular, não a do formulário, e a finalização manda o celular do titular à financeira. Se o titular usa o mesmo WhatsApp, o pedido fica marcado como `fone_compartilhado` e não ganha um segundo contato com o mesmo número.
- O contato do titular só é reaproveitado se o celular e o nome casarem. Se só o celular casar, nasce um contato novo e a anotação pede para conferir.
- Um retorno da financeira sobre outro pedido só vira o pedido ativo se o lead não estiver conversando sobre outro nos últimos 30 minutos e a situação não for final. Se não virar, o aviso diz de qual titular é. Um documento que chegou em outro pedido é recusado até o lead confirmar de qual titular é.
- Se a mensagem chega do celular do titular, o agente fala com ele como titular.
- O contato do WhatsApp é o solicitante e nunca é renomeado com dados de outra pessoa. O titular vira contato próprio, com o celular dele, ligado à negociação.
- A negociação leva o nome do titular. O campo `Titular da conta de luz` diz se quem pede é o titular (`Sim`) ou não (`Não`), e a primeira anotação diz quem pediu e o vínculo.
- O agente fala do titular pelo primeiro nome e avisa que documentos, conta para receber e assinatura são dele.

## Linguagem com o lead

- O agente chama a financeira de "financeira parceira" e só diz o nome (Crefaz) se o lead perguntar. A financeira manda o contrato por e-mail.
- O aviso "quem analisa, aprova e define valor, prazo e parcela é a financeira parceira" sai uma vez por negociação, junto com os primeiros valores.
- Se a resposta do agente ou um aviso do retorno citar "Crefaz", o fluxo troca por "financeira parceira". A exceção é a resposta do agente quando o lead perguntou qual é a financeira.
- Quando o lead pede uma pessoa, o fluxo cria uma tarefa no RD e pausa o agente por 24 horas.
- Cancelar proposta fica com o time, no portal da Crefaz. O agente só cancela a proposta anterior quando refaz uma pré-análise que falhou por erro técnico da financeira.
- Se a financeira não responder a uma escrita, a operação fica parada. Depois de 30 minutos, nasce uma tarefa "Conferir na Crefaz…" no card, e a operação é liberada em 48 horas.

## Implantação (passos do humano)

1. **Crefaz:** pedir ao gerente comercial login, senha e API Key da API Parceiro V2, de homologação e de produção.
2. **RD da Credaz** (feito em 22/12/2026): 11 campos de negociação. Os 4 do ADR 0100 (`CFZ - Proposta`, `CFZ - Situação`, `CFZ - Oferta`, `CFZ - Unidade consumidora`) e os 7 do ADR 0101. O fluxo acha os campos pelo nome exato; não renomeie.
3. **n8n, credenciais:**
   - `Credaz · CFZ · login`, do tipo Custom Auth, com o JSON `{"body": {"usuario": {"login": "…", "senha": "…", "apiKey": "…"}}}`.
   - `Credaz · Atendimento · entrada do webhook`, do tipo Header Auth, nome `X-API-Key` e um valor aleatório longo.
4. **Z-API Omni** (feito em 22/12/2026, no workspace próprio da Credaz): canal `Credaz`, WhatsApp Web do número (81) 9145-1419, `canalId` `01A29F049C8E7F56B4703F5A1ADC0A09`. O webhook da conta aponta para `https://n8n.agencia24por7.com/webhook/credaz-omni-entrada-9d2c4a7e1b36`, com o header `X-API-Key` e todos os eventos, inclusive as mensagens enviadas pelo próprio número, que é o que faz `#pausar` e `#bot` funcionarem. O envio usa a credencial `Credaz · Z-API Omni` (Header Auth, nome `Authorization`, valor `Bearer <chave de API do workspace>`, uma chave só com a permissão `messages:send`; o token do canal é recusado pela API com 401), separada da `24/7 · Z-API Omni` do SDR. O canal está em teste até 24/12/2026: assinar antes disso.
5. **Regerar** com os ids reais, primeiro em homologação:
   ```
   python3 -I n8n/geradores/credaz_atendimento.py n8n/workflows/clientes/credaz <canalId> <idCredOmni> <idCredEntrada> <idCredCfz> homologacao "Sergio Gabriel" 81994017872
   ```
6. **Importar uma vez** os 3 JSONs no n8n, inativos e com os ids do manifesto (`CredazAtendWa0001`, `CredazCfzFerram01`, `CredazCfzRetorn01`). Os JSONs do repositório não têm o campo `id`: injete o id do manifesto em cada arquivo antes do `n8n import:workflow`. Sem isso, o n8n cria uma cópia com id aleatório, e o deploy recusa com "não existe workflow com o id". Depois disso, o deploy aplica as mudanças (ADR 0053). Feito em 22/12/2026: os 3 importados na VM, as cópias antigas com id aleatório apagadas, e o Atendimento e o Retorno ativados pelo manifesto para o teste em homologação.
7. **Testar em homologação** com um negócio "Teste…" do começo ao fim. Na mesma rodada, validar os pontos em aberto do ADR 0100.
8. **Ir para produção:** regerar com `producao`, mergear e colocar o botão do WhatsApp na tela final do formulário de luz qualificado (Gerenciador de Anúncios).

## Auditoria e compliance (ADR 0102)

Tudo fica no schema `credaz` do Postgres do n8n. A tabela `credaz.auditoria` aceita só inclusão e encadeia as linhas por hash.

| Tipo | Quando | Conteúdo |
|---|---|---|
| `entrada` | cada mensagem do lead | texto, tipo do arquivo, nome do perfil |
| `saida` | cada resposta do agente e cada aviso do retorno | partes enviadas, estágio, se houve erro no envio, versão do prompt e modelo |
| `ferramenta` | cada uso de ferramenta | ação, pedido (só os campos não pessoais abertos), rota, código HTTP e resposta ao agente |
| `aceite` | `selecionar_oferta` e `finalizar_proposta` aceitos pela financeira | oferta (valor, prazo, parcela), o texto mostrado ao lead, a resposta dele e a regra conferida pelo código |
| `retorno` | cada evento novo da financeira | situação, processo, decisão e aviso ao lead |
| `comando` | `#pausar` e `#bot` | o comando |

Consultas úteis (somente leitura):

```sql
select ocorrido_em, tipo, conteudo from credaz.auditoria where telefone = '5581…' order by id;
select ocorrido_em, conteudo from credaz.auditoria where tipo = 'aceite' and proposta_id = '…';
select count(*) from credaz.auditoria a join credaz.auditoria b on b.id = (select max(id) from credaz.auditoria where id < a.id) where a.hash_anterior is distinct from b.hash;
```

Na auditoria, números com 5 dígitos ou mais, datas de nascimento e e-mails aparecem mascarados. O texto original fica só em `credaz.wa_mensagens` (lead) e `credaz.wa_saidas` (respostas enviadas), por 30 dias.

A última consulta confere o encadeamento: o resultado deve ser 0. A retenção é de 5 anos (provisório, a confirmar com o jurídico). Mensagens e arquivos têm retenção de 30 dias, eventos de 90 dias e a fila "conferir" de 48 horas.

## Boas práticas aplicadas

| Área | Prática | Onde |
|---|---|---|
| RD | Um contato por pessoa: o telefone é procurado antes de criar (com e sem o nono dígito), e o contato existente é reaproveitado | `RD · contato`, `RD · plano`, Lead Meta → RD |
| RD | Contato é pessoa, negociação é pedido: solicitante e titular são contatos separados na mesma negociação | `Titular no RD`, ADR 0103 |
| RD | Histórico da negociação com anotação a cada marco, sem dado sensível | `RD · anotar` (ferramentas e retorno) |
| RD | O card é a fonte da verdade; os campos da Crefaz são espelho | ADR 0101 |
| RD | Tarefa só quando uma pessoa precisa agir, com prazo em dia útil; nenhuma tarefa enquanto o agente conduz | Tarefas por etapa, `Tarefa para o time` |
| RD | Formulário repetido vira nota na negociação aberta, não negociação nova | Lead Meta → RD |
| Agente | Diz que é robô e como usa os dados logo na primeira mensagem, por código | `Preparar resposta` |
| Agente | Regras de crédito no código (situação, titularidade, nome, valor, profissão); o prompt só orienta a conversa | `Planejar` |
| Agente | Números só das ferramentas; a parcela vem da simulação e nunca do modelo | `Planejar`, `Interpretar` |
| Agente | Passagem para o humano: tarefa no card, pausa de 24 horas e `#bot` para religar | `Chamar humano?` |
| Agente | Mensagem do lead delimitada como dado, não como instrução | `Contexto` |
| Agente | Consentimento registrado com a mensagem do lead | `Auditar aceite do lead` |
| n8n | Idempotência: reserva antes de chamar a financeira, chave por evento, vez por telefone | `credaz.cfz_operacoes`, `credaz.cfz_eventos`, `credaz.vez` |
| n8n | Nada falha em silêncio: o retorno marca `falhou` e alerta pelo fluxo de erro | `Alertar falha no retorno` |
| n8n | Segredos só no cofre de credenciais; token da Crefaz não é guardado em tabela | ADR 0102 |
| n8n | Subfluxo de ferramentas só aceita o fluxo de atendimento como chamador | `callerPolicy` |
| n8n | JSON gerado por código e testado nó a nó | `tests/credaz-atendimento.test.mjs` |

## Fora da v1

- Crédito do Trabalhador, CP Veículo e CDC Energia (rotas próprias na API). O agente não simula nem dá valores desses produtos. Quando a pré-análise os libera, eles vão numa anotação do RD. O agente conta ao lead uma vez, junto com o limite da conta de luz, com o link da página de cada um no site (www.credaz.com.br/produtos.html), e o time apresenta. O CDC Energia (compra em loja parceira) fica só no RD. Se a conta de luz não for liberada, o agente conta os outros produtos com os links e passa para o time. O catálogo do site está no prompt do agente; se o site ganhar ou perder produto, atualize o gerador.
- Primeira mensagem ativa para o lead do formulário: na v1, quem abre a conversa é o lead, pelo botão.
- Áudio: o agente pede que o lead escreva.
