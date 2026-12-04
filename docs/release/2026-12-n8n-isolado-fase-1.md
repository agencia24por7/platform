# Release: n8n isolado, fase 1 (ADR 0089)

Acompanha o merge `dev` → `main`. Segue o ADR 0034. Sem migração de banco e sem corte destrutivo.

## O que entra

- ADR 0089: o ambiente passa a ser só n8n; o app vai para a branch `arquivo/orla-app`.
- `infra/compose/docker-compose.n8n.yml`, `Caddyfile.n8n`, `n8n-preparar.sh`, `n8n-criar-admin.sh`: n8n novo ao lado do atual, sem proxy e sem domínio até a virada.
- Terraform: 4 contêineres de segredo `n8n-novo-*` e as 4 permissões da VM. `plan`: 8 a criar, 0 a alterar, 0 a destruir.

## Alvo e precondição

- Alvo: projeto `tria-platform`, VM `tria-producao-vm`.
- O deploy do merge troca o contêiner do app em segundos; o n8n atual e os webhooks da Credaz não são tocados.

## Como desfazer

Reverter o merge. Os segredos criados ficam sem versão; removê-los depois pede confirmação.

## Depois do deploy (nesta ordem, cada passo com plano e relato)

1. `n8n-preparar.sh --aplicar` na VM (cria as versões dos segredos e o arquivo de ambiente, sem imprimir valor).
2. Subir `n8n-postgres` e `n8n-app` sem o profile `virada`, em rede interna.
3. `n8n-criar-admin.sh --aplicar` antes de qualquer proxy no ar.
4. Aplicar os fluxos `credaz` e `agencia` no n8n novo com `scripts/n8n-aplicar-clientes.mjs`, sem editar os arquivos.
5. Testar os webhooks da Credaz no n8n novo, e só então virar proxy e DNS.
