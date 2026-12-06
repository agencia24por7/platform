# Release: chat do site com horários em botões e sem valores (ADR 0034)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- O agente do chat do site devolve os horários de reunião em um campo próprio (`opcoes_de_horario`, no máximo 4), e a resposta do webhook passa a levar `opcoes`. O site mostra cada horário como botão; o clique envia o horário como mensagem.
- O agente, no chat do site e no WhatsApp, não informa valores, verba mínima, taxa de gestão nem prazo de contrato: valores e estratégia ficam com o especialista na reunião de 30 minutos.
- O agente, nos dois canais, responde de forma curta, direta e elegante (até 2 frases por mensagem), mantendo o tom cordial.
- Lead que já existe na tabela (mesmo telefone) é recebido com um cumprimento de reencontro, só na primeira mensagem da conversa. No site, o agente só sabe que o lead existe: nenhum dado, estágio ou conversa de outro canal chega a ele, e o nome vem do que a pessoa digitou. No WhatsApp o contexto já levava e-mail, estágio e reunião gravados (inclusive pelo site); o cumprimento usa o nome do perfil do WhatsApp, não o da tabela. No site, o `Buscar lead` passou a rodar antes do agente; se a leitura falhar, o chat segue e não cria lead duplicado.
- Corrige a quebra de linha: a sequência barra e `n` vinda do modelo vira quebra real nos dois fluxos (`SdrAtendimento0001` e `SdrChatSite00001`).
- RD Station CRM como base de leads nos dois canais (ADR 0090): busca por telefone antes do agente, criação de contato e negociação sem duplicar (fonte do canal) e movimentação de etapa só para frente (Entrar em contato → Contato feito → Apresentação). Pelo site nunca se mexe em contato ou negociação existentes; nos fluxos de conversa o estágio do modelo vale até Contato feito, e só o agendamento leva a Apresentação. O agendamento passa a usar a mesma sincronização.
- Agendamento: o expediente passa a ser de segunda a sexta, com início das 09:00 às 21:00 (o último começa às 21:00); a validação do fluxo de agendamento acompanha. O agente pergunta o melhor período (manhã, tarde ou noite) e oferece 4 horários dentro dele; se o lead sugerir outro horário, o agente confere a agenda pela ferramenta de agendamento e aceita se estiver livre, ou oferece 4 próximos; no site, períodos e horários aparecem como botões.
- Fonte da negociação no RD: "Site" no chat do site; o WhatsApp não grava fonte até o fluxo receber a origem real do clique em anúncio (fontes atuais do RD: Meta, Google, Site, Instagram, Indicação e Parceria; as fontes antigas "Contato pelo Site" e "Contato por Telefone" deixam de ser usadas e podem ser removidas pela interface do RD). No chat do site, a pergunta sobre o período sempre vem com os botões Manhã, Tarde e Noite.

## Ordem

1. Deploy dos fluxos (este release). O site antigo ignora `opcoes`, então não quebra.
2. Deploy do site (repositório `agencia24por7/site`), que desenha os botões.

## Alvo e precondição

- Alvo: `SdrAtendimento0001`, `SdrChatSite00001` e `SdrAgendarReun001`, pelo `scripts/n8n-aplicar-clientes.mjs`. Precondição: `npm test` verde (95) e decisão do dono de não citar valores no chat.

## Como desfazer

Reverter o merge e rodar o deploy; o JSON anterior fica em `/var/backups/tria-n8n`.
