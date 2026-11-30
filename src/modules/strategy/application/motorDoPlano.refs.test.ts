import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';

Object.assign(process.env, {
  DATABASE_URL: 'postgres://teste:teste@localhost:5432/teste',
  TRIA_WORKER_TOKEN: 'w'.repeat(40),
  TRIA_SESSION_SECRET: 's'.repeat(40),
  TRIA_APP_BASE_URL: 'http://localhost:3000',
  LOG_LEVEL: 'error',
});

const { dadosComRefsValidos } = await import('./motorDoPlano.ts');

describe('motor do plano: refs válidos da chamada', () => {
  it('lista os refs das entradas e do catálogo do pacote, sem repetir', () => {
    const dados = dadosComRefsValidos({ intencao: {}, pacote: { entradas: [{ urn: 'e1' }, { urn: 'e2' }], catalogo: [{ urn: 'e2' }, { urn: 'e7' }] } }) as { refsValidos: string[] };
    assert.deepEqual(dados.refsValidos, ['e1', 'e2', 'e7']);
  });

  it('aceita o pacote em forma de lista de resumos, como o do juiz e das mesas', () => {
    const dados = dadosComRefsValidos({ pontos: [], pacote: [{ urn: 'e3', titulo: 'x' }, { urn: 'e4', titulo: 'y' }] }) as { refsValidos: string[] };
    assert.deepEqual(dados.refsValidos, ['e3', 'e4']);
  });

  it('ignora o que não é ref curto, nunca copia URN nem texto livre', () => {
    const dados = dadosComRefsValidos({ pacote: { entradas: [{ urn: 'urn:orla:org:1:conhecimento:x' }, { urn: 'texto livre' }, { urn: 'e5' }] } }) as { refsValidos: string[] };
    assert.deepEqual(dados.refsValidos, ['e5']);
  });

  it('não altera dados sem pacote, nem valores que não são objeto', () => {
    const semPacote = { intencao: {} };
    assert.equal(dadosComRefsValidos(semPacote), semPacote);
    assert.equal(dadosComRefsValidos('texto'), 'texto');
    assert.deepEqual(dadosComRefsValidos([1, 2]), [1, 2]);
  });

  it('limita a lista a 200 refs', () => {
    const entradas = Array.from({ length: 300 }, (_, i) => ({ urn: `e${i + 1}` }));
    const dados = dadosComRefsValidos({ pacote: { entradas } }) as { refsValidos: string[] };
    assert.equal(dados.refsValidos.length, 200);
  });
});
