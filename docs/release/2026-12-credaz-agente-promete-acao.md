# Release: o agente da Credaz não promete ação sem ferramenta nem passa para o time sem pedido (ADR 0034, ADR 0102)

## O que entra

- PR #377, de `dev` para `main`.
- `Credaz · Atendimento (WhatsApp)`:
  - o agente devolve os passos intermediários;
  - trava de promessa de ação sem ferramenta;
  - `chamar_humano` só como transbordo legítimo: pedido explícito do lead, `transbordoDeSistema` do `Contexto` ou `exigeHumano` de ferramenta;
  - prompt: tentar de novo na hora quando o lead pede.
- `Credaz · CFZ · Ferramentas do agente`: o nó `Resposta` devolve `exigeHumano`.
- Nenhuma credencial nova. Sem Terraform. O manifesto não muda.

## Antes de mergear

1. `npm test` e as verificações do #377 passando.

## Depois do deploy

1. Atendimento e Ferramentas saem como `atualizado` e continuam ativos.
2. Pelo WhatsApp de teste: "pode tentar a pré-análise de novo". O agente deve chamar `criar_pre_analise`, que aparece como `ferramenta` em `credaz.auditoria`, e a auditoria mostra o `erro_financeira`, se houver.

## Reversão

- Reverter o merge e rodar o deploy.
