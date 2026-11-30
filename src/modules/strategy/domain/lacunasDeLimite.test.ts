import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { planoMinimo } from './fixturesDeTeste.ts';
import { declararLimitesAusentes, medidasDeLimiteNaoDeclaradas } from './lacunasDeLimite.ts';
import { lerPlano } from './plano.ts';

describe('lacuna de limite ausente declarada pelo servidor', () => {
  it('lê as medidas dos trechos do gate e ignora o que não é limite ausente', () => {
    assert.deepEqual(
      medidasDeLimiteNaoDeclaradas(['orcamento (limite de gasto ausente e não declarado)', 'metas_e_metricas/m1 (limite de custo_por_lead ausente e não declarado)', 'orcamento (limite de gasto ausente e não declarado)', 'x (viola limite de gasto)', 'y (limite de inventada ausente e não declarado)']),
      ['gasto', 'custo_por_lead'],
    );
  });

  it('acrescenta a lacuna válida para a medida sem limite e não duplica', () => {
    const plano = planoMinimo();
    const { plano: declarado, declaradas } = declararLimitesAusentes(plano, ['gasto', 'custo_por_aquisicao']);
    assert.deepEqual(declaradas, ['gasto', 'custo_por_aquisicao']);
    assert.ok(declarado.lacunas.itens.some((l) => l.tipo === 'limite_ausente' && l.medida === 'gasto'));
    assert.equal(lerPlano(declarado).ok, true);
    assert.equal(declararLimitesAusentes(declarado, ['gasto']).declaradas.length, 0);
  });
});
