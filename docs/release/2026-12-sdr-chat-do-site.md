# Release: SDR atende também pelo chat do site (ADR 0034)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- Fluxo novo `24/7 · SDR · Chat do site` (`SdrChatSite00001`): webhook `POST /webhook/sdr-chat-site-sdrcha-4d2e8b6a91` com autenticação por cabeçalho `X-API-Key` (credencial `SdrChatSite0001`), mesmo agente, prompt e ferramenta de agendar reunião do atendimento por WhatsApp. Responde ao site de forma síncrona com até 3 mensagens.
- Memória própria por sessão do navegador (`site:<telefone>:<sessão>`), sem ler o histórico do WhatsApp: quem digitar o número de outra pessoa não vê a conversa dela.
- O lead é gravado na mesma tabela de leads pelo telefone no formato do Omni (55 + DDD + número). Quando a pessoa escreve depois pelo WhatsApp, o atendimento já a reconhece (nome, e-mail, estágio e reunião). No chat, um lead que já existe nunca tem nome ou e-mail sobrescritos.
- `24/7 · SDR · Agendar reunião`: a checagem de que o e-mail veio do próprio lead passa a olhar também as sessões do chat do site.
- Testes novos em `tests/sdr-fluxos.test.mjs` (81 no total).

## Alvo e precondição

- Alvo: `SdrChatSite00001` e `SdrAgendarReun001`, pelo `scripts/n8n-aplicar-clientes.mjs`.
- Precondição provada: credencial `SdrChatSite0001` e o fluxo vazio e inativo `SdrChatSite00001` criados na VM antes do deploy (o script só atualiza ids existentes); `npm test` verde.

## Como desfazer

Desativar e apagar `SdrChatSite00001` e a credencial `SdrChatSite0001`; reverter o merge e rodar o deploy (o JSON anterior do agendamento fica em `/var/backups/tria-n8n`).

## Depois do deploy

1. Ativar `SdrChatSite00001` pela API do n8n.
2. Ligar o chat no site (repositório `agencia24por7/site`) com a URL do webhook e o segredo, e testar uma conversa pelo painel.
