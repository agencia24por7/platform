import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { corroborarAchados, normalizarParaComparar, type AchadoParaCorroborar } from './corroboracao.ts';

const base = (extra: Partial<AchadoParaCorroborar>): AchadoParaCorroborar => ({
  lente: 'concorrencia',
  tipo: 'preco_publico',
  entidade: 'Marca X',
  titulo: 'Plano básico custa R$ 99',
  fonte_url: 'https://blog-a.com.br/post',
  publicado_em: '2026-10-01',
  ...extra,
});

describe('corroboração', () => {
  it('normaliza acento, caixa e pontuação', () => {
    assert.equal(normalizarParaComparar('  Preço, Básico!! '), 'preco basico');
  });

  it('mesma lente, tipo, entidade e título em dois domínios não eleva a nota: fonte aberta com data continua C', () => {
    const r = corroborarAchados([base({}), base({ fonte_url: 'https://blog-b.com.br/x' })]);
    assert.deepEqual(r.map((x) => [x.corroboracoes, x.nota]), [[2, 'C'], [2, 'C']]);
  });

  it('dois achados do mesmo domínio não corroboram', () => {
    const r = corroborarAchados([base({}), base({ fonte_url: 'https://www.blog-a.com.br/outra' })]);
    assert.deepEqual(r.map((x) => [x.corroboracoes, x.nota]), [[1, 'C'], [1, 'C']]);
  });

  it('sem entidade, vale o mesmo tipo com título normalizado igual', () => {
    const r = corroborarAchados([
      base({ lente: 'setor', tipo: 'sazonalidade', entidade: undefined, titulo: 'Vendas sobem em Dezembro' }),
      base({ lente: 'setor', tipo: 'sazonalidade', entidade: undefined, titulo: 'vendas sobem em dezembro!', fonte_url: 'https://ibge.gov.br/a' }),
    ]);
    assert.equal(r[0]?.corroboracoes, 2);
    assert.equal(r[1]?.nota, 'A');
    assert.equal(r[0]?.nota, 'C');
    assert.equal(r[1]?.classe, 'oficial');
  });

  it('tipo, lente ou entidade diferentes não corroboram', () => {
    const r = corroborarAchados([
      base({}),
      base({ tipo: 'campanha', fonte_url: 'https://b.com.br/1' }),
      base({ lente: 'cliente', fonte_url: 'https://c.com.br/1' }),
      base({ entidade: 'Marca Y', titulo: 'diferente', fonte_url: 'https://d.com.br/1' }),
    ]);
    assert.ok(r.every((x) => x.corroboracoes === 1));
  });

  it('mesma entidade e tipo com título diferente não corroboram (não basta a entidade)', () => {
    const r = corroborarAchados([base({}), base({ fonte_url: 'https://blog-b.com.br/x', titulo: 'outro título' })]);
    assert.deepEqual(r.map((x) => x.corroboracoes), [1, 1]);
  });

  it('subdomínios da mesma plataforma contam como um só domínio', () => {
    for (const plataforma of ['blogspot.com', 'wordpress.com', 'substack.com', 'medium.com', 'wixsite.com', 'github.io', 'netlify.app', 'vercel.app', 'notion.site']) {
      const r = corroborarAchados([base({ fonte_url: `https://a.${plataforma}/1` }), base({ fonte_url: `https://b.${plataforma}/2` })]);
      assert.deepEqual(r.map((x) => x.corroboracoes), [1, 1], plataforma);
    }
    const br = corroborarAchados([base({ fonte_url: 'https://a.exemplo.com.br/1' }), base({ fonte_url: 'https://b.exemplo.com.br/2' })]);
    assert.deepEqual(br.map((x) => x.corroboracoes), [1, 1]);
    const distintos = corroborarAchados([base({ fonte_url: 'https://a.exemplo.com.br/1' }), base({ fonte_url: 'https://b.outro.com.br/2' })]);
    assert.deepEqual(distintos.map((x) => x.corroboracoes), [2, 2]);
  });

  it('achado único, aberto e sem data fica em D; com corroboração sobe a C', () => {
    const sozinho = corroborarAchados([base({ publicado_em: undefined })]);
    assert.equal(sozinho[0]?.nota, 'D');
    const dois = corroborarAchados([base({ publicado_em: undefined }), base({ publicado_em: undefined, fonte_url: 'https://blog-b.com.br/x' })]);
    assert.equal(dois[0]?.nota, 'C');
  });

  it('lista vazia devolve vazio', () => {
    assert.deepEqual(corroborarAchados([]), []);
  });
});
