---
paths:
  - "n8n/**"
  - "scripts/n8n-*.mjs"
  - "scripts/tunel.sh"
  - "infra/compose/**"
---
# n8n

- Fluxos com tag `credaz` ou `agencia` são de terceiros: o agente nunca os usa, edita no n8n nem lista conteúdo. O deploy os aplica a partir de `n8n/workflows/clientes/` e `n8n/workflows/agencia/` por `scripts/n8n-aplicar-clientes.mjs`, e mudar esses arquivos ou o script é PR do humano (ADR 0053).
- Todo workflow novo da plataforma leva a tag `platform`.
- Ambiente: contêineres `n8n-postgres`, `n8n-app` e `n8n-proxy` (compose `docker-compose.n8n.yml`, projeto `n8n`, arquivo de ambiente `/opt/n8n/ambiente`). Nunca recriar `n8n-postgres` nem apagar volume (ADR 0089).
- A chave da API do n8n vem do Secret Manager (`tria-producao-n8n-novo-api-key`), lida na VM; nunca a leia no comando nem a imprima.
- Webhook público do n8n: só `/webhook/*` sem login (ADR 0089). Coletor não grava dado pessoal.
