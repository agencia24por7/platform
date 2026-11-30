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
      "SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'core' AND table_name = 'ai_settings' AND column_name = 'pesquisa_ttl_dias')",
    );
    if (existe !== 't') return `container ${CONTAINER} sem a migração 0155 (colunas pesquisa_* de core.ai_settings)`;
    return urlsDoBanco() === null ? `sem endereço do Postgres do container ${CONTAINER}` : null;
  } catch (falha) {
    return `Postgres do container ${CONTAINER} indisponível (${String(falha.message).split('\n')[0]})`;
  }
})();

if (disponibilidade && process.env.CI) {
  describe('IA: tetos da pesquisa de mercado', () => {
    it('o Postgres do harness precisa estar disponível e migrado no CI', () => {
      assert.fail(disponibilidade);
    });
  });
}

describe('IA: tetos da pesquisa de mercado contra Postgres real', { skip: disponibilidade && !process.env.CI ? disponibilidade : disponibilidade ? true : false }, () => {
  it('cenário (papéis no serviço e no gatilho, colunas próprias, faixa e isolamento)', async () => {
    const urls = urlsDoBanco();
    const { stdout } = await executar(process.execPath, ['--experimental-strip-types', 'tests/apoio/iaPesquisaRepositorioCenario.mjs'], {
      env: { ...process.env, DATABASE_URL: urls.app, DATABASE_URL_WORKER: urls.worker },
      timeout: 180_000,
    });
    assert.match(stdout, /cenario ok/);
  });
});
