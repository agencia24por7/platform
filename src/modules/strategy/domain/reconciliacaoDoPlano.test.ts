import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { planoMinimo } from './fixturesDeTeste.ts';
import { removerTestesQueOPlanoViola, escalarCampanhasAoTotal, reconciliarTestesDoAjuste, removerTestesQueProibemPlataformaDoPedido, reconciliarOrcamentoPorCanal, reconciliarRascunho, removerTestesDePublicoQueContradizemCampanhas } from './reconciliacaoDoPlano.ts';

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

  it('inclui o canal que tem campanha e faltava no por canal, e tira o que não tem campanha', () => {
    const plano = planoMinimo();
    const busca = plano.canais_e_plataformas.canais[0]!;
    plano.canais_e_plataformas.canais = [busca, { ...busca, id: 'cn_social', canal: 'social', plataforma: 'meta' }, { ...busca, id: 'cn_sem_campanha', canal: 'email', plataforma: undefined }];
    plano.campanhas.campanhas = [
      { ...plano.campanhas.campanhas[0]!, verba: BRL('600000') },
      { ...plano.campanhas.campanhas[0]!, id: 'cp_social', canal: 'social', plataforma: 'meta', verba: BRL('400000') },
    ];
    plano.orcamento.por_canal = [
      { canal_id: 'cn_busca', valor: BRL('600000') },
      { canal_id: 'cn_sem_campanha', valor: BRL('50000') },
    ];
    const { plano: reconciliado, recalculado } = reconciliarOrcamentoPorCanal(plano);
    assert.equal(recalculado, true);
    assert.deepEqual(reconciliado.orcamento.por_canal.map((item) => [item.canal_id, item.valor.centavos]), [['cn_busca', '600000'], ['cn_social', '400000']]);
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
    assert.equal(resultado.testesContraditoriosRemovidos, 0);
  });

  it('escala as campanhas ao total quando a diferença é de até 5%, com o resto no maior valor', () => {
    const plano = planoMinimo();
    const base = plano.campanhas.campanhas[0]!;
    plano.campanhas.campanhas = [
      { ...base, verba: BRL('795000') },
      { ...base, id: 'cp2', verba: BRL('695000') },
      { ...base, id: 'cp3', verba: BRL('50000') },
    ];
    plano.orcamento.total = BRL('1500000');
    const { plano: escalado, escalado: mudou } = escalarCampanhasAoTotal(plano);
    assert.equal(mudou, true);
    const verbas = escalado.campanhas.campanhas.map((c) => BigInt(c.verba.centavos));
    assert.equal(verbas.reduce((a, b) => a + b, 0n), 1500000n);
    assert.ok(verbas[0]! > verbas[1]! && verbas[1]! > verbas[2]!);
  });

  it('não escala quando a diferença passa de 5% ou quando já fecha', () => {
    const longe = planoMinimo();
    longe.orcamento.total = BRL('1500000');
    longe.campanhas.campanhas[0]!.verba = BRL('1000000');
    assert.equal(escalarCampanhasAoTotal(longe).escalado, false);
    assert.equal(escalarCampanhasAoTotal(planoMinimo()).escalado, false);
  });

  it('reparte entre canais de mesmo tipo e plataforma na proporção que o plano declarou', () => {
    const plano = planoMinimo();
    const busca = plano.canais_e_plataformas.canais[0]!;
    plano.canais_e_plataformas.canais = [{ ...busca, id: 'cn_ativacao' }, { ...busca, id: 'cn_marca' }];
    plano.campanhas.campanhas = [{ ...plano.campanhas.campanhas[0]!, verba: BRL('1000000') }];
    plano.orcamento.por_canal = [
      { canal_id: 'cn_ativacao', valor: BRL('600000') },
      { canal_id: 'cn_marca', valor: BRL('200000') },
    ];
    const { plano: reconciliado, recalculado } = reconciliarOrcamentoPorCanal(plano);
    assert.equal(recalculado, true);
    assert.deepEqual(reconciliado.orcamento.por_canal.map((item) => [item.canal_id, item.valor.centavos]), [['cn_ativacao', '750000'], ['cn_marca', '250000']]);
  });

  it('remove o teste que proíbe uma plataforma que o próprio pedido escolheu e mantém o texto', () => {
    const plano = planoMinimo();
    plano.intencao.plataformas = ['meta', 'google'];
    plano.estrategia.nao_faremos = [
      { id: 'nf_cookies', texto: 'Não usar cookies não essenciais.', teste: { tipo: 'plataforma_proibida', valor: 'meta' } },
      { id: 'nf_tiktok', texto: 'Sem TikTok.', teste: { tipo: 'plataforma_proibida', valor: 'tiktok' } },
    ];
    const { plano: reconciliado, removidos } = removerTestesQueProibemPlataformaDoPedido(plano);
    assert.equal(removidos, 1);
    assert.equal(reconciliado.estrategia.nao_faremos[0]!.teste, undefined);
    assert.equal(reconciliado.estrategia.nao_faremos[0]!.texto, 'Não usar cookies não essenciais.');
    assert.deepEqual(reconciliado.estrategia.nao_faremos[1]!.teste, { tipo: 'plataforma_proibida', valor: 'tiktok' });
  });

  it('no ajuste só remove o teste contraditório que é novo ou foi alterado; o que já existia fica para o Gate', () => {
    const anterior = planoMinimo();
    anterior.estrategia.nao_faremos = [{ id: 'nf_velho', texto: 'Velho.', teste: { tipo: 'publico_proibido', valor: 'seg_local' } }];
    const ajustado = planoMinimo();
    ajustado.estrategia.nao_faremos = [
      { id: 'nf_velho', texto: 'Velho.', teste: { tipo: 'publico_proibido', valor: 'seg_local' } },
      { id: 'nf_novo', texto: 'Novo.', teste: { tipo: 'publico_proibido', valor: 'seg_local' } },
    ];
    const { plano, removidos } = reconciliarTestesDoAjuste(ajustado, anterior);
    assert.equal(removidos, 1);
    assert.deepEqual(plano.estrategia.nao_faremos[0]!.teste, { tipo: 'publico_proibido', valor: 'seg_local' });
    assert.equal(plano.estrategia.nao_faremos[1]!.teste, undefined);
  });

  it('remove qualquer teste estruturado que as campanhas ou canais do próprio plano violam e mantém o resto', () => {
    const plano = planoMinimo();
    plano.estrategia.nao_faremos = [
      { id: 'nf_busca', texto: 'Sem busca de marca isolada.', teste: { tipo: 'canal_proibido', valor: 'busca' } },
      { id: 'nf_formato', texto: 'Sem promessa clínica.', teste: { tipo: 'formato_proibido', valor: plano.campanhas.campanhas[0]!.formato } },
      { id: 'nf_tiktok', texto: 'Sem TikTok.', teste: { tipo: 'plataforma_proibida', valor: 'tiktok' } },
    ];
    const { plano: reconciliado, removidos } = removerTestesQueOPlanoViola(plano);
    assert.equal(removidos, 2);
    assert.deepEqual(reconciliado.estrategia.nao_faremos.map((i) => [i.id, i.teste === undefined]), [['nf_busca', true], ['nf_formato', true], ['nf_tiktok', false]]);
  });
});
