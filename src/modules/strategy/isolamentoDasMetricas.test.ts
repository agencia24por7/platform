import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, it } from 'node:test';

const RAIZ = process.cwd();

function arquivos(pasta: string): string[] {
  return readdirSync(pasta).flatMap((nome) => {
    const caminho = join(pasta, nome);
    if (nome === 'node_modules' || nome === '.next') return [];
    return statSync(caminho).isDirectory() ? arquivos(caminho) : /\.(ts|tsx|mjs)$/.test(nome) ? [caminho] : [];
  });
}

const doCodigo = (pasta: string) => arquivos(join(RAIZ, pasta)).filter((caminho) => !/\.test\.(ts|tsx|mjs)$/.test(caminho));
const quemCita = (padrao: RegExp, pastas: string[]) =>
  pastas.flatMap(doCodigo).filter((caminho) => padrao.test(readFileSync(caminho, 'utf8'))).map((caminho) => relative(RAIZ, caminho)).sort();

describe('isolamento das métricas internas do plano', () => {
  it('só o repositório de métricas toca a tabela', () => {
    assert.deepEqual(quemCita(/strategy_plan_metricas/, ['src', 'app']), ['src/modules/strategy/infrastructure/metricasRepository.ts']);
  });

  it('nenhuma rota, página ou ação de app/ importa o módulo de métricas nem fala em nota_geral', () => {
    assert.deepEqual(quemCita(/strategy\/(application|domain|infrastructure)\/metricas|nota_geral|registrarNota|registrarUso/, ['app']), []);
  });

  it('a nota_geral só existe no esquema do parecer, na instrução ao modelo e no motor', () => {
    assert.deepEqual(quemCita(/nota_geral|CHAVE_DA_NOTA_GERAL/, ['src']), [
      'src/modules/strategy/application/instrucoes/comite.ts',
      'src/modules/strategy/domain/comite/parecer.ts',
    ]);
  });

  it('leitores que servem o plano ao cliente não importam métricas', () => {
    const leitores = ['src/modules/strategy/interface', 'src/modules/strategy/application/cadeiaDoComite.ts'];
    for (const alvo of leitores) {
      const caminhos = statSync(join(RAIZ, alvo)).isDirectory() ? doCodigo(alvo) : [join(RAIZ, alvo)];
      for (const caminho of caminhos) assert.equal(/strategy_plan_metricas|\/metricas'|metricasRepository|RegistroDeMetricas|nota_geral/.test(readFileSync(caminho, 'utf8')), false, relative(RAIZ, caminho));
    }
  });
});
