import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';

Object.assign(process.env, {
  DATABASE_URL: 'postgres://teste:teste@localhost:5432/teste',
  TRIA_WORKER_TOKEN: 'w'.repeat(40),
  TRIA_SESSION_SECRET: 's'.repeat(40),
  TRIA_APP_BASE_URL: 'http://localhost:3000',
  LOG_LEVEL: 'error',
});

const { criarTokenDoApify } = await import('./tokenDoApify.ts');

const conexao = (platform: string, status: string, id = `c-${platform}-${status}`) => ({ id, platform, status }) as never;
const cofreCom = (token: string | null) => {
  const alvos: unknown[] = [];
  return { alvos, cofre: { async obterAcesso(alvo: unknown) { alvos.push(alvo); return token === null ? { ok: false, error: 'sem_token' } : { ok: true, value: { token } }; } } as never };
};

describe('token do Apify da organização', () => {
  it('usa a conexão apify ativa da própria organização e abre o token só pelo cofre', async () => {
    const { cofre, alvos } = cofreCom('TOKEN-FALSO');
    const obter = criarTokenDoApify({ async list() { return [conexao('google_ads', 'active'), conexao('apify', 'active', 'ap-1')]; } }, cofre);
    assert.equal(await obter('org-1'), 'TOKEN-FALSO');
    assert.deepEqual(alvos, [{ organizationId: 'org-1', connectionId: 'ap-1' }]);
  });

  it('sem conexão apify, revogada ou a reautorizar não coleta e nem toca o cofre', async () => {
    for (const lista of [[], [conexao('apify', 'revoked')], [conexao('apify', 'reauth_pending')], [conexao('apify', 'degraded')], [conexao('meta', 'active')]]) {
      const { cofre, alvos } = cofreCom('TOKEN-FALSO');
      assert.equal(await criarTokenDoApify({ async list() { return lista; } }, cofre)('org-1'), null);
      assert.equal(alvos.length, 0);
    }
  });

  it('cofre sem token devolve null', async () => {
    const { cofre } = cofreCom(null);
    assert.equal(await criarTokenDoApify({ async list() { return [conexao('apify', 'expiring')]; } }, cofre)('org-1'), null);
  });
});
