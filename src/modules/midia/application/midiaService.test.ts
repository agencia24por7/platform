import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';
import type { EscopoDoAgente } from '../../ia/domain/ferramenta.ts';
import type { Campanha, ContaDeMidia } from '../domain/midia.ts';
import type { AvaliadorDeGasto, ClienteDeMidia, CredencialDeMidia } from './portas.ts';

const { criarGuardaDeApi } = await import('./guardaDeApi.ts');
const LIMITE_DE_TESTE = { porMinutoPorConta: 50, simultaneasPorConta: 5, porTurno: 50, porDiaDaPlataforma: 500, porMinutoPorOrganizacao: 100, porDiaPorOrganizacao: 500 };
const { createMidiaService } = await import('./midiaService.ts');
const { ok, err } = await import('../../../shared/result/result.ts');
const { failure } = await import('../../../shared/result/failure.ts');

const ORG = '22222222-2222-4222-8222-222222222222';
const CLIENTE_A = '11111111-1111-4111-8111-111111111111';
const CLIENTE_B = '33333333-3333-4333-8333-333333333333';
const TOKEN = 'TOKEN-SECRETO-DO-TESTE';
const credencial: CredencialDeMidia = { token: TOKEN, cabecalhos: {}, provaDoSegredo: null };

const contaDe = (id: string, clienteId: string, plataforma: 'google' | 'meta' = 'meta'): ContaDeMidia => ({
  id,
  organizationId: ORG,
  clienteId,
  connectionId: 'con-1',
  plataforma,
  externalId: plataforma === 'meta' ? 'act_123456' : '123-456-7890',
  nome: 'Conta',
  moeda: 'BRL',
  fuso: 'America/Sao_Paulo',
});

const campanha = (extra: Partial<Campanha> = {}): Campanha => ({
  id: '10',
  nome: 'Campanha',
  status: 'pausada',
  objetivo: null,
  orcamentoDiario: 100,
  orcamentoCompartilhado: false,
  inicio: null,
  fim: null,
  ...extra,
});

function escopo(extra: Partial<EscopoDoAgente> = {}): EscopoDoAgente {
  return {
    credencialId: 'cred',
    organizationId: ORG,
    clienteIds: [CLIENTE_A],
    ferramentas: [],
    requestId: 'req-1',
    sourceIp: '10.0.0.1',
    ator: { userId: 'user-1', conversaId: 'conv-1' },
    ...extra,
  };
}

function montar(opcoes: { campanhas?: Campanha[]; avaliar?: AvaliadorDeGasto; falhaNoCliente?: boolean; guarda?: ReturnType<typeof import('./guardaDeApi.ts').criarGuardaDeApi> } = {}) {
  const chamadas: { metodo: string; args: unknown[] }[] = [];
  const eventos: Record<string, unknown>[] = [];
  const contas = [contaDe('conta-a', CLIENTE_A), contaDe('conta-b', CLIENTE_B), contaDe('conta-g', CLIENTE_A, 'google')];
  const registro = <T>(metodo: string, valor: T) => async (...args: unknown[]) => {
    chamadas.push({ metodo, args });
    return ok(valor);
  };
  const cliente = {
    listarCampanhas: async (...args: unknown[]) => {
      chamadas.push({ metodo: 'listarCampanhas', args });
      const consulta = args[2] as { campanhaId?: string };
      return ok((opcoes.campanhas ?? [campanha()]).filter((item) => consulta.campanhaId === undefined || item.id === consulta.campanhaId));
    },
    listarGrupos: registro('listarGrupos', []),
    listarAnuncios: registro('listarAnuncios', []),
    desempenho: registro('desempenho', []),
    relatorio: registro('relatorio', { colunas: ['campanha'], linhas: [{ campanha: 'A' }], truncado: false }),
    mudarStatus: async (...args: unknown[]) => {
      chamadas.push({ metodo: 'mudarStatus', args });
      return opcoes.falhaNoCliente ? err(failure('validation', 'A plataforma recusou a mudança.')) : ok(undefined);
    },
    mudarOrcamentoDiario: registro('mudarOrcamentoDiario', undefined),
    criarCampanha: async (...args: unknown[]) => {
      chamadas.push({ metodo: 'criarCampanha', args });
      return ok({ id: (args[3] as { validarSomente: boolean }).validarSomente ? null : '999' });
    },
  } as unknown as ClienteDeMidia;
  const avaliacoes: unknown[] = [];
  let credenciais = 0;
  const servico = createMidiaService({
    contas: {
      async porId(organizationId, contaId) {
        return organizationId === ORG ? (contas.find((conta) => conta.id === contaId) ?? null) : null;
      },
      async daOrganizacao() {
        return contas;
      },
    },
    abrirCredencial: async () => (credenciais += 1, ok(credencial)),
    clientes: { google: cliente, meta: cliente },
    ...(opcoes.guarda ? { guarda: opcoes.guarda } : {}),
    relogio: () => new Date('2026-12-10T12:00:00Z'),
    audit: { record: async (evento) => void eventos.push(evento as unknown as Record<string, unknown>) },
    avaliarGasto:
      opcoes.avaliar ??
      (async (pedido) => {
        avaliacoes.push(pedido);
        return { bloqueada: false, motivo: null, avisos: [] };
      }),
  });
  return { servico, chamadas, eventos, avaliacoes, credenciaisAbertas: () => credenciais };
}

describe('relatório ao vivo', () => {
  it('usa o período padrão de 7 dias até ontem e devolve o relatório com a moeda da conta', async () => {
    const { servico, chamadas } = montar();
    const r = await servico.relatorio(escopo(), { contaId: 'conta-a', relatorio: 'insights_por_recorte' });
    assert.ok(r.ok);
    assert.equal(r.value.moeda, 'BRL');
    assert.deepEqual(r.value.dados.periodo, { inicio: '2026-12-03', fim: '2026-12-09' });
    assert.equal((chamadas.find((chamada) => chamada.metodo === 'relatorio')!.args[2] as { limite: number }).limite, 50);
  });

  it('recusa relatório da outra plataforma, período longo demais e recorte fora do lugar, sem chamar a API', async () => {
    const { servico, chamadas } = montar();
    const daOutra = await servico.relatorio(escopo(), { contaId: 'conta-a', relatorio: 'palavras_chave' });
    assert.ok(!daOutra.ok && /não existe para Meta Ads/.test(daOutra.error.message));
    const longo = await servico.relatorio(escopo(), { contaId: 'conta-g', relatorio: 'palavras_chave', inicio: '2026-01-01', fim: '2026-12-01' });
    assert.ok(!longo.ok && /dados_consultar/.test(longo.error.message));
    const recorte = await servico.relatorio(escopo(), { contaId: 'conta-g', relatorio: 'palavras_chave', recorte: 'idade' });
    assert.ok(!recorte.ok);
    assert.ok(!chamadas.some((chamada) => chamada.metodo === 'relatorio'));
  });

  it('entrada inválida não gasta cota nem abre credencial, e acerto de cache também não abre credencial', async () => {
    const guarda = criarGuardaDeApi({ limites: { google: LIMITE_DE_TESTE, meta: { ...LIMITE_DE_TESTE, porTurno: 1 } } });
    const { servico, credenciaisAbertas } = montar({ guarda });
    for (let n = 0; n < 3; n += 1) assert.ok(!(await servico.relatorio(escopo(), { contaId: 'conta-a', relatorio: 'palavras_chave' })).ok);
    assert.equal(credenciaisAbertas(), 0);
    const primeira = await servico.relatorio(escopo(), { contaId: 'conta-a', relatorio: 'insights_por_recorte' });
    const repetida = await servico.relatorio(escopo(), { contaId: 'conta-a', relatorio: 'insights_por_recorte' });
    assert.ok(primeira.ok && repetida.ok && repetida.value.doCache === true);
    assert.equal(credenciaisAbertas(), 1);
  });

  it('conta de outro cliente continua not_found', async () => {
    const { servico } = montar();
    const r = await servico.relatorio(escopo(), { contaId: 'conta-b', relatorio: 'insights_por_recorte' });
    assert.ok(!r.ok && r.error.code === 'not_found');
  });

  it('o guarda cobre todas as leituras: repetidas vêm do cache, e estourar o limite por pergunta recusa sem chamar a plataforma', async () => {
    const guarda = criarGuardaDeApi({ limites: { google: LIMITE_DE_TESTE, meta: { ...LIMITE_DE_TESTE, porTurno: 2 } } });
    const { servico, chamadas } = montar({ guarda });
    const primeira = await servico.listarCampanhas(escopo(), { contaId: 'conta-a', limite: 5 });
    const igual = await servico.listarCampanhas(escopo(), { contaId: 'conta-a', limite: 5 });
    assert.ok(primeira.ok && igual.ok && igual.value.doCache === true);
    assert.equal(chamadas.filter((chamada) => chamada.metodo === 'listarCampanhas').length, 1);
    assert.ok((await servico.listarGrupos(escopo(), { contaId: 'conta-a' })).ok);
    const terceira = await servico.desempenho(escopo(), { contaId: 'conta-a', inicio: '2026-12-01', fim: '2026-12-05' });
    assert.ok(!terceira.ok && terceira.error.code === 'rate_limited');
    assert.ok(!chamadas.some((chamada) => chamada.metodo === 'desempenho'));
  });
});

describe('escopo de cliente', () => {
  it('conta de outro cliente, inexistente ou sem uuid respondem o mesmo not_found', async () => {
    const { servico } = montar();
    const respostas = [
      await servico.listarCampanhas(escopo(), { contaId: 'conta-b', limite: 5 }),
      await servico.listarCampanhas(escopo(), { contaId: 'nao-existe', limite: 5 }),
      await servico.preverMudarStatus(escopo(), { contaId: 'conta-b', nivel: 'campanha', id: '10', status: 'ativa' }),
      await servico.aplicarMudarOrcamentoDiario(escopo(), { contaId: 'conta-b', campanhaId: '10', valor: 10 }),
      await servico.preverCriarCampanha(escopo(), { contaId: 'conta-b', nome: 'x', objetivo: 'leads', orcamentoDiario: 10 }),
    ];
    for (const resposta of respostas) {
      assert.ok(!resposta.ok);
      assert.deepEqual(resposta.error, failure('not_found', 'Conta de anúncio não encontrada.'));
    }
  });

  it('lista só as contas dos clientes do escopo; escopo nulo vê todas', async () => {
    const { servico } = montar();
    const restrita = await servico.listarContas(escopo(), {});
    assert.ok(restrita.ok);
    assert.deepEqual(restrita.value.map((conta) => conta.id).sort(), ['conta-a', 'conta-g']);
    const total = await servico.listarContas(escopo({ clienteIds: null }), {});
    assert.ok(total.ok && total.value.length === 3);
    const filtrada = await servico.listarContas(escopo({ clienteIds: null }), { clienteId: CLIENTE_B });
    assert.ok(filtrada.ok && filtrada.value.length === 1);
  });

  it('leitura devolve os dados da conta permitida', async () => {
    const { servico } = montar();
    const resposta = await servico.listarCampanhas(escopo(), { contaId: 'conta-a', limite: 5 });
    assert.ok(resposta.ok);
    assert.equal(resposta.value.moeda, 'BRL');
    assert.equal(resposta.value.dados[0]?.id, '10');
  });
});

describe('mudar status', () => {
  it('prévia traz antes e depois, valida na plataforma e avalia o gasto ao retomar', async () => {
    const { servico, chamadas, avaliacoes } = montar();
    const previa = await servico.preverMudarStatus(escopo(), { contaId: 'conta-a', nivel: 'campanha', id: '10', status: 'ativa' });
    assert.ok(previa.ok);
    assert.deepEqual(previa.value.mudancas, [{ campo: 'status', antes: 'pausada', depois: 'ativa' }]);
    assert.deepEqual(previa.value.impactoFinanceiro, { moeda: 'BRL', antesPorDia: 0, depoisPorDia: 100 });
    assert.equal(previa.value.validadaNaPlataforma, true);
    assert.equal(previa.value.clienteId, CLIENTE_A);
    const escrita = chamadas.find((chamada) => chamada.metodo === 'mudarStatus');
    assert.deepEqual(escrita?.args[3], { validarSomente: true });
    assert.equal(avaliacoes.length, 1);
    assert.deepEqual(avaliacoes[0], { organizationId: ORG, clienteId: CLIENTE_A, plataforma: 'meta', moeda: 'BRL', orcamentoDiarioAntes: null, orcamentoDiarioDepois: 100 });
  });

  it('pausar não avalia gasto', async () => {
    const { servico, avaliacoes } = montar({ campanhas: [campanha({ status: 'ativa' })] });
    const previa = await servico.preverMudarStatus(escopo(), { contaId: 'conta-a', nivel: 'campanha', id: '10', status: 'pausada' });
    assert.ok(previa.ok);
    assert.deepEqual(previa.value.impactoFinanceiro, { moeda: 'BRL', antesPorDia: 100, depoisPorDia: 0 });
    assert.equal(avaliacoes.length, 0);
  });

  it('alvo que não é da conta dá not_found e nada é escrito', async () => {
    const { servico, chamadas } = montar();
    const resposta = await servico.aplicarMudarStatus(escopo(), { contaId: 'conta-a', nivel: 'campanha', id: '77', status: 'ativa' });
    assert.ok(!resposta.ok && resposta.error.code === 'not_found');
    assert.ok(!chamadas.some((chamada) => chamada.metodo === 'mudarStatus'));
  });

  it('bloqueio do avaliador falha a prévia e o aplicar com forbidden e sem escrever', async () => {
    const { servico, chamadas } = montar({ avaliar: async () => ({ bloqueada: true, motivo: 'Passa do teto mensal.', avisos: [] }) });
    const entrada = { contaId: 'conta-a', nivel: 'campanha', id: '10', status: 'ativa' } as const;
    for (const resposta of [await servico.preverMudarStatus(escopo(), entrada), await servico.aplicarMudarStatus(escopo(), entrada)]) {
      assert.ok(!resposta.ok);
      assert.deepEqual(resposta.error, failure('forbidden', 'Passa do teto mensal.'));
    }
    assert.ok(!chamadas.some((chamada) => chamada.metodo === 'mudarStatus'));
  });

  it('aplicar escreve de verdade e audita só ids e valores, sem token', async () => {
    const { servico, chamadas, eventos } = montar();
    const resposta = await servico.aplicarMudarStatus(escopo(), { contaId: 'conta-a', nivel: 'campanha', id: '10', status: 'ativa' });
    assert.ok(resposta.ok && resposta.value.auditoriaRegistrada);
    const escrita = chamadas.filter((chamada) => chamada.metodo === 'mudarStatus').at(-1);
    assert.deepEqual(escrita?.args[3], { validarSomente: false });
    assert.equal(eventos.length, 1);
    const evento = eventos[0]!;
    assert.equal(evento.action, 'midia.campanha.status_alterado');
    assert.equal(evento.actorType, 'user');
    assert.equal(evento.actorId, 'user-1');
    assert.equal(evento.organizationId, ORG);
    assert.deepEqual(evento.metadata, {
      plataforma: 'meta',
      contaId: 'conta-a',
      conversaId: 'conv-1',
      nivel: 'campanha',
      alvoId: '10',
      statusAntes: 'pausada',
      statusDepois: 'ativa',
    });
    assert.ok(!JSON.stringify([evento, resposta]).includes(TOKEN));
  });

  it('aplicar recusa a mudança que não altera nada e a conta que mudou desde a prévia aprovada', async () => {
    const { servico, chamadas } = montar();
    const igual = await servico.aplicarMudarStatus(escopo(), { contaId: 'conta-a', nivel: 'campanha', id: '10', status: 'pausada' });
    assert.ok(!igual.ok && igual.error.code === 'validation', JSON.stringify(igual));
    const previa = await servico.preverMudarStatus(escopo(), { contaId: 'conta-a', nivel: 'campanha', id: '10', status: 'ativa' });
    assert.ok(previa.ok);
    const defasada = { ...previa.value, mudancas: [{ campo: 'status', antes: 'ativa', depois: 'pausada' }] };
    const mudou = await servico.aplicarMudarStatus(escopo(), { contaId: 'conta-a', nivel: 'campanha', id: '10', status: 'ativa' }, defasada);
    assert.ok(!mudou.ok && /mudou desde a prévia/.test(mudou.error.message));
    assert.ok(!chamadas.some((chamada) => chamada.metodo === 'mudarStatus' && (chamada.args[3] as { validarSomente: boolean }).validarSomente === false));
    const igualAPrevia = await servico.aplicarMudarStatus(escopo(), { contaId: 'conta-a', nivel: 'campanha', id: '10', status: 'ativa' }, previa.value);
    assert.ok(igualAPrevia.ok);
  });

  it('aplicar sem usuário identificado é recusado', async () => {
    const { servico } = montar();
    const resposta = await servico.aplicarMudarStatus(escopo({ ator: undefined }), { contaId: 'conta-a', nivel: 'campanha', id: '10', status: 'ativa' });
    assert.ok(!resposta.ok && resposta.error.code === 'forbidden');
  });

  it('falha da plataforma na prévia não vira prévia validada', async () => {
    const { servico } = montar({ falhaNoCliente: true });
    const resposta = await servico.preverMudarStatus(escopo(), { contaId: 'conta-a', nivel: 'campanha', id: '10', status: 'ativa' });
    assert.ok(!resposta.ok && resposta.error.code === 'validation');
  });
});

describe('mudar orçamento diário', () => {
  it('prévia por valor e por variação mostra antes, depois e impacto por dia', async () => {
    const { servico, avaliacoes } = montar();
    const porValor = await servico.preverMudarOrcamentoDiario(escopo(), { contaId: 'conta-a', campanhaId: '10', valor: 150 });
    assert.ok(porValor.ok);
    assert.deepEqual(porValor.value.mudancas, [{ campo: 'orçamento diário', antes: 'BRL 100.00', depois: 'BRL 150.00' }]);
    assert.deepEqual(porValor.value.impactoFinanceiro, { moeda: 'BRL', antesPorDia: 100, depoisPorDia: 150 });
    const porVariacao = await servico.preverMudarOrcamentoDiario(escopo(), { contaId: 'conta-a', campanhaId: '10', variacaoPercentual: 20 });
    assert.ok(porVariacao.ok);
    assert.equal(porVariacao.value.impactoFinanceiro?.depoisPorDia, 120);
    assert.equal(avaliacoes.length, 2);
  });

  it('redução não aciona o avaliador', async () => {
    const { servico, avaliacoes } = montar();
    const resposta = await servico.preverMudarOrcamentoDiario(escopo(), { contaId: 'conta-a', campanhaId: '10', valor: 50 });
    assert.ok(resposta.ok);
    assert.equal(avaliacoes.length, 0);
  });

  it('recusa orçamento compartilhado e campanha sem orçamento próprio', async () => {
    const compartilhado = montar({ campanhas: [campanha({ orcamentoCompartilhado: true })] });
    const um = await compartilhado.servico.aplicarMudarOrcamentoDiario(escopo(), { contaId: 'conta-a', campanhaId: '10', valor: 10 });
    assert.ok(!um.ok && /compartilhado/.test(um.error.message));
    assert.ok(!compartilhado.chamadas.some((chamada) => chamada.metodo === 'mudarOrcamentoDiario'));
    const semOrcamento = montar({ campanhas: [campanha({ orcamentoDiario: null })] });
    const dois = await semOrcamento.servico.preverMudarOrcamentoDiario(escopo(), { contaId: 'conta-a', campanhaId: '10', valor: 10 });
    assert.ok(!dois.ok && dois.error.code === 'validation');
  });

  it('exige exatamente um entre valor e variação, e valida o valor', async () => {
    const { servico } = montar();
    const ambos = await servico.preverMudarOrcamentoDiario(escopo(), { contaId: 'conta-a', campanhaId: '10', valor: 10, variacaoPercentual: 10 });
    const nenhum = await servico.preverMudarOrcamentoDiario(escopo(), { contaId: 'conta-a', campanhaId: '10' });
    const invalido = await servico.preverMudarOrcamentoDiario(escopo(), { contaId: 'conta-a', campanhaId: '10', valor: 10.123 });
    for (const resposta of [ambos, nenhum, invalido]) assert.ok(!resposta.ok && resposta.error.code === 'validation');
  });

  it('aplicar audita antes e depois', async () => {
    const { servico, eventos } = montar();
    const resposta = await servico.aplicarMudarOrcamentoDiario(escopo(), { contaId: 'conta-a', campanhaId: '10', valor: 130 });
    assert.ok(resposta.ok);
    assert.equal(eventos[0]?.action, 'midia.campanha.orcamento_alterado');
    assert.deepEqual(eventos[0]?.metadata, { plataforma: 'meta', contaId: 'conta-a', conversaId: 'conv-1', campanhaId: '10', orcamentoAntes: 100, orcamentoDepois: 130, moeda: 'BRL' });
  });
});

describe('criar campanha', () => {
  it('prévia nasce pausada, valida na plataforma e avalia como gasto novo', async () => {
    const { servico, chamadas, avaliacoes } = montar();
    const previa = await servico.preverCriarCampanha(escopo(), { contaId: 'conta-a', nome: '  Black Friday ', objetivo: 'vendas', orcamentoDiario: 80 });
    assert.ok(previa.ok);
    assert.ok(previa.value.mudancas.some((mudanca) => mudanca.campo === 'status' && mudanca.depois === 'pausada'));
    assert.equal(previa.value.mudancas[0]?.depois, 'Black Friday');
    assert.equal(previa.value.validadaNaPlataforma, true);
    assert.equal((avaliacoes[0] as { orcamentoDiarioAntes: number | null }).orcamentoDiarioAntes, null);
    assert.deepEqual(chamadas.find((chamada) => chamada.metodo === 'criarCampanha')?.args[3], { validarSomente: true });
  });

  it('aplicar cria e audita o id externo, sem nome', async () => {
    const { servico, eventos } = montar();
    const resposta = await servico.aplicarCriarCampanha(escopo(), { contaId: 'conta-a', nome: 'Segredo do cliente', objetivo: 'leads', orcamentoDiario: 40 });
    assert.ok(resposta.ok && resposta.value.campanhaId === '999');
    assert.equal(eventos[0]?.action, 'midia.campanha.criada');
    assert.ok(!JSON.stringify(eventos).includes('Segredo do cliente'));
    assert.equal((eventos[0]?.metadata as { campanhaId: string }).campanhaId, '999');
  });

  it('recusa nome vazio, orçamento inválido e objetivo fora da lista', async () => {
    const { servico } = montar();
    const nome = await servico.preverCriarCampanha(escopo(), { contaId: 'conta-a', nome: '   ', objetivo: 'leads', orcamentoDiario: 10 });
    const orcamento = await servico.preverCriarCampanha(escopo(), { contaId: 'conta-a', nome: 'x', objetivo: 'leads', orcamentoDiario: -1 });
    const objetivo = await servico.preverCriarCampanha(escopo(), { contaId: 'conta-a', nome: 'x', objetivo: 'outro' as never, orcamentoDiario: 10 });
    for (const resposta of [nome, orcamento, objetivo]) assert.ok(!resposta.ok && resposta.error.code === 'validation');
  });
});

describe('desempenho', () => {
  it('recusa período inválido ou longo demais', async () => {
    const { servico } = montar();
    const invertido = await servico.desempenho(escopo(), { contaId: 'conta-a', inicio: '2026-02-01', fim: '2026-01-01' });
    const longo = await servico.desempenho(escopo(), { contaId: 'conta-a', inicio: '2020-01-01', fim: '2026-01-01' });
    for (const resposta of [invertido, longo]) assert.ok(!resposta.ok && resposta.error.code === 'validation');
  });
});
