import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { consolidarSinais, dataDoSinal, ehPaginaDeHashtag, ordenarPorData, sanearSinal, sinaisParaOBriefing, type Sinal } from './sinais.ts';

const sinal = (extra: Partial<Sinal> = {}): Sinal => ({
  origem: 'google_noticias',
  url: 'https://news.google.com/rss/articles/abc',
  titulo: 'Mercado pet cresce',
  dominio: 'cnnbrasil.com.br',
  veiculo: 'CNN Brasil',
  publicadoEm: '2026-05-01',
  ...extra,
});

describe('sinais', () => {
  it('aceita só data válida, até hoje', () => {
    assert.equal(dataDoSinal('2026-05-07T12:00:00.000Z', '2026-11-29'), '2026-05-07');
    assert.equal(dataDoSinal('Sun, 29 Nov 2026 19:43:12 GMT', '2026-11-29'), '2026-11-29');
    assert.equal(dataDoSinal('2027-01-01', '2026-11-29'), undefined);
    assert.equal(dataDoSinal('lixo', '2026-11-29'), undefined);
    assert.equal(dataDoSinal('2026-11-29T01:00:00Z', '2026-11-29'), '2026-11-28');
    assert.equal(dataDoSinal('2026-05-07', '2026-11-29'), '2026-05-07');
    assert.equal(dataDoSinal(undefined, '2026-11-29'), undefined);
  });

  it('ordena da data mais antiga para a mais nova e deixa os sem data no fim', () => {
    const ordenados = ordenarPorData([
      sinal({ url: 'https://a.com/3', publicadoEm: '2026-09-01' }),
      sinal({ url: 'https://a.com/0', publicadoEm: undefined }),
      sinal({ url: 'https://a.com/1', publicadoEm: '2026-03-10' }),
      sinal({ url: 'https://a.com/2', publicadoEm: '2026-06-15' }),
    ]);
    assert.deepEqual(ordenados.map((item) => item.publicadoEm), ['2026-03-10', '2026-06-15', '2026-09-01', undefined]);
  });

  it('consolida duplicatas por URL e prefere a que tem data', () => {
    const resultado = consolidarSinais([sinal({ url: 'https://a.com/x?utm_source=z', publicadoEm: undefined }), sinal({ url: 'https://a.com/x', publicadoEm: '2026-02-02' })]);
    assert.equal(resultado.length, 1);
    assert.equal(resultado[0]?.publicadoEm, '2026-02-02');
  });

  it('descarta sinal com pessoa no título, no trecho ou no veículo', () => {
    assert.equal(sanearSinal(sinal({ titulo: 'Fale com contato@exemplo.com.br' })), null);
    assert.equal(sanearSinal(sinal({ trecho: 'veja @fulano no perfil' })), null);
    assert.equal(sanearSinal(sinal({ veiculo: 'ligue (11) 91234-5678' })), null);
  });

  it('remove caracteres de controle do texto do sinal', () => {
    assert.equal(sanearSinal(sinal({ titulo: 'Mercado\u0000 pet\u200b cresce' }))?.titulo, 'Mercado pet cresce');
  });

  it('descarta domínio bloqueado, inclusive pelo veículo da notícia', () => {
    assert.equal(sanearSinal(sinal({ dominio: 'glassdoor.com.br' })), null);
    assert.equal(sanearSinal(sinal({ origem: 'google_busca', url: 'https://www.linkedin.com/company/x', dominio: 'linkedin.com' })), null);
  });

  it('só deixa o Instagram entrar como página de hashtag agregada', () => {
    assert.equal(ehPaginaDeHashtag('https://www.instagram.com/explore/tags/mercadopet'), true);
    assert.equal(ehPaginaDeHashtag('https://www.instagram.com/explore/tags/mercadopet/'), true);
    assert.equal(ehPaginaDeHashtag('https://www.instagram.com/petshopdobairro/'), false);
    assert.equal(ehPaginaDeHashtag('https://www.instagram.com/p/ABC123/'), false);
    assert.equal(ehPaginaDeHashtag('https://evil.com/explore/tags/x'), false);
    const social = sinal({ origem: 'social', url: 'https://www.instagram.com/explore/tags/mercadopet', dominio: 'instagram.com', titulo: 'Instagram #mercadopet: 5 posts' });
    assert.notEqual(sanearSinal(social), null);
    assert.equal(sanearSinal({ ...social, url: 'https://www.instagram.com/petshop/' }), null);
    assert.equal(sanearSinal({ ...social, origem: 'google_busca' }), null);
  });

  it('manda ao briefing em ordem cronológica, com teto por origem, ficando com os mais recentes', () => {
    const muitos = Array.from({ length: 30 }, (_, i) => sinal({ url: `https://a.com/${i}`, publicadoEm: `2026-01-${String(i + 1).padStart(2, '0')}` }));
    const briefing = sinaisParaOBriefing(muitos);
    assert.equal(briefing.length, 20);
    assert.equal(briefing[0]?.data, '2026-01-11');
    assert.equal(briefing.at(-1)?.data, '2026-01-30');
    const datas = briefing.map((item) => item.data);
    assert.deepEqual(datas, [...datas].sort());
  });

  it('não carrega autor nem texto livre de rede social no briefing', () => {
    const [item] = sinaisParaOBriefing([sinal({ origem: 'social', url: 'https://www.instagram.com/explore/tags/x', dominio: 'instagram.com', veiculo: 'Instagram (agregado)' })]);
    assert.deepEqual(Object.keys(item ?? {}).sort(), ['data', 'origem', 'titulo', 'url', 'veiculo']);
  });
});
