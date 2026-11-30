import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { criarBuscaDeNoticias, enderecoDoFeed, lerFeedDeNoticias, MAXIMO_DE_BYTES_DO_FEED } from './googleNoticias.ts';

const item = (titulo: string, link: string, data: string, veiculo: string, site: string) =>
  `<item><title>${titulo}</title><link>${link}</link><pubDate>${data}</pubDate><source url="${site}">${veiculo}</source></item>`;

const FEED = `<?xml version="1.0"?><rss><channel>
${item('Brasil &amp; seus pets - CNN Brasil', 'https://news.google.com/rss/articles/A?oc=5', 'Sat, 07 Mar 2026 10:00:00 GMT', 'CNN Brasil', 'https://www.cnnbrasil.com.br')}
${item('Setor pet cresce - Exame', 'https://news.google.com/rss/articles/B?oc=5', 'Mon, 02 Nov 2026 10:00:00 GMT', 'Exame', 'https://exame.com')}
<item><title>Sem fonte</title><link>https://news.google.com/rss/articles/C</link></item>
</channel></rss>`;

describe('google notícias', () => {
  it('lê título, link, data, veículo e domínio do veículo', () => {
    const sinais = lerFeedDeNoticias(FEED, '2026-11-29');
    assert.equal(sinais.length, 2);
    assert.deepEqual(sinais[0], {
      origem: 'google_noticias',
      url: 'https://news.google.com/rss/articles/A?oc=5',
      titulo: 'Brasil & seus pets',
      dominio: 'cnnbrasil.com.br',
      veiculo: 'CNN Brasil',
      publicadoEm: '2026-03-07',
    });
    assert.equal(sinais[1]?.dominio, 'exame.com');
  });

  it('ignora data no futuro e feed vazio', () => {
    const futuro = item('X - V', 'https://news.google.com/rss/articles/Z', 'Sat, 07 Mar 2027 10:00:00 GMT', 'V', 'https://v.com');
    assert.equal(lerFeedDeNoticias(`<rss>${futuro}</rss>`, '2026-11-29')[0]?.publicadoEm, undefined);
    assert.deepEqual(lerFeedDeNoticias('<rss></rss>', '2026-11-29'), []);
  });

  it('entidade numérica fora da faixa não derruba o feed, e item sem fechar é ignorado', () => {
    const feed = `<rss>${item('Tem &#x110000; e &#0; aqui - V', 'https://news.google.com/rss/articles/Q', 'Sat, 07 Mar 2026 10:00:00 GMT', 'V', 'https://v.com')}<item><title>aberto</title></rss>`;
    const sinais = lerFeedDeNoticias(feed, '2026-11-29');
    assert.equal(sinais.length, 1);
    assert.equal(sinais[0]?.dominio, 'v.com');
  });

  it('monta o endereço com janela de 90 dias, idioma e país do produto', () => {
    const url = new URL(enderecoDoFeed('mercado pet'));
    assert.equal(url.hostname, 'news.google.com');
    assert.equal(url.searchParams.get('q'), 'mercado pet when:90d');
    assert.equal(url.searchParams.get('gl'), 'BR');
  });

  it('busca sem chave, recusa redirecionamento e propaga erro de status', async () => {
    let pedido: { url: string; init: RequestInit | undefined } | null = null;
    const ok = criarBuscaDeNoticias(async (url, init) => {
      pedido = { url: String(url), init };
      return new Response(FEED, { status: 200 });
    });
    assert.equal((await ok('mercado pet', '2026-11-29')).length, 2);
    assert.equal((pedido as { init?: RequestInit } | null)?.init?.redirect, 'error');
    assert.equal(JSON.stringify((pedido as { init?: RequestInit } | null)?.init?.headers).includes('Authorization'), false);
    await assert.rejects(criarBuscaDeNoticias(async () => new Response('', { status: 503 }))('x', '2026-11-29'), /status_503/);
  });

  it('recusa feed gigante', async () => {
    const gigante = criarBuscaDeNoticias(async () => new Response('a'.repeat(MAXIMO_DE_BYTES_DO_FEED + 1), { status: 200 }));
    await assert.rejects(gigante('x', '2026-11-29'), /grande_demais/);
  });
});
