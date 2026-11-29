import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { catalogoParaModelo } from './catalogo/compacto.ts';
import { catalogoGoogle } from './catalogo/google.ts';
import { descartarSugestoesIncoerentes, limitarEvidenciasExcedentes, marcarHipotesesSemEvidencia, type RecuperacoesDaSaida } from './recuperacaoDaSaida.ts';

const novo = (): RecuperacoesDaSaida => ({ sugestoesDescartadas: 0, hipotesesMarcadas: 0, evidenciasExcedentes: 0 });
const regra = { natureza: 'regra', categoria: 'tom', chave: 'tom_de_voz', escopo: 'global' };

describe('recuperação da forma da saída', () => {
  it('descarta a sugestão contraditória e mantém a lacuna', () => {
    const contador = novo();
    const saida = descartarSugestoesIncoerentes(
      { lacunas: { itens: [{ id: 'l1', regra, sugestao: { valor: { texto: 'x' }, origem: 'hipotese', evidencias: [], justificativa: 'j' } }] } },
      contador,
    ) as { lacunas: { itens: Array<Record<string, unknown>> } };
    assert.equal(contador.sugestoesDescartadas, 1);
    assert.equal('sugestao' in saida.lacunas.itens[0]!, false);
    assert.equal(saida.lacunas.itens[0]!['id'], 'l1');
  });

  it('descarta a sugestão sem regra estruturada e mantém a coerente', () => {
    const contador = novo();
    const coerente = { valor: null, origem: 'hipotese', evidencias: [], justificativa: 'sem sugestão' };
    const saida = descartarSugestoesIncoerentes({ lacunas: { itens: [{ id: 'a', sugestao: coerente }, { id: 'b', regra, sugestao: coerente }] } }, contador) as {
      lacunas: { itens: Array<Record<string, unknown>> };
    };
    assert.equal(contador.sugestoesDescartadas, 1);
    assert.equal('sugestao' in saida.lacunas.itens[0]!, false);
    assert.deepEqual(saida.lacunas.itens[1]!['sugestao'], coerente);
  });

  it('afirmação sem evidência vira hipótese, nunca o contrário', () => {
    const contador = novo();
    const saida = marcarHipotesesSemEvidencia(
      { a: { texto: 't', evidencias: [], hipotese: false }, b: { texto: 't', evidencias: [{ urn: 'x' }], hipotese: false } },
      contador,
    ) as Record<string, { hipotese: boolean }>;
    assert.equal(saida['a']!.hipotese, true);
    assert.equal(saida['b']!.hipotese, false);
    assert.equal(contador.hipotesesMarcadas, 1);
  });
});

describe('evidência acima do limite', () => {
  it('o campo de mídia mantém 3, com a contra primeiro, e conta o que saiu', () => {
    const contador = novo();
    const ev = (urn: string, papel: string) => ({ urn, papel });
    const saida = limitarEvidenciasExcedentes(
      { campo: 'c', valor: 1, justificativa: 'j', evidencias: [ev('a', 'favor'), ev('b', 'favor'), ev('c', 'favor'), ev('d', 'contra'), ev('e', 'favor')] },
      contador,
    ) as { evidencias: Array<{ urn: string }> };
    assert.deepEqual(saida.evidencias.map((e) => e.urn), ['d', 'a', 'b']);
    assert.equal(contador.evidenciasExcedentes, 2);
  });

  it('lista dentro do limite e registro de outro tipo ficam como estão', () => {
    const contador = novo();
    const dentro = { campo: 'c', valor: 1, justificativa: 'j', evidencias: [{ urn: 'a', papel: 'favor' }] };
    assert.deepEqual(limitarEvidenciasExcedentes(dentro, contador), dentro);
    const outro = { texto: 't', evidencias: Array.from({ length: 9 }, (_, i) => ({ urn: `u${i}`, papel: 'favor' })), hipotese: false };
    assert.deepEqual(limitarEvidenciasExcedentes(outro, contador), outro);
    assert.equal(contador.evidenciasExcedentes, 0);
  });
});

describe('catálogo compacto com limites', () => {
  it('mostra itens e caracteres das listas do Google e o limite dos textos', () => {
    const linhas = Object.values(catalogoParaModelo(catalogoGoogle).secoes).flat();
    assert.ok(linhas.some((l) => l.startsWith('ad_descriptions:lista{2-4x90}!')), 'descrições');
    assert.ok(linhas.some((l) => l.startsWith('ad_headlines:lista{3-15x30}')), 'títulos');
    assert.ok(linhas.some((l) => l.startsWith('ad_path1:texto{x15}')), 'caminho');
  });
});
