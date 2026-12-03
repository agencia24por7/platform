import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';
import type { ContaDeMidia } from '../domain/midia.ts';
import type { CredencialDeMidia } from '../application/portas.ts';

const { criarMetaAdsCliente } = await import('./metaAdsCliente.ts');

const TOKEN = 'EAAB-TOKEN-SECRETO-DE-TESTE';
const PROVA = 'prova1234567890abcdef';
const conta: ContaDeMidia = {
  id: 'c1',
  organizationId: 'o1',
  clienteId: 'k1',
  connectionId: 'n1',
  plataforma: 'meta',
  externalId: 'act_123456789',
  nome: 'Conta',
  moeda: 'BRL',
  fuso: 'America/Sao_Paulo',
};
const credencial: CredencialDeMidia = { token: TOKEN, cabecalhos: {}, provaDoSegredo: PROVA };

type Chamada = { url: URL; init: RequestInit; formulario: URLSearchParams | null };

function fetchFalso(respostas: { status?: number; corpo: unknown }[]) {
  const chamadas: Chamada[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    const resposta = respostas.shift() ?? { corpo: {} };
    chamadas.push({ url: new URL(String(url)), init: init ?? {}, formulario: init?.body ? new URLSearchParams(String(init.body)) : null });
    return new Response(JSON.stringify(resposta.corpo), { status: resposta.status ?? 200 });
  }) as typeof fetch;
  return { buscar, chamadas };
}

describe('Meta Ads: leitura', () => {
  it('lista campanhas com token em cabeçalho, consulta e appsecret_proof no corpo (nunca na URL) e orçamento em centavos', async () => {
    const { buscar, chamadas } = fetchFalso([
      { corpo: { data: [{ id: '10', name: 'Leads', status: 'ACTIVE', objective: 'OUTCOME_LEADS', daily_budget: '15050', start_time: '2026-01-01T00:00:00-0300' }] } },
    ]);
    const resultado = await criarMetaAdsCliente(buscar).listarCampanhas(conta, credencial, { status: 'ativa', campanhaId: '10', limite: 5 });
    assert.ok(resultado.ok);
    assert.deepEqual(resultado.value[0], {
      id: '10',
      nome: 'Leads',
      status: 'ativa',
      objetivo: 'OUTCOME_LEADS',
      orcamentoDiario: 150.5,
      orcamentoCompartilhado: false,
      inicio: '2026-01-01',
      fim: null,
    });
    const chamada = chamadas[0]!;
    assert.equal(chamada.url.host, 'graph.facebook.com');
    assert.match(chamada.url.pathname, /\/act_123456789\/campaigns$/);
    assert.equal((chamada.init.headers as Record<string, string>).Authorization, `Bearer ${TOKEN}`);
    assert.equal(chamada.url.search, '');
    assert.equal(chamada.init.method, 'POST');
    assert.equal(chamada.formulario?.get('method'), 'GET');
    assert.equal(chamada.formulario?.get('appsecret_proof'), PROVA);
    assert.ok(!String(chamada.init.body).includes(TOKEN));
    assert.equal(chamada.formulario?.get('effective_status'), '["ACTIVE"]');
    assert.equal(chamada.formulario?.get('filtering'), '[{"field":"id","operator":"IN","value":["10"]}]');
    assert.equal(chamada.init.redirect, 'manual');
  });

  it('recusa id não numérico', async () => {
    const { buscar, chamadas } = fetchFalso([]);
    const resultado = await criarMetaAdsCliente(buscar).listarGrupos(conta, credencial, { campanhaId: '1; drop', limite: 5 });
    assert.ok(!resultado.ok && resultado.error.code === 'validation');
    assert.equal(chamadas.length, 0);
  });

  it('desempenho soma conversões sem duplicar eventos equivalentes', async () => {
    const { buscar, chamadas } = fetchFalso([
      {
        corpo: {
          data: [
            {
              campaign_id: '10',
              campaign_name: 'A',
              impressions: '1000',
              clicks: '50',
              spend: '75.5',
              actions: [
                { action_type: 'purchase', value: '3' },
                { action_type: 'omni_purchase', value: '3' },
                { action_type: 'offsite_conversion.fb_pixel_purchase', value: '3' },
                { action_type: 'lead', value: '4' },
              ],
              action_values: [{ action_type: 'omni_purchase', value: '900' }],
            },
          ],
        },
      },
    ]);
    const resultado = await criarMetaAdsCliente(buscar).desempenho(conta, credencial, { inicio: '2026-01-01', fim: '2026-01-31' });
    assert.ok(resultado.ok);
    assert.deepEqual(resultado.value[0], { campanhaId: '10', campanhaNome: 'A', impressoes: 1000, cliques: 50, gasto: 75.5, conversoes: 7, valorDasConversoes: 900 });
    assert.equal(chamadas[0]!.formulario?.get('level'), 'campaign');
    assert.equal(chamadas[0]!.formulario?.get('time_range'), '{"since":"2026-01-01","until":"2026-01-31"}');
  });
});

describe('Meta Ads: escrita', () => {
  it('mudarStatus manda validate_only e a prova no corpo, nunca o token', async () => {
    const { buscar, chamadas } = fetchFalso([{ corpo: { account_id: '123456789' } }, { corpo: { success: true } }, { corpo: { account_id: '123456789' } }, { corpo: { success: true } }]);
    const cliente = criarMetaAdsCliente(buscar);
    assert.ok((await cliente.mudarStatus(conta, credencial, { nivel: 'campanha', id: '10', status: 'pausada' }, { validarSomente: true })).ok);
    assert.ok((await cliente.mudarStatus(conta, credencial, { nivel: 'grupo', id: '11', status: 'ativa' }, { validarSomente: false })).ok);
    assert.equal(chamadas[0]!.formulario?.get('method'), 'GET');
    assert.equal(chamadas[0]!.formulario?.get('fields'), 'account_id');
    assert.equal(chamadas[1]!.init.method, 'POST');
    assert.match(chamadas[1]!.url.pathname, /\/10$/);
    assert.equal(chamadas[1]!.formulario?.get('status'), 'PAUSED');
    assert.equal(chamadas[1]!.formulario?.get('execution_options'), '["validate_only"]');
    assert.equal(chamadas[1]!.formulario?.get('appsecret_proof'), PROVA);
    assert.ok(!String(chamadas[1]!.init.body).includes(TOKEN));
    assert.equal(chamadas[3]!.formulario?.get('status'), 'ACTIVE');
    assert.equal(chamadas[3]!.formulario?.get('execution_options'), null);
  });

  it('item de outra conta de anúncio não é alterado', async () => {
    const { buscar, chamadas } = fetchFalso([{ corpo: { account_id: '999' } }, { corpo: { account_id: '999' } }]);
    const cliente = criarMetaAdsCliente(buscar);
    const status = await cliente.mudarStatus(conta, credencial, { nivel: 'campanha', id: '10', status: 'ativa' }, { validarSomente: false });
    const orcamento = await cliente.mudarOrcamentoDiario(conta, credencial, { campanhaId: '10', valor: 500 }, { validarSomente: false });
    assert.ok(!status.ok && status.error.code === 'not_found');
    assert.ok(!orcamento.ok && orcamento.error.code === 'not_found');
    assert.ok(chamadas.every((chamada) => chamada.formulario?.get('method') === 'GET'));
  });

  it('mudarOrcamentoDiario converte para a menor unidade da moeda', async () => {
    const { buscar, chamadas } = fetchFalso([{ corpo: { account_id: '123456789' } }, { corpo: { success: true } }, { corpo: { account_id: '123456789' } }, { corpo: { success: true } }]);
    const cliente = criarMetaAdsCliente(buscar);
    await cliente.mudarOrcamentoDiario(conta, credencial, { campanhaId: '10', valor: 200.25 }, { validarSomente: false });
    await cliente.mudarOrcamentoDiario({ ...conta, moeda: 'JPY' }, credencial, { campanhaId: '10', valor: 5000 }, { validarSomente: false });
    assert.equal(chamadas[1]!.formulario?.get('daily_budget'), '20025');
    assert.equal(chamadas[3]!.formulario?.get('daily_budget'), '5000');
  });

  it('criarCampanha cria PAUSED, sem categorias especiais, com objetivo mapeado', async () => {
    const { buscar, chamadas } = fetchFalso([{ corpo: {} }, { corpo: { id: '777' } }]);
    const cliente = criarMetaAdsCliente(buscar);
    const validada = await cliente.criarCampanha(conta, credencial, { nome: 'Nova', objetivo: 'vendas', orcamentoDiario: 50 }, { validarSomente: true });
    assert.ok(validada.ok && validada.value.id === null);
    assert.equal(chamadas[0]!.formulario?.get('execution_options'), '["validate_only"]');
    const criada = await cliente.criarCampanha(conta, credencial, { nome: 'Nova', objetivo: 'vendas', orcamentoDiario: 50 }, { validarSomente: false });
    assert.ok(criada.ok && criada.value.id === '777');
    const formulario = chamadas[1]!.formulario!;
    assert.match(chamadas[1]!.url.pathname, /\/act_123456789\/campaigns$/);
    assert.equal(formulario.get('status'), 'PAUSED');
    assert.equal(formulario.get('objective'), 'OUTCOME_SALES');
    assert.equal(formulario.get('special_ad_categories'), '[]');
    assert.equal(formulario.get('daily_budget'), '5000');
  });
});

describe('Meta Ads: erros', () => {
  const comErro = async (status: number, corpo: unknown) => {
    const { buscar } = fetchFalso([{ status, corpo }]);
    return criarMetaAdsCliente(buscar).mudarStatus(conta, credencial, { nivel: 'campanha', id: '1', status: 'pausada' }, { validarSomente: true });
  };

  it('permissão e escopo viram forbidden com a mensagem de reautorização', async () => {
    for (const [status, codigo] of [[403, 0], [400, 200], [400, 10], [400, 190]] as const) {
      const resultado = await comErro(status, { error: { code: codigo, message: `sem permissão ${TOKEN}` } });
      assert.ok(!resultado.ok && resultado.error.code === 'forbidden', `${status}/${codigo}`);
      assert.match(resultado.error.message, /reautorize a conexão/);
      assert.ok(!JSON.stringify(resultado).includes(TOKEN));
    }
  });

  it('429 e código 17 viram rate_limited', async () => {
    const um = await comErro(429, {});
    const dois = await comErro(400, { error: { code: 17 } });
    assert.ok(!um.ok && um.error.code === 'rate_limited');
    assert.ok(!dois.ok && dois.error.code === 'rate_limited');
  });

  it('parâmetro inválido devolve mensagem resumida sem token nem URL; o resto vira unavailable', async () => {
    const validacao = await comErro(400, { error: { code: 100, message: `inválido ${TOKEN} ${PROVA} https://graph.facebook.com/x ${'b'.repeat(500)}` } });
    assert.ok(!validacao.ok && validacao.error.code === 'validation');
    assert.ok(validacao.error.message.length < 400);
    for (const proibido of [TOKEN, PROVA, 'https://']) assert.ok(!validacao.error.message.includes(proibido));
    const queda = await comErro(500, { error: { code: 1, message: TOKEN } });
    assert.ok(!queda.ok && queda.error.code === 'unavailable');
    assert.ok(!JSON.stringify(queda).includes(TOKEN));
  });
});
