import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PONTOS_DO_AVISO_DE_ESCRITA, VERSAO_DO_AVISO_DE_ESCRITA } from '../domain/avisoDeEscrita.ts';
import { avisoDeEscritaNaTela } from './avisoDeEscritaNaTela.ts';

describe('aviso de escrita na tela', () => {
  it('aparece para quem opera contas e ainda não aceitou', () => {
    const aviso = avisoDeEscritaNaTela({ podeOperarContas: true, aceito: false });
    assert.ok(aviso);
    assert.equal(aviso.versao, VERSAO_DO_AVISO_DE_ESCRITA);
    assert.equal(aviso.pontos, PONTOS_DO_AVISO_DE_ESCRITA);
    assert.ok(aviso.pontos.length >= 3);
    assert.match(aviso.pontos.join(' '), /confirma/);
    assert.match(aviso.pontos.join(' '), /auditoria/);
  });

  it('some depois do aceite e nunca aparece para quem não opera contas', () => {
    assert.equal(avisoDeEscritaNaTela({ podeOperarContas: true, aceito: true }), null);
    assert.equal(avisoDeEscritaNaTela({ podeOperarContas: false, aceito: false }), null);
    assert.equal(avisoDeEscritaNaTela({ podeOperarContas: false, aceito: true }), null);
  });
});
