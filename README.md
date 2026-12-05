# ORLA — n8n

Este repositório contém só o n8n da operação (ADR 0089): compose e proxy, Terraform no GCP, scripts de operação e os fluxos dos clientes e da agência. O app original foi arquivado na branch `arquivo/orla-app`.

## Estrutura

| Pasta | Conteúdo |
| --- | --- |
| `n8n/` | `clientes-manifesto.json` e os fluxos em `workflows/clientes/` e `workflows/agencia/` (de terceiros, ADR 0053) |
| `infra/compose/` | `docker-compose.n8n.yml`, `Caddyfile.n8n`, `n8n-preparar.sh`, `n8n-criar-admin.sh` |
| `infra/terraform/` | VM, rede, DNS, backups, segredos e observabilidade no GCP |
| `scripts/` | operação da VM, túnel, aplicação dos fluxos, espera do Terraform no deploy |
| `docs/` | ADRs, roteiros de release, ambiente de agentes |

## Comandos

- `npm test`: testes sem infraestrutura.
- `npm run ambiente:verificar`: valida o ambiente de agentes.

## Deploy

`main` publica pelo `deploy.yml` (n8n apenas) depois do `infra.yml` do mesmo commit. Nunca mergear `dev` em `main` sem seguir `docs/release/`.
