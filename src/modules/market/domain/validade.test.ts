import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ttlEmDiasValido, validoAte } from './validade.ts';

const BASE = new Date('2026-11-28T15:00:00Z');

describe('validade', () => {
  it('soma os dias em UTC', () => {
    assert.equal(validoAte(BASE, 30).toISOString(), '2026-12-28T15:00:00.000Z');
  });

  it('limita o prazo entre 1 e 90 dias', () => {
    assert.equal(validoAte(BASE, 0).toISOString(), '2026-11-29T15:00:00.000Z');
    assert.equal(validoAte(BASE, -5).toISOString(), '2026-11-29T15:00:00.000Z');
    assert.equal(validoAte(BASE, 500).toISOString(), '2027-02-26T15:00:00.000Z');
    assert.equal(ttlEmDiasValido(12.9), 12);
  });

  it('prazo não numérico cai no padrão e data inválida é recusada', () => {
    assert.equal(ttlEmDiasValido(Number.NaN), 30);
    assert.throws(() => validoAte(new Date('x'), 10), RangeError);
  });

  it('não muda a data de entrada', () => {
    const entrada = new Date(BASE);
    validoAte(entrada, 10);
    assert.equal(entrada.getTime(), BASE.getTime());
  });
});
