# Release: venda da Credaz lida dos campos "Valor" e "Produto" (ADR 0099)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- PR #356, fluxo `Credaz · RD → Meta (conversões)`, nó "Montar evento da Meta":
  - o valor da venda vem de "Valor liberado (R$)" e, se estiver vazio, de "Valor";
  - a comissão vem do produto vinculado e, se não houver, do campo "Produto".
- PR #353: `actions/setup-node` de 7.1.0 para 7.2.0, só no CI.

A trava contra reenvio (ADR 0095) e os eventos de etapa não mudam.

## Alvo e precondição

- Alvo: o workflow `iUGoUq53vrs8aQDO`, pelo deploy (`scripts/n8n-aplicar-clientes.mjs`, ADR 0053).
- Precondição: `npm test` verde; `qualidade` e `integracao` verdes no #356.

## Como desfazer

Reverter o merge e rodar o deploy. A cópia anterior dos fluxos fica em `/var/backups/tria-n8n/` na VM. Evento já enviado à Meta não é desfeito.

## Depois do deploy

1. Atualizar no RD a venda Digital fechada em 14/12, para o fluxo enviá-la. O prazo da Meta é de 7 dias após o fechamento.
2. Conferir na tabela `Credaz · eventos_enviados` uma linha `Purchase` com `ok:eventos_recebidos=1`.
3. A venda Digital de 06/12 já passou do prazo e não é enviada.
