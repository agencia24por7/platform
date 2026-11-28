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

  it('chave que não existe no catálogo fica onde o modelo a pôs, para o gate reprovar como campo fora do catálogo', () => {
    const midia = { plataformas: [{ plataforma: 'meta', secoes: [{ secao: 'extra', campos: [campo('campo_inventado'), campo('campaign_name')] }] }] };
    const { midia: alinhada, realocados } = alinharSecoesAoCatalogo(midia, catalogo);
    assert.equal(realocados, 1);
    assert.deepEqual(alinhada.plataformas[0]!.secoes.map((s) => [s.secao, s.campos.map((c) => c.campo)]), [['extra', ['campo_inventado']], ['campaign', ['campaign_name']]]);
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
});
