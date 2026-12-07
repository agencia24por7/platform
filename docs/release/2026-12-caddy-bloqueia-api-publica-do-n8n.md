# Release: o proxy do n8n responde 404 para `/api/v1` (ADR 0093, ADR 0034)

Acompanha o merge `dev` → `main`. Sem Terraform e sem migração. Muda `infra/compose/Caddyfile.n8n`.

## O que entra

- `Caddyfile.n8n`: `@api path /api/v1 /api/v1/*` e `respond @api 404` antes do `reverse_proxy`. Validado com `caddy validate` na imagem do compose.
- Teste `tests/caddy-n8n.test.mjs` e ADR 0093.

## Passo manual depois do deploy (o deploy instala o arquivo, mas não recria o proxy)

Fazer em horário de pouco tráfego: o reinício leva alguns segundos sem resposta nos webhooks e no editor, e não foi verificado que o formulário do site e a Meta repetem o envio nesse intervalo.

1. O deploy copia o arquivo para `/opt/tria/Caddyfile.n8n`. Até o reinício, o arquivo em disco difere do que roda; um reinício não planejado do proxy aplicaria a mudança sozinho.
2. **Validar antes de reiniciar (obrigatório):** na VM, `docker run --rm -e ACME_EMAIL=a@example.com -e N8N_HOST=n8n.example.com -e PLATFORM_HOST=p.example.com -v /opt/tria/Caddyfile.n8n:/etc/caddy/Caddyfile:ro <imagem do Caddy do compose> caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile`. Só com `Valid configuration` seguir; com o arquivo inválido o `restart: unless-stopped` deixaria o proxy em loop e derrubaria o endpoint de leads dos clientes. Não carregar `/opt/n8n/ambiente` nesse contêiner.
3. `docker restart n8n-proxy` (o Caddy está com `admin off`, não há `caddy reload`).
4. Conferir: `docker exec n8n-proxy grep -c 'respond @api 404' /etc/caddy/Caddyfile` dá 1; de fora, `GET /api/v1/workflows`, `/API/v1/workflows` e `//api/v1/workflows` dão 404, **sem chave e sem enviar chave nenhuma**; `/healthz` dá 200; as execuções do webhook de leads logo depois mostram entradas normais; o deploy seguinte aplica os fluxos pela rede interna e fica verde.

## Alvo e precondição

- Alvo: o contêiner `n8n-proxy` da VM `tria-producao-vm`. Precondição: `docker ps` mostra `n8n-proxy` e `n8n-app` saudáveis; arquivo novo em `/opt/tria`.

## Como desfazer

Reverter o merge, rodar o deploy e reiniciar o `n8n-proxy` de novo. Para voltar na hora, copiar o `Caddyfile.n8n` anterior sobre `/opt/tria/Caddyfile.n8n` e reiniciar o proxy.
