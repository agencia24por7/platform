import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RETOMADA_PADRAO, configuracaoDeRetomada } from './retomada.ts';

describe('configuração de retomada da execução', () => {
  it('padrão: ligada por 10 dias', () => {
    assert.deepEqual(RETOMADA_PADRAO, { ligada: true, validadeEmDias: 10 });
  });

  it('aceita as duas pontas da faixa', () => {
    assert.ok(configuracaoDeRetomada.safeParse({ ligada: true, validadeEmDias: 1 }).success);
    assert.ok(configuracaoDeRetomada.safeParse({ ligada: false, validadeEmDias: 90 }).success);
  });

  it('recusa fora da faixa, não inteiro, tipo errado e campo desconhecido', () => {
    const ruins: unknown[] = [
      { ligada: true, validadeEmDias: 0 },
      { ligada: true, validadeEmDias: 91 },
      { ligada: true, validadeEmDias: 1.5 },
      { ligada: true, validadeEmDias: Number.NaN },
      { ligada: 'sim', validadeEmDias: 10 },
      { ligada: true },
      { validadeEmDias: 10 },
      { ligada: true, validadeEmDias: 10, extra: 1 },
      'x',
    ];
    for (const ruim of ruins) assert.equal(configuracaoDeRetomada.safeParse(ruim).success, false, JSON.stringify(ruim));
  });
});
