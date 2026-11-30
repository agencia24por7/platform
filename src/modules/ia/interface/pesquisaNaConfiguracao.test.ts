import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PESQUISA_PADRAO } from '../domain/pesquisa.ts';
import { AVISO_DA_PESQUISA, visaoDaPesquisa } from './pesquisaNaConfiguracao.ts';

describe('visão da pesquisa de mercado na configuração de IA', () => {
  it('desligada: estado com ícone e texto, ação de ligar, aviso honesto de custo e do que é enviado', () => {
    const visao = visaoDaPesquisa({ configuracao: PESQUISA_PADRAO, papel: 'owner' });
    assert.equal(visao.estado.rotulo, 'Desligada');
    assert.equal(visao.estado.icone, 'pausa');
    assert.equal(visao.acaoDoInterruptor.ligar, true);
    assert.match(visao.aviso, /busca na web/);
    assert.match(visao.aviso, /custo próprio/);
    assert.match(visao.aviso, /NÃO envia a marca nem o site/);
    assert.match(visao.aviso, /descrição do negócio/);
    assert.match(visao.aviso, /Google Notícias e, se a organização tiver a conexão Apify, ao Apify/);
    assert.equal(visao.aviso, AVISO_DA_PESQUISA);
  });

  it('ligada: ação passa a ser desligar', () => {
    const visao = visaoDaPesquisa({ configuracao: { ...PESQUISA_PADRAO, ligada: true }, papel: 'admin' });
    assert.equal(visao.estado.rotulo, 'Ligada');
    assert.equal(visao.estado.icone, 'check');
    assert.equal(visao.acaoDoInterruptor.ligar, false);
  });

  it('permissão: owner liga e edita; admin só liga; operator e viewer nenhum', () => {
    const permissoes = (papel: 'owner' | 'admin' | 'operator' | 'viewer') => {
      const v = visaoDaPesquisa({ configuracao: PESQUISA_PADRAO, papel });
      return [v.podeLigarOuDesligar, v.podeEditarTetos, v.semPermissaoParaTetos === null];
    };
    assert.deepEqual(permissoes('owner'), [true, true, true]);
    assert.deepEqual(permissoes('admin'), [true, false, false]);
    assert.deepEqual(permissoes('operator'), [false, false, false]);
    assert.deepEqual(permissoes('viewer'), [false, false, false]);
  });

  it('quatro campos na ordem, com valor atual e faixa do ADR', () => {
    const visao = visaoDaPesquisa({ configuracao: { ...PESQUISA_PADRAO, ttlDias: 45 }, papel: 'owner' });
    assert.deepEqual(visao.campos.map((c) => [c.nome, c.min, c.max]), [
      ['maxBuscasPorDossie', 1, 200],
      ['maxTokensPorDossie', 10_000, 2_000_000],
      ['maxDossiesPorDia', 1, 50],
      ['ttlDias', 1, 90],
    ]);
    assert.equal(visao.campos[3]?.valor, 45);
    assert.equal(visao.campos[0]?.valor, 30);
  });
});
