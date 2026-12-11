# Release: Credaz lê o formulário de luz qualificado (ADR 0097)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- PR #351, fluxo `Credaz · Lead Meta → RD`, nó "Montar negociação":
  - O lead do formulário "Credaz - Conta de luz qualificado (dez/26)" (1480850270150176), que não tem a pergunta `produto`, vira negociação de conta de energia.
  - A ocupação e os alertas (⚠ não é titular da conta, ⚠ conta de luz atrasada) entram no nome da negociação.
- PR #351, fluxo `Credaz · Conciliação de leads (de hora em hora)`: a lista fixa de formulários passa a incluir o 1480850270150176.
- O formulário antigo (1100619493022566) segue igual.

## Alvo e precondição

- Alvo: os workflows `SGuzMmyEi9r9GjJY` (Lead Meta → RD) e `RODskblp5mqtIeXZ` (Conciliação), pelo deploy (`scripts/n8n-aplicar-clientes.mjs`, ADR 0053). O deploy não ativa fluxo; os dois já estão ativos.
- Precondição provada:
  - `npm test` verde;
  - `qualidade` e `integracao` verdes no #351;
  - em leads reais, a Meta devolve a chave da opção (`conta_de_energia`), não o texto.

## Como desfazer

Reverter o merge e rodar o deploy. A cópia anterior dos fluxos fica em `/var/backups/tria-n8n/` na VM.

## Depois do deploy

1. No próximo lead do formulário novo, conferir no RD:
   - o nome da negociação mostra produto e ocupação;
   - o produto "Crédito na conta de energia (Celpe)" está vinculado.
2. Leads do formulário novo que chegaram antes do deploy ficaram sem produto. Para corrigir, basta vincular o produto à mão no RD. As respostas continuam na Meta, no id do lead.
