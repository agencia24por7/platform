import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { problemasDeLimiteDaMetaDoRascunho, problemasDeMedicaoDoRascunho } from './gruposDoPlano.ts';

const meta = (id: string, previsto: unknown, medida?: string) => ({ id, previsto, ...(medida === undefined ? {} : { medida_de_limite: medida }) });

describe('coerência do rascunho: limite da meta e medição', () => {
  it('meta com medida de limite e previsto em contagem é um problema com a saída dita', () => {
    const problemas = problemasDeLimiteDaMetaDoRascunho({ metas_e_metricas: { metas: [meta('m1', { unidade: 'contagem' }, 'custo_por_lead'), meta('m2', { unidade: 'brl_centavos' }, 'custo_por_lead'), meta('m3', { unidade: 'contagem' })] } });
    assert.equal(problemas.length, 1);
    assert.match(problemas[0]!.mensagem, /meta m1 .*custo_por_lead.*brl_centavos/);
  });

  it('meta sem item de medição é um problema; com item não é', () => {
    const secoes = { metas_e_metricas: { metas: [meta('m1', {}), meta('m2', {})] }, medicao: { itens: [{ meta_id: 'm1' }] } };
    assert.deepEqual(problemasDeMedicaoDoRascunho(secoes).map((p) => p.mensagem.includes('m2')), [true]);
  });
});
