import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';
import type { EscopoDoAgente } from '../../ia/domain/ferramenta.ts';
import type { ComandoDeEstrategia, PainelDoPlano } from '../application/estrategiaService.ts';
import type { PlanoDoCliente } from '../application/portas.ts';
import { CLIENTE_ID, ORGANIZACAO_ID, planoCompleto } from '../domain/fixturesDeTeste.ts';

const { criarRegistroInterno, executarFerramenta } = await import('../../ia/domain/ferramenta.ts');
const { ok } = await import('../../../shared/result/result.ts');
const { cardDoPlano } = await import('./cardsDePlano.ts');
const { LIMITE_DE_CARACTERES_POR_PARTE, ferramentasDaEstrategia, limitarTexto } = await import('./ferramentas.ts');

const OUTRO_CLIENTE = '99999999-9999-4999-8999-999999999999';
const PLANO_ID = '44444444-4444-4444-8444-444444444444';
const PLANO_DO_OUTRO = '44444444-4444-4444-8444-444444444445';
const VERSAO_ID = '55555555-5555-4555-8555-555555555551';
const T0 = new Date('2026-11-25T13:00:00.000Z');

const NOMES = ['estrategia_ler_plano', 'estrategia_listar_planos', 'estrategia_estado_da_execucao', 'estrategia_ler_plano_de_producao'];

function escopo(extra: Partial<EscopoDoAgente> = {}): EscopoDoAgente {
  return { credencialId: 'cred-1', organizationId: ORGANIZACAO_ID, clienteIds: [CLIENTE_ID], ferramentas: NOMES, requestId: 'r-1', sourceIp: null, ...extra };
}

function painelDe(sobrescrita: Partial<PainelDoPlano> = {}): PainelDoPlano {
  return {
    plano: { id: PLANO_ID, organizationId: ORGANIZACAO_ID, clientId: CLIENTE_ID, tipo: 'aquisicao', plataformas: ['meta'], whatsapp: null, landingPageId: null, foco: null, criadoEm: T0 },
    versaoExibida: {
      id: VERSAO_ID, planoId: PLANO_ID, organizationId: ORGANIZACAO_ID, clientId: CLIENTE_ID, status: 'vigente', schemaVersion: 1, supersedesId: null,
      autorTipo: 'agente', autorUsuarioId: null, agentId: 'agente_de_plano', agentRunId: 'run-1', redigidaEm: null, criadaEm: T0,
      conteudo: planoCompleto(), referencias: [],
    },
    status: 'vigente', rotulo: null, pareceres: [], ajuste: null, gate: null, faltaParaAplicar: null, execucaoAtiva: null, ultimaExecucao: null, desatualizado: null,
    historico: { versoes: [], eventos: [] },
    ...sobrescrita,
  };
}

function cardFalso() {
  const estado: PlanoDoCliente = { plano: painelDe().plano, maisRecente: null, vigente: null, aberta: null, objetivo: 'Captar leads', ultimaExecucao: null, atualizadoEm: T0 };
  return cardDoPlano(estado);
}

function montar(opcoes: { papel?: ComandoDeEstrategia['papelDeQuemAge']; semComando?: boolean; painel?: PainelDoPlano } = {}) {
  const chamadas: string[] = [];
  const painel = opcoes.painel ?? painelDe();
  const ferramentas = ferramentasDaEstrategia({
    estrategia: {
      async listarPlanos(_comando, entrada) {
        chamadas.push(`listar:${entrada.clienteId}`);
        return ok({ geradoEm: T0, cards: [cardFalso()] });
      },
      async painelDoPlano(_comando, entrada) {
        chamadas.push(`painel:${entrada.clienteId}:${entrada.planoId}`);
        return ok({ geradoEm: T0, planos: [painel], resumos: [] });
      },
      async clienteDoPlano(_comando, id) {
        return id === PLANO_ID ? CLIENTE_ID : id === PLANO_DO_OUTRO ? OUTRO_CLIENTE : null;
      },
    },
    producao: {
      async painel() {
        chamadas.push('producao');
        return ok({ plano: painel.plano, vigente: null, planoDeMarketing: null, geracoes: [] });
      },
    },
    async comandoDe() {
      return opcoes.semComando ? null : { organizationId: ORGANIZACAO_ID, papelDeQuemAge: opcoes.papel ?? 'operator' };
    },
    async brainDoCliente() {
      return { entradas: new Map(), snapshot: 'indisponivel' as const };
    },
  });
  const porNome = (nome: string) => ferramentas.find((f) => f.nome === nome)!;
  return { ferramentas, porNome, chamadas };
}

describe('ferramentas da estratégia', () => {
  it('o conjunto passa pelo registro interno, todas de leitura no grupo estrategia', () => {
    const { ferramentas } = montar();
    const registro = criarRegistroInterno(ferramentas);
    assert.deepEqual([...registro.nomes()].sort(), [...NOMES].sort());
    assert.ok(ferramentas.every((f) => f.classe === 'leitura' && f.grupo === 'estrategia' && f.titulo));
  });

  it('não existe ferramenta que cria plano', () => {
    assert.ok(montar().ferramentas.every((f) => !f.nome.includes('pedir')));
  });

  it('cliente fora do escopo responde not_found sem consultar o serviço', async () => {
    const { porNome, chamadas } = montar();
    const fora = escopo({ clienteIds: [OUTRO_CLIENTE] });
    for (const nome of NOMES) {
      const entrada = nome === 'estrategia_listar_planos' ? { clienteId: CLIENTE_ID } : nome === 'estrategia_ler_plano' ? { clienteId: CLIENTE_ID, planoId: PLANO_ID, parte: 'resumo' } : { clienteId: CLIENTE_ID, planoId: PLANO_ID };
      const r = await executarFerramenta(porNome(nome), entrada, fora);
      assert.equal(r.ok, false, nome);
      if (!r.ok) assert.equal(r.error.code, 'not_found', nome);
    }
    assert.deepEqual(chamadas, []);
  });

  it('plano de outro cliente e plano inexistente respondem igual', async () => {
    const { porNome } = montar();
    const escopoAberto = escopo({ clienteIds: null });
    const doOutro = await executarFerramenta(porNome('estrategia_ler_plano'), { clienteId: CLIENTE_ID, planoId: PLANO_DO_OUTRO, parte: 'resumo' }, escopoAberto);
    const inexistente = await executarFerramenta(porNome('estrategia_ler_plano'), { clienteId: CLIENTE_ID, planoId: '44444444-4444-4444-8444-4444444444ff', parte: 'resumo' }, escopoAberto);
    assert.equal(doOutro.ok, false);
    assert.deepEqual(doOutro, inexistente);
    if (!doOutro.ok) assert.equal(doOutro.error.code, 'not_found');
    for (const nome of ['estrategia_estado_da_execucao', 'estrategia_ler_plano_de_producao']) {
      const r = await executarFerramenta(porNome(nome), { clienteId: CLIENTE_ID, planoId: PLANO_DO_OUTRO }, escopoAberto);
      assert.equal(r.ok, false, nome);
      if (!r.ok) assert.equal(r.error.code, 'not_found', nome);
    }
  });

  it('quem não consegue montar o comando recebe not_found e papel sem leitura recebe forbidden', async () => {
    const semComando = await executarFerramenta(montar({ semComando: true }).porNome('estrategia_listar_planos'), { clienteId: CLIENTE_ID }, escopo());
    assert.equal(semComando.ok, false);
    if (!semComando.ok) assert.equal(semComando.error.code, 'not_found');
    const leitor = await executarFerramenta(montar({ papel: 'viewer' }).porNome('estrategia_listar_planos'), { clienteId: CLIENTE_ID }, escopo());
    assert.equal(leitor.ok, false);
    if (!leitor.ok) assert.equal(leitor.error.code, 'forbidden');
  });

  it('listar devolve os planos do cliente com execução em andamento', async () => {
    const r = await executarFerramenta(montar().porNome('estrategia_listar_planos'), { clienteId: CLIENTE_ID }, escopo());
    assert.ok(r.ok);
    const valor = r.value as { total: number; planos: { planoId: string; execucaoEmAndamento: boolean }[] };
    assert.equal(valor.total, 1);
    assert.equal(valor.planos[0]?.planoId, PLANO_ID);
    assert.equal(valor.planos[0]?.execucaoEmAndamento, false);
  });

  it('ler plano devolve só a parte pedida e as três em completo', async () => {
    const { porNome } = montar();
    const resumo = await executarFerramenta(porNome('estrategia_ler_plano'), { clienteId: CLIENTE_ID, planoId: PLANO_ID, parte: 'resumo' }, escopo());
    assert.ok(resumo.ok);
    assert.deepEqual((resumo.value as { partes: { parte: string }[] }).partes.map((p) => p.parte), ['resumo']);
    const completo = await executarFerramenta(porNome('estrategia_ler_plano'), { clienteId: CLIENTE_ID, planoId: PLANO_ID, parte: 'completo' }, escopo());
    assert.ok(completo.ok);
    assert.deepEqual((completo.value as { partes: { parte: string }[] }).partes.map((p) => p.parte), ['resumo', 'plano_de_midia', 'memoria']);
  });

  it('entrada com campo a mais ou parte desconhecida é recusada sem chamar o serviço', async () => {
    const { porNome, chamadas } = montar();
    const ler = porNome('estrategia_ler_plano');
    assert.equal((await executarFerramenta(ler, { clienteId: CLIENTE_ID, planoId: PLANO_ID, parte: 'resumo', organizationId: 'x' }, escopo())).ok, false);
    assert.equal((await executarFerramenta(ler, { clienteId: CLIENTE_ID, planoId: PLANO_ID, parte: 'parecer' }, escopo())).ok, false);
    assert.deepEqual(chamadas, []);
  });

  it('estado da execução não traz parecer nem deliberação', async () => {
    const painel = painelDe({
      pareceres: [{ persona: 'redator', veredito: 'aprova_com_ajuste', criadoEm: T0, payload: { motivo: 'PARECER_BRUTO' } }],
      gate: { resultado: 'aprovado', checagens: [{ nome: 'CHECAGEM_BRUTA' }], criadoEm: T0 },
    });
    const r = await executarFerramenta(montar({ painel }).porNome('estrategia_estado_da_execucao'), { clienteId: CLIENTE_ID, planoId: PLANO_ID }, escopo());
    assert.ok(r.ok);
    const texto = JSON.stringify(r.value);
    assert.doesNotMatch(texto, /PARECER_BRUTO|CHECAGEM_BRUTA|aprova_com_ajuste/);
    assert.equal((r.value as { comites: { pareceresRegistrados: number } }).comites.pareceresRegistrados, 1);
  });

  it('plano de produção inexistente devolve o estado em vez de erro', async () => {
    const r = await executarFerramenta(montar().porNome('estrategia_ler_plano_de_producao'), { clienteId: CLIENTE_ID, planoId: PLANO_ID }, escopo());
    assert.ok(r.ok);
    assert.equal((r.value as { existe: boolean }).existe, false);
  });
});

describe('truncamento', () => {
  it('texto dentro do limite passa intacto', () => {
    assert.deepEqual(limitarTexto('curto'), { conteudo: 'curto', truncado: false });
  });

  it('texto acima do limite é cortado e avisa', () => {
    const r = limitarTexto('a'.repeat(LIMITE_DE_CARACTERES_POR_PARTE + 500));
    assert.equal(r.truncado, true);
    assert.ok(r.conteudo.startsWith('a'.repeat(LIMITE_DE_CARACTERES_POR_PARTE)));
    assert.match(r.conteudo, /truncado em 12000 caracteres de 12500/);
  });
});
