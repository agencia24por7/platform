---
status: proposed
date: 2026-12-22
---
# ADR-0101: O RD da Credaz é a fonte da verdade do agente de atendimento, e o agente lê o histórico do número

## Contexto

No ADR 0100, o estado da proposta ficava em `credaz_cfz_estado`, no Postgres do n8n, e o card do RD mostrava só proposta, situação, oferta e unidade consumidora. Com isso:
- o time não enxergava no card o limite, o vencimento, o prazo, a parcela, os documentos e a pausa do agente;
- uma correção feita no card não chegava ao agente.

Além disso, o fluxo usava só o primeiro contato que batia com o telefone e só a negociação aberta mais recente. O agente não sabia se o número já tinha comprado, se já tinha tido crédito negado ou se tinha outra negociação aberta.

## Decisão

1. **Sete campos novos** de negociação foram criados no RD da Credaz em 22/12/2026:
   - `CFZ - Pré-análise` (seleção única: Aprovada, Negada)
   - `CFZ - Limite (R$)`, `CFZ - Prazo (meses)` e `CFZ - Parcela (R$)` (número)
   - `CFZ - Vencimento` e `CFZ - Documentos` (texto)
   - `Agente IA - pausado até` (texto, `dd/mm/aaaa hh:mm`, horário de Recife; só a data vale até 23:59)
2. **O fluxo lê do RD o que é decisão do time:**
   - **Valor.** Qualquer valor diferente da oferta escolhida conta como edição do time: a oferta deixa de valer, a simulação é descartada e o negócio volta para "Condições comerciais". O agente fica sabendo pelo contexto. Um valor ilegível também derruba a oferta, e o agente chama o time. Na dúvida, o fluxo falha para o lado seguro: se uma gravação do fluxo não chegou ao RD, a oferta cai e o lead simula de novo.
   - **Pausa.** Data futura em `Agente IA - pausado até` pausa o agente; campo vazio religa; texto ilegível conta como pausa. A última pausa lida do RD fica copiada em `credaz_wa_pausa_crm`. Se o RD não responder, vale a cópia.
3. **O que é fato da Crefaz fica só como espelho no card:** proposta, situação, oferta, unidade consumidora, pré-análise, limite, vencimento, prazo, parcela e documentos. Editar esses campos não muda nada na Crefaz, e o fluxo regrava o valor certo no passo seguinte. Apagar o número da proposta no card não apaga a proposta na Crefaz, por isso o fluxo não interpreta isso como recomeço.
4. **O Postgres guarda só o que é técnico ou exige atomicidade:**
   - deduplicação de mensagens e eventos;
   - reservas contra envio em dobro;
   - índice proposta → negociação;
   - ids internos da Crefaz e tabela de prazos da simulação;
   - links temporários de arquivo;
   - fila de comandos de pausa.
5. **Pausa pelo WhatsApp:** `#pausar` e `#bot` entram numa fila (`credaz_wa_pausa`) e são aplicados no campo do RD na próxima mensagem do lead, antes de o agente responder. Só saem da fila depois que o RD confirma a gravação. Quando o lead pede uma pessoa, o fluxo grava a pausa de 24 horas direto no card. Se a gravação falhar, a pausa vai para a fila.
6. **Histórico do número:** o fluxo junta todos os contatos do RD com o mesmo telefone (todas as variações) e todas as negociações deles. Usa a negociação aberta mais recente e lê até 5 outras. O agente recebe no contexto:
   - se o número é novo;
   - se há mais de um contato com o número;
   - a lista das outras negociações (nome, data, aberta na etapa X, ganha com valor ou perdida com motivo).

   Para o modelo vai só a situação e o mês de cada pedido: "já é cliente", "crédito não aprovado", "não seguiu" ou "outro pedido ainda aberto". Não vão nomes, valores nem o texto do motivo, porque o mesmo número pode ser de outra pessoa da família. O prompt proíbe revelar pedidos anteriores ao lead.
7. **Aprovação ligada à oferta enviada:** ao selecionar a oferta, o fluxo guarda valor, prazo e parcela enviados. Um aviso de aprovação só confirma a oferta se ela ainda for a mesma; senão o negócio volta para "Condições comerciais". O "Valor liberado (R$)" da negociação ganha vem do valor lido na proposta da Crefaz; o valor da oferta só é usado se a Crefaz não trouxer nenhum.
8. **Pausa de 24 h por pedido de humano:** o fluxo relê a negociação logo antes de gravar e muda só o campo da pausa, para não sobrescrever o que o agente gravou no mesmo turno.

## Riscos conhecidos e aceitos

- Cada mensagem do lead faz mais chamadas ao RD: até 5 leituras de histórico, a lista de campos e, às vezes, uma gravação. O limite de chamadas da API do RD não foi medido.
- Se uma gravação de Valor no RD falhar, a oferta cai na próxima mensagem e o lead simula de novo (falha segura, com atrito).
- Os nomes dos campos de valor na proposta da Crefaz (`valorLiberado`, `valorContratado`) não foram confirmados na documentação; sem eles, vale o valor da oferta.
- `#pausar` só aparece no card na mensagem seguinte do lead. Até lá, quem olha o card não vê a pausa, mas o agente já está pausado.
- A lista de negociações dentro do contato (`contacts[].deals`) e os campos `win`, `deal_lost_reason` e `amount_total` da API v1 do RD não foram conferidos com uma resposta real. A validação é em homologação.
- Quando o número já tem contato no RD mas nenhuma negociação aberta, a negociação nova ainda é criada com um contato novo. Ligar a negociação ao contato existente fica para depois.

## Consequências

- O time vê e controla o atendimento pelo card. Operação: `docs/credaz-atendimento.md`.
- O ADR 0100 continua valendo; este ADR muda só onde o estado vive e o que o agente sabe do número.
