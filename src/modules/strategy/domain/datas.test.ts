import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { esquemaData, normalizarData } from './datas.ts';

describe('normalização de data do modelo', () => {
  it('converte formatos comuns para YYYY-MM-DD e deixa o resto intacto', () => {
    assert.equal(normalizarData('2026-1-5'), '2026-01-05');
    assert.equal(normalizarData('05/01/2026'), '2026-01-05');
    assert.equal(normalizarData('2026-12-31T00:00:00Z'), '2026-12-31');
    assert.equal(normalizarData('2026-12-31 lixo'), '2026-12-31 lixo');
    assert.equal(normalizarData('2026-12-31Tqualquer'), '2026-12-31Tqualquer');
    assert.equal(normalizarData('em breve'), 'em breve');
    assert.equal(normalizarData(5), 5);
  });

  it('o esquema aceita a data normalizada e recusa a que não existe', () => {
    assert.equal(esquemaData.parse('31/12/2026'), '2026-12-31');
    assert.equal(esquemaData.safeParse('2026-02-30').success, false);
    assert.equal(esquemaData.safeParse('31/02/2026').success, false);
    assert.equal(esquemaData.safeParse('em breve').success, false);
  });
});
