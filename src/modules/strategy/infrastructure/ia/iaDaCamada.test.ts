import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { z } from 'zod';
import '../../../../shared/testing/registrarAlias.mjs';
import type { Executor, PedidoDeExecucao } from '@/modules/ia/application/execucao';
import type { PedidoDeIA } from '@/modules/strategy/application/portas';

Object.assign(process.env, {
  DATABASE_URL: 'postgres://teste:teste@localhost:5432/teste',
  TRIA_WORKER_TOKEN: 'w'.repeat(40),
  TRIA_SESSION_SECRET: 's'.repeat(40),
  TRIA_APP_BASE_URL: 'http://localhost:3000',
  LOG_LEVEL: 'error',
});

const { criarIaDaCamada, orcamentoDaCamada, codigoDeIaDaFalha, MARGEM_DA_CAMADA_MS } = await import('./iaDaCamada.ts');
const { ORCAMENTO_DA_IA } = await import('../../application/motorDoPlano.ts');
const { MENSAGEM_DO_BLOQUEIO } = await import('../../../ia/domain/modelos.ts');
const { COMITE_DA_ESTRATEGIA, GATE_DA_ESTRATEGIA, JUIZ_DA_ESTRATEGIA, PLANO_DE_ESTRATEGIA } = await import('../../../ia/domain/tarefasInternas.ts');
const { SEM_MODELO_CONFIGURADO } = await import('../../../ia/application/execucao.ts');
const { TETO_DO_ORCAMENTO, TETO_ELASTICO_DE_SAIDA } = await import('../../../ia/domain/tarefa.ts');
const { TAREFAS_INTERNAS } = await import('../../../ia/domain/tarefasInternas.ts');
const { failure } = await import('../../../../shared/result/failure.ts');
const { ok, err } = await import('../../../../shared/result/result.ts');

const esquema = z.strictObject({ a: z.string() });
const pedido = (extra: Partial<PedidoDeIA<{ a: string }>> = {}): PedidoDeIA<{ a: string }> => ({
  tarefa: 'comite',
  instrucoes: 'faça isto',
  dados: { x: 1 },
  esquema,
  orcamento: { tokensMaximos: 5000, tempoMaximoMs: 90_000 },
  organizacaoId: 'org-1',
  clienteId: 'cli-1',
  execucaoId: 'abcdef12-0000',
  chaveDeIdempotencia: 'k',
  ...extra,
});

function falso(resposta: unknown) {
  const vistos: PedidoDeExecucao<unknown>[] = [];
  const executor = {
    async executar(p: PedidoDeExecucao<unknown>) {
      vistos.push(p);
      return resposta;
    },
  } as unknown as Executor;
  return { executor, vistos };
}

describe('iaDaCamada', () => {
  it('manda a tarefa registrada com o esquema e a instrução do pedido, só os dados do pedido, sem clienteId', async () => {
    const { executor, vistos } = falso(ok({ saida: { a: 'x' }, uso: { tokensDeEntrada: 3, tokensDeEntradaEmCache: 2, tokensDeSaida: 4, passos: 1 } }));
    const r = await criarIaDaCamada(executor).executar(pedido());
    assert.ok(r.ok);
    if (r.ok) assert.deepEqual(r.value.uso, { tokensDeEntrada: 3, tokensDeEntradaEmCache: 2, tokensDeSaida: 4 });
    const enviado = vistos[0]!;
    assert.equal(enviado.organizationId, 'org-1');
    assert.equal(enviado.tarefa.chave, 'comite');
    assert.equal(enviado.tarefa.saida, esquema);
    assert.equal(enviado.tarefa.instrucao, 'faça isto');
    assert.deepEqual(enviado.dados, { x: 1 });
    assert.deepEqual(Object.keys(enviado).sort(), ['dados', 'organizationId', 'requestId', 'tarefa']);
    assert.ok(enviado.requestId.length <= 64);
    assert.ok(!JSON.stringify(enviado).includes('cli-1'));
  });

  it('só a redação do plano leva o escopo de agente: cliente do pedido, as duas ferramentas e a visão da equipe', async () => {
    const { executor, vistos } = falso(ok({ saida: { a: 'x' }, uso: { tokensDeEntrada: 1, tokensDeEntradaEmCache: 0, tokensDeSaida: 1, passos: 1 } }));
    await criarIaDaCamada(executor).executar(pedido({ tarefa: 'strategy_plan' }));
    await criarIaDaCamada(executor).executar(pedido({ tarefa: 'comite' }));
    await criarIaDaCamada(executor).executar(pedido({ tarefa: 'gate' }));
    assert.deepEqual(vistos[0]!.agente, {
      credencialId: 'estrategia:abcdef12-0000',
      organizationId: 'org-1',
      clienteIds: ['cli-1'],
      ferramentas: ['brain_consultar_catalogo', 'brain_consultar_item'],
      requestId: vistos[0]!.requestId,
      sourceIp: null,
      visao: 'equipe',
    });
    assert.equal(vistos[1]!.agente, undefined);
    assert.equal(vistos[2]!.agente, undefined);
  });

  it('o juiz vai pela tarefa própria, sem ferramenta nem escopo de agente, e a falta de modelo vira nao_configurada', async () => {
    const { executor, vistos } = falso(ok({ saida: { a: 'x' }, uso: { tokensDeEntrada: 1, tokensDeEntradaEmCache: 0, tokensDeSaida: 1, passos: 1 } }));
    await criarIaDaCamada(executor).executar(pedido({ tarefa: 'juiz', orcamento: { tokensMaximos: 6500, tempoMaximoMs: 60_000 } }));
    assert.equal(vistos[0]!.tarefa.chave, 'juiz');
    assert.equal(vistos[0]!.tarefa.raciocinio, 'minimal');
    assert.equal(vistos[0]!.agente, undefined);
    const semModelo = falso(err(SEM_MODELO_CONFIGURADO));
    const r = await criarIaDaCamada(semModelo.executor).executar(pedido({ tarefa: 'juiz' }));
    assert.ok(!r.ok);
    if (!r.ok) assert.equal(r.error.codigo, 'nao_configurada');
  });

  it('as quatro tarefas estão registradas para a tela /config/ia, o juiz com raciocínio mínimo e orçamento de uma chamada', () => {
    const chaves = TAREFAS_INTERNAS.map((t) => t.chave);
    for (const chave of ['strategy_plan', 'comite', 'juiz', 'gate']) assert.ok(chaves.includes(chave as never), chave);
    assert.equal(JUIZ_DA_ESTRATEGIA.raciocinio, 'minimal');
    assert.equal(JUIZ_DA_ESTRATEGIA.orcamento.passos, 1);
    assert.equal(JUIZ_DA_ESTRATEGIA.ferramentas.length, 0);
  });

  it('cada comitê tem a tarefa comite_<chave>, registrada na camada com a classe e o orçamento do comitê (24K-134)', async () => {
    const { COMITES } = await import('../../domain/comite/comites.ts');
    const { TAREFAS_DOS_COMITES, TAREFAS_CONFIGURAVEIS } = await import('../../../ia/domain/tarefasInternas.ts');
    const { TAREFAS_REGISTRADAS } = await import('./iaDaCamada.ts');
    assert.equal(TAREFAS_DOS_COMITES.length, COMITES.length);
    const fortes = ['risco_legal', 'marca', 'sparring_criativo', 'cultura', 'producao', 'memoria_e_decisoes'];
    for (const comite of COMITES) {
      const tarefa = TAREFAS_DOS_COMITES.find((t) => t.chave === `comite_${comite.chave}`)!;
      assert.ok(tarefa, comite.chave);
      assert.equal(tarefa.classe, fortes.includes(comite.chave) ? 'raciocinio_forte' : 'rapido_e_barato', comite.chave);
      assert.equal(tarefa.raciocinio, 'minimal');
      assert.deepEqual([tarefa.orcamento.tokensDeSaida, tarefa.orcamento.tempoMs], [8_000, 90_000]);
      assert.ok(tarefa.titulo.startsWith('Comitê'));
      assert.ok(TAREFAS_REGISTRADAS.has(tarefa.chave as never));
      assert.deepEqual(ORCAMENTO_DA_IA[tarefa.chave as never], { tokensMaximos: 8_000, tempoMaximoMs: 90_000 });
      assert.equal(TAREFAS_CONFIGURAVEIS.find((t) => t.chave === tarefa.chave)?.herdaDe, 'comite');
    }
    const naoRegistrada = await criarIaDaCamada(falso(ok({ saida: { a: 'x' }, uso: { tokensDeEntrada: 1, tokensDeEntradaEmCache: 0, tokensDeSaida: 1, passos: 1 } })).executor).executar(pedido({ tarefa: 'comite_inexistente' }));
    assert.ok(!naoRegistrada.ok && naoRegistrada.error.codigo === 'nao_configurada');
  });

  it('orçamento sempre dentro do teto da camada', () => {
    const o = orcamentoDaCamada({ tokensMaximos: 60_000, tempoMaximoMs: 900_000 });
    assert.deepEqual(o, { passos: TETO_DO_ORCAMENTO.passos, tokensDeSaida: TETO_DO_ORCAMENTO.tokensDeSaida, tempoMs: TETO_DO_ORCAMENTO.tempoMs });
    assert.equal(orcamentoDaCamada({ tokensMaximos: 60_000, tempoMaximoMs: 900_000 }, PLANO_DE_ESTRATEGIA.orcamento).passos, PLANO_DE_ESTRATEGIA.orcamento.passos);
    assert.equal(orcamentoDaCamada({ tokensMaximos: 60_000, tempoMaximoMs: 900_000 }, COMITE_DA_ESTRATEGIA.orcamento).passos, 1);
    const registrado = PLANO_DE_ESTRATEGIA.orcamento;
    assert.equal(orcamentoDaCamada({ tokensMaximos: 10_400, tempoMaximoMs: 115_000 }, registrado).tokensDeSaida, registrado.tokensDeSaida);
    assert.equal(orcamentoDaCamada({ tokensMaximos: 10_400, tempoMaximoMs: 115_000, elastico: true }, registrado).tokensDeSaida, 10_400);
    assert.equal(orcamentoDaCamada({ tokensMaximos: 90_000, tempoMaximoMs: 115_000, elastico: true }, registrado).tokensDeSaida, TETO_ELASTICO_DE_SAIDA);
    assert.equal(orcamentoDaCamada({ tokensMaximos: 0, tempoMaximoMs: -5 }).tokensDeSaida, 1);
  });

  for (const [falha, codigo] of [
    [SEM_MODELO_CONFIGURADO, 'nao_configurada'],
    [failure('not_found', 'sem chave'), 'nao_configurada'],
    [failure('unauthorized', 'chave recusada'), 'nao_configurada'],
    [failure('rate_limited', MENSAGEM_DO_BLOQUEIO.teto_de_chamadas), 'limite_atingido'],
    [failure('rate_limited', MENSAGEM_DO_BLOQUEIO.teto_de_tokens), 'limite_atingido'],
    [failure('rate_limited', 'O fornecedor limitou as chamadas desta chave.'), 'falha_do_fornecedor'],
    [failure('forbidden', MENSAGEM_DO_BLOQUEIO.desligada), 'limite_atingido'],
    [failure('forbidden', 'O fornecedor de modelo desta tarefa não está habilitado na plataforma.'), 'nao_configurada'],
    [failure('validation', 'fora do formato'), 'saida_invalida'],
    [failure('unavailable', 'fornecedor fora'), 'falha_do_fornecedor'],
    [failure('conflict', 'x'), 'falha_do_fornecedor'],
  ] as const) {
    it(`mapeia ${falha.code} (${falha.message.slice(0, 20)}) para ${codigo}`, async () => {
      assert.equal(codigoDeIaDaFalha(falha), codigo);
      const r = await criarIaDaCamada(falso(err(falha)).executor).executar(pedido());
      assert.equal(!r.ok && r.error.codigo, codigo);
    });
  }

  it('mensagem do fornecedor não vaza em falha_do_fornecedor', async () => {
    const r = await criarIaDaCamada(falso(err(failure('unavailable', 'segredo-xyz'))).executor).executar(pedido());
    assert.ok(!r.ok && !r.error.mensagem.includes('segredo-xyz'));
  });

  it('o tempo enviado à camada deixa margem para o timeout do SDK disparar antes do prazo do nosso comValidacao', () => {
    assert.equal(orcamentoDaCamada({ tokensMaximos: 5000, tempoMaximoMs: 90_000 }).tempoMs, 90_000 - MARGEM_DA_CAMADA_MS);
    assert.equal(orcamentoDaCamada({ tokensMaximos: 5000, tempoMaximoMs: 5_000 }).tempoMs, 1000);
  });

  it('o orçamento enviado é o menor entre o do pedido e o da tarefa registrada', () => {
    const registrado = { passos: 1, tokensDeSaida: 2000, tempoMs: 20_000 };
    assert.deepEqual(orcamentoDaCamada({ tokensMaximos: 5000, tempoMaximoMs: 90_000 }, registrado), { passos: 1, tokensDeSaida: 2000, tempoMs: 20_000 });
    assert.deepEqual(orcamentoDaCamada({ tokensMaximos: 1000, tempoMaximoMs: 15_000 }, registrado), { passos: 1, tokensDeSaida: 1000, tempoMs: 5_000 });
  });

  it('os orçamentos do motor e os das tarefas registradas na camada não divergem', () => {
    const registradas = { strategy_plan: PLANO_DE_ESTRATEGIA, comite: COMITE_DA_ESTRATEGIA, gate: GATE_DA_ESTRATEGIA } as const;
    for (const [chave, tarefa] of Object.entries(registradas)) {
      const doMotor = ORCAMENTO_DA_IA[chave as keyof typeof ORCAMENTO_DA_IA]!;
      assert.equal(tarefa.orcamento.tokensDeSaida, doMotor.tokensMaximos, chave);
      assert.equal(tarefa.orcamento.tempoMs, doMotor.tempoMaximoMs, chave);
      assert.equal(tarefa.orcamento.passos, chave === 'strategy_plan' ? 3 : 1, chave);
    }
  });
});
