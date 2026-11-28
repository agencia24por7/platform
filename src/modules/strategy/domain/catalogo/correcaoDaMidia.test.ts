import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chavesCitadas, mesclarCorrecaoPorCampo } from './correcaoDaMidia.ts';

const campo = (chave: string, valor: string | number) => ({ campo: chave, valor, justificativa: 'j', evidencias: [] as never[] });
const plataforma = (secoes: Record<string, ReturnType<typeof campo>[]>) => ({
  plataforma: 'meta',
  secoes: Object.entries(secoes).map(([secao, campos]) => ({ secao, campos })),
});
const todos = (entrada: ReturnType<typeof plataforma>) => Object.fromEntries(entrada.secoes.flatMap((s) => s.campos).map((c) => [c.campo, c.valor]));

describe('correção do plano de mídia por campo', () => {
  it('só considera citada a chave inteira, não um pedaço de outra chave', () => {
    const citadas = chavesCitadas(['plano_de_midia/meta/adset_bid_amount (proibido)'], ['adset_bid_amount', 'ad_bid_amount', 'bid_amount']);
    assert.deepEqual([...citadas], ['adset_bid_amount']);
  });

  it('mantém o que os problemas não citam, aplica o que citam e restaura o que a regravação apagou', () => {
    const anterior = plataforma({
      adset: [campo('adset_billing_event', 'IMPRESSIONS'), campo('adset_lifetime_budget', 400000), campo('adset_bid_strategy', 'COST_CAP')],
      targeting: [campo('tg_age_max', 64)],
    });
    const corrigida = plataforma({
      adset: [campo('adset_bid_strategy', 'LOWEST_COST_WITHOUT_CAP'), campo('adset_daily_budget', 1000)],
      targeting: [],
    });
    const problemas = ['plano_de_midia/meta/adset_lifetime_budget (orçamento no conjunto e na campanha juntos)', 'plano_de_midia/meta/tg_age_max (inválida)'];
    const mesclada = mesclarCorrecaoPorCampo(anterior, corrigida, problemas);
    const valores = todos(mesclada.plataforma);
    assert.equal(valores['adset_billing_event'], 'IMPRESSIONS');
    assert.equal(valores['adset_bid_strategy'], 'COST_CAP');
    assert.equal('adset_lifetime_budget' in valores, false);
    assert.equal('tg_age_max' in valores, false);
    assert.equal(valores['adset_daily_budget'], 1000);
    assert.equal(mesclada.citados, 2);
    assert.ok(mesclada.preservados >= 2);
  });

  it('o campo citado como ausente entra com o valor da correção', () => {
    const anterior = plataforma({ adset: [campo('adset_bid_strategy', 'COST_CAP')] });
    const corrigida = plataforma({ adset: [campo('adset_bid_strategy', 'COST_CAP'), campo('adset_billing_event', 'IMPRESSIONS')] });
    const mesclada = mesclarCorrecaoPorCampo(anterior, corrigida, ['plano_de_midia/meta/adset_billing_event (campo obrigatório ausente)']);
    assert.equal(todos(mesclada.plataforma)['adset_billing_event'], 'IMPRESSIONS');
  });

  it('sem nenhuma chave citada devolve a correção como veio', () => {
    const anterior = plataforma({ adset: [campo('adset_bid_strategy', 'COST_CAP')] });
    const corrigida = plataforma({ adset: [campo('adset_bid_strategy', 'LOWEST_COST_WITHOUT_CAP')] });
    const mesclada = mesclarCorrecaoPorCampo(anterior, corrigida, ['plano_de_midia (violação entre seções)']);
    assert.equal(mesclada.plataforma, corrigida);
    assert.equal(mesclada.citados, 0);
  });
});
