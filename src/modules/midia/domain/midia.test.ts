import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ESTRATEGIA_NO_GOOGLE,
  OBJETIVOS_DE_CRIACAO,
  OBJETIVO_NA_META,
  dataIsoValida,
  fatorDaMenorUnidade,
  menorUnidadeDe,
  microsDe,
  orcamentoComVariacao,
  periodoValido,
  validarOrcamentoDiario,
  valorDeMenorUnidade,
  valorDeMicros,
  variacaoPercentual,
} from './midia.ts';

describe('conversões de valor', () => {
  it('Google usa micros', () => {
    assert.equal(microsDe(150.5), 150_500_000);
    assert.equal(valorDeMicros('150500000'), 150.5);
    assert.equal(microsDe(0.07), 70_000);
  });

  it('Meta usa centavos, e moedas sem centavos usam fator 1', () => {
    assert.equal(menorUnidadeDe(150.5, 'BRL'), 15_050);
    assert.equal(valorDeMenorUnidade('15050', 'BRL'), 150.5);
    assert.equal(fatorDaMenorUnidade('jpy'), 1);
    assert.equal(menorUnidadeDe(5000, 'JPY'), 5000);
    assert.equal(valorDeMenorUnidade(5000, 'CLP'), 5000);
  });
});

describe('validarOrcamentoDiario', () => {
  it('aceita valor positivo com até duas casas', () => {
    for (const valor of [0.01, 10, 150.5, 99.99, 1_000_000]) assert.ok(validarOrcamentoDiario(valor).ok, String(valor));
  });

  it('recusa zero, negativo, não finito, três casas e acima do teto', () => {
    for (const valor of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, 10.123, 1_000_000.01]) {
      const resultado = validarOrcamentoDiario(valor);
      assert.ok(!resultado.ok, String(valor));
      if (!resultado.ok) assert.equal(resultado.error.code, 'validation');
    }
  });
});

describe('variação', () => {
  it('calcula a variação percentual', () => {
    assert.equal(variacaoPercentual(100, 150), 50);
    assert.equal(variacaoPercentual(200, 150), -25);
    assert.equal(variacaoPercentual(null, 150), null);
    assert.equal(variacaoPercentual(0, 150), null);
  });

  it('aplica a variação com duas casas', () => {
    assert.equal(orcamentoComVariacao(100, 10), 110);
    assert.equal(orcamentoComVariacao(33.33, -10), 30);
  });
});

describe('objetivos e datas', () => {
  it('todo objetivo tem mapeamento nas duas plataformas', () => {
    for (const objetivo of OBJETIVOS_DE_CRIACAO) {
      assert.ok(OBJETIVO_NA_META[objetivo].startsWith('OUTCOME_'));
      assert.ok(ESTRATEGIA_NO_GOOGLE[objetivo]);
    }
  });

  it('valida datas e períodos', () => {
    assert.ok(dataIsoValida('2026-02-28'));
    assert.ok(!dataIsoValida('2026-02-30'));
    assert.ok(!dataIsoValida("2026-01-01' OR 1=1"));
    assert.ok(periodoValido('2026-01-01', '2026-01-31'));
    assert.ok(!periodoValido('2026-02-01', '2026-01-31'));
  });
});
