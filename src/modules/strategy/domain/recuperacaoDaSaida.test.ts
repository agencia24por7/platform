import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { catalogoParaModelo } from './catalogo/compacto.ts';
import { catalogoGoogle } from './catalogo/google.ts';
import {
  descartarItensDeAnuncioAcimaDoLimite,
  descartarSugestoesIncoerentes,
  limitarEvidenciasExcedentes,
  marcarHipotesesSemEvidencia,
  normalizarPaiDeMetaDeNegocio,
  recuperacoesZeradas,
  removerIdadeMaximaComAudienciaAutomatica,
} from './recuperacaoDaSaida.ts';

const novo = recuperacoesZeradas;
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

describe('recuperação de lacuna, anúncio e Meta', () => {
  it('descarta a medida de lacuna que não é de limite ausente e mantém a de limite ausente', () => {
    const contador = novo();
    const saida = descartarSugestoesIncoerentes(
      { lacunas: { itens: [{ id: 'a', tipo: 'dado_ausente', medida: 'custom' }, { id: 'b', tipo: 'limite_ausente', medida: 'cpa' }] } },
      contador,
    ) as { lacunas: { itens: Array<Record<string, unknown>> } };
    assert.equal(contador.medidasDescartadas, 1);
    assert.equal('medida' in saida.lacunas.itens[0]!, false);
    assert.equal(saida.lacunas.itens[1]!['medida'], 'cpa');
  });

  const descricoes = (valor: string[]) => ({ campo: 'ad_descriptions', valor, justificativa: 'j', evidencias: [] });

  it('descarta item de anúncio acima do limite quando a lista continua com o mínimo', () => {
    const contador = novo();
    const longa = 'x'.repeat(91);
    const lida = descartarItensDeAnuncioAcimaDoLimite(descricoes(['curta um', 'curta dois', 'curta tres', longa]), contador) as { valor: string[] };
    assert.equal(contador.itensDeAnuncioDescartados, 1);
    assert.deepEqual(lida.valor, ['curta um', 'curta dois', 'curta tres']);
  });

  it('mantém a lista quando o descarte deixaria menos que o mínimo', () => {
    const contador = novo();
    const entrada = descricoes(['curta', 'x'.repeat(91)]);
    assert.deepEqual(descartarItensDeAnuncioAcimaDoLimite(entrada, contador), entrada);
    assert.equal(contador.itensDeAnuncioDescartados, 0);
  });

  it('sem item para descartar, encurta na última frase inteira e conta', () => {
    const contador = novo();
    const frase = 'Atendimento rápido e sem burocracia para toda Curitiba e região. ';
    const longa = `${frase}${'palavra '.repeat(10)}fim`;
    const saida = descartarItensDeAnuncioAcimaDoLimite(descricoes([longa, longa]), contador) as { valor: string[] };
    assert.deepEqual(saida.valor, ['Atendimento rápido e sem burocracia para toda Curitiba e região.', 'Atendimento rápido e sem burocracia para toda Curitiba e região.']);
    assert.equal(contador.itensDeAnuncioEncurtados, 2);
  });

  it('sem frase aproveitável, a lista segue intacta para o reparo', () => {
    const contador = novo();
    const entrada = descricoes(['x'.repeat(95), 'y'.repeat(95)]);
    assert.deepEqual(descartarItensDeAnuncioAcimaDoLimite(entrada, contador), entrada);
    assert.equal(contador.itensDeAnuncioEncurtados, 0);
  });

  const plataforma = (idade: number, automacao: boolean) => ({
    plataforma: 'meta',
    secoes: [
      { secao: 'targeting', campos: [{ campo: 'tg_age_max', valor: idade, justificativa: 'j' }, { campo: 'adset_targeting_automation', valor: automacao, justificativa: 'j' }] },
    ],
  });

  it('remove tg_age_max abaixo de 65 quando a audiência automática está ligada', () => {
    const contador = novo();
    const saida = removerIdadeMaximaComAudienciaAutomatica(plataforma(55, true), contador) as { secoes: Array<{ campos: Array<{ campo: string }> }> };
    assert.equal(contador.camposIncoerentesRemovidos, 1);
    assert.deepEqual(saida.secoes[0]!.campos.map((campo) => campo.campo), ['adset_targeting_automation']);
  });

  it('não mexe em tg_age_max com automação desligada ou idade 65', () => {
    const contador = novo();
    const desligada = plataforma(55, false);
    const sessenta = plataforma(65, true);
    assert.deepEqual(removerIdadeMaximaComAudienciaAutomatica(desligada, contador), desligada);
    assert.deepEqual(removerIdadeMaximaComAudienciaAutomatica(sessenta, contador), sessenta);
    assert.equal(contador.camposIncoerentesRemovidos, 0);
  });
});

describe('pai de meta de negócio', () => {
  it('zera pai_id de meta de nível negócio e mantém o da meta de canal', () => {
    const contador = novo();
    const meta = (id: string, nivel: string, pai: string | null) => ({ id, nivel, pai_id: pai, metrica: 'm' });
    const saida = normalizarPaiDeMetaDeNegocio({ metas: [meta('a', 'negocio', 'x'), meta('b', 'canal', 'a'), meta('c', 'negocio', null)] }, contador) as { metas: Array<{ pai_id: string | null }> };
    assert.deepEqual(saida.metas.map((m) => m.pai_id), [null, 'a', null]);
    assert.equal(contador.paisDeMetaNormalizados, 1);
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
