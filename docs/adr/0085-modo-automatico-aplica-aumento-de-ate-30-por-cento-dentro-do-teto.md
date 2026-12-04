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
4. **Teto somado, não isolado.** O gasto projetado do cliente em reais é `base de gasto real` + `aumentos recentes do cliente` + `este aumento`, avaliado como o avaliador já faz (× 30 dias contra a regra de gasto vigente), e precisa dar `dentro_do_limite`.
   - **Base de gasto** (`baseDeGastoDoWarehouse`): para **cada** conta de anúncio vinculada ao cliente (qualquer plataforma, exceto desvinculada), o maior gasto diário dos últimos 7 dias no warehouse; a base é a soma desses máximos. Se qualquer conta do cliente faltar no warehouse, tiver menos de 3 dias, tiver o último dia anterior a D-2, aparecer em outra moeda, trouxer valor nulo ou a resposta vier truncada, a base é desconhecida e o aumento pede confirmação. Isso impede que uma plataforma ainda não coletada deixe a folga do teto "voltar" todo dia.
   - **Aumentos recentes:** soma, nas últimas 72 horas e de **qualquer autor**, dos aumentos das ações automáticas em `pendente`, `executando` ou `executada` e das ações confirmadas em `executando` ou `executada` (`depoisPorDia − antesPorDia` da prévia). Cobre o atraso do warehouse e os aumentos que a pessoa confirmou à mão.
   - **Por campanha:** os aumentos das últimas 72 horas na mesma campanha, mais o novo, não passam de 30% do valor de partida (o valor atual menos esses aumentos). Cinco aumentos seguidos de 30% na mesma campanha não passam de 30% no total.
5. A verificação individual do ADR 0082 continua antes: ação que sozinha passa do teto é bloqueada, não só enviada a confirmação.

6. **Dado de terceiros não aumenta sozinho (lista de confiáveis).** Só ferramentas dos grupos `clientes` e `midia` (cadastro interno e leitura das contas) são tratadas como confiáveis; qualquer outra ferramenta de leitura (`dados`, `brain`, `especialistas`, `estrategia` e grupos futuros) marca o turno, e a marca vale enquanto qualquer mensagem do histórico enviado ao modelo tiver usado essas ferramentas. Com a marca, aumento de gasto sempre pede confirmação; pausa e redução continuam automáticas. Nomes de campanha e anúncio lidos da plataforma ficam fora da marca porque toda ação sobre campanha precisa deles; é o vetor residual aceito.
7. **Soma serializada e de todos os autores.** A soma dos aumentos recentes e a gravação da ação acontecem na mesma transação, sob `pg_advisory_xact_lock` por cliente; se o total não couber no teto, a ação nasce `automatic = false` e pede confirmação. A migração 0162 acrescenta uma política de leitura que deixa quem alcança o cliente enxergar as ações em curso ou aplicadas dele (automáticas ou confirmadas, de qualquer autor), só para somar; as demais ações continuam visíveis só ao autor. A migração também **desliga o modo automático de toda organização**: quem ligou antes valia sob a promessa "aumento sempre pergunta" e liga de novo sob o texto novo.

## Risco residual aceito

- A trava de dados de terceiros não cobre nomes de campanha e anúncio lidos da plataforma. A marca acompanha a janela do histórico que o modelo recebe: mensagem que sai dessa janela deixa de contar, porque o modelo também deixa de enxergá-la.
- A verificação do teto roda dentro da transação que segura a trava por cliente e consulta as regras de limite em outra conexão: muitos aumentos automáticos simultâneos podem esgotar o pool de conexões até o tempo limite, e nesse caso a ferramenta falha sem aplicar nada.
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
