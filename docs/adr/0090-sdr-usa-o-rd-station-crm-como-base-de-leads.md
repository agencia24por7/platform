---
status: accepted
date: 2026-12-06
---
# ADR-0090: O SDR da agência usa o RD Station CRM como base de leads, no site e no WhatsApp

Decisão do dono do produto em 2026-12-06: os dois canais do SDR (chat do site e WhatsApp) consultam o mesmo RD Station CRM da agência, para a base de leads ficar alinhada.

## Contexto

Antes, o RD só era tocado ao marcar reunião: criava negociação, contato e fonte, sem checar se o lead já existia (duplicava). A "base" do agente era uma tabela interna do n8n, que o RD não via. O agente nunca movia a negociação de etapa.

## Decisão

1. A cada mensagem, antes do agente, o fluxo busca o contato no RD pelo telefone (variantes `+55…`, sem o `55` e sem o nono dígito). Contato encontrado, ou lead na tabela interna, torna o lead "conhecido": o agente recebe só esse fato e cumprimenta como quem reencontra, sem dados, estágio nem conversa de outro canal.
2. Depois de responder, o fluxo sincroniza com o RD: sem contato, cria negociação e contato juntos (`POST /deals` com `contacts`) na etapa do estágio do agente, com a fonte do canal ("Contato pelo Site" ou "Contato por Telefone"); com negociação aberta, move a etapa só para frente.
3. Mapeamento no Funil Padrão: `novo` → Sem contato; `qualificando` → Contato feito; `interessado` e `aguardando_email` → Identificação do interesse; `reuniao_marcada` → Apresentação. O agente nunca move para Proposta enviada nem para fechamento, e não mexe em negociação fora dessas quatro etapas. `sem_interesse` registra uma anotação; `chamar_humano` só avisa o time por e-mail.
4. O fluxo de agendamento deixa de criar contato e negociação por conta própria: usa a mesma sincronização (etapa Apresentação). Reunião marcada mais de uma vez não duplica.
5. Falha do RD nunca derruba o atendimento: as chamadas seguem em `continueRegularOutput` e, se a busca falhar, a sincronização não cria nada (evita duplicata).
6. A tabela interna continua como cache de estágio e e-mail do WhatsApp.

## Risco aceito

Quem digita no site o telefone de outra pessoa pode descobrir, pelo cumprimento de reencontro, que aquele número já falou com a agência. O dono aceitou o risco em 2026-12-06. Mitigação futura: limite de taxa no webhook do site, ou saudação neutra no site e reencontro só no WhatsApp, onde o telefone é verificado.

## Consequências

- Limite do RD: 120 requisições por minuto. Cada mensagem faz até 3 buscas antes e 3 depois, mais uma leitura e uma escrita ao mover; volume atual cabe com folga.
- Contato conhecido sem negociação aberta (por exemplo, só com negócio fechado) não ganha negociação nova: fica para a próxima iteração.
- A etapa "Negócio Fechad", criada por engano, sai do funil pela interface do RD: a API v1 não tem exclusão de etapa.

## Não verificado

- O formato em que o RD guarda telefones digitados por pessoas; por isso a busca testa três variantes.
- O comportamento real de `POST /deals` com `contacts` inline e de `PUT /deals/{id}` com `deal_stage_id` na raiz vem da documentação; a primeira execução em produção confirma.
