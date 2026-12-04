---
status: accepted
date: 2026-12-04
---
# ADR-0087: A VM de produção fica sempre ligada

Supera o item 3 do ADR 0069 ("a VM é desligada ao fim do uso") e a regra de `CLAUDE.md` e de `.claude/rules/infra-release.md` que mandava desligá-la ao fim de todo trabalho. Informado pelo dono do produto em 2026-12-04: o endpoint de leads dos clientes roda nessa VM, então desligá-la tira o endpoint do ar.

## Contexto

A regra antiga nasceu quando a VM era ambiente de desenvolvimento: ligava-se para trabalhar e desligava-se para economizar. Hoje ela hospeda o app, o n8n com as coletas, o Postgres e o endpoint que recebe os leads dos clientes. Desde 2026-11-24 ela está ligada sem parar, e a regra antiga chegou a ser seguida por reflexo ao fim de sessões.

## Decisão

1. A VM `tria-producao-vm` fica ligada 24 horas por dia. Nenhum agente a desliga ao terminar um trabalho.
2. `scripts/vm-desligar.sh` só roda com confirmação nomeada do humano e `CONFIRMO_DERRUBAR_PRODUCAO=1`; sem essa variável ele sai sem tocar em nada. Continua disponível para incidente (por exemplo, VM comprometida, `docs/lgpd/resposta-a-incidentes.md`) e para janela de manutenção anunciada.
3. Se a VM estiver parada, o agente liga (`scripts/vm-ligar.sh`) e avisa o humano.
4. O orçamento de faturamento do Terraform passa de R$ 60 para R$ 260 por mês, o custo esperado de uma produção 24 horas (VM e2-medium, discos, IP e serviços de apoio), com alertas em 50%, 90% e 100%. O valor antigo era de uma VM ligada por horas.
5. Não se reduz a VM para e2-small: com 1,5 GB de 3,9 GB de memória em uso, contêineres perto dos limites e picos de CPU acima de 100%, não sobra folga para um endpoint de leads.

## Consequências

- O custo do projeto no Google Cloud passa a ser um piso fixo (estimado em US$ 38 por mês); economia vem de compromisso de uso e de revisão do que roda, não de desligar.
- Deploy continua trocando o contêiner do app em poucos segundos; leads recebidos nesse intervalo dependem do reenvio do remetente. Alta disponibilidade (segunda instância ou balanceador) fica fora desta decisão.
- Os roteiros de release antigos que dizem "VM desligada ao fim" (`docs/release/2026-11-*.md`) são históricos e não valem mais.

## Não verificado

- O custo real por serviço: não há exportação de faturamento para o BigQuery; os valores acima são estimativas por preço de tabela sobre o uso medido.
