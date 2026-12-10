# Release: SDR do WhatsApp lê o formato padrão do Omni (ADR 0034)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- O nó "Normalizar" do fluxo `24/7 · SDR · Atendimento (WhatsApp)` passa a ler o formato padrão do Omni e continua aceitando o formato clássico da Z-API (ADR 0096). Antes, toda mensagem do WhatsApp era descartada em silêncio.
- O `Normalizar` passa a ler o corpo pelo nó do webhook: o `Config` entre os dois devolvia só o `canalId`, e por isso o SDR do WhatsApp ficava mudo mesmo com o formato certo.
- Só `n8n/workflows/agencia/sdr-atendimento.json` muda, gerado por `n8n/geradores/sdr.py`.

## Alvo e precondição

- Alvo: o workflow `SdrAtendimento0001`, pelo deploy (`scripts/n8n-aplicar-clientes.mjs`, ADR 0053). O deploy não ativa fluxo.
- Precondição provada: `npm test` (165) verde; evento real do Omni (entrega 200 de 09/12 23:09) usado nos testes; `qualidade` e `integracao` verdes no PR.

## Como desfazer

Reverter o merge e rodar o deploy. A cópia anterior do fluxo fica em `/var/backups/tria-n8n/` na VM.

## Depois do deploy

1. Mandar um "oi" de um número diferente do canal (+55 81 9294-4339). O SDR deve responder no WhatsApp.
2. Se não responder, abrir a execução em Executions: sem erro significa que o "Normalizar" descartou a mensagem.
3. Testar também o chat do site (`sdr-chat-site`).
