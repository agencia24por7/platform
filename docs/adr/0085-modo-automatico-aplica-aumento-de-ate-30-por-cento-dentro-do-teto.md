---
status: accepted
date: 2026-12-03
---
# ADR-0085: Modo automático aplica aumento de orçamento de até 30% dentro do teto do cliente

Supera o ADR 0082 §3 no trecho "aumento de gasto sempre pede confirmação, mesmo no modo automático". Mantém todo o resto do §3: só administrador liga o modo, retomar e criar campanha sempre pedem confirmação, prévia validada na plataforma, teto de cinco ações automáticas por turno, auditoria em nome da pessoa. Decidido em 2026-12-03 pelo dono do produto ("automático também dentro do teto do cliente"), contra a recomendação da revisão de segurança do ADR 0082.

## Contexto

O ADR 0082 limitou o modo automático a ações que não aumentam gasto, porque o avaliador de limites (`avaliadorDeAutonomia`) compara **uma ação isolada** (orçamento diário novo × 30 dias) com o teto mensal do cliente, sem somar o que o cliente já gasta nem outras ações. Várias ações "dentro do teto" poderiam empilhar muito além dele, e um texto plantado no Brain ou num nome de campanha poderia induzir isso. O dono do produto quer que o modo automático possa aumentar orçamento sem perguntar, dentro do teto.

## Decisão

Um aumento de orçamento é aplicado sem perguntar **somente se todas** as condições valem; qualquer falha delas devolve a ação para confirmação, nunca a recusa:

1. O administrador ligou o modo automático e o turno ainda tem vaga das cinco ações automáticas.
2. A prévia foi validada na plataforma e traz o valor anterior (maior que zero) e o novo. Retomada (anterior zero), campanha nova e valor anterior desconhecido sempre pedem confirmação.
3. O aumento é de no máximo 30% do valor anterior.
4. **Teto somado, não isolado.** O gasto projetado do cliente em reais é `maior gasto diário real dos últimos 7 dias (warehouse, consolidado das plataformas)` + `aumentos automáticos executados para o cliente nas últimas 24 horas` + `este aumento`, e esse total, avaliado como o avaliador já faz (× 30 dias contra a regra de gasto vigente), precisa dar `dentro_do_limite`. A base exige pelo menos 3 dias de dados no warehouse na moeda da ação; sem base, sem regra de gasto vigente, moeda diferente de BRL ou erro ao ler qualquer parte, o resultado é confirmação.
5. A verificação individual do ADR 0082 continua antes: ação que sozinha passa do teto é bloqueada, não só enviada a confirmação.

6. **Turno com dado de terceiros não aumenta sozinho.** Se no turno o agente chamou qualquer ferramenta dos grupos `dados`, `brain` ou `especialistas` (texto que pessoas de fora podem ter escrito: UTM, termo de busca, conteúdo do Brain), o aumento de gasto daquele turno sempre pede confirmação. Pausa e redução continuam automáticas. Fecha o caminho "texto plantado induz aumento" para o fluxo que lê esses dados; nomes de campanha lidos da plataforma não entram nessa trava, porque toda ação sobre campanha precisa deles.
7. **Soma serializada e de todos os autores.** A soma dos aumentos automáticos (ações `automatic` em `pendente`, `executando` ou `executada` nas últimas 24 horas, `depoisPorDia − antesPorDia` da prévia) e a gravação da ação acontecem na mesma transação, sob `pg_advisory_xact_lock` por cliente; se o total não couber no teto, a ação nasce `automatic = false` e pede confirmação. A migração 0162 acrescenta uma política de leitura que deixa quem alcança o cliente enxergar as ações automáticas em curso ou aplicadas dele, de qualquer autor, só para somar; as demais ações continuam visíveis só ao autor.

## Risco residual aceito

- A base de gasto vem do consolidado `vw_ads_diario`: plataforma sem dado coletado (por exemplo o cliente gasta no Google mas só a Meta tem coleta) subestima a base. Mitigação: base exige 3 dias de dados e usa o maior dia; limite de 30% por ação e cinco por turno. Fica como risco aceito até todas as plataformas de cada cliente estarem no warehouse.
- Colegas com acesso ao cliente passam a ver, só para a soma, ações automáticas de outras pessoas (migração 0162).
- Texto plantado em Brain, nome de campanha ou UTM pode induzir aumentos de até 30%, cinco por turno, até o teto do cliente, sem pergunta. Mitigações: limite de 30%, teto somado, base real, auditoria de cada ação como automática, aviso ao operador (versão 2 do aviso), e o modo continuar desligado por padrão.
- A base de gasto vem do warehouse e depende da coleta; coleta atrasada derruba a base e o resultado é confirmação, não aplicação.

## Consequências

- Migração 0162 (política de leitura aditiva). O aviso de escrita sobe para a versão 2 (ADR 0083 §2): todo operador aceita de novo antes de o agente escrever.
- A explicação do botão do modo automático e a instrução do agente passam a dizer que aumento de até 30% dentro do teto é aplicado na hora.
- Desligar o modo automático (`core.agent_settings`) devolve todos os aumentos à confirmação, sem deploy.

## Não verificado

- Nenhuma escrita real foi feita nas plataformas; o comportamento do portão foi provado com plataforma simulada e com o SQL do acumulado em Postgres de teste.
- A regra de gasto vigente dos clientes reais (`conjuntoParaAgente`) e se o consolidado `vw_ads_diario` cobre todas as plataformas de cada cliente: hoje só há Meta, com 2 dias de histórico, então a base exige mais dias antes de qualquer aumento automático.
