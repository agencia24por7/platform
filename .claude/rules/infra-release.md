---
paths:
  - "infra/**"
  - ".github/**"
  - "docs/release/**"
  - "scripts/vm-*.sh"
  - "scripts/release/**"
---
# Infra e release

- Produção muda por Terraform (`infra/terraform` via `infra.yml`) e pelo `deploy.yml`. O agente roda `terraform plan` e `apply` quando houver credencial (ADR 0069).
- O agente dispara workflow, mergeia PR em `dev` e em `main` e libera release seguindo `docs/release/` (ADR 0034), com plano escrito antes, checks `qualidade` e `integracao` verdes no head e relato depois. `terraform destroy`, corte destrutivo e apagar segredo pedem confirmação nomeada do humano.
- O deploy espera o `infra.yml` do mesmo commit (`scripts/release/aguardar-infra.sh`) e sobe só o n8n.
- Segredos: nunca imprimir valor; criar versão por pipe sem eco.
- A VM de produção fica sempre ligada, pois atende o endpoint de leads dos clientes (ADR 0087). Desligar (`scripts/vm-desligar.sh`) pede confirmação nomeada do humano.
- Nunca apagar backups.
