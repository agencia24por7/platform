import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { describe, it } from 'node:test';
import { promisify } from 'node:util';
import { PG_CONTAINER as CONTAINER } from './apoio/pgContainer.mjs';
import { urlsDoBanco } from './apoio/bancoDeTeste.mjs';
import { psqlComoDono as dono } from './apoio/psql.mjs';

const executar = promisify(execFile);

const disponibilidade = (() => {
  try {
    const existe = dono(
      "SELECT to_regclass('core.client_market_findings') IS NOT NULL AND to_regprocedure('core.market_runs_pendentes(integer)') IS NOT NULL AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'core' AND table_name = 'market_research_runs' AND column_name = 'lease_ate')",
    );
    if (existe !== 't') return `container ${CONTAINER} sem a migração 0156 e a de avanço da pesquisa (lentes_concluidas, lease_ate, market_runs_pendentes)`;
    return urlsDoBanco() === null ? `sem endereço do Postgres do container ${CONTAINER}` : null;
  } catch (falha) {
    return `Postgres do container ${CONTAINER} indisponível (${String(falha.message).split('\n')[0]})`;
  }
})();

if (disponibilidade && process.env.CI) {
  describe('Mercado: repositório do pesquisador', () => {
    it('o Postgres do harness precisa estar disponível e migrado no CI', () => {
      assert.fail(disponibilidade);
    });
  });
}

describe('Mercado: repositório do pesquisador contra Postgres real', { skip: disponibilidade && !process.env.CI ? disponibilidade : disponibilidade ? true : false }, () => {
  it('cenário completo (solicitação, tetos, trava, avanço idempotente, RLS e arquivamento)', async () => {
    const urls = urlsDoBanco();
    const { stdout } = await executar(process.execPath, ['--experimental-strip-types', 'tests/apoio/mercadoRepositorioCenario.mjs'], {
      env: { ...process.env, DATABASE_URL: urls.app, DATABASE_URL_WORKER: urls.worker },
      timeout: 180_000,
    });
    assert.match(stdout, /cenario ok/);
  });
});
