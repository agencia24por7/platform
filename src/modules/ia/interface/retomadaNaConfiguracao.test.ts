import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RETOMADA_PADRAO } from '../domain/retomada.ts';
import { AJUDA_DA_RETOMADA, visaoDaRetomada } from './retomadaNaConfiguracao.ts';

describe('visão da retomada da execução na configuração de IA', () => {
  it('traz valor atual, faixa e ajuda', () => {
    const visao = visaoDaRetomada({ configuracao: { ligada: false, validadeEmDias: 30 }, papel: 'owner' });
    assert.equal(visao.ligada, false);
    assert.equal(visao.validadeEmDias, 30);
    assert.deepEqual([visao.min, visao.max], [1, 90]);
    assert.equal(visao.ajuda, AJUDA_DA_RETOMADA);
    assert.match(visao.ajuda, /Tentar de novo/);
  });

  it('só owner e admin editam', () => {
    const pode = (papel: 'owner' | 'admin' | 'operator' | 'viewer') => visaoDaRetomada({ configuracao: RETOMADA_PADRAO, papel });
    assert.equal(pode('owner').podeEditar, true);
    assert.equal(pode('admin').podeEditar, true);
    assert.equal(pode('owner').semPermissao, null);
    for (const papel of ['operator', 'viewer'] as const) {
      assert.equal(pode(papel).podeEditar, false);
      assert.match(pode(papel).semPermissao ?? '', /owner ou admin/);
    }
  });
});
