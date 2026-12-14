---
status: accepted
date: 2026-12-14
---
# ADR-0099: A venda da Credaz também é lida dos campos "Valor" e "Produto"

## Contexto

O `Purchase` só era enviado à Meta com "Valor liberado (R$)" preenchido, e a comissão só saía do produto vinculado à negociação. Desde 30/11/2026 o RD da Credaz também tem os campos "Valor" e "Produto", e é neles que a equipe preenche a venda.

Das 6 vendas de 01 a 14/12/2026, 5 têm só "Valor" e nenhuma tem produto vinculado. As duas de fonte Digital não chegaram à Meta.

## Decisão

1. O valor vem de "Valor liberado (R$)". Se estiver vazio ou zerado, vem de "Valor".
2. O produto vem dos produtos vinculados. Se não houver nenhum, vem do campo "Produto", comparado pelo nome.
3. Sem nenhum dos dois valores, a venda continua sem envio (`venda_sem_valor_liberado`) até alguém preencher.

## Consequências

- "Valor" também é usado em negociação aberta, como valor simulado. Por isso ele precisa estar com o valor final antes de marcar a venda: o `Purchase` sai uma vez só por negociação.
- Se o nome de uma opção do campo "Produto" mudar no RD, mude também em `PRODUTO_POR_NOME`.
- O coletor da planilha ainda lê só "Valor liberado (R$)".
