import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { z } from 'zod';
import { apararTextosAoEsquema, cortarNoLimite, esquemaQueApara } from './apararTextos.ts';

const texto = (maximo: number) => z.string().min(1).max(maximo).regex(/\S/, 'vazio');

describe('cortarNoLimite', () => {
  it('mantém o texto que cabe', () => {
    assert.equal(cortarNoLimite('Curto.', 20), 'Curto.');
  });

  it('corta na última frase inteira que cabe', () => {
    const cortado = cortarNoLimite('Primeira frase completa. Segunda frase que passa do limite do campo.', 40);
    assert.equal(cortado, 'Primeira frase completa.');
  });

  it('sem frase aproveitável, corta na palavra e termina em reticências dentro do limite', () => {
    const cortado = cortarNoLimite('palavra '.repeat(30), 50);
    assert.ok(cortado.length <= 50);
    assert.ok(cortado.endsWith('…'));
    assert.ok(!cortado.includes('palavr…'));
  });

  it('texto sem espaço é cortado duro dentro do limite', () => {
    const cortado = cortarNoLimite('x'.repeat(100), 30);
    assert.equal(cortado.length, 30);
  });
});

describe('apararTextosAoEsquema', () => {
  const esquema = z.strictObject({
    posicao: texto(30),
    itens: z.array(texto(20)).max(3),
    opcional: texto(10).optional(),
    id: z.string().regex(/^[a-z]+$/).max(5),
    marca: z.preprocess((v) => v, texto(15)),
  });

  it('apara só texto livre acima do limite e conta o que cortou', () => {
    const contador = { textosAparados: 0 };
    const saida = apararTextosAoEsquema(
      esquema,
      { posicao: 'Uma frase completa ok. Outra frase bem mais longa que estoura.', itens: ['curto', 'Este item passa do limite de vinte.'], opcional: 'ok', id: 'abcdefgh', marca: 'Uma marca com nome muito comprido' },
      contador,
    ) as Record<string, unknown>;
    assert.equal(saida['posicao'], 'Uma frase completa ok.');
    assert.equal((saida['itens'] as string[])[0], 'curto');
    assert.ok((saida['itens'] as string[])[1]!.length <= 20);
    assert.equal(saida['id'], 'abcdefgh');
    assert.ok((saida['marca'] as string).length <= 15);
    assert.equal(contador.textosAparados, 3);
  });

  it('lista de textos acima do máximo mantém os primeiros itens', () => {
    const contador = { textosAparados: 0 };
    const saida = apararTextosAoEsquema(z.object({ prova: z.array(z.string()).max(2) }), { prova: ['a', 'b', 'c', 'd'] }, contador) as { prova: string[] };
    assert.deepEqual(saida.prova, ['a', 'b']);
    assert.equal(contador.textosAparados, 2);
  });

  it('esquemaQueApara faz o valor passar na validação e informa a quantidade', () => {
    let informado = 0;
    const tolerante = esquemaQueApara(esquema, esquema, (quantidade) => { informado = quantidade; });
    const lido = tolerante.safeParse({ posicao: 'x'.repeat(80), itens: [], id: 'abc', marca: 'm' });
    assert.equal(lido.success, true);
    assert.equal(informado, 1);
  });

  it('não esconde problema que não é de tamanho', () => {
    const tolerante = esquemaQueApara(esquema, esquema);
    assert.equal(tolerante.safeParse({ posicao: 'x'.repeat(80), itens: [], id: 'ABC', marca: 'm' }).success, false);
  });
});
