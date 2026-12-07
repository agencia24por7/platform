---
status: accepted
date: 2026-12-06
---
# ADR-0093: O proxy público do n8n não expõe a API pública `/api/v1`

## Contexto

O ADR 0089 deixa público só o que o n8n precisa: `/webhook/*` sem login e o editor atrás do login com dois fatores. O Caddy mandava todo o resto para o n8n, inclusive `/api/v1/*`, a API pública, que responde a quem tem a chave. A revisão de segurança de 2026-12-06, ao avaliar guardar execuções (ADR 0092), apontou que essa chave lê execuções com `includeData=true` pela internet.

Todo consumidor da API vive na VM: o deploy (`scripts/n8n-aplicar-clientes.mjs`) usa `http://n8n-app:5678` pela rede interna do Docker (`N8N_API_URL` no `deploy.yml`) e os scripts de operação rodam por SSH na VM. Nenhum cliente externo usa `/api/v1`. O editor usa `/rest/*`, não `/api/v1`.

## Decisão

O `Caddyfile.n8n` responde 404 a `/api/v1` e `/api/v1/*` para os dois hosts (`N8N_HOST` e `PLATFORM_HOST`). A API continua disponível dentro da VM, em `n8n-app:5678`. A ordem padrão do Caddy põe `respond` antes de `reverse_proxy`; um teste fixa a regra, proíbe `handle`, `handle_path` e `route` no arquivo (que inverteriam essa ordem) e proíbe `N8N_PUBLIC_API_ENDPOINT` e `N8N_PATH` no compose (que mudariam o prefixo da API sem o Caddy acompanhar).

## Consequências

- A chave da API do n8n deixa de funcionar de fora da VM, então vazar a chave sozinho já não dá leitura remota de execuções nem de fluxos. Quem precisa da API usa o SSH da VM.
- O Caddy roda com `admin off` e o deploy só recria o proxy na virada (`N8N_VIRADA=true`). Depois de instalar um Caddyfile novo é preciso validar e reiniciar o `n8n-proxy` na VM (`docker restart n8n-proxy`); a reinicialização leva alguns segundos sem resposta nos webhooks.
- O 404 vale também para a documentação `/api/v1/docs`.
- Enquanto o proxy não é reiniciado, o arquivo em disco difere da configuração em execução; um reinício não planejado (falta de memória, reboot) aplica a mudança sozinho.

## Riscos que ficam fora deste ADR

O Caddy ainda repassa ao n8n, sem login do próprio n8n, `/webhook-test/*`, `/webhook-waiting/*`, `/form/*`, `/form-waiting/*` e `/mcp/*` (nó MCP Server Trigger), e `/mcp-server/http` (acesso MCP da instância, com token próprio). Isso diverge do ADR 0089 ("só `/webhook/*` é público"). Conferir no editor que o acesso MCP da instância está desligado e tratar o restante em ADR próprio.
