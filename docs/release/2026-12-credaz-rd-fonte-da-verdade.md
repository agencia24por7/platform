# Release: RD como fonte da verdade do agente da Credaz e auditoria da conversa (ADR 0034, ADR 0101, ADR 0102)

## O que entra

- PR #362, de `dev` para `main`.
- Agente (`Credaz · Atendimento (WhatsApp)`, `Credaz · CFZ · Ferramentas do agente`, `Credaz · CFZ · Retorno da financeira`), com os mesmos ids no n8n:
  - lê todos os contatos e negociações do número no RD antes de responder;
  - espelha a Crefaz em 7 campos do card, e o campo `Agente IA - pausado até` manda na pausa;
  - grava a conversa completa em `credaz.auditoria` (só inclusão, hash encadeado, dados mascarados);
  - aplica as travas de crédito no código: situação relida na Crefaz, titularidade, oferta só com pré-análise aprovada, profissão da tabela oficial, conta no nome do lead e aceite conferido contra o texto enviado.
- Fluxos que já estão ativos e mudam no deploy:
  - `Credaz · Lead Meta → RD`: reserva do `leadgen_id`, contato reaproveitado, formulário repetido vira nota na negociação aberta, nova tentativa com alerta;
  - `Credaz · RD → Meta (conversões)`: Purchase de empréstimo pessoal sem comissão;
  - `Credaz · Tarefas por etapa`: nenhuma tarefa enquanto o agente conduz;
  - `Credaz · Conciliação de leads` e `Credaz · Coletor diário`: ajustes do ADR 0102.
- Nenhuma credencial nova e nenhum `a-definir` em credencial. Sem Terraform.

## Antes de mergear

1. Os 7 campos `CFZ - …` e `Agente IA - pausado até` existem no RD da Credaz (criados em 22/12).
2. `npm test` e as verificações do PR passando.

## Depois do deploy

1. Os 3 fluxos do agente saem como `atualizado`. O de ferramentas continua ativo (`ativar`). Atendimento e Retorno continuam inativos.
2. Conferir a próxima execução do `Credaz · Lead Meta → RD` com um lead real: negociação criada, sem duplicata e sem alerta.
3. Conferir a próxima execução do `Credaz · Tarefas por etapa` e do `Credaz · RD → Meta (conversões)`.
4. O schema `credaz` só é criado quando o Atendimento ou o Retorno rodam pela primeira vez. Isso acontece no teste em homologação (passos de `docs/credaz-atendimento.md`), não no deploy.

## Reversão

- Fluxos ativos: reverter o merge. O deploy volta as versões anteriores, e a cópia fica em `/var/backups/tria-n8n/` na VM.
- Agente, antes de ativar o Atendimento ou o Retorno: reverter o merge basta, porque a migração ainda não rodou.
- Agente, depois da migração: as tabelas antigas foram movidas para `credaz.<nome>`. Para voltar à versão anterior, mover cada uma de volta para `public.credaz_<nome>` antes de reativar os fluxos antigos. `credaz.auditoria` e `credaz.wa_saidas` podem ficar: só a versão nova as usa.
