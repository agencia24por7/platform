import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';

const { criarBaseDeGastoDoWarehouse } = await import('./baseDeGastoDoWarehouse.ts');

const HOJE = new Date('2026-12-10T12:00:00Z');
const PEDIDO = { organizationId: 'o', clienteId: 'c', moeda: 'BRL' };
const linha = (conta: string, dia: string, investimento: number | null, moeda = 'BRL') => ({ ad_account_id: conta, dia, investimento, moeda });
const tresDias = (conta: string, valores: [number, number, number], moeda = 'BRL') => [
  linha(conta, '2026-12-07', valores[0], moeda),
  linha(conta, '2026-12-08', valores[1], moeda),
  linha(conta, '2026-12-09', valores[2], moeda),
];

function base(contas: string[], linhas: ReturnType<typeof linha>[], truncado = false) {
  return criarBaseDeGastoDoWarehouse({
    contasDoCliente: async () => contas.map((externalId) => ({ externalId })),
    consultar: async () => ({ linhas, truncado }),
    agora: () => HOJE,
  });
}

describe('base de gasto do warehouse', () => {
  it('soma o maior dia de cada conta do cliente quando todas têm dados recentes e na mesma moeda', async () => {
    const calcular = base(['act_1', 'gads-2'], [...tresDias('1', [100, 150, 120]), ...tresDias('gads2', [50, 40, 60])]);
    assert.equal(await calcular(PEDIDO), 150 + 60);
  });

  it('conta do cliente fora do warehouse, ou com poucos dias, ou parada, devolve null para o aumento pedir confirmação', async () => {
    assert.equal(await base(['act_1', 'act_2'], tresDias('1', [100, 100, 100]))(PEDIDO), null);
    assert.equal(await base(['act_1'], [linha('1', '2026-12-08', 100), linha('1', '2026-12-09', 100)])(PEDIDO), null);
    assert.equal(await base(['act_1'], tresDias('1', [100, 100, 100]).map((registro) => ({ ...registro, dia: registro.dia.replace('12-0', '12-0') })).slice(0, 3).map((registro, indice) => ({ ...registro, dia: ['2026-12-03', '2026-12-04', '2026-12-05'][indice]! })))(PEDIDO), null);
    assert.equal(await base([], [])(PEDIDO), null);
  });

  it('outra moeda, valor nulo, resposta truncada ou consulta que falhou devolvem null', async () => {
    assert.equal(await base(['act_1', 'act_2'], [...tresDias('1', [1, 1, 1]), ...tresDias('2', [1, 1, 1], 'USD')])(PEDIDO), null);
    assert.equal(await base(['act_1'], [linha('1', '2026-12-07', 10), linha('1', '2026-12-08', null), linha('1', '2026-12-09', 10)])(PEDIDO), null);
    assert.equal(await base(['act_1'], tresDias('1', [1, 1, 1]), true)(PEDIDO), null);
    const falha = criarBaseDeGastoDoWarehouse({ contasDoCliente: async () => [{ externalId: '1' }], consultar: async () => null, agora: () => HOJE });
    assert.equal(await falha(PEDIDO), null);
  });
});
