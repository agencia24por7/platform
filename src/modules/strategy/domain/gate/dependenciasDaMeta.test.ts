import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { problemasDeDependenciaDaMeta } from './dependenciasDaMeta.ts';

const local = (chave: string) => `plano_de_midia/meta/${chave}`;

describe('dependências do plano de mídia da Meta', () => {
  it('ad_bid_amount sem LOWEST_COST_WITH_BID_CAP gera um único problema', () => {
    const valores = new Map<string, never>([['ad_bid_amount', 100 as never]]);
    const problemas = problemasDeDependenciaDaMeta(valores, new Set(), local);
    assert.equal(problemas.length, 1);
    assert.match(problemas[0]!, /adset_bid_strategy/);
  });

  it('ad_bid_amount com LOWEST_COST_WITH_BID_CAP não gera problema', () => {
    const valores = new Map<string, never>([['ad_bid_amount', 100 as never], ['adset_bid_strategy', 'LOWEST_COST_WITH_BID_CAP' as never], ['adset_bid_amount', 100 as never]]);
    assert.deepEqual(problemasDeDependenciaDaMeta(valores, new Set(), local), []);
  });
});
