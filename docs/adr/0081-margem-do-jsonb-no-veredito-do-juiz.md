---
status: accepted
date: 2026-11-30
---
# ADR-0081: Margem do jsonb no veredito do juiz: gravar até 15 000 bytes de texto (24K-120)

Complementa o ADR 0080. Não supera nenhum. Sem migração.

## Contexto
O ADR 0080 corta as provas na gravação até o texto JSON do payload caber em 16 384 bytes. O CHECK do banco (`strategy_plan_events`, migração 0143) mede `pg_column_size` do jsonb, que gasta cerca de 25 a 30 bytes a mais por veredito que o texto (estimativa da revisão de segurança, não medida em Postgres). Um payload entre ~15 e 16,4 KB de texto passaria no código e falharia no `INSERT`, virando falha terminal `interno` em vez de resposta corrigível.

## Decisão
`caberNoTamanhoDoEvento` passa a cortar até `TETO_DE_GRAVACAO_DO_VEREDITO_BYTES` (15 000), mantendo 16 384 como o limite do banco. Sem prova, o pior caso de 45 vereditos com motivo de 160 caracteres ASCII tem cerca de 14,4 KB e cabe com folga.

## Limites
- Motivos de 160 caracteres multibyte (até 320 bytes) em 45 vereditos passam de 15 KB mesmo sem prova. Não há corte determinístico sem reescrever o motivo, então o caso continua dependendo do prompt pedir resposta curta (ADR 0080 §3).
- A folga de ~1,3 KB é estimativa; medir com `SELECT pg_column_size($1::jsonb)` num Postgres descartável é acompanhamento.

## Rollback
Reverter o PR.
