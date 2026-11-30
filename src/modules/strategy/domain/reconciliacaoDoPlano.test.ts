import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { planoMinimo } from './fixturesDeTeste.ts';
import { reconciliarOrcamentoPorCanal, reconciliarRascunho, removerTestesDePublicoQueContradizemCampanhas } from './reconciliacaoDoPlano.ts';

const BRL = (centavos: string) => ({ centavos, moeda: 'BRL' as const });

describe('reconciliação do rascunho', () => {
  it('recalcula o orçamento por canal a partir das campanhas quando elas fecham o total', () => {
    const plano = planoMinimo();
    plano.orcamento.por_canal = [{ canal_id: 'cn_busca', valor: BRL('900000') }];
    const { plano: reconciliado, recalculado } = reconciliarOrcamentoPorCanal(plano);
    assert.equal(recalculado, true);
    assert.equal(reconciliado.orcamento.por_canal[0]!.valor.centavos, '1000000');
  });

  it('não mexe quando o por canal já fecha, quando as campanhas não fecham o total ou quando uma campanha não casa com canal', () => {
    const fechado = planoMinimo();
    fechado.orcamento.por_canal = [{ canal_id: 'cn_busca', valor: BRL('1000000') }];
    assert.equal(reconciliarOrcamentoPorCanal(fechado).recalculado, false);

    const campanhaErrada = planoMinimo();
    campanhaErrada.orcamento.por_canal = [{ canal_id: 'cn_busca', valor: BRL('900000') }];
    campanhaErrada.campanhas.campanhas[0]!.verba = BRL('950000');
    assert.equal(reconciliarOrcamentoPorCanal(campanhaErrada).recalculado, false);

    const semCanal = planoMinimo();
    semCanal.orcamento.por_canal = [{ canal_id: 'cn_busca', valor: BRL('900000') }];
    semCanal.campanhas.campanhas[0]!.plataforma = 'meta';
    assert.equal(reconciliarOrcamentoPorCanal(semCanal).recalculado, false);
  });

  it('remove o teste de público que proíbe o segmento usado por campanha e mantém o texto', () => {
    const plano = planoMinimo();
    plano.estrategia.nao_faremos = [
      { id: 'nf_a', texto: 'Não segmentar fora de Curitiba.', teste: { tipo: 'publico_proibido', valor: 'seg_local' } },
      { id: 'nf_b', texto: 'Sem plataforma X.', teste: { tipo: 'plataforma_proibida', valor: 'tiktok' } },
    ];
    const { plano: reconciliado, removidos } = removerTestesDePublicoQueContradizemCampanhas(plano);
    assert.equal(removidos, 1);
    assert.equal(reconciliado.estrategia.nao_faremos[0]!.teste, undefined);
    assert.equal(reconciliado.estrategia.nao_faremos[0]!.texto, 'Não segmentar fora de Curitiba.');
    assert.deepEqual(reconciliado.estrategia.nao_faremos[1]!.teste, { tipo: 'plataforma_proibida', valor: 'tiktok' });
  });

  it('plano coerente passa intacto', () => {
    const plano = planoMinimo();
    const resultado = reconciliarRascunho(plano);
    assert.equal(resultado.plano, plano);
    assert.equal(resultado.orcamentoPorCanalRecalculado, false);
    assert.equal(resultado.testesDePublicoRemovidos, 0);
  });
});
