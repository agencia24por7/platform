import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CONFIGURACAO_PADRAO_DA_RETOMADA,
  MAXIMO_DE_RESERVAS_PARA_RETOMAR,
  execucaoRetomavel,
  type ExecucaoParaRetomar,
} from './repeticaoDaExecucao.ts';

const DIA = 24 * 60 * 60 * 1000;
const AGORA = new Date('2026-11-30T12:00:00Z');
const execucao = (mudanca: Partial<ExecucaoParaRetomar> = {}): ExecucaoParaRetomar => ({
  tipo: 'criar',
  status: 'falhou',
  erroCodigo: 'ia_saida_invalida',
  etapa: 'ajustar',
  tentativas: 5,
  criadaEm: new Date(AGORA.getTime() - 2 * DIA),
  ...mudanca,
});

describe('retomada da execução', () => {
  it('a execução que falhou por erro repetível dentro de 10 dias se retoma', () => {
    assert.equal(execucaoRetomavel(execucao(), CONFIGURACAO_PADRAO_DA_RETOMADA, AGORA), true);
    assert.equal(execucaoRetomavel(execucao({ criadaEm: new Date(AGORA.getTime() - 10 * DIA) }), CONFIGURACAO_PADRAO_DA_RETOMADA, AGORA), true);
  });

  it('passados 10 dias, desligada, sem erro repetível ou perto do teto de reservas, recomeça do zero', () => {
    assert.equal(execucaoRetomavel(execucao({ criadaEm: new Date(AGORA.getTime() - 10 * DIA - 1) }), CONFIGURACAO_PADRAO_DA_RETOMADA, AGORA), false);
    assert.equal(execucaoRetomavel(execucao(), { ligada: false, validadeEmDias: 10 }, AGORA), false);
    assert.equal(execucaoRetomavel(execucao({ erroCodigo: 'gate_reprovado' }), CONFIGURACAO_PADRAO_DA_RETOMADA, AGORA), false);
    assert.equal(execucaoRetomavel(execucao({ tipo: 'corrigir_gate' }), CONFIGURACAO_PADRAO_DA_RETOMADA, AGORA), false);
    assert.equal(execucaoRetomavel(execucao({ tentativas: MAXIMO_DE_RESERVAS_PARA_RETOMAR + 1 }), CONFIGURACAO_PADRAO_DA_RETOMADA, AGORA), false);
    assert.equal(execucaoRetomavel(execucao({ status: 'concluida', erroCodigo: null, etapa: 'fim' }), CONFIGURACAO_PADRAO_DA_RETOMADA, AGORA), false);
  });

  it('a validade configurada manda: 3 dias recusam uma execução de 5', () => {
    const antiga = execucao({ criadaEm: new Date(AGORA.getTime() - 5 * DIA) });
    assert.equal(execucaoRetomavel(antiga, { ligada: true, validadeEmDias: 3 }, AGORA), false);
    assert.equal(execucaoRetomavel(antiga, { ligada: true, validadeEmDias: 7 }, AGORA), true);
  });

  it('a execução cancelada de criar se retoma; a de ajustar cancelada não (regra de repetição existente)', () => {
    assert.equal(execucaoRetomavel(execucao({ status: 'cancelada', erroCodigo: null }), CONFIGURACAO_PADRAO_DA_RETOMADA, AGORA), true);
    assert.equal(execucaoRetomavel(execucao({ status: 'cancelada', erroCodigo: null, tipo: 'ajustar' }), CONFIGURACAO_PADRAO_DA_RETOMADA, AGORA), false);
  });
});
