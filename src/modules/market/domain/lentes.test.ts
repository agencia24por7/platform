import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFINICAO_DAS_LENTES, ehLente, LENTES, nivelDaLente, tipoPertenceAALente, TIPOS_DE_ACHADO } from './lentes.ts';

describe('lentes', () => {
  it('define as seis lentes com o nível da tabela do ADR', () => {
    assert.deepEqual([...LENTES], ['cliente', 'audiencia', 'concorrencia', 'canais', 'setor', 'regulacao']);
    assert.deepEqual(LENTES.map(nivelDaLente), ['micro', 'micro', 'meso', 'meso', 'macro', 'macro']);
  });

  it('toda lente tem título, pergunta e conjunto fechado e pequeno de tipos', () => {
    for (const lente of LENTES) {
      assert.ok(DEFINICAO_DAS_LENTES[lente].titulo.length > 0);
      assert.ok(DEFINICAO_DAS_LENTES[lente].pergunta.length > 0);
      assert.ok(TIPOS_DE_ACHADO[lente].length >= 3 && TIPOS_DE_ACHADO[lente].length <= 6);
      assert.equal(new Set(TIPOS_DE_ACHADO[lente]).size, TIPOS_DE_ACHADO[lente].length);
    }
  });

  it('reconhece lente e tipo da lente', () => {
    assert.ok(ehLente('setor'));
    assert.equal(ehLente('cultura'), false);
    assert.ok(tipoPertenceAALente('setor', 'sazonalidade'));
    assert.equal(tipoPertenceAALente('setor', 'preco_publico'), false);
  });
});
