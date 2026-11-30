import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizarReferenciasDeSegmento } from './segmentosDoRascunho.ts';

const secoes = (segmentos: string[], campanhaSegmento: string, testeValor?: string) => ({
  publico_alvo: { segmentos: segmentos.map((id) => ({ id })) },
  campanhas: { campanhas: [{ id: 'cp1', segmento_id: campanhaSegmento }, { id: 'cp2', segmento_id: segmentos[0] }] },
  estrategia: { nao_faremos: [{ id: 'nf1', texto: 't', ...(testeValor === undefined ? {} : { teste: { tipo: 'publico_proibido', valor: testeValor } }) }] },
});

describe('referências de segmento do rascunho', () => {
  it('com um único segmento, campanha com segmento desconhecido passa para ele', () => {
    const r = normalizarReferenciasDeSegmento(secoes(['seg_unico'], 'curitiba_rm'));
    assert.equal(r.campanhasReatribuidas, 1);
    assert.deepEqual((r.secoes['campanhas'] as { campanhas: { segmento_id: string }[] }).campanhas.map((c) => c.segmento_id), ['seg_unico', 'seg_unico']);
  });

  it('com vários segmentos não adivinha: a campanha desconhecida fica para o reparo', () => {
    const entrada = secoes(['seg_a', 'seg_b'], 'curitiba_rm');
    const r = normalizarReferenciasDeSegmento(entrada);
    assert.equal(r.campanhasReatribuidas, 0);
    assert.equal(r.secoes, entrada);
  });

  it('teste de público proibido com segmento desconhecido é removido e o texto fica', () => {
    const r = normalizarReferenciasDeSegmento(secoes(['seg_a', 'seg_b'], 'seg_a', 'publico_menor_18'));
    assert.equal(r.testesDePublicoRemovidos, 1);
    const item = (r.secoes['estrategia'] as { nao_faremos: Record<string, unknown>[] }).nao_faremos[0]!;
    assert.equal('teste' in item, false);
    assert.equal(item['texto'], 't');
  });

  it('teste com segmento existente e seção ausente passam intactos', () => {
    const entrada = secoes(['seg_a'], 'seg_a', 'seg_a');
    assert.equal(normalizarReferenciasDeSegmento(entrada).secoes, entrada);
    const vazia = { campanhas: {} };
    assert.equal(normalizarReferenciasDeSegmento(vazia).secoes, vazia);
  });
});
