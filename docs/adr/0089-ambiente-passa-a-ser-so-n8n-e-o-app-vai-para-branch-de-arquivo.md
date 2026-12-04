---
status: accepted
date: 2026-12-04
---
# ADR-0089: O ambiente passa a ser só n8n; o app é arquivado em outra branch

Supera o ADR 0087 apenas no que diz que a VM hospeda o app. A VM continua ligada 24 horas por dia, agora para o n8n e o endpoint de leads dos clientes. Supera também, no que o app abrange, os ADRs 0082, 0083, 0084, 0085, 0086 e 0088, que descrevem o agente de chat e as escritas em plataformas.

## Contexto

O dono do produto decidiu em 2026-12-04 que a prova de conceito do app fracassou. O que fica é o n8n, com as automações da Credaz. O que o n8n precisa para rodar é o Postgres dele e o proxy. O app, o cofre de tokens, o agente, o BigQuery da plataforma e as automações do ORLA saem. O dono decidiu também que não há backup do Postgres atual: a decisão é final. Os backups que já existem no bucket não são tocados.

## Decisão

1. **Ambiente final**: uma VM com três contêineres, `n8n`, `postgres` (só o banco do n8n) e `proxy` (Caddy). Imagem do n8n fixada por `@sha256`, a mesma que roda hoje. Login padrão do n8n, com um usuário admin criado no setup do dono.
2. **Credaz é a única carga a proteger.** O n8n atual, com os fluxos dela, fica no ar até o n8n novo estar provado. Os fluxos de `n8n/workflows/clientes/` migram por PR do humano (ADR 0053), por último, e só quando o ambiente novo estiver pronto.
3. **Hosts.** O n8n responde em `n8n.agencia24por7.com`, onde os webhooks da Credaz já estão registrados, e em `platform.agencia24por7.com`. `WEBHOOK_URL` continua apontando para `n8n.agencia24por7.com`, para não quebrar o remetente de leads.
4. **Editor sem o app na frente.** A autenticação por `forward_auth` ao app deixa de existir. O editor fica atrás do login do n8n, com dois fatores ligados no admin e o limite de tentativas nativo do n8n. Só `/webhook/*` público é liberado sem login, como hoje.
5. **Terraform só do n8n.** Ficam VM, rede, DNS, disco, backup do bucket, orçamento e observabilidade. Saem os recursos exclusivos do app: tokens e KMS do cofre, segredos de OAuth, BigQuery da plataforma. A remoção desses recursos é irreversível e só roda com confirmação nomeada do humano.
6. **Segredos e ordem.** O admin é criado antes de o proxy ir ao ar (o script recusa rodar com `n8n-proxy` ativo, para não deixar a instância exposta sem dono). A senha do admin é gerada, gravada no Secret Manager e nunca impressa em conversa nem em log.
7. **Branch de arquivo.** O projeto completo é preservado na branch `arquivo/orla-app`, criada a partir de `main` antes da remoção. Depois, `main` passa a conter só o n8n e o que é dele, por PR (nunca push direto).
8. **Ordem.** Construir o n8n novo ao lado do atual, provar com um fluxo de teste, migrar a Credaz, virar o tráfego, só então parar o app e o n8n antigo, e por último apagar o que for do app.

## Alternativas consideradas

- **Manter o app enxuto.** Rejeitada pelo dono: a POC fracassou e o custo de manutenção não se justifica.
- **Reaproveitar o banco do n8n atual.** Rejeitada: o objetivo é um ambiente limpo, do zero, com nova chave de criptografia; as credenciais das plataformas são reconectadas no n8n.

## Consequências

- Conexões OAuth (Meta, Google, RD), chat, auditoria e escopo por cliente deixam de existir.
- O monitoramento e o smoke do deploy deixam de checar `/api/health`.
- Sem backup do Postgres atual: o que for apagado do app não volta, a não ser pela branch de arquivo (código) e pelos backups já existentes no bucket.

## Não verificado

- Se algum fluxo da Credaz chama o app em tempo de execução. O conteúdo deles não é lido pelo agente (ADR 0053); o humano confirma antes da migração.
