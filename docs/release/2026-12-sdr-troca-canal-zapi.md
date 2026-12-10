# Release: SDR usa o canal novo do Z-API Omni (ADR 0034)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- PR #345: os fluxos `24/7 · SDR · Atendimento (WhatsApp)` e `24/7 · SDR · Agendar reunião` passam a usar o canal `01A25CD0F6727C8D9414ACA4A4C55AB0` do Z-API Omni, no lugar de `01A2470B078E754AA4C8208356B931D3`. Só a linha do `canalId` no nó Config muda em cada arquivo.

## Alvo e precondição

- Alvo: os workflows `SdrAtendimento0001` e `SdrAgendarReun001`, pelo deploy (`scripts/n8n-aplicar-clientes.mjs`, ADR 0053). O deploy não ativa fluxo.
- Precondição provada: `npm test` (161) verde; `qualidade` e `integracao` verdes no #345.
- Fora do repositório: o token do canal novo é trocado pelo humano na credencial "24/7 · Z-API Omni" do n8n. Sem isso o envio pelo canal novo é recusado.

## Como desfazer

Reverter o merge e rodar o deploy. A cópia anterior dos fluxos fica em `/var/backups/tria-n8n/` na VM.

## Depois do deploy

1. Conferir a credencial "24/7 · Z-API Omni" com o token do canal novo.
2. Ativar os fluxos do SDR só depois do webhook do Omni cadastrado para o canal novo.
3. Testar pelo site (`sdr-chat-site`) e pelo WhatsApp, de um número diferente do número do canal.
