# Release: os fluxos do n8n passam a guardar as execuções com erro (ADR 0092, ADR 0034)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- `saveDataErrorExecution: all` nos 12 fluxos de `n8n/workflows/agencia` e `n8n/workflows/clientes` e nos geradores `n8n/geradores/sdr.py` e `regua.py`. Antes, 11 guardavam `none`; `alertas-de-falha` já guardava tudo.
- O salvamento de sucesso continua `none` em todos, menos em `alertas-de-falha`. `saveManualExecutions` fica `false` e `saveExecutionProgress` fica ausente.
- `docs/adr/0092-…`, `docs/lgpd/retencao.md`, `docs/n8n-clientes-manifesto.md` e o ADR 0090 dizem a nova regra. O teste `aplicacao-de-clientes-execucao` fixa a regra por fluxo.
- Motivo: o coletor da Credaz foi editado pela interface do n8n em 2026-12-06 (salvamento total ligado) e o deploy de 22:52 falhou na conferência ao voltar ao repositório. O repositório passa a ser a fonte; a decisão do dono foi poder depurar.
- O coletor da Credaz volta a `none` no sucesso e sem progresso (valores do repositório): o deploy desliga o que foi ligado à mão no n8n.

## Efeito e riscos conhecidos

- Uma execução com erro guarda os dados dos nós até a falha, por 14 dias (`EXECUTIONS_DATA_MAX_AGE=336`), inclusive dado de lead e, nos fluxos do SDR e no coletor, eventualmente cabeçalho de autenticação ou token de página. O ADR 0092 registra o aceite.
- Snapshots de disco e dumps do Postgres levam `execution_data`: a retenção efetiva passa dos 14 dias.
- A API pública do n8n continua alcançável pelo Caddy para quem tem a chave; o bloqueio de `/api/v1/*` fora da VM está no ADR 0093.

## Alvo e precondição

- Alvo: o passo `Aplicar fluxos do n8n de clientes e da agência` do deploy. Precondição: `npm test` verde e `ColetorCredazD001` ativo (conferido em 2026-12-06). Depois do deploy, conferir que o coletor ficou com a configuração do repositório e que o deploy fecha verde.

## Como desfazer

Reverter o merge e rodar o deploy devolve `none` nos erros. As execuções já guardadas saem sozinhas pela poda de 14 dias.
