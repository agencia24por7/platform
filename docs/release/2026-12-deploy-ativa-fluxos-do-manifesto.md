# Release: o deploy ativa os fluxos que o manifesto marca como ativos (ADR 0034)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- O manifesto `n8n/clientes-manifesto.json` aceita `"ativar": true` por fluxo. Depois de aplicar, `scripts/n8n-aplicar-clientes.mjs` garante que esse fluxo está ativo: ativa se estiver inativo, confere o resultado e falha o deploy se o n8n não ativar. Sem o campo nada muda.
- `SdrAgendarReun001` passa a ter `"ativar": true`. Em 2026-12-06 ele estava inativo em produção: o deploy preserva o estado do fluxo e ninguém o tinha ativado, então a ferramenta `agendar_reuniao` falhava com "Workflow is not active".

## Alvo e precondição

- Alvo: o passo `Aplicar fluxos do n8n de clientes e da agência` do deploy. Precondição: `npm test` verde (130) e o fluxo `SdrAgendarReun001` já ativo (ativado à mão em 2026-12-06, então o primeiro deploy só confere).

## Como desfazer

Reverter o merge e rodar o deploy; o campo some e o script volta a preservar o estado atual do fluxo. Para manter desligado um fluxo com `ativar`, tire o campo do manifesto num PR: só o `POST /api/v1/workflows/<id>/deactivate` é desfeito pelo deploy seguinte.
