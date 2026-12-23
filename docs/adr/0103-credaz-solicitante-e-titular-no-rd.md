---
status: proposed
date: 2026-12-23
---
# ADR-0103: Na Credaz, quem pede pelo WhatsApp e o titular da conta de luz são contatos separados no RD

## Contexto

No teste de 23/12/2026, um lead pediu o crédito para um parente que é o titular da conta de luz. O fluxo tratava quem conversa como o titular. Por isso:
- o nó `RD · nome do contato` renomeou o contato do WhatsApp com o nome do titular, e as negociações antigas do número passaram a mostrar o nome errado;
- a proposta foi para a financeira com o celular de quem conversa, e a assinatura chegaria à pessoa errada;
- o agente falava "sua pré-análise" com quem não era o titular;
- o histórico da negociação no RD não mostrava nada da conversa, só a criação e as mudanças de etapa;
- um segundo pedido aberto no mesmo número mandava a conversa para o time.

A API v1 do RD aceita mais de um contato por negociação: o contato tem `deal_ids`, `POST /contacts` aceita `deal_ids` e `GET /contacts` filtra por telefone. Ela também grava anotação na negociação com `POST /activities`.

## Decisão

1. **Contato é pessoa, negociação é pedido.**
   - O contato do WhatsApp é quem pede: ele fica ligado a todas as negociações que abrir e nunca é renomeado com os dados de outra pessoa.
   - Cada negociação é o pedido de um titular, e o nome dela é o do titular.
   - Quando o pedido é para outra pessoa, o titular vira um contato próprio, com o celular dele, ligado à mesma negociação. Antes de criar, o fluxo procura pelo celular em todas as variantes (com e sem +55, com e sem o nono dígito) e só reaproveita um contato se o celular e o nome casarem. O nome é normalizado, e vale o nome do RD contido no nome completo ou o contrário. Se só o celular casar, o contato existente não é alterado: nasce um contato novo para o titular, e a anotação diz "já existe contato <nome> com o mesmo telefone; conferir". Contatos do WhatsApp de quem pede nunca são reaproveitados como titular. Se a busca falhar, o fluxo não cria contato: segue sem vincular e anota a falha para o time.
   - Se o titular usa o mesmo WhatsApp de quem pede, o pedido continua para outra pessoa, com a marca `fone_compartilhado`. Vínculo e autorização continuam obrigatórios. Não nasce um segundo contato com o mesmo telefone: o titular aparece no nome da negociação e na anotação ("o titular usa o mesmo WhatsApp do solicitante"), e o solicitante segue como único contato do número.
   - O pedido guarda o contato do solicitante (`ped.solicId`) e o celular do titular (`ped.tel`). As ferramentas usam esse contato como solicitante, e a finalização manda à financeira o celular do titular. Quando a mensagem chega do celular do titular, o agente fala com ele como titular.
2. **`criar_pre_analise` pede `pedido_para`** (`proprio` ou `outra_pessoa`). Para outra pessoa, ele também pede o vínculo, o celular do titular, a ocupação do titular (a do formulário é de quem pede) e a confirmação de que o titular autorizou o uso dos dados (LGPD). Sem isso, a ferramenta recusa. A proposta na financeira leva o celular do titular. O campo `Titular da conta de luz` recebe `Sim` ou `Não`, que diz se quem pede é o titular, como no formulário (ADR 0098).
3. **Pedido ativo por WhatsApp.** A tabela `credaz.wa_pedido_ativo` guarda qual negociação aberta a conversa usa. Sem registro, vale a aberta mais recente. O contexto do agente lista os pedidos abertos do número. Há duas ferramentas novas:
   - `trocar_pedido` muda o pedido ativo;
   - `novo_pedido` abre uma negociação nova para outro titular, ligada ao solicitante, quando o pedido atual já tem titular definido. Se o pedido atual ainda está vazio, ele é reaproveitado e o agente é avisado. A negociação nova nasce como "Novo pedido · <solicitante> · …" e ganha o nome do titular na pré-análise. Ela só vira o pedido ativo depois de ligada ao solicitante. Se ligar ou ativar falhar, a repetição retoma o pedido já criado, sem abrir outro.
   - Depois de `novo_pedido` ou `trocar_pedido`, o agente não usa outra ferramenta na mesma resposta. A resposta e o estado lido ao fim do turno já são os do pedido ativo.
   - Quando a financeira responde sobre um pedido e o lead é avisado, esse pedido passa a ser o ativo. A exceção é quando o lead conversou sobre outro pedido nos últimos 30 minutos ou quando a situação é final. Sem pedido ativo gravado, o fluxo não presume que é este: ativa o pedido do retorno só se o lead não estiver conversando sobre outro. Nesses casos, o aviso começa com "Sobre o pedido de <titular>:", e o contexto do turno seguinte diz ao agente que chegou novidade no outro pedido, para ele perguntar se o lead quer trocar.
   - O arquivo recebido guarda o pedido resolvido para a conversa no turno em que chegou. `enviar_documento` falha fechado e pede ao agente para confirmar com o lead de qual titular é o documento quando:
     - o arquivo é de outro pedido;
     - o arquivo não tem pedido e o número tem mais de um aberto;
     - o arquivo chegou antes de o pedido atual virar ativo.
   Ter outro pedido aberto deixou de forçar a passagem para o time.
4. **O histórico do RD conta a conversa.** A cada marco, o fluxo grava uma anotação com o prefixo "Agente IA:": pré-análise enviada (com quem pediu e o vínculo), contato do titular, pedido novo, troca de pedido, retorno da financeira, limite (só quando muda), simulação, oferta escolhida, documento enviado e cadastro enviado. A anotação não leva CPF. No retorno, cada evento é anotado uma vez. Se a anotação de uma ferramenta falhar, o fluxo segue.

## Consequências

- O time vê no card quem pediu, para quem e o que aconteceu, sem abrir a auditoria.
- Uma pessoa pode cuidar de vários pedidos da família pelo mesmo WhatsApp sem misturar dados.
- O RD pode ter dois contatos com o mesmo telefone (solicitante e titular no mesmo aparelho). A busca do atendimento continua achando o solicitante, porque prefere o contato ligado ao pedido ativo.
- A semântica de `deal_ids` no `PUT /contacts` não está documentada. O fluxo a trata como substituição e sempre envia a lista completa, como o `RD · vincular contato` já fazia.
- A tabela nova é criada pelo próprio fluxo (`Garantir tabelas`, esquema versão 5, que também acrescenta `cfz_operacoes.resultado` e `wa_midias.deal_id` a um banco que já esteja na versão 4); não há passo manual.
