import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CONTRATOS_DO_MOTOR, detalheSeguroDaMesa, diagnosticoDaFalha, motivoDaExcecaoDoExecutor } from './contratoDoMotor.ts';

describe('contrato do motor', () => {
  it('encadeia as etapas: cada passaPara é a etapa seguinte do contrato', () => {
    const etapas = CONTRATOS_DO_MOTOR.map((c) => c.etapa);
    CONTRATOS_DO_MOTOR.forEach((contrato, indice) => {
      assert.equal(contrato.passaPara, etapas[indice + 1] ?? null);
      assert.ok(contrato.entrega.length > 0 && contrato.recebe.length > 0);
    });
  });

  it('diagnostica a mesa inválida do redator com onde, porquê e como corrigir', () => {
    const d = diagnosticoDaFalha({ etapa: 'comite', codigo: 'ia_saida_invalida', motivo: 'comite:redator:mesa_invalida:ponto_desconhecido', tarefa: 'comite_redator' });
    assert.equal(d.classe, 'mesa_do_comite_invalida');
    assert.match(d.onde, /etapa comite .*tarefa comite_redator/);
    assert.match(d.comoCorrigir, /ponto_desconhecido/);
  });

  it('diagnostica erro de esquema e truncamento', () => {
    assert.equal(diagnosticoDaFalha({ etapa: 'redigir', codigo: 'ia_saida_invalida', motivo: 'esquema:estrategia.nao_faremos.1.teste.valor' }).classe, 'saida_fora_do_esquema');
    assert.equal(diagnosticoDaFalha({ etapa: 'ajustar', codigo: 'ia_saida_invalida', motivo: 'ia:saida_invalida:saida:truncada' }).classe, 'saida_truncada');
  });

  it('o detalhe da mesa guarda a posição e nunca o valor escolhido pelo modelo', () => {
    assert.equal(detalheSeguroDaMesa('rodada1:membro:maria_souza_11987654321'), 'rodada1:membro');
    assert.equal(detalheSeguroDaMesa('rodada2:divergencia:p_inventado'), 'rodada2:divergencia');
    assert.equal(detalheSeguroDaMesa('rodada1:comite_do_modelo'), 'rodada1');
    assert.equal(detalheSeguroDaMesa('rodada2:esperada2'), 'rodada2:esperada2');
    assert.equal(detalheSeguroDaMesa('parecer:redator'), 'parecer:redator');
  });

  it('exceção do executor só carrega nome de lista fechada e separa bug interno', () => {
    assert.equal(motivoDaExcecaoDoExecutor('AbortError'), 'ia_excecao:AbortError');
    assert.equal(motivoDaExcecaoDoExecutor('TypeError'), 'ia_excecao_interna:TypeError');
    assert.equal(motivoDaExcecaoDoExecutor('MariaSouza11987654321'), 'ia_excecao:outra');
    assert.equal(motivoDaExcecaoDoExecutor(null), 'ia_excecao:outra');
    assert.equal(diagnosticoDaFalha({ etapa: 'comite', codigo: 'ia_falha', motivo: 'ia_excecao_interna:TypeError' }).classe, 'bug_interno_no_executor');
  });

  it('falha sem regra vira nao_classificada e diz onde acrescentar a regra', () => {
    const d = diagnosticoDaFalha({ etapa: 'gates', codigo: 'interno', motivo: null });
    assert.equal(d.classe, 'nao_classificada');
    assert.match(d.comoCorrigir, /contratoDoMotor/);
  });
});
