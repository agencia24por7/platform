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
    const existe = dono("SELECT to_regclass('core.client_market_findings') IS NOT NULL");
    return existe === 't' ? null : `container ${CONTAINER} sem a migração 0156 aplicada`;
  } catch (falha) {
    return `Postgres do container ${CONTAINER} indisponível (${String(falha.message).split('\n')[0]})`;
  }
})();

if (disponibilidade && process.env.CI) {
  describe('Brain: provedor market (migração 0156, ADR 0078 §9)', () => {
    it('o Postgres do harness precisa estar disponível e migrado no CI', () => {
      assert.fail(disponibilidade);
    });
  });
}

const urlsDoRepositorio = disponibilidade ? null : urlsDoBanco();
const motivoSemBanco = disponibilidade ?? 'Postgres do harness sem porta publicada para conexão do repositório';

describe('carregarAchadosDeMercado real contra Postgres (ADR 0078 §9)', { skip: !urlsDoRepositorio && !process.env.CI ? motivoSemBanco : false }, () => {
  it('cenário completo: vigentes primeiro, arquivado e vencido, limite de 100, isolamento e provedor sem URL', async () => {
    assert.ok(urlsDoRepositorio, motivoSemBanco);
    const { stdout } = await executar(
      process.execPath,
      ['--experimental-strip-types', '--no-warnings', 'tests/apoio/mercadoRepositorioCenario.mjs'],
      {
        env: {
          ...process.env,
          DATABASE_URL: urlsDoRepositorio.app,
          DATABASE_URL_WORKER: urlsDoRepositorio.worker,
          ...(urlsDoRepositorio.admin ? { BRAIN_REPO_ADMIN_URL: urlsDoRepositorio.admin } : {}),
        },
        timeout: 120_000,
      },
    );
    assert.match(stdout, /cenario ok/);
  });
});
