---
status: accepted
date: 2026-11-30
---
# ADR-0079: Veredito do juiz: o teto de tamanho mede a forma gravada, com prova compacta (24K-120)

Complementa o ADR 0072 §5 (juiz neutro) e o ADR 0076. Não supera nenhum. Sem migração.

## Contexto
- Em produção (2026-11-30), o `ajustar` do plano `2e45a758` falhou seis vezes seguidas com `ia_saida_invalida` e a regra "Veredito acima do tamanho máximo" (`esquemaSaidaDoJuiz`, teto de 16 384 bytes). Antes, `vereditos.N.prova` estourava o tamanho.
- O modelo responde com códigos curtos de URN (`e12`). `esquemaQueAceitaCodigos` os expande para a URN completa (~130 caracteres) num `preprocess`, antes do `refine`. O teto passou a medir o que o modelo não controla: 45 pontos × 3 provas × 130 caracteres passam de 16 KB mesmo com uma resposta correta.
- O mesmo número protege o `payload` do evento `veredito_juiz`, limitado a 16 384 bytes em `core.strategy_plan_events` (migração 0143). Subir só o teto do `refine` quebraria o `INSERT`.
- Nenhuma decisão lê `prova`: `destinosDosPontos` usa só persona, ponto, veredito e motivo. A prova é trilha de auditoria.

## Decisão
1. O teto passa a medir a **forma gravada**, não a URN expandida (`vereditosParaGravar`). A saída do modelo tem teto de 15 000 bytes (`TETO_DA_SAIDA_DO_JUIZ_BYTES`), porque o CHECK do banco mede `pg_column_size` do jsonb, que gasta cerca de 25 a 30 bytes a mais por veredito que o texto (estimativa da revisão, não medida em Postgres); a releitura de eventos já gravados segue em 16 384.
2. O evento grava `prova` como referência compacta `tipo:id`. A organização e o cliente da URN são os do próprio evento e do pacote, e a prova já é filtrada contra as URNs do pacote da execução (`conferirVereditos`), então a referência não perde vínculo nem cruza inquilino.
3. A releitura (`vereditosDoEvento`, usada na segunda rodada e no Gate) usa um esquema próprio do payload gravado: `prova` como texto de até 320 caracteres, o que também aceita o formato antigo (URN completa). O gatilho do banco (0149) só exige `prova` como lista, então não há migração.
4. `destinosDosPontos`, `conferirAjusteContraOJuiz` e o contexto do Gate recebem o tipo mínimo `VereditoDecisivo`, para nunca voltarem a depender da prova.

## Limites
- O pior caso teórico (45 pontos, motivos de 160 caracteres multibyte) ainda passa de 16 KB; ele continua sendo recusado na validação e o modelo recebe o pedido de ser mais conciso. O que mudou é que o caso comum deixa de ser recusado.
- A referência compacta não identifica a organização sozinha; o vínculo vem do evento. Quem precisar da URN completa a reconstrói com `orla:{org}:{cliente}:{tipo}:{id}`.

## Rollback
Reverter o PR. Eventos gravados com prova compacta continuam legíveis pelo esquema novo e deixam de ser lidos pelo antigo; como o veredito existe só enquanto a versão é rascunho, a consequência é o juiz rodar de novo.
