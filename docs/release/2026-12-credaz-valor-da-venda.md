# Release: valor da venda da Credaz enviado à Meta

Roteiro do ADR 0034 para o merge de `dev` em `main`. A aplicação do fluxo segue o ADR 0053.

## O que entra
- `n8n/workflows/clientes/credaz/rd-para-meta-conversoes.json`, nó "Montar evento da Meta": o evento `Purchase` passa a levar `value` = "Valor liberado (R$)" da negociação × comissão do produto. Antes levava `amount_total`, que saía R$ 0 porque os produtos entram com preço 0.
- Comissões informadas pela Credaz em 30/11: INSS 7,5% (empréstimo novo), CLT 3%, FGTS 20%, Bolsa Família 10%, conta de energia 9,5%, cartão de crédito 3%. Empréstimo pessoal não tem comissão informada e segue com valor 0.
- O campo "Valor liberado (R$)" é achado pelo id `6afe225670678a001d492675`, lido na API do RD da Credaz em 30/11. O nome fica como reserva.

## O que não muda
- Sem migração, infra, BigQuery, variável de ambiente nem código do app. Os eventos de etapa não mudam, nem a deduplicação por negociação e evento. Os outros fluxos também ficam iguais.
- Negociação ganha **sem** "Valor liberado" preenchido não é enviada: o fluxo responde `venda_sem_valor_liberado` e não grava a chave, então a próxima atualização da negociação (ao preencher o valor) envia o `Purchase` com o valor certo. Acima de R$ 500 mil liberados vale o mesmo, com `valor_liberado_suspeito`, até alguém corrigir. Se a venda nunca receber o valor, ela não chega à Meta, e a tarefa da etapa Aprovado já pede preencher o valor antes de marcar a venda.
- Sem produto ou com produto sem comissão (empréstimo pessoal): `value` 0.
- Mais de um produto com comissão: vale a taxa do primeiro produto da negociação que tiver comissão.

## Antes de mergear (agente)
1. `qualidade`, `testes` e `smoke` verdes no head do PR de release.
2. `git diff origin/main..origin/dev --stat`: só o JSON das conversões e este roteiro.

## Depois do deploy
1. O passo "Aplicar fluxos do n8n de clientes e da agência" fica verde.
2. Teste ponta a ponta (humano, no RD): criar uma negociação com nome começando por "Teste", fonte Digital, produto "Empréstimo no cartão de crédito" e "Valor liberado (R$)" 5.000, e marcar venda. O fluxo manda esse caso com `test_event_code`. Em "Eventos de teste" do conjunto de dados da Credaz deve aparecer `Purchase` com valor 150 BRL. Depois, apagar a negociação de teste.

## Reversão
- Reverter o PR em `dev` e fazer nova release. O deploy reaplica o JSON anterior.
- INSS tem duas taxas (novo 7,5%, portabilidade 4%) e um só produto no RD. Se a Credaz separar os produtos, o mapa de comissões muda em PR novo.
