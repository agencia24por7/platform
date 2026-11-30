import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';
import type { AuditEvent } from '@/modules/audit/domain/auditEvent';
import type { Execucao, LeitorDoBrain, PedidoDeIA } from '@/modules/strategy/application/portas';
import { comiteDoPedido, ehPedidoDeComite, mesaQueConcorda, respostaDoComite, rodadaDoPedido } from '../domain/comite/fixturesDoComite.ts';
import { COMITES } from '../domain/comite/comites.ts';
import { CLIENTE_ID, ORGANIZACAO_ID, CATALOGOS_DE_TESTE, pacoteDeTeste, planoCompleto, secoesDoGrupoDaChave } from '../domain/fixturesDeTeste.ts';

Object.assign(process.env, {
  DATABASE_URL: 'postgres://teste:teste@localhost:5432/teste',
  TRIA_WORKER_TOKEN: 'w'.repeat(40),
  TRIA_SESSION_SECRET: 's'.repeat(40),
  TRIA_APP_BASE_URL: 'http://localhost:3000',
  LOG_LEVEL: 'error',
});

const { createMotorDoPlano } = await import('./motorDoPlano.ts');
const { criarRepositorioEmMemoria } = await import('../infrastructure/repositorioEmMemoria.ts');
const { criarIaFalsa, aceitaTodos } = await import('../infrastructure/ia/iaFalsa.ts');
const { ok } = await import('../../../shared/result/result.ts');

const ALVO = COMITES.find((comite) => comite.membros.length >= 2)!;
const brainOk: LeitorDoBrain = { async lerPacote() { return ok(pacoteDeTeste()); } };
type Divergencia = { pontoId?: string; membros: string[]; resumo: string };

function roteiroComDivergencia(divergencias: Divergencia[]) {
  return (pedido: PedidoDeIA<unknown>): unknown => {
    if (pedido.tarefa === 'strategy_plan') {
      const secoes = secoesDoGrupoDaChave(pedido.chaveDeIdempotencia);
      return pedido.chaveDeIdempotencia.includes(':ajustar:') ? { secoes, respostas: [] } : secoes;
    }
    if (ehPedidoDeComite(pedido)) {
      const comite = comiteDoPedido(pedido);
      if (comite.chave === ALVO.chave && rodadaDoPedido(pedido) === 2) return { ...mesaQueConcorda(comite, 2), divergencias };
      return respostaDoComite(pedido);
    }
    if (pedido.tarefa === 'juiz') return aceitaTodos(pedido.dados);
    return { resultado: 'aprovado', problemas: [] };
  };
}

async function executar(divergencias: Divergencia[]) {
  const repositorio = criarRepositorioEmMemoria();
  const auditorias: AuditEvent[] = [];
  const motor = createMotorDoPlano({
    catalogos: CATALOGOS_DE_TESTE,
    repositorio,
    executorDeIA: criarIaFalsa(roteiroComDivergencia(divergencias)),
    leitorDoBrain: brainOk,
    avaliadorDeLimites: { async avaliador() { return ok(Object.assign(() => 'ok' as const, { medidasComLimite: [] as const })); } },
    audit: { async record(e) { auditorias.push(e); }, async list() { return []; }, async search(_org, filtro) { return auditorias.filter((a) => a.action === filtro.action && a.targetId === filtro.targetId) as never; } },
  });
  const plano = await repositorio.criarPlano({ organizationId: ORGANIZACAO_ID, clientId: CLIENTE_ID }, 'aquisicao');
  assert.ok(plano.ok);
  const criada = await repositorio.criarExecucao(ORGANIZACAO_ID, CLIENTE_ID, {
    planoId: plano.value.id,
    pedido: { tipo: 'criar', intencao: planoCompleto().intencao },
    versaoBaseId: null,
    agentRunId: 'run-mesa-1',
    solicitadoPor: 'pessoa-1',
    requestId: 'r',
  });
  assert.ok(criada.ok);
  let final: Execucao | null = null;
  for (let i = 0; i < 40 && final === null; i += 1) {
    const reservada = await repositorio.reservarExecucao(ORGANIZACAO_ID, criada.value.id, { leaseMs: 60_000, agora: new Date('2026-11-25T12:00:00Z') });
    const resumo = await motor.avancarExecucao(ORGANIZACAO_ID, criada.value.id, { orcamentoMs: 10_000_000, ficha: reservada?.tentativas ?? 0 });
    if (resumo.execucao && ['concluida', 'falhou', 'cancelada'].includes(resumo.execucao.status)) final = resumo.execucao;
  }
  assert.ok(final, 'a execução não terminou');
  return { final, repositorio, auditorias };
}

describe('motor do plano: mesa do comitê com divergência inconsistente', () => {
  it('descarta o pontoId desconhecido, conclui a execução e registra quantos foram descartados', async () => {
    const [primeiro, segundo] = ALVO.membros;
    const { final, repositorio, auditorias } = await executar([{ pontoId: 'ponto_inventado', membros: [primeiro!.chave, segundo!.chave], resumo: 'Divergência sem ponto real.' }]);
    assert.equal(final.status, 'concluida', JSON.stringify(final));
    const mesa2 = repositorio.estado.deliberacoes.find((d) => d.comite === ALVO.chave && d.rodada === 2);
    assert.ok(mesa2);
    const divergencias = (mesa2.payload as { divergencias: { pontoId?: string }[] }).divergencias;
    assert.equal(divergencias.length, 1);
    assert.equal(divergencias[0]!.pontoId, undefined);
    const passoDoComite = auditorias.find((a) => a.metadata?.etapa === 'comite' && a.metadata?.status === 'rodando');
    assert.equal(passoDoComite?.metadata?.pontosDeDivergenciaDescartados, 1);
    assert.ok(!JSON.stringify(auditorias).includes('ponto_inventado'));
  });

  it('membro desconhecido continua derrubando a etapa e o log traz a posição, nunca o valor inventado', async () => {
    const { final, auditorias } = await executar([{ membros: ['fantasma_um', 'fantasma_dois'], resumo: 'Divergência com membros inexistentes.' }]);
    assert.equal(final.status, 'falhou');
    const falha = auditorias.find((a) => a.metadata?.status === 'falhou');
    assert.ok(falha);
    const problemas = falha.metadata?.problemas as string[];
    assert.ok(problemas.includes('mesa:membro_desconhecido:rodada2:divergencia'), JSON.stringify(problemas));
    assert.ok(!JSON.stringify(auditorias).includes('fantasma'));
    assert.equal((falha.metadata?.diagnostico as { classe: string }).classe, 'mesa_do_comite_invalida');
  });
});
