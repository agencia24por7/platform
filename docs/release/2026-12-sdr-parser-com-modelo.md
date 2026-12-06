# Release: SDR com o modelo ligado ao parser de saída (ADR 0034)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- No fluxo `24/7 · SDR · Atendimento (WhatsApp)`, o nó "Formato da resposta" (parser de saída estruturada com correção automática) passa a ter o modelo Gemini ligado. Sem isso o n8n recusa a ativação: "Formato da resposta has no node connected to its required 'Model' input". A correção automática usa o mesmo modelo para consertar uma saída fora do formato.
- Teste novo em `tests/sdr-fluxos.test.mjs`.

## Alvo e precondição

- Alvo: o workflow `SdrAtendimento0001`, pelo `scripts/n8n-aplicar-clientes.mjs`.
- Precondição provada: ativação recusada pela API do n8n com a mensagem acima; `npm test` com 78 testes; `qualidade` e `integracao` verdes.

## Como desfazer

Reverter o merge e rodar o deploy; o script guarda o JSON anterior em `/var/backups/tria-n8n`. Se o fluxo já estiver ativo, desativá-lo antes.

## Depois do deploy

1. Ativar o atendimento pela API do n8n e testar uma conversa real.
