import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const caddyfile = readFileSync('infra/compose/Caddyfile.n8n', 'utf8');
const compose = readFileSync('infra/compose/docker-compose.n8n.yml', 'utf8');

test('o proxy público do n8n responde 404 para a API pública', () => {
  assert.match(caddyfile, /@api path \/api\/v1 \/api\/v1\/\*/);
  assert.match(caddyfile, /respond @api 404/);
});

test('o Caddyfile não usa handle, handle_path nem route, que inverteriam a ordem padrão de respond e reverse_proxy', () => {
  assert.doesNotMatch(caddyfile, /^\s*(handle|handle_path|route)\b/m);
  assert.ok(caddyfile.includes('reverse_proxy n8n:5678'));
});

test('o compose não muda o prefixo da API pública do n8n', () => {
  assert.doesNotMatch(compose, /N8N_PUBLIC_API_ENDPOINT|N8N_PATH/);
});

test('o deploy fala com a API do n8n pela rede interna, nunca pelo host público', () => {
  const deploy = readFileSync('.github/workflows/deploy.yml', 'utf8');
  assert.match(deploy, /N8N_API_URL=http:\/\/n8n-app:5678/);
});
