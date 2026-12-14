# Release: respostas do formulário de luz em campos da negociação (ADR 0098)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- PR #354, fluxo `Credaz · Lead Meta → RD`, nó "Montar negociação": as respostas do formulário de luz qualificado (1480850270150176) preenchem os campos "Titular da conta de luz", "Conta de luz em dia" e "Ocupação" da negociação.
- O nome da negociação e o formulário antigo (1100619493022566) seguem iguais.

## Alvo e precondição

- Alvo: o workflow `SGuzMmyEi9r9GjJY`, pelo deploy (`scripts/n8n-aplicar-clientes.mjs`, ADR 0053). O deploy não ativa fluxo; ele já está ativo.
- Precondição provada:
  - os três campos existem no RD da Credaz, com os ids e as opções do ADR-0098;
  - em 13/12/2026, a API do RD aceitou os mesmos ids e textos em 13 negociações, conferidas por releitura;
  - `qualidade` e `integracao` verdes no #354.

## Como desfazer

Reverter o merge e rodar o deploy. A cópia anterior dos fluxos fica em `/var/backups/tria-n8n/` na VM. Os campos podem continuar no RD: nenhum é obrigatório.

## Depois do deploy

1. No próximo lead do formulário de luz, conferir no RD se os três campos chegam preenchidos.
2. Se algum lead entrou entre 13/12 e o deploy, preencher os campos dele com as respostas da Meta.
