import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { consumirRascunho, guardarRascunho } from './rascunhoDaPrimeiraMensagem.ts';

function guardaFalsa() {
  const dados = new Map<string, string>();
  return {
    dados,
    getItem: (chave: string) => dados.get(chave) ?? null,
    setItem: (chave: string, valor: string) => void dados.set(chave, valor),
    removeItem: (chave: string) => void dados.delete(chave),
  };
}

describe('rascunho da primeira mensagem', () => {
  it('é consumido uma vez só, dentro da validade', () => {
    const guarda = guardaFalsa();
    guardarRascunho(guarda, '  Resuma meus clientes  ', 1_000);
    assert.equal(consumirRascunho(guarda, 2_000), 'Resuma meus clientes');
    assert.equal(consumirRascunho(guarda, 2_000), null);
  });

  it('rascunho velho, vazio ou corrompido não é enviado e é apagado', () => {
    const guarda = guardaFalsa();
    guardarRascunho(guarda, 'Antigo', 1_000);
    assert.equal(consumirRascunho(guarda, 1_000 + 120_001), null);
    assert.equal(guarda.dados.size, 0);
    guardarRascunho(guarda, '   ', 1_000);
    assert.equal(guarda.dados.size, 0);
    guarda.setItem('orla.chat.primeira-mensagem', '{quebrado');
    assert.equal(consumirRascunho(guarda, 1_000), null);
    assert.equal(guarda.dados.size, 0);
  });
});
