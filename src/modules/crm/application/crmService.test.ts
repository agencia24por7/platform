import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';
import { err, ok } from '../../../shared/result/result.ts';
import { failure } from '../../../shared/result/failure.ts';

const { createCrmService, DesfechoDesconhecidoNoCrm } = await import('./crmService.ts');
const { criarRdCliente } = await import('../infrastructure/rdCliente.ts');

const ID = 'a'.repeat(24);
const ETAPA_A = 'b'.repeat(24);
const ETAPA_B = 'c'.repeat(24);
const OUTRO_FUNIL_ETAPA = 'd'.repeat(24);
const CLIENTE = '00000000-0000-4000-8000-000000000001';
const OUTRO_CLIENTE = '00000000-0000-4000-8000-000000000002';
const escopo = (clienteIds: string[] | null = [CLIENTE]) => ({ credencialId: 'c', organizationId: 'o1', clienteIds, ferramentas: [], requestId: 'r', sourceIp: null, ator: { userId: 'u1', conversaId: 'v1' } }) as never;

function montar(opcoes: { contas?: number; negociacao?: Record<string, unknown>; depois?: Record<string, unknown> } = {}) {
  const chamadas: string[] = [];
  const auditoria: string[] = [];
  let escrito = false;
  const base = { id: ID, situacao: 'aberta', pausada: false, etapaId: ETAPA_A, etapa: 'Novo', funilId: 'f1', valor: 100, origem: null, campanha: null, motivoDaPerda: null, criadaEm: null };
  const quantidade = opcoes.contas ?? 1;
  const servico = createCrmService({
    audit: { record: async (e: { action: string }) => void auditoria.push(e.action) } as never,
    contas: { doCliente: async (_o: string, clienteId: string) => (clienteId === CLIENTE ? Array.from({ length: quantidade }, () => ({ organizationId: 'o1', clienteId, connectionId: 'n1', externalId: 'x' })) : []) },
    abrirCredencial: async () => ok({ token: 'SEGREDO-DO-RD' }),
    cliente: {
      funis: async () => ok([{ id: ETAPA_A, nome: 'Novo', funilId: 'f1', funil: 'F' }, { id: ETAPA_B, nome: 'Proposta', funilId: 'f1', funil: 'F' }, { id: OUTRO_FUNIL_ETAPA, nome: 'Outra', funilId: 'f2', funil: 'G' }]),
      negociacoes: async () => ok([]),
      negociacao: async () => {
        return ok({ ...base, ...(opcoes.negociacao ?? {}), ...(escrito ? (opcoes.depois ?? {}) : {}) } as never);
      },
      usuarioDoToken: async () => ok('u-rd'),
      criarTarefa: async () => (chamadas.push('tarefa'), ok(true as const)),
      criarAnotacao: async () => (chamadas.push('anotacao'), ok(true as const)),
      mudarEtapa: async () => (escrito = true, chamadas.push('etapa'), ok(true as const)),
      marcarResultado: async () => (escrito = true, chamadas.push('resultado'), ok(true as const)),
    },
  });
  return { servico, chamadas, auditoria };
}

describe('crm: escopo', () => {
  it('cliente fora do recorte da pessoa é recusado e nada é chamado', async () => {
    const { servico, chamadas } = montar();
    const r = await servico.preverAnotacao(escopo([OUTRO_CLIENTE]), { clienteId: CLIENTE, negociacaoId: ID, texto: 'oi' });
    assert.equal(r.ok, false);
    assert.deepEqual(chamadas, []);
  });

  it('cliente sem conta do RD, ou com duas contas, não escreve', async () => {
    assert.equal((await montar().servico.listarEtapas(escopo(null), { clienteId: OUTRO_CLIENTE })).ok, false);
    assert.equal((await montar({ contas: 2 }).servico.preverAnotacao(escopo(), { clienteId: CLIENTE, negociacaoId: ID, texto: 'oi' })).ok, false);
  });

  it('id de negociação fora do formato é recusado antes de chamar o RD', async () => {
    const r = await montar().servico.preverAnotacao(escopo(), { clienteId: CLIENTE, negociacaoId: '../x', texto: 'oi' });
    assert.equal(r.ok, false);
  });
});

describe('crm: escrita', () => {
  it('tarefa: valida data e hora e só cria com usuário identificado', async () => {
    const { servico, chamadas, auditoria } = montar();
    const entrada = { clienteId: CLIENTE, negociacaoId: ID, assunto: 'Ligar', tipo: 'call' as const, data: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), hora: '09:30' };
    assert.equal((await servico.preverTarefa(escopo(), { ...entrada, hora: '25:00' })).ok, false);
    assert.equal((await servico.aplicarTarefa({ ...(escopo() as object), ator: undefined } as never, entrada)).ok, false);
    assert.equal((await servico.aplicarTarefa(escopo(), entrada)).ok, true);
    assert.deepEqual(chamadas, ['tarefa']);
    assert.deepEqual(auditoria, ['crm.tarefa.criada']);
  });

  it('etapa: recusa etapa de outro funil e negociação já ganha', async () => {
    const { servico } = montar();
    assert.equal((await servico.preverMudarEtapa(escopo(), { clienteId: CLIENTE, negociacaoId: ID, etapaId: OUTRO_FUNIL_ETAPA })).ok, false);
    const ganha = montar({ negociacao: { situacao: 'ganha' } });
    assert.equal((await ganha.servico.preverMudarEtapa(escopo(), { clienteId: CLIENTE, negociacaoId: ID, etapaId: ETAPA_B })).ok, false);
  });

  it('etapa: prévia mostra antes e depois; aplicar confirma lendo de volta', async () => {
    const ok1 = montar({ depois: { etapaId: ETAPA_B, etapa: 'Proposta' } });
    const previa = await ok1.servico.preverMudarEtapa(escopo(), { clienteId: CLIENTE, negociacaoId: ID, etapaId: ETAPA_B });
    assert.ok(previa.ok);
    assert.deepEqual(previa.value.mudancas[0], { campo: 'etapa', antes: 'Novo', depois: 'Proposta' });
    const aplicada = await ok1.servico.aplicarMudarEtapa(escopo(), { clienteId: CLIENTE, negociacaoId: ID, etapaId: ETAPA_B }, previa.value);
    assert.ok(aplicada.ok);
    const naoMudou = montar();
    await assert.rejects(naoMudou.servico.aplicarMudarEtapa(escopo(), { clienteId: CLIENTE, negociacaoId: ID, etapaId: ETAPA_B }), DesfechoDesconhecidoNoCrm);
    assert.deepEqual(naoMudou.auditoria, ['crm.negociacao.etapa_nao_confirmada']);
  });

  it('etapa: estado diferente do da prévia aprovada não aplica', async () => {
    const { servico, chamadas } = montar();
    const previa = { mudancas: [{ campo: 'etapa', antes: 'Outra etapa', depois: 'Proposta' }] } as never;
    const r = await servico.aplicarMudarEtapa(escopo(), { clienteId: CLIENTE, negociacaoId: ID, etapaId: ETAPA_B }, previa);
    assert.equal(r.ok, false);
    assert.deepEqual(chamadas, []);
  });

  it('resultado: só confirma se a leitura seguinte mostra a nova situação', async () => {
    const certo = montar({ depois: { situacao: 'ganha' } });
    assert.ok((await certo.servico.aplicarResultado(escopo(), { clienteId: CLIENTE, negociacaoId: ID, resultado: 'ganha' })).ok);
    const errado = montar();
    await assert.rejects(errado.servico.aplicarResultado(escopo(), { clienteId: CLIENTE, negociacaoId: ID, resultado: 'ganha' }), DesfechoDesconhecidoNoCrm);
    assert.deepEqual(errado.auditoria, ['crm.negociacao.resultado_nao_confirmado']);
    assert.equal((await montar().servico.preverResultado(escopo(), { clienteId: CLIENTE, negociacaoId: ID, resultado: 'ganha', motivoDaPerdaId: ETAPA_A })).ok, false);
  });

  it('etapa em negociação sem funil conhecido é recusada, e a prévia da tarefa mostra as notas', async () => {
    const semFunil = montar({ negociacao: { funilId: null } });
    assert.equal((await semFunil.servico.preverMudarEtapa(escopo(), { clienteId: CLIENTE, negociacaoId: ID, etapaId: ETAPA_B })).ok, false);
    const t = await montar().servico.preverTarefa(escopo(), { clienteId: CLIENTE, negociacaoId: ID, assunto: 'Ligar', tipo: 'call', data: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), hora: '09:30', notas: 'texto das notas' });
    assert.ok(t.ok);
    assert.ok(t.value.mudancas.some((m) => m.campo === 'notas' && m.depois === 'texto das notas'));
  });
});

describe('cliente do RD', () => {
  it('manda o token só na query, corpos nos formatos da documentação e não vaza o token em erro', async () => {
    const pedidos: { url: string; metodo: string; corpo: string }[] = [];
    const buscar = (async (url: string, init?: RequestInit) => {
      pedidos.push({ url: String(url), metodo: String(init?.method), corpo: String(init?.body ?? '') });
      return new Response('{}', { status: pedidos.length === 4 ? 403 : 200 });
    }) as unknown as typeof fetch;
    const cliente = criarRdCliente(buscar);
    const cred = { token: 'SEGREDO-DO-RD' };
    await cliente.criarTarefa(cred, 'u1', { negociacaoId: ID, assunto: 'A', tipo: 'call', data: '2026-12-10', hora: '09:00' });
    await cliente.mudarEtapa(cred, ID, ETAPA_B);
    await cliente.marcarResultado(cred, ID, { ganha: false, motivoDaPerdaId: ETAPA_A });
    const recusado = await cliente.criarAnotacao(cred, 'u1', ID, 'texto');
    assert.deepEqual(JSON.parse(pedidos[0]!.corpo), { task: { deal_id: ID, user_ids: ['u1'], subject: 'A', type: 'call', date: '2026-12-10', hour: '09:00' } });
    assert.deepEqual(JSON.parse(pedidos[1]!.corpo), { deal_stage_id: ETAPA_B });
    assert.deepEqual(JSON.parse(pedidos[2]!.corpo), { deal: { win: false, deal_lost_reason_id: ETAPA_A } });
    assert.equal(pedidos[1]!.metodo, 'PUT');
    assert.ok(pedidos.every((p) => p.url.includes('token=SEGREDO-DO-RD') && !p.corpo.includes('SEGREDO')));
    assert.equal(recusado.ok, false);
    assert.ok(!JSON.stringify(recusado).includes('SEGREDO'));
  });
});
