---
status: accepted
date: 2026-12-06
---
# ADR-0092: Os fluxos do n8n guardam as execuções com erro; só o de alertas guarda as de sucesso

## Contexto

Em 2026-12-06 o coletor da Credaz apareceu em produção com o salvamento de todas as execuções ligado, editado pela interface do n8n entre 22:39 e 22:52, enquanto o repositório mandava `none`. O deploy das 22:52 tentou voltar ao repositório, a conferência falhou e o script restaurou a versão do n8n. O dono do projeto decidiu guardar as execuções em todos os fluxos para poder depurar.

A revisão de segurança mostrou que `all` em todos os fluxos grava, por 14 dias: o token de página da Meta (saída do nó "Meta: token da página" do coletor), o cabeçalho de autenticação dos webhooks do SDR (a saída do nó Webhook inclui `headers`), a conversa e os dados pessoais dos leads, e que `saveExecutionProgress` no coletor (cerca de 70 nós) pressiona o limite de 640 MB do contêiner do n8n, cuja queda derruba o endpoint de leads (ADR 0087).

## Decisão

1. `saveDataErrorExecution: all` em todos os fluxos de `n8n/workflows/clientes/` e `agencia/` e nos geradores `n8n/geradores/sdr.py` e `regua.py`. É o que permite depurar uma falha.
2. `saveDataSuccessExecution: all` só em `alertas-de-falha`, que já era assim e não carrega dado de lead. Os demais ficam em `none`: eles recebem, devolvem ou consultam dados de leads, ou segredos na saída de algum nó.
3. `saveManualExecutions: false` e `saveExecutionProgress` nunca verdadeiro em todos (o coletor da Credaz o declara `false`, com `callerPolicy: workflowsFromSameOwner`, porque o n8n guarda essas duas chaves nele desde que o fluxo foi salvo pela interface e a conferência do deploy as compara). Isto mantém o item `saveManualExecutions: false` do ADR 0053 §4, que este ADR não supera, e evita a escrita da execução inteira após cada nó.
4. Quem precisar de uma execução de sucesso para investigar liga o salvamento do fluxo por PR, olha e desliga por outro PR. Ninguém edita o fluxo pelo editor do n8n (ADR 0053 §2).

Este ADR supera a parte do ADR 0053 que tratava o salvamento de execuções como `none` nos fluxos com telefone, trocando-a pela regra de erro acima. O resto do ADR 0053 continua valendo.

## Riscos conhecidos e aceitos

- Uma execução com erro guarda os dados dos nós que rodaram até a falha. Se a falha vier depois do nó Webhook do SDR ou do nó "Meta: token da página", o cabeçalho de autenticação ou o token podem estar na execução gravada, por até 14 dias. A mitigação é a poda (`EXECUTIONS_DATA_MAX_AGE=336`) e rotacionar a credencial se alguém suspeitar de leitura. O ganho para um atacante já exige a chave da API do n8n ou o login do editor.
- A retenção efetiva passa de 14 dias por causa dos snapshots de disco e dos dumps do Postgres, que levam `execution_data`; backup não se apaga (regra do projeto).
- A API pública do n8n continua alcançável pelo Caddy para quem tem a chave. Bloquear `/api/v1/*` para fora da VM, já que o deploy usa a rede interna, fica como mudança futura de infra.

## Consequências

- Toda falha de qualquer fluxo fica no n8n por 14 dias com os dados dos nós; o aceite do risco acima vale para erros, não para sucesso.
- A doc de retenção (`docs/lgpd/retencao.md`) e o manifesto passam a dizer isto. Um teste fixa a regra por fluxo.
- Voltar a `none` nos erros é um PR que troca o valor nos JSONs e nos geradores.
