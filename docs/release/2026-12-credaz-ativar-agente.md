# Release: ativa o agente da Credaz para o teste em homologação (ADR 0034, ADR 0053)

## O que entra

- PR #367, de `dev` para `main`.
- `n8n/clientes-manifesto.json`: `Credaz · Atendimento (WhatsApp)` e `Credaz · CFZ · Retorno da financeira` passam a ficar ativos. As Ferramentas já estavam.
- Nenhum conteúdo de fluxo muda. Nenhuma credencial nova. Sem Terraform.

## Antes de mergear

1. `npm test` e as verificações do #367 passando.
2. Os 3 fluxos do agente existem no n8n com os ids do manifesto (importados em 22/12) e as cópias antigas foram apagadas.

## Depois do deploy

1. Atendimento e Retorno saem como `ativado`.
2. Mandar uma mensagem de um celular de teste para (81) 9145-1419 e conferir:
   - a resposta com o aviso inicial;
   - a negociação no RD;
   - a linha em `credaz.auditoria`;
   - a criação do schema `credaz`.
3. Tentar fazer o agente prometer aprovação e conferir o bloqueio.

## Reversão

- Reverter o merge e rodar o deploy, ou desativar o Atendimento no n8n.
