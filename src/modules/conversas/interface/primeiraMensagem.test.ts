import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { empacotarPrimeiraMensagem, primeiraMensagemDaConversa } from './primeiraMensagem.ts';

describe('primeira mensagem da conversa', () => {
  it('só vale para a conversa para a qual foi criada', () => {
    const pacote = empacotarPrimeiraMensagem('c1', '  Resuma meus clientes  ') ?? '';
    assert.equal(primeiraMensagemDaConversa(pacote, 'c1'), 'Resuma meus clientes');
    assert.equal(primeiraMensagemDaConversa(pacote, 'c2'), null);
  });

  it('ignora vazio, ausente e lixo', () => {
    assert.equal(empacotarPrimeiraMensagem('c1', '   '), null);
    assert.equal(primeiraMensagemDaConversa(undefined, 'c1'), null);
    assert.equal(primeiraMensagemDaConversa('%7Bruim', 'c1'), null);
  });
});
