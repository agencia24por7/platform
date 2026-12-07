---
status: accepted
date: 2026-12-06
---
# ADR-0090: O SDR da agência usa o RD Station CRM como base de leads, no site e no WhatsApp

Decisão do dono do produto em 2026-12-06: os dois canais do SDR (chat do site e WhatsApp) consultam o mesmo RD Station CRM da agência, para a base de leads ficar alinhada.

## Contexto

Antes, o RD só era tocado ao marcar reunião: criava negociação, contato e fonte, sem checar se o lead já existia (duplicava). A "base" do agente era uma tabela interna do n8n, que o RD não via. O agente nunca movia a negociação de etapa.

## Decisão

1. A cada mensagem, antes do agente, o fluxo busca o contato no RD pelo telefone (variantes `+55…`, sem o `55` e sem o nono dígito) e só aceita o contato cujo telefone, reduzido a dígitos, bate com uma variante: o filtro do RD não é confiável sozinho. Contato encontrado, ou lead na tabela interna, torna o lead "conhecido": o agente recebe só esse fato e cumprimenta como quem reencontra, sem dados, estágio nem conversa de outro canal.
2. Depois de responder, o fluxo sincroniza com o RD (fontes de negociação atuais: Meta, Google, Site, Instagram, Indicação e Parceria; o chat do site grava "Site"; o WhatsApp não grava fonte, porque não há fonte de WhatsApp e o fluxo ainda não recebe a origem real do clique em anúncio): sem contato, cria negociação e contato juntos (`POST /deals` com `contacts`) na etapa do estágio do agente, com a fonte do canal quando existe; com negociação aberta, move a etapa só para frente. Se alguma variante da busca falhar e nenhuma achar contato, não cria nada (evita duplicata).
3. Mapeamento no Funil Padrão, que em 2026-12-06 tinha quatro etapas (Entrar em contato, Contato feito, Apresentação e Proposta enviada; a etapa "Identificação do interesse" foi removida e a "Negócio Fechad", criada por engano, também): `novo` → Entrar em contato; `qualificando`, `interessado` e `aguardando_email` → Contato feito; `reuniao_marcada` → Apresentação. O agente nunca move para Proposta enviada nem para fechamento, não mexe em negociação fora dessas três etapas nem em negociação fechada. `sem_interesse` registra uma anotação só na transição; `chamar_humano` só avisa o time por e-mail.
4. O fluxo de agendamento deixa de criar contato e negociação por conta própria: usa a mesma sincronização. Só ele leva a negociação a Apresentação; nos fluxos de conversa, o estágio dito pelo modelo vale no máximo até Contato feito, porque o modelo pode ser induzido por texto do lead. Reunião marcada mais de uma vez não duplica.
4a. O telefone do chat do site não é verificado: pelo site o fluxo só cria contato quando o telefone é desconhecido. Contato ou negociação existentes nunca são movidos nem anotados a partir do site, nem pelo agendamento feito no site. Mover e anotar valem para o WhatsApp, onde o telefone é verificado. Exceção do ADR 0094: o agendamento feito no site move a negociação aberta para Apresentação quando o e-mail do agendamento confere com o do contato no RD.
5. Falha do RD nunca derruba o atendimento: as chamadas seguem em `continueRegularOutput`, com tempo limite de 5 s, sem nova tentativa em buscas e criações (o `POST` repetido duplicaria) e com uma nova tentativa só no `PUT`.
6. A tabela interna continua como cache de estágio e e-mail do WhatsApp.

## Risco aceito

Quem digita no site o telefone de outra pessoa pode descobrir, pelo cumprimento de reencontro, que aquele número já falou com a agência. O dono aceitou o risco em 2026-12-06. Mitigação futura: limite de taxa no webhook do site, ou saudação neutra no site e reencontro só no WhatsApp, onde o telefone é verificado.

## Riscos conhecidos

- Pelo site, um script com telefones aleatórios cria um contato e uma negociação por número, como já fazia a tabela interna, e consome a cota do RD. Mitigação futura: limite de taxa no webhook do site, ou criar só depois que o lead passar de `novo`.
- Duas mensagens simultâneas de um número novo podem criar duas negociações (sem trava por telefone).
- Os erros do RD ficam gravados nas execuções com erro por 14 dias (ADR 0092, que superou a regra de não salvar execuções); as execuções de sucesso do SDR não são salvas.

## Consequências

- Limite do RD: 120 requisições por minuto. Cada mensagem faz até 3 buscas antes e 3 depois, mais uma leitura e uma escrita ao mover (de 7 a 9 chamadas); o volume atual cabe, mas o teto é de cerca de 13 mensagens por minuto somando os canais.
- Contato conhecido sem negociação aberta (por exemplo, só com negócio fechado) não ganha negociação nova: fica para a próxima iteração.
- Mudar as etapas do funil no RD exige atualizar os ids em `n8n/geradores/sdr.py`: um id removido faz o `POST /deals` responder 422 (aconteceu no primeiro teste em produção).

## Não verificado

- O formato em que o RD guarda telefones digitados por pessoas; por isso a busca testa três variantes.
- O comportamento real de `POST /deals` com `contacts` inline e de `PUT /deals/{id}` com `deal_stage_id` na raiz vem da documentação; a primeira execução em produção confirma.
