# Release: Content-Type JSON explícito nas chamadas à Crefaz e erro da financeira na auditoria (ADR 0034, ADR 0102)

## O que entra

- PR #373, de `dev` para `main`.
- `Credaz · CFZ · Ferramentas do agente`:
  - as chamadas com corpo à CFZ mandam `Content-Type: application/json`. A pré-análise em homologação voltou 415 no teste de 22/12;
  - a auditoria da ferramenta ganha `erro_financeira`: mascarado antes do corte, sem os valores sigilosos ecoados e sem corpo cru.
- Nenhuma credencial nova. Sem Terraform. O manifesto não muda.

## Antes de mergear

1. `npm test` e as verificações do #373 passando.

## Depois do deploy

1. Ferramentas sai como `atualizado` e continua ativo.
2. Repetir a pré-análise pelo WhatsApp de teste e conferir em `credaz.auditoria` (tipo `ferramenta`) o `http` (202 esperado) e o `erro_financeira`.

## Reversão

- Reverter o merge e rodar o deploy.
