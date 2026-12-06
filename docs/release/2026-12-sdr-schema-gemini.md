# Release: SDR com o formato de resposta aceito pelo Gemini (ADR 0034)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- Nos fluxos `24/7 · SDR · Atendimento (WhatsApp)` e `24/7 · SDR · Chat do site`, o formato de resposta do agente declarava `email_do_lead` com `type: ["string", "null"]`. O Gemini recusa essa declaração (`[400 Bad Request] Unknown name "type" ... Proto field is not repeating`) e o agente caía sempre na resposta de contingência. O campo passa a ser `string`, vazio quando o e-mail não é conhecido.
- Teste novo em `tests/sdr-fluxos.test.mjs` (83 no total) que barra lista em `type` no esquema.

## Alvo e precondição

- Alvo: `SdrAtendimento0001` e `SdrChatSite00001`, pelo `scripts/n8n-aplicar-clientes.mjs`.
- Precondição provada: execução do chat com dados salvos mostrou o erro do Gemini no nó do modelo; `npm test` verde.

## Como desfazer

Reverter o merge e rodar o deploy; o JSON anterior fica em `/var/backups/tria-n8n`.

## Depois do deploy

1. Repetir o teste do webhook do chat e conferir que a resposta vem do agente.
2. Testar uma conversa real pelo WhatsApp.
