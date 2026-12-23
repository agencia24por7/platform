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
   - Quando o pedido é para outra pessoa, o titular vira um contato próprio, com o celular dele, ligado à mesma negociação. Antes de criar, o fluxo procura pelo celular e só reaproveita um contato com o mesmo nome e o mesmo celular. Se o titular usa o mesmo WhatsApp, nasce um contato separado com o mesmo número.
2. **`criar_pre_analise` pede `pedido_para`** (`proprio` ou `outra_pessoa`). Para outra pessoa, ele também pede o vínculo, o celular do titular e a confirmação de que o titular autorizou o uso dos dados (LGPD). Sem isso, a ferramenta recusa. A proposta na financeira leva o celular do titular. O campo `Titular da conta de luz` recebe `Sim` ou `Não`, que diz se quem pede é o titular, como no formulário (ADR 0098).
3. **Pedido ativo por WhatsApp.** A tabela `credaz.wa_pedido_ativo` guarda qual negociação aberta a conversa usa. Sem registro, vale a aberta mais recente. O contexto do agente lista os pedidos abertos do número. Há duas ferramentas novas:
   - `trocar_pedido` muda o pedido ativo;
   - `novo_pedido` abre uma negociação nova para outro titular, ligada ao solicitante, quando o pedido atual já foi para a financeira. É idempotente por mensagem.
   Ter outro pedido aberto deixou de forçar a passagem para o time.
4. **O histórico do RD conta a conversa.** A cada marco, o fluxo grava uma anotação com o prefixo "Agente IA:": pré-análise enviada (com quem pediu e o vínculo), retorno da financeira, limite, simulação, oferta escolhida, documento enviado e cadastro enviado. A anotação não leva CPF. Se a anotação falhar, o fluxo segue.

## Consequências

- O time vê no card quem pediu, para quem e o que aconteceu, sem abrir a auditoria.
- Uma pessoa pode cuidar de vários pedidos da família pelo mesmo WhatsApp sem misturar dados.
- O RD pode ter dois contatos com o mesmo telefone (solicitante e titular no mesmo aparelho). A busca do atendimento continua achando o solicitante, porque prefere o contato ligado ao pedido ativo.
- A semântica de `deal_ids` no `PUT /contacts` não está documentada. O fluxo a trata como substituição e sempre envia a lista completa, como o `RD · vincular contato` já fazia.
- A tabela nova é criada pelo próprio fluxo (`Garantir tabelas`, esquema versão 4); não há passo manual.
