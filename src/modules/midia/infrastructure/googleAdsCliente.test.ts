import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';
import type { ContaDeMidia } from '../domain/midia.ts';
import type { CredencialDeMidia } from '../application/portas.ts';

const { criarGoogleAdsCliente } = await import('./googleAdsCliente.ts');

const TOKEN = 'ya29.TOKEN-SECRETO-DE-TESTE';
const conta: ContaDeMidia = {
  id: 'c1',
  organizationId: 'o1',
  clienteId: 'k1',
  connectionId: 'n1',
  plataforma: 'google',
  externalId: '123-456-7890',
  nome: 'Conta',
  moeda: 'BRL',
  fuso: 'America/Sao_Paulo',
};
const credencial: CredencialDeMidia = {
  token: TOKEN,
  cabecalhos: { 'developer-token': 'DEV-TOKEN-1234', 'login-customer-id': '9998887777' },
  provaDoSegredo: null,
};

type Chamada = { url: string; init: RequestInit; corpo: Record<string, unknown> | null };

function fetchFalso(respostas: { status?: number; corpo: unknown }[]) {
  const chamadas: Chamada[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    const resposta = respostas.shift() ?? { corpo: {} };
    chamadas.push({ url: String(url), init: init ?? {}, corpo: init?.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify(resposta.corpo), { status: resposta.status ?? 200 });
  }) as typeof fetch;
  return { buscar, chamadas };
}

describe('Google Ads: leitura', () => {
  it('lista campanhas por GAQL com cabeçalhos, host fixo e conversão de micros', async () => {
    const { buscar, chamadas } = fetchFalso([
      {
        corpo: {
          results: [
            {
              campaign: { id: '55', name: 'Marca', status: 'ENABLED', advertisingChannelType: 'SEARCH', startDate: '2026-01-01', endDate: '2037-12-30' },
              campaignBudget: { amountMicros: '150500000', explicitlyShared: true },
            },
          ],
        },
      },
    ]);
    const resultado = await criarGoogleAdsCliente(buscar).listarCampanhas(conta, credencial, { status: 'ativa', campanhaId: '55', limite: 10 });
    assert.ok(resultado.ok);
    assert.deepEqual(resultado.value[0], {
      id: '55',
      nome: 'Marca',
      status: 'ativa',
      objetivo: 'SEARCH',
      orcamentoDiario: 150.5,
      orcamentoCompartilhado: true,
      inicio: '2026-01-01',
      fim: null,
    });
    const chamada = chamadas[0]!;
    assert.match(chamada.url, /^https:\/\/googleads\.googleapis\.com\/v\d+\/customers\/1234567890\/googleAds:search$/);
    const cabecalhos = chamada.init.headers as Record<string, string>;
    assert.equal(cabecalhos.Authorization, `Bearer ${TOKEN}`);
    assert.equal(cabecalhos['developer-token'], 'DEV-TOKEN-1234');
    assert.equal(cabecalhos['login-customer-id'], '9998887777');
    assert.equal(chamada.init.redirect, 'manual');
    assert.match(String(chamada.corpo?.query), /campaign\.id = 55/);
    assert.match(String(chamada.corpo?.query), /campaign\.status = 'ENABLED'/);
    assert.ok(!chamada.url.includes(TOKEN));
  });

  it('recusa id não numérico antes de montar a consulta', async () => {
    const { buscar, chamadas } = fetchFalso([]);
    const resultado = await criarGoogleAdsCliente(buscar).listarCampanhas(conta, credencial, { campanhaId: "1 OR 1=1", limite: 5 });
    assert.ok(!resultado.ok && resultado.error.code === 'validation');
    assert.equal(chamadas.length, 0);
  });

  it('recusa período inválido e converte desempenho', async () => {
    const { buscar, chamadas } = fetchFalso([
      { corpo: { results: [{ campaign: { id: '1', name: 'A' }, metrics: { impressions: '100', clicks: '10', costMicros: '2500000', conversions: 2, conversionsValue: 300 } }] } },
    ]);
    const cliente = criarGoogleAdsCliente(buscar);
    assert.ok(!(await cliente.desempenho(conta, credencial, { inicio: "2026-01-01' OR", fim: '2026-01-31' })).ok);
    const resultado = await cliente.desempenho(conta, credencial, { inicio: '2026-01-01', fim: '2026-01-31' });
    assert.ok(resultado.ok);
    assert.deepEqual(resultado.value[0], { campanhaId: '1', campanhaNome: 'A', impressoes: 100, cliques: 10, gasto: 2.5, conversoes: 2, valorDasConversoes: 300 });
    assert.match(String(chamadas[0]?.corpo?.query), /BETWEEN '2026-01-01' AND '2026-01-31'/);
  });

  it('anúncio usa id composto grupo~anúncio', async () => {
    const { buscar } = fetchFalso([
      { corpo: { results: [{ adGroup: { id: '7' }, adGroupAd: { status: 'PAUSED', ad: { id: '9', type: 'RESPONSIVE_SEARCH_AD' } } }] } },
    ]);
    const resultado = await criarGoogleAdsCliente(buscar).listarAnuncios(conta, credencial, { limite: 5 });
    assert.ok(resultado.ok);
    assert.deepEqual(resultado.value[0], { id: '7~9', grupoId: '7', nome: 'Anúncio 9', status: 'pausada', tipo: 'RESPONSIVE_SEARCH_AD' });
  });
});

describe('Google Ads: escrita', () => {
  it('mudarStatus manda validateOnly e a máscara de status', async () => {
    const { buscar, chamadas } = fetchFalso([{ corpo: {} }, { corpo: {} }]);
    const cliente = criarGoogleAdsCliente(buscar);
    assert.ok((await cliente.mudarStatus(conta, credencial, { nivel: 'campanha', id: '55', status: 'pausada' }, { validarSomente: true })).ok);
    assert.ok((await cliente.mudarStatus(conta, credencial, { nivel: 'anuncio', id: '7~9', status: 'ativa' }, { validarSomente: false })).ok);
    assert.match(chamadas[0]!.url, /customers\/1234567890\/campaigns:mutate$/);
    assert.equal(chamadas[0]!.corpo?.validateOnly, true);
    assert.deepEqual(chamadas[0]!.corpo?.operations, [
      { updateMask: 'status', update: { resourceName: 'customers/1234567890/campaigns/55', status: 'PAUSED' } },
    ]);
    assert.match(chamadas[1]!.url, /adGroupAds:mutate$/);
    assert.equal(chamadas[1]!.corpo?.validateOnly, false);
    assert.equal((chamadas[1]!.corpo?.operations as { update: { resourceName: string } }[])[0]!.update.resourceName, 'customers/1234567890/adGroupAds/7~9');
  });

  it('mudarOrcamentoDiario lê o orçamento da campanha e atualiza em micros', async () => {
    const { buscar, chamadas } = fetchFalso([
      { corpo: { results: [{ campaign: { campaignBudget: 'customers/1234567890/campaignBudgets/444' }, campaignBudget: { explicitlyShared: false } }] } },
      { corpo: {} },
    ]);
    const resultado = await criarGoogleAdsCliente(buscar).mudarOrcamentoDiario(conta, credencial, { campanhaId: '55', valor: 200.25 }, { validarSomente: true });
    assert.ok(resultado.ok);
    assert.match(chamadas[1]!.url, /campaignBudgets:mutate$/);
    assert.equal(chamadas[1]!.corpo?.validateOnly, true);
    assert.deepEqual(chamadas[1]!.corpo?.operations, [
      { updateMask: 'amountMicros', update: { resourceName: 'customers/1234567890/campaignBudgets/444', amountMicros: '200250000' } },
    ]);
  });

  it('recusa mudar orçamento compartilhado sem chamar o mutate', async () => {
    const { buscar, chamadas } = fetchFalso([
      { corpo: { results: [{ campaign: { campaignBudget: 'customers/1234567890/campaignBudgets/444' }, campaignBudget: { explicitlyShared: true } }] } },
    ]);
    const resultado = await criarGoogleAdsCliente(buscar).mudarOrcamentoDiario(conta, credencial, { campanhaId: '55', valor: 10 }, { validarSomente: false });
    assert.ok(!resultado.ok && resultado.error.code === 'validation');
    assert.equal(chamadas.length, 1);
  });

  it('criarCampanha cria orçamento e campanha pausada numa chamada só', async () => {
    const { buscar, chamadas } = fetchFalso([
      { corpo: { mutateOperationResponses: [{ campaignBudgetResult: { resourceName: 'customers/1234567890/campaignBudgets/1' } }, { campaignResult: { resourceName: 'customers/1234567890/campaigns/888' } }] } },
      { corpo: {} },
    ]);
    const cliente = criarGoogleAdsCliente(buscar);
    const criada = await cliente.criarCampanha(conta, credencial, { nome: 'Nova', objetivo: 'trafego', orcamentoDiario: 50 }, { validarSomente: false });
    assert.ok(criada.ok);
    assert.equal(criada.value.id, '888');
    const corpo = chamadas[0]!.corpo as { validateOnly: boolean; mutateOperations: { campaignOperation?: { create: Record<string, unknown> }; campaignBudgetOperation?: { create: Record<string, unknown> } }[] };
    assert.match(chamadas[0]!.url, /googleAds:mutate$/);
    assert.equal(corpo.validateOnly, false);
    const campanha = corpo.mutateOperations[1]!.campaignOperation!.create;
    assert.equal(campanha.status, 'PAUSED');
    assert.equal(campanha.advertisingChannelType, 'SEARCH');
    assert.deepEqual(campanha.targetSpend, {});
    assert.equal(corpo.mutateOperations[0]!.campaignBudgetOperation!.create.amountMicros, '50000000');
    const validada = await cliente.criarCampanha(conta, credencial, { nome: 'Nova', objetivo: 'leads', orcamentoDiario: 50 }, { validarSomente: true });
    assert.ok(validada.ok);
    assert.equal(validada.value.id, null);
    assert.equal(chamadas[1]!.corpo?.validateOnly, true);
  });
});

describe('Google Ads: erros', () => {
  const comErro = async (status: number, corpo: unknown) => {
    const { buscar } = fetchFalso([{ status, corpo }]);
    return criarGoogleAdsCliente(buscar).mudarStatus(conta, credencial, { nivel: 'campanha', id: '1', status: 'pausada' }, { validarSomente: true });
  };

  it('403 e PERMISSION_DENIED viram forbidden com a mensagem de reautorização', async () => {
    for (const status of [401, 403]) {
      const resultado = await comErro(status, { error: { status: 'PERMISSION_DENIED', message: `x ${TOKEN}` } });
      assert.ok(!resultado.ok && resultado.error.code === 'forbidden');
      assert.match(resultado.error.message, /reautorize a conexão/);
      assert.ok(!JSON.stringify(resultado).includes(TOKEN));
    }
  });

  it('429 vira rate_limited e 500 vira unavailable genérica', async () => {
    const limite = await comErro(429, { error: { status: 'RESOURCE_EXHAUSTED' } });
    assert.ok(!limite.ok && limite.error.code === 'rate_limited');
    const queda = await comErro(500, { error: { message: `falha ${TOKEN}` } });
    assert.ok(!queda.ok && queda.error.code === 'unavailable');
    assert.ok(!JSON.stringify(queda).includes(TOKEN));
  });

  it('400 devolve a mensagem resumida, truncada, sem token nem URL', async () => {
    const longa = `campo inválido ${TOKEN} https://exemplo.com/x?token=1 ${'a'.repeat(600)}`;
    const resultado = await comErro(400, { error: { status: 'INVALID_ARGUMENT', details: [{ errors: [{ message: longa }] }] } });
    assert.ok(!resultado.ok && resultado.error.code === 'validation');
    assert.ok(resultado.error.message.length < 400);
    assert.ok(!resultado.error.message.includes(TOKEN));
    assert.ok(!resultado.error.message.includes('https://'));
  });

  it('falha de rede vira unavailable sem vazar o token', async () => {
    const buscar = (async () => {
      throw new Error(`conexão caiu ${TOKEN}`);
    }) as unknown as typeof fetch;
    const resultado = await criarGoogleAdsCliente(buscar).listarCampanhas(conta, credencial, { limite: 5 });
    assert.ok(!resultado.ok && resultado.error.code === 'unavailable');
    assert.ok(!JSON.stringify(resultado).includes(TOKEN));
  });
});
