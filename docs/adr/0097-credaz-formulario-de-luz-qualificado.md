---
status: accepted
date: 2026-12-11
---
# ADR-0097: O lead do formulário de luz qualificado chega ao RD com produto, ocupação e alertas no nome da negociação

## Contexto

De 01 a 11/12/2026, os 125 leads de formulário da Credaz não geraram nenhuma venda. 44% foram perdidos por "Sem retorno do cliente" e 28% por crédito negado. O formulário antigo é genérico (sete produtos) e só pergunta produto, nome e telefone.

Em 11/12 entrou na Meta o formulário "Credaz - Conta de luz qualificado (dez/26)" (id 1480850270150176), do tipo "maior intenção". Ele faz três perguntas: `titular_conta` (sim, nao), `conta_em_dia` (em_dia, atrasada) e `ocupacao` (aposentado, clt, servidor, autonomo, sem_renda). Ele não tem a pergunta `produto`.

Pela API, a Meta não permite encerrar o formulário conforme a resposta: não há parâmetro de desqualificação, e a tela final é uma só por formulário. Quem não é titular da conta envia o lead do mesmo jeito.

## Decisão

1. O "Montar negociação" trata como conta de energia o lead que não traz `produto` e responde `titular_conta`.
2. A ocupação entra no nome da negociação, por extenso.
3. Quem responde `titular_conta = nao` ou `conta_em_dia = atrasada` ganha um alerta "⚠" no nome da negociação. Assim o Sergio vê o alerta no cartão do funil sem abrir a negociação.
4. A saída ganha `qualificado` (verdadeiro quando não há alerta), para uso futuro.
5. O formulário antigo, com a pergunta `produto`, segue igual.

## Consequências

- Mudam `lead-meta-para-rd.json` e a lista fixa de formulários de `conciliacao-leads.json`, que passa a incluir o 1480850270150176. Sem isso, um lead do formulário novo perdido pelo webhook nunca seria recuperado. O deploy aplica os fluxos pelo manifesto (ADR 0053).
- Todo formulário novo da Credaz precisa entrar nessa lista da conciliação.
- Até o deploy, o lead do formulário novo chega ao RD sem produto e só com o nome. As respostas continuam na Meta e podem ser relidas pelo id do lead.
- O teste `tests/credaz-lead-meta-para-rd.test.mjs` fixa os três casos: qualificado, com alertas e formulário antigo.
