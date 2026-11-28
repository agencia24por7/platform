import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { redact } from './redact.ts';

describe('redact: contadores de tokens do modelo', () => {
  it('mantém o número de tokensDeSaida, tokensDeEntrada e tetoDeSaida', () => {
    const saida = redact({ tokensDeSaida: 812, tokensDeEntrada: 4100, tetoDeSaida: 6500 }) as Record<string, unknown>;
    assert.deepEqual(saida, { tokensDeSaida: 812, tokensDeEntrada: 4100, tetoDeSaida: 6500 });
  });

  it('continua redigindo a mesma chave quando o valor não é número', () => {
    const saida = redact({ tokensDeSaida: 'abc123', token: 99, accessToken: 7 }) as Record<string, unknown>;
    assert.equal(saida['tokensDeSaida'], '[redigido]');
    assert.equal(saida['token'], '[redigido]');
    assert.equal(saida['accessToken'], '[redigido]');
  });

  it('mantém o contador dentro de chamadas aninhadas da telemetria', () => {
    const saida = redact({ ia: [{ tarefa: 'comite_redator', caminho: 'estruturado_relaxado', tokensDeSaida: 3200 }] }) as { ia: Record<string, unknown>[] };
    assert.equal(saida.ia[0]!['tokensDeSaida'], 3200);
  });
});
