import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { alinharSecoesAoCatalogo } from './alinharSecoes.ts';
import { CATALOGOS_DISPONIVEIS } from './disponiveis.ts';
import { catalogoDaPlataforma } from './tipos.ts';

const catalogo = catalogoDaPlataforma(CATALOGOS_DISPONIVEIS, 'meta')!;
const campo = (chave: string) => ({ campo: chave, valor: 'x', justificativa: 'j', evidencias: [] });

describe('alinhar a seção do campo à seção do catálogo', () => {
  it('reposiciona o campo na seção do catálogo quando o modelo inventa o nome da seção', () => {
    const midia = {
      plataformas: [
        {
          plataforma: 'meta',
          secoes: [
            { secao: 'campanha_leads', campos: [campo('campaign_name'), campo('campaign_objective')] },
            { secao: 'conjunto_qualificados', campos: [campo('adset_name')] },
          ],
        },
      ],
    };
    const { midia: alinhada, realocados } = alinharSecoesAoCatalogo(midia, catalogo);
    assert.equal(realocados, 3);
    assert.deepEqual(
      alinhada.plataformas[0]!.secoes.map((s) => [s.secao, s.campos.map((c) => c.campo)]),
      [['campaign', ['campaign_name', 'campaign_objective']], ['adset', ['adset_name']]],
    );
  });

  it('une no mesmo destino campos que o modelo espalhou em seções diferentes, preservando a ordem', () => {
    const midia = { plataformas: [{ plataforma: 'meta', secoes: [{ secao: 'a', campos: [campo('campaign_name')] }, { secao: 'b', campos: [campo('adset_name'), campo('campaign_status')] }] }] };
    const { midia: alinhada } = alinharSecoesAoCatalogo(midia, catalogo);
    assert.deepEqual(alinhada.plataformas[0]!.secoes.map((s) => [s.secao, s.campos.map((c) => c.campo)]), [['campaign', ['campaign_name', 'campaign_status']], ['adset', ['adset_name']]]);
  });

  it('não mexe no campo que já está na seção certa e informa zero realocações', () => {
    const midia = { plataformas: [{ plataforma: 'meta', secoes: [{ secao: 'campaign', campos: [campo('campaign_name')] }] }] };
    const { midia: alinhada, realocados } = alinharSecoesAoCatalogo(midia, catalogo);
    assert.equal(realocados, 0);
    assert.deepEqual(alinhada, midia);
  });

  it('chave que não existe no catálogo é removida e contada, porque a API não a aceitaria', () => {
    const midia = { plataformas: [{ plataforma: 'meta', secoes: [{ secao: 'extra', campos: [campo('campo_inventado'), campo('campaign_name')] }] }] };
    const { midia: alinhada, realocados, foraDoCatalogoRemovidos } = alinharSecoesAoCatalogo(midia, catalogo);
    assert.equal(realocados, 1);
    assert.equal(foraDoCatalogoRemovidos, 1);
    assert.deepEqual(alinhada.plataformas[0]!.secoes.map((s) => [s.secao, s.campos.map((c) => c.campo)]), [['campaign', ['campaign_name']]]);
  });

  it('só altera a plataforma do catálogo e não muta a entrada', () => {
    const midia = {
      plataformas: [
        { plataforma: 'google', secoes: [{ secao: 'livre', campos: [campo('campaign_name')] }] },
        { plataforma: 'meta', secoes: [{ secao: 'livre', campos: [campo('campaign_name')] }] },
      ],
    };
    const copia = JSON.stringify(midia);
    const { midia: alinhada } = alinharSecoesAoCatalogo(midia, catalogo);
    assert.equal(JSON.stringify(midia), copia);
    assert.equal(alinhada.plataformas[0]!.secoes[0]!.secao, 'livre');
    assert.equal(alinhada.plataformas[1]!.secoes[0]!.secao, 'campaign');
  });

  it('normaliza o valor de campo do tipo escolha para a opção do catálogo (número, caixa e espaços) e conta quantos', () => {
    const midia = { plataformas: [{ plataforma: 'meta', secoes: [{ secao: 'adset', campos: [
      { campo: 'adset_attr_click_days', valor: 7, justificativa: 'j', evidencias: [] },
      { campo: 'adset_attr_view_days', valor: ' 1 ', justificativa: 'j', evidencias: [] },
      { campo: 'adset_bid_strategy', valor: 'cost_cap', justificativa: 'j', evidencias: [] },
      { campo: 'adset_attr_engaged_video', valor: 'ok', justificativa: 'j', evidencias: [] },
    ] }] }] };
    const alinhada = alinharSecoesAoCatalogo(midia, catalogo);
    const valores = Object.fromEntries(alinhada.midia.plataformas[0]!.secoes.flatMap((secao) => secao.campos).map((c) => [c.campo, c.valor]));
    assert.equal(valores['adset_attr_click_days'], '7');
    assert.equal(valores['adset_attr_view_days'], '1');
    assert.equal(valores['adset_bid_strategy'], 'COST_CAP');
    assert.equal(valores['adset_attr_engaged_video'], 'ok');
    assert.equal(alinhada.valoresNormalizados, 3);
  });
  it('omite a_confirmar em campo opcional que a API verifica e mantém nos que a toleram', () => {
    const aConfirmar = (chave: string) => ({ campo: chave, valor: 'a_confirmar', justificativa: 'j', evidencias: [] });
    const midia = { plataformas: [{ plataforma: 'meta', secoes: [{ secao: 'adset', campos: [aConfirmar('adset_po_pixel_rule'), aConfirmar('adset_po_pixel_id'), campo('adset_name')] }] }] };
    const { midia: alinhada, aConfirmarOmitidos } = alinharSecoesAoCatalogo(midia, catalogo);
    assert.equal(aConfirmarOmitidos, 1);
    assert.deepEqual(alinhada.plataformas[0]!.secoes[0]!.campos.map((c) => c.campo), ['adset_po_pixel_id', 'adset_name']);
  });

  it('remove campo que não se aplica ao objetivo declarado e mantém o que se aplica', () => {
    const google = catalogoDaPlataforma(CATALOGOS_DISPONIVEIS, 'google')!;
    const midia = {
      plataformas: [
        {
          plataforma: 'google',
          secoes: [{ secao: 'campaign', campos: [{ campo: 'campaign_advertising_channel_type', valor: 'DISPLAY', justificativa: 'j', evidencias: [] }, campo('campaign_bidding_strategy'), campo('campaign_name')] }],
        },
      ],
    };
    const { midia: alinhada, inaplicaveisRemovidos } = alinharSecoesAoCatalogo(midia, google);
    assert.equal(inaplicaveisRemovidos, 1);
    assert.deepEqual(alinhada.plataformas[0]!.secoes.flatMap((s) => s.campos.map((c) => c.campo)).sort(), ['campaign_advertising_channel_type', 'campaign_name']);
  });

  it('sem objetivo declarado ou fora do catálogo, nenhum campo é removido por aplicabilidade', () => {
    const google = catalogoDaPlataforma(CATALOGOS_DISPONIVEIS, 'google')!;
    const midia = { plataformas: [{ plataforma: 'google', secoes: [{ secao: 'campaign', campos: [campo('campaign_bidding_strategy')] }] }] };
    assert.equal(alinharSecoesAoCatalogo(midia, google).inaplicaveisRemovidos, 0);
  });
});
