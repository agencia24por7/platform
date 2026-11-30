import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mediaDasNotas, mediana, notaDeConsumo, notaValida, resumirPlano, somarUso, tokensDoPlano } from './metricas.ts';

describe('métricas do plano', () => {
  it('aceita nota de 0 a 10 e recusa o resto', () => {
    for (const bom of [0, 5.5, 10]) assert.equal(notaValida(bom), true);
    for (const ruim of [-0.1, 10.1, Number.NaN, Infinity, '7', null, undefined]) assert.equal(notaValida(ruim), false);
  });

  it('média das notas ignora inválidas e arredonda a uma casa', () => {
    assert.equal(mediaDasNotas([7, 8, 8]), 7.7);
    assert.equal(mediaDasNotas([7, 99, Number.NaN]), 7);
    assert.equal(mediaDasNotas([]), null);
  });

  it('mediana de quantidade par e ímpar, ignorando negativos', () => {
    assert.equal(mediana([5, 1, 3]), 3);
    assert.equal(mediana([1, 2, 3, 10]), 2.5);
    assert.equal(mediana([-1]), null);
    assert.equal(mediana([]), null);
  });

  it('nota de consumo: mediana vale 5, metade vale 10, o dobro vale 0', () => {
    assert.equal(notaDeConsumo(1000, 1000, 5), 5);
    assert.equal(notaDeConsumo(500, 1000, 5), 10);
    assert.equal(notaDeConsumo(2000, 1000, 5), 0);
    assert.equal(notaDeConsumo(100, 1000, 5), 10);
    assert.equal(notaDeConsumo(9000, 1000, 5), 0);
    assert.equal(notaDeConsumo(0, 1000, 5), null);
    assert.equal(notaDeConsumo(1414, 1000, 5), 2.5);
  });

  it('sem base suficiente de outros planos não inventa nota', () => {
    assert.equal(notaDeConsumo(1000, 1000, 2), null);
    assert.equal(notaDeConsumo(1000, null, 9), null);
    assert.equal(notaDeConsumo(1000, 0, 9), null);
    assert.equal(notaDeConsumo(-1, 1000, 9), null);
  });

  it('soma uso de vários passos e resume o plano contra a mediana dos outros', () => {
    const uso = somarUso([
      { chamadas: 2, tokensEntrada: 600, tokensEntradaCache: 100, tokensSaida: 100 },
      { chamadas: 1, tokensEntrada: 250, tokensEntradaCache: 0, tokensSaida: 50 },
    ]);
    assert.deepEqual(uso, { chamadas: 3, tokensEntrada: 850, tokensEntradaCache: 100, tokensSaida: 150 });
    assert.equal(tokensDoPlano(uso), 1000);
    const resumo = resumirPlano({ notas: [8, 6], uso, tokensDosOutrosPlanos: [800, 1000, 2000, 1200] });
    assert.equal(resumo.notaMediaDoComite, 7);
    assert.equal(resumo.mediana, 1100);
    assert.equal(resumo.planosNaBase, 4);
    assert.equal(resumo.notaDeConsumo, 5.7);
  });
});
