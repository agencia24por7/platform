---
status: accepted
date: 2026-11-30
---
# ADR-0078: O plano só inicia com os limites do cliente cadastrados (24K-132)

Complementa o ADR 0077 (recuperações do motor) e o ADR 0051 (regras, limites e decisões do cliente).

## Contexto
Nas rodadas de E2E real, a ausência de limite do cliente apareceu como falha tardia do Gate: "limite de gasto ausente e não declarado em lacunas" e meta de custo sem limite para conferir. O motor passou a declarar a lacuna sozinho (ADR 0077), o que o destrava, mas o plano nasce com uma ausência que a pessoa poderia ter resolvido antes de gastar uma execução. A decisão do dono: o plano não inicia com nada que possa travá-lo por falta de dado do cliente; o que faltar é pedido antes do início, com uma premissa sugerida.

## Decisão
1. **Prontidão antes do pedido.** `itensDeProntidao` (domínio) exige, em Regras e limites do cliente, um limite de gasto e pelo menos um limite de eficiência (custo por lead, custo por aquisição ou retorno).
2. **Serviço.** `modeloDeCriacao` devolve `prontidao` (itens que faltam, cada um com motivo, como preencher e premissa sugerida) e `podeCriar` só é verdadeiro sem pendência. `pedirPlano` recusa com `validation` e `codigo: prontidao_incompleta` e a mensagem "Antes de iniciar o plano, preencha em Regras e limites: …", sem criar plano nem execução.
3. **Tela.** O formulário de novo plano mostra cada item com a premissa sugerida e o link para Regras e limites.
4. **Indisponibilidade.** Se o cadastro de regras não puder ser lido, o formulário avisa e não libera criar; o serviço sem o cadastro de regras injetado (testes) não aplica a regra.

## Fora desta decisão (próximo passo)
A premissa sugerida hoje é uma frase fixa por item. A premissa calculada pelo modelo a partir do Brain (por exemplo, custo por lead do histórico com folga) exige uma tarefa de IA nova, a tela de aceite e o cadastro do limite pela própria tela, e fica para um ADR próprio. Dados de destino (landing page e WhatsApp) já eram exigidos no pedido e não mudam.

## Consequências
- Cliente sem limites não consegue pedir plano até cadastrá-los; isso é intencional.
- O motor continua declarando a lacuna de limite ausente quando um plano chega ao Gate sem o limite (por exemplo, limite vencido depois do pedido).

## Risco residual (revisão de segurança)
- A prontidão conta qualquer limite com medida, de qualquer escopo, e aceita valor vindo de texto. Um teto de gasto só da Meta libera um plano de Google; a falta aparece no Gate como `limites_do_cliente` e o motor a declara como lacuna. Restringir ao escopo global ou da plataforma pedida e exigir valor numérico fica para um ADR próprio, porque muda o que o cliente precisa cadastrar.
