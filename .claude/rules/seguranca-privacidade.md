---
paths:
  - "infra/compose/**"
  - "infra/terraform/**"
  - "scripts/n8n-*.mjs"
---
# Segurança e privacidade

- Segredo nunca em log, resposta, URL, query string nem comentário; criar versão no Secret Manager por pipe, sem eco.
- Sem dado pessoal em coletores.
- Editor do n8n atrás do login do n8n com dois fatores; só `/webhook/*` é público (ADR 0089). Endpoint novo sem autenticação precisa de justificativa em ADR.
- O admin do n8n é criado antes de o proxy ir ao ar (`n8n-criar-admin.sh` recusa rodar com `n8n-proxy` ativo).
- Toda mudança nesta área passa por `security-reviewer` (Opus) com o diff antes de concluir.
