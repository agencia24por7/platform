## Ambiente n8n-only (ADR 0089)

Este repositório contém só o n8n e o que é dele. O código do app está na branch `arquivo/orla-app`.

Scripts que tocam produção não têm alvo padrão (ADR 0028): antes de rodar qualquer script novo, rode `--help` (sai sem efeito) e leia o alvo impresso. `infra/compose/n8n-preparar.sh` e `infra/compose/n8n-criar-admin.sh` só agem com `--aplicar`.

Nunca mergear `dev` em `main` sem seguir `docs/release/` (a release atual: `docs/release/2026-12-n8n-isolado-fase-1.md`). O deploy espera o `infra.yml` do mesmo commit e sobe só o n8n (ADR 0034). Agente não aplica nada em produção sem plano escrito, dry-run e relato (ADR 0069).
