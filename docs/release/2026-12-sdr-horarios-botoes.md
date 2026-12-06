# Release: chat do site com horários em botões e sem valores (ADR 0034)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- O agente do chat do site devolve os horários de reunião em um campo próprio (`opcoes_de_horario`, no máximo 4), e a resposta do webhook passa a levar `opcoes`. O site mostra cada horário como botão; o clique envia o horário como mensagem.
- No chat do site o agente não informa valores, verba mínima, taxa de gestão nem prazo de contrato: valores e estratégia ficam com o especialista na reunião de 30 minutos. O fluxo do WhatsApp não muda de regra.
- O agente do chat responde de forma curta e direta (até 2 frases por mensagem), mantendo o tom cordial.
- Corrige a quebra de linha: a sequência barra e `n` vinda do modelo vira quebra real nos dois fluxos (`SdrAtendimento0001` e `SdrChatSite00001`).

## Ordem

1. Deploy dos fluxos (este release). O site antigo ignora `opcoes`, então não quebra.
2. Deploy do site (repositório `agencia24por7/site`), que desenha os botões.

## Alvo e precondição

- Alvo: `SdrAtendimento0001` e `SdrChatSite00001`, pelo `scripts/n8n-aplicar-clientes.mjs`. Precondição: `npm test` verde (87) e decisão do dono de não citar valores no chat.

## Como desfazer

Reverter o merge e rodar o deploy; o JSON anterior fica em `/var/backups/tria-n8n`.
