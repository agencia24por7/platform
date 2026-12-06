# Release: SDR cita as quatro plataformas na verba mínima (ADR 0034)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- A base de conhecimento do SDR passa a dizer que a verba mínima de R$ 5.000 por mês, por 3 meses, é paga direto às plataformas de anúncio (Google, Meta, TikTok e LinkedIn), como o site já informa. Os fluxos `SdrAtendimento0001` e `SdrChatSite00001` são regenerados com o texto.

## Alvo e precondição

- Alvo: `SdrAtendimento0001` e `SdrChatSite00001`, pelo `scripts/n8n-aplicar-clientes.mjs`. Precondição: `npm test` verde (83) e decisão do dono de estender a regra às quatro plataformas.

## Como desfazer

Reverter o merge e rodar o deploy; o JSON anterior fica em `/var/backups/tria-n8n`.
