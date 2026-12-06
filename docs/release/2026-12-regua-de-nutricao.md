# Release: régua de nutrição por e-mail (ADR 0034, ADR 0091)

Acompanha o merge `dev` → `main`. Sem Terraform, sem migração e sem corte destrutivo.

## O que entra

- Fluxo novo `24/7 · Régua de nutrição` (`bJ2cLZEWvyO284lY`), gerado por `n8n/geradores/regua.py`: lê as negociações abertas do RD, escreve e revisa o e-mail por contato conforme a fase, envia pelo Gmail e registra o rastreio. Gatilhos: segunda a sexta às 9h (envio), às 18h (resumo diário) e manual (modo de teste, só e-mail interno).
- Tabelas do n8n criadas antes do deploy: `24/7 · regua_estado` (`farIKLpHlZY7C2hb`) e `24/7 · regua_eventos` (`NAOAOG4BC6hh8scE`), sem dado pessoal.
- Entrada no `n8n/clientes-manifesto.json`, ADR 0091 e `tests/regua-nutricao.test.mjs` (20 testes).

## Alvo e precondição

- Alvo: workflow `bJ2cLZEWvyO284lY`, pelo `scripts/n8n-aplicar-clientes.mjs` no deploy. O deploy não ativa fluxo.
- Precondição provada: o fluxo vazio e inativo existe com esse id e nome; as duas tabelas existem; `npm test` (115) e `npm run ambiente:verificar` verdes.

## Como desfazer

Desativar o fluxo (ou apagá-lo) pela interface ou pela API do n8n; as tabelas podem ficar. O JSON anterior fica em `/var/backups/tria-n8n`. Nenhum e-mail enviado volta, e a pausa de um contato se faz pondo `descadastrado = sim` na linha dele em `regua_estado`.

## Depois do deploy (nesta ordem)

1. Rodar uma execução manual (modo de teste): três e-mails `[TESTE]` só para o endereço interno. Conferir assunto, texto, banner, botão, assinatura e aviso de saída, e que nada foi gravado como contato real (ids `teste-*`).
2. Só então ativar o fluxo. A primeira execução às 9h do dia útil seguinte envia ao contato com e-mail válido hoje.
3. Conferir o resumo das 18h e a tabela `regua_eventos`.
