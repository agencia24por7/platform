---
status: accepted
date: 2026-12-13
---
# ADR-0098: As respostas do formulário de luz preenchem campos da negociação no RD

## Contexto

O ADR-0097 colocou a ocupação e os alertas do formulário de luz qualificado no nome da negociação. Isso ajuda na triagem, mas não permite filtrar nem fazer relatório no RD, e a resposta se perde se alguém editar o nome.

## Decisão

1. Três campos de negociação, do tipo opção e não obrigatórios, foram criados no RD da Credaz em 13/12/2026:

| Campo | Id | Pergunta | Opções |
|---|---|---|---|
| Titular da conta de luz | 6b1f40b03dd703001d2c9477 | `titular_conta` | Sim, Não |
| Conta de luz em dia | 6b1f40b003070f001f73605d | `conta_em_dia` | Em dia, Atrasada |
| Ocupação | 6b1f40b1f634d8001dc4d3a5 | `ocupacao` | Aposentado ou pensionista, CLT, Servidor público, Autônomo ou informal, Sem renda fixa |

2. O "Montar negociação" envia os três campos junto com os campos da Meta. Pergunta sem resposta não envia o campo.
3. O nome da negociação continua com a ocupação e os alertas.

## Consequências

- As opções do RD e os textos do fluxo precisam ser iguais. Ao mudar uma opção, mude nos dois lugares.
- O formulário antigo não faz essas perguntas, então os leads dele ficam com os três campos vazios.
- Os leads do formulário novo que chegaram antes do deploy são preenchidos por um script avulso, com as respostas relidas na Meta.
- O teste `tests/credaz-lead-meta-para-rd.test.mjs` fixa todas as opções e o formulário antigo.
