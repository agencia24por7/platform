import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';

const { lerUsoDaMeta } = await import('./usoDaMeta.ts');

describe('uso da API da Meta nos cabeçalhos', () => {
  it('sem cabeçalho de uso não há o que informar', () => {
    assert.equal(lerUsoDaMeta({}), null);
  });

  it('lê o uso do app e o do negócio por conta, com o tempo de espera em segundos', () => {
    const uso = lerUsoDaMeta({
      'x-app-usage': JSON.stringify({ call_count: 40, total_cputime: 85, total_time: 10 }),
      'x-business-use-case-usage': JSON.stringify({ '123456': [{ call_count: 20, total_cputime: 5, total_time: 5, estimated_time_to_regain_access: 2 }] }),
    });
    assert.ok(uso);
    assert.equal(uso.percentualDoApp, 85);
    assert.deepEqual(uso.porConta['123456'], { percentual: 20, aguardarSegundos: 120 });
  });

  it('Retry-After vale para a conta da chamada e nunca eleva o uso do app', () => {
    const uso = lerUsoDaMeta({ 'retry-after': '45' });
    assert.ok(uso);
    assert.equal(uso.percentualDoApp, 0);
    assert.equal(uso.porConta['*']?.aguardarSegundos, 45);
  });

  it('cabeçalho quebrado é ignorado', () => {
    const uso = lerUsoDaMeta({ 'x-app-usage': '{ruim' });
    assert.ok(uso);
    assert.equal(uso.percentualDoApp, 0);
  });
});
