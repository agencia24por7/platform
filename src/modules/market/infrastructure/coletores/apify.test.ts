import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { criarCorridasDoApify, sinalAgregadoDeHashtag, sinaisDaBuscaDoGoogle } from './apify.ts';

const hoje = '2026-11-29';

describe('apify', () => {
  it('transforma resultado orgânico do Google em sinal com data e domínio', () => {
    const sinais = sinaisDaBuscaDoGoogle(
      [{ organicResults: [{ url: 'https://www.petbr.com.br/a', title: 'Tendências', date: '2026-02-19T12:00:00.000Z', description: 'texto' }, { title: 'sem url' }] }],
      hoje,
    );
    assert.equal(sinais.length, 1);
    assert.deepEqual(sinais[0], { origem: 'google_busca', url: 'https://www.petbr.com.br/a', titulo: 'Tendências', dominio: 'petbr.com.br', publicadoEm: '2026-02-19', trecho: 'texto' });
  });

  it('agrega posts da hashtag sem autor, sem legenda e sem menção', () => {
    const posts = [
      { caption: 'Meu dia #mercadopet #banhoetosa com @fulano', ownerUsername: 'fulano', ownerFullName: 'Fulano de Tal', timestamp: '2026-11-20T10:00:00.000Z', likesCount: 10, mentions: ['fulano'] },
      { caption: '#mercadopet #banhoetosa #petlovers', ownerUsername: 'beltrana', timestamp: '2026-11-25T10:00:00.000Z', likesCount: 30 },
      { caption: '#mercadopet #banhoetosa #mariasilva', ownerUsername: 'sicrana', timestamp: '2026-11-22T10:00:00.000Z', likesCount: 20 },
    ];
    const sinal = sinalAgregadoDeHashtag('mercadopet', posts, hoje);
    assert.ok(sinal);
    assert.equal(sinal.url, 'https://www.instagram.com/explore/tags/mercadopet');
    assert.equal(sinal.publicadoEm, '2026-11-25');
    assert.match(sinal.titulo, /3 posts recentes, média de 20 curtidas/);
    assert.equal(sinal.trecho, 'Assuntos que aparecem junto: #banhoetosa');
    const serializado = JSON.stringify(sinal);
    for (const proibido of ['fulano', 'beltrana', 'sicrana', 'mariasilva', 'Fulano', 'Meu dia']) assert.equal(serializado.includes(proibido), false, proibido);
  });

  it('sem post não há sinal', () => {
    assert.equal(sinalAgregadoDeHashtag('x', [], hoje), null);
  });

  it('chama o ator com token no cabeçalho (nunca na URL) e prazo limitado', async () => {
    const chamadas: { url: string; init: RequestInit | undefined }[] = [];
    const corridas = criarCorridasDoApify(async (url, init) => {
      chamadas.push({ url: String(url), init });
      return new Response(JSON.stringify([{ organicResults: [{ url: 'https://a.com.br/x', title: 'T' }] }]), { status: 200 });
    });
    const sinais = await corridas.buscarNoGoogle('mercado pet', 'TOKEN-FALSO', hoje);
    assert.equal(sinais.length, 1);
    const [chamada] = chamadas;
    assert.ok(chamada?.url.startsWith('https://api.apify.com/v2/acts/apify~google-search-scraper/run-sync-get-dataset-items?timeout=100'));
    assert.equal(chamada?.url.includes('TOKEN-FALSO'), false);
    assert.equal((chamada?.init?.headers as Record<string, string>)['Authorization'], 'Bearer TOKEN-FALSO');
    assert.equal(chamada?.init?.redirect, 'error');
    assert.equal(JSON.parse(String(chamada?.init?.body)).countryCode, 'br');
  });

  it('propaga erro sem expor o token', async () => {
    const corridas = criarCorridasDoApify(async () => new Response('{}', { status: 401 }));
    await assert.rejects(corridas.buscarNoGoogle('x', 'TOKEN-FALSO', hoje), (erro: Error) => /status_401/.test(erro.message) && !erro.message.includes('TOKEN-FALSO'));
    const invalida = criarCorridasDoApify(async () => new Response('{"a":1}', { status: 200 }));
    await assert.rejects(invalida.lerHashtags(['x'], 'T', hoje), /resposta_invalida/);
  });

  it('lê uma hashtag e devolve um sinal agregado', async () => {
    const corridas = criarCorridasDoApify(async () => new Response(JSON.stringify([{ caption: '#mercadopet #racao', likesCount: 4, timestamp: '2026-11-01T00:00:00Z' }]), { status: 200 }));
    const sinais = await corridas.lerHashtags(['mercadopet'], 'T', hoje);
    assert.equal(sinais.length, 1);
    assert.equal(sinais[0]?.origem, 'social');
  });
});
