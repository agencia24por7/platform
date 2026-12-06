# Release: coletor da Credaz na forma que o n8n guarda (ADR 0034)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- PR #292: o arquivo do coletor da Credaz passa a trazer os parâmetros e as credenciais como o n8n os devolve (sem valores padrão, nome novo da credencial do Sheets). A aplicação de 06/12 falhou na conferência por essa diferença e restaurou o fluxo.
- Com isso a aplicação leva ao n8n a mudança do PR #289: agenda a cada 3 horas no minuto 40 (Recife), etapas refeitas a cada rodada, trava de 150 min e limite de 2 h por execução.

## Alvo e precondição

- Alvo: o workflow `ColetorCredazD001` no n8n de produção, pelo `scripts/n8n-aplicar-clientes.mjs` com `N8N_APLICAR_FLUXOS=true`.
- Precondição provada: duas simulações na VM mostraram só esse fluxo como "atualizaria", e uma classificação nó a nó mostrou só duas diferenças reais (agenda e Controle). Chave da API do n8n gravada no Secret Manager (versão 1). Log de estado pendente da tentativa anterior renomeado para `.resolvido`.
- CI `qualidade` e `integracao` verdes e `security-reviewer` sem achados.

## Como desfazer

O script guarda o JSON anterior em `/var/backups/tria-n8n/ColetorCredazD001-*.json`. Para desfazer: reverter o merge, remover a variável `N8N_APLICAR_FLUXOS` e restaurar o fluxo a partir desse backup (agenda de 8 em 8 horas).

## Depois do deploy

1. Conferir no log da aplicação que o coletor saiu "ok" e o resto "igual".
2. Na primeira rodada, no minuto 40 de hora múltipla de 3, conferir a `meta_insights` (linha do dia atualizada), o `coletor_controle` (horário novo) e o dashboard.
