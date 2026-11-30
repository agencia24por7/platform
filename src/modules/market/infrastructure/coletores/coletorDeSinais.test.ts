import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Sinal } from '../../domain/index.ts';
import { criarColetorDeSinais } from './coletorDeSinais.ts';

const sinal = (url: string, origem: Sinal['origem'] = 'google_noticias'): Sinal => ({ origem, url, titulo: 't', dominio: 'a.com' });
const pedido = { organizationId: 'org', clientId: 'cli', execucaoId: 'exe', lente: 'audiencia' as const, hoje: '2026-11-29', consultas: { noticias: ['n1', 'n2'], busca: ['b1'], hashtags: ['h1'] } };

describe('coletor de sinais', () => {
  it('sem chave do Apify coleta só notícias e não gasta corrida paga', async () => {
    let chamadasApify = 0;
    const coletor = criarColetorDeSinais({
      obterTokenDoApify: async () => null,
      noticias: async (consulta) => [sinal(`https://a.com/${consulta}`)],
      apify: { buscarNoGoogle: async () => { chamadasApify += 1; return []; }, lerHashtags: async () => { chamadasApify += 1; return []; } },
    });
    const resultado = await coletor.coletar(pedido);
    assert.equal(resultado.sinais.length, 2);
    assert.equal(resultado.corridasPagas, 0);
    assert.equal(chamadasApify, 0);
  });

  it('com chave faz uma busca e uma leitura social por lente e conta as corridas', async () => {
    const coletor = criarColetorDeSinais({
      obterTokenDoApify: async () => 'T',
      noticias: async (c) => [sinal(`https://a.com/${c}`)],
      apify: { buscarNoGoogle: async () => [sinal('https://b.com/g', 'google_busca')], lerHashtags: async () => [sinal('https://www.instagram.com/explore/tags/h1', 'social')] },
    });
    const resultado = await coletor.coletar(pedido);
    assert.equal(resultado.sinais.length, 4);
    assert.equal(resultado.corridasPagas, 2);
  });

  it('falha de uma fonte não derruba as outras e a falha é registrada sem texto do erro bruto', async () => {
    const coletor = criarColetorDeSinais({
      obterTokenDoApify: async () => 'T',
      noticias: async () => { throw new Error('feed_de_noticias_status_503'); },
      apify: { buscarNoGoogle: async () => [sinal('https://b.com/g', 'google_busca')], lerHashtags: async () => { throw new Error('apify_status_402'); } },
    });
    const resultado = await coletor.coletar(pedido);
    assert.equal(resultado.sinais.length, 1);
    assert.equal(resultado.falhas.length, 3);
    assert.ok(resultado.falhas.every((falha) => falha.length < 100));
  });

  it('token que falha ao abrir vira coleta só de notícias', async () => {
    const coletor = criarColetorDeSinais({ obterTokenDoApify: async () => { throw new Error('cofre'); }, noticias: async () => [sinal('https://a.com/1')] });
    const resultado = await coletor.coletar(pedido);
    assert.equal(resultado.sinais.length, 2);
    assert.equal(resultado.corridasPagas, 0);
    assert.deepEqual(resultado.falhas, ['apify_token:indisponivel']);
  });

  it('sem consulta não chama nada', async () => {
    const coletor = criarColetorDeSinais({ obterTokenDoApify: async () => { throw new Error('não deveria'); }, noticias: async () => { throw new Error('não deveria'); } });
    const resultado = await coletor.coletar({ ...pedido, consultas: { noticias: [], busca: [], hashtags: [] } });
    assert.deepEqual(resultado.sinais, []);
  });
});

describe('registro das chamadas pagas', () => {
  it('registra uma linha por corrida paga, com custo estimado e sem texto da consulta', async () => {
    const registradas: unknown[] = [];
    const coletor = criarColetorDeSinais({
      obterTokenDoApify: async () => 'T',
      noticias: async () => [],
      apify: { buscarNoGoogle: async () => { throw new Error('timeout'); }, lerHashtags: async () => [] },
      registrarChamadas: async (chamadas) => { registradas.push(...chamadas); },
    });
    await coletor.coletar({ organizationId: 'o', clientId: 'c', execucaoId: 'e', lente: 'setor', hoje: '2026-11-29', consultas: { noticias: [], busca: ['segredo da consulta'], hashtags: ['petshop'] } });
    assert.equal(registradas.length, 2);
    const texto = JSON.stringify(registradas);
    assert.equal(texto.includes('segredo da consulta'), false);
    assert.match(texto, /"status":"falha"/);
    assert.match(texto, /"tipo":"hashtag_instagram"/);
  });

  it('falha ao registrar nao derruba a coleta', async () => {
    const coletor = criarColetorDeSinais({
      obterTokenDoApify: async () => 'T',
      noticias: async () => [],
      apify: { buscarNoGoogle: async () => [], lerHashtags: async () => [] },
      registrarChamadas: async () => { throw new Error('bq fora'); },
    });
    const resultado = await coletor.coletar({ organizationId: 'o', clientId: 'c', execucaoId: 'e', lente: 'setor', hoje: '2026-11-29', consultas: { noticias: [], busca: ['x'], hashtags: [] } });
    assert.equal(resultado.corridasPagas, 1);
  });
});
