import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { comPrazoTotal } from './prazoTotal.ts';

describe('prazo total da chamada', () => {
  it('devolve o resultado quando a chamada termina a tempo', async () => {
    assert.equal(await comPrazoTotal(1_000, async () => 'ok', 50), 'ok');
  });

  it('corta com TimeoutError a chamada que ignora o sinal e nunca termina', async () => {
    const inicio = Date.now();
    const travada = comPrazoTotal(20, () => new Promise<string>(() => undefined), 20);
    await assert.rejects(travada, (erro: Error) => erro.name === 'TimeoutError');
    assert.ok(Date.now() - inicio < 1_000);
  });

  it('propaga o erro da própria chamada sem esperar o prazo', async () => {
    await assert.rejects(
      comPrazoTotal(1_000, async () => {
        throw new Error('falhou');
      }, 1_000),
      /falhou/,
    );
  });

  it('entrega à chamada um sinal que dispara no prazo', async () => {
    let sinalDisparou = false;
    await assert.rejects(
      comPrazoTotal(10, (sinal) => new Promise<string>(() => sinal.addEventListener('abort', () => { sinalDisparou = true; })), 10),
    );
    await new Promise((resolver) => setTimeout(resolver, 30));
    assert.equal(sinalDisparou, true);
  });
});
