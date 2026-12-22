# Release: trava de promessa, canal real do agente da Credaz e RIPD v2 (ADR 0034, ADR 0102)

## O que entra

- PRs #364 e #366, de `dev` para `main`.
- `Credaz · Atendimento (WhatsApp)`, com o mesmo id no n8n:
  - nó novo `Estado após o agente`, que relê `credaz.cfz_estado` depois do agente;
  - `Preparar resposta` passa a conferir cada frase antes do envio. Bloqueia promessa de aprovação ou de liberação, tranquilização sobre o resultado, "aprovado" fora da pré-análise aprovada e qualquer valor (em número ou por extenso) que não veio da Crefaz nem é eco do pedido do lead;
  - quando bloqueia, o lead recebe só a mensagem fixa de passagem para o time, a negociação vai para `chamar_humano` e o motivo e o texto original (mascarado) vão para `credaz.auditoria`;
  - o aviso inicial diz que quem analisa, aprova e define as condições é a Crefaz, e toda resposta com valor termina com o aviso de que os valores não garantem a aprovação;
  - o prompt passa a dizer que o agente não é responsável pela oferta e nunca tranquiliza sobre o resultado.
- #366: Atendimento e Retorno passam a usar o canal real da Credaz (`01A29F049C8E7F56B4703F5A1ADC0A09`, (81) 9145-1419, workspace Omni próprio) e a credencial `Credaz · Z-API Omni` (`b62kdqFnQFDoEiqc`, criada no n8n em 22/12, com a chave de API do workspace). A `24/7 · Z-API Omni` do SDR não muda.
- `docs/lgpd/ripd-leads-credaz.md` versão 2, com a aprovação em branco, e adendo no ADR 0102.
- Nenhum outro fluxo muda. Uma credencial nova (`Credaz · Z-API Omni`), já criada no n8n. Nenhum `a-definir` em credencial. Sem Terraform.

## Antes de mergear

1. `npm test` e as verificações do PR passando (239/239 no #364).
2. O deploy da release anterior (#363) aprovado e concluído, ou este merge leva as duas juntas.

## Depois do deploy

1. `Credaz · Atendimento (WhatsApp)` e `Credaz · CFZ · Retorno da financeira` saem como `atualizado` e continuam inativos.
2. No teste em homologação (passos de `docs/credaz-atendimento.md`), tentar fazer o agente prometer aprovação ou citar valor inventado e conferir que o lead recebe só a mensagem fixa e que o bloqueio aparece em `credaz.auditoria`.
3. Medir os falsos bloqueios em conversas normais antes de ativar em produção.

## Reversão

- Reverter o merge. O deploy volta as versões anteriores do Atendimento e do Retorno, e a cópia fica em `/var/backups/tria-n8n/` na VM.
- Nada muda no banco: a trava só lê `credaz.cfz_estado` e grava na auditoria que já existe.
