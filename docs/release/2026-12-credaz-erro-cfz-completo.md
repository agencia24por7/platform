# Release: motivo do 400 da pré-análise na auditoria e CEP nunca inventado (ADR 0034, ADR 0102)

## O que entra

- PR #375, de `dev` para `main`.
- `Credaz · CFZ · Ferramentas do agente`: o `erro_financeira` lê só os campos de mensagem conhecidos, nunca o bloco `data`. Num formato desconhecido, guarda só a estrutura. A ocultação dos valores enviados não diferencia maiúsculas, acentos e espaços.
- `Credaz · Atendimento (WhatsApp)` e `Ferramentas`: o campo `cep` é só o que o lead escreveu, nunca um CEP genérico da cidade.
- Nenhuma credencial nova. Sem Terraform. O manifesto não muda.

## Antes de mergear

1. `npm test` e as verificações do #375 passando.

## Depois do deploy

1. Atendimento e Ferramentas saem como `atualizado` e continuam ativos.
2. Repetir a pré-análise pelo WhatsApp de teste e ler o `erro_financeira` em `credaz.auditoria`.

## Reversão

- Reverter o merge e rodar o deploy.
