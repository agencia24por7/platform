import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { URN_BENCHMARK_B, urnDeTeste } from '../fixturesDeTeste.ts';
import { parecer, ponto } from './fixturesDeParecer.ts';
import { MAXIMO_DE_PONTOS_POR_PARECER, TAMANHO_MAXIMO_DO_PARECER_BYTES, esquemaParecer, esquemaParecerComNota, lerParecer, normalizarTrecho, separarNotaDoParecer, tamanhoDoParecer, trechoDoGateDoModelo } from './parecer.ts';

describe('lerParecer', () => {
  it('aceita parecer válido nos três vereditos', () => {
    assert.equal(lerParecer(parecer('redator', 'aprova')).ok, true);
    assert.equal(lerParecer(parecer('redator', 'aprova_com_ajuste', [ponto('p1', 'campanhas/cp_busca', [URN_BENCHMARK_B])])).ok, true);
    assert.equal(lerParecer(parecer('risco_legal', 'reprova', [ponto('p1', 'riscos_e_regras')])).ok, true);
  });

  it('recusa veredito fora do banco, persona fora do padrão e chave extra', () => {
    assert.equal(lerParecer({ ...parecer('redator', 'aprova'), veredito: 'talvez' }).ok, false);
    assert.equal(lerParecer(parecer('Redator Sênior', 'aprova')).ok, false);
    assert.equal(lerParecer({ ...parecer('redator', 'aprova'), extra: 1 }).ok, false);
  });

  it('normaliza a forma do trecho e recusa o que não é seção nem item', () => {
    assert.equal(lerParecer(parecer('redator', 'aprova_com_ajuste', [ponto('p1', 'Campanha 1')])).ok, true);
    assert.equal(lerParecer(parecer('redator', 'aprova_com_ajuste', [ponto('p1', '!!!')])).ok, false);
    assert.equal(normalizarTrecho('Campanhas/1 Meta'), 'campanhas');
    assert.equal(normalizarTrecho('campanhas/c1/extra'), 'campanhas/c1');
    assert.equal(normalizarTrecho(`campanhas/${'x'.repeat(40)}`), `campanhas/${'x'.repeat(32)}`);
    assert.equal(normalizarTrecho('Seção Única'), 'secao_unica');
  });

  it('recusa fonte que não é URN', () => {
    assert.equal(lerParecer(parecer('redator', 'aprova_com_ajuste', [ponto('p1', 'campanhas', ['http://x'])])).ok, false);
  });

  it('ajuste ou reprovação exigem ao menos um ponto; ids de ponto não repetem', () => {
    assert.equal(lerParecer(parecer('redator', 'reprova')).ok, false);
    assert.equal(lerParecer(parecer('redator', 'aprova_com_ajuste')).ok, false);
    assert.equal(lerParecer(parecer('redator', 'aprova_com_ajuste', [ponto('p1', 'campanhas'), ponto('p1', 'criativos')])).ok, false);
  });

  it('o máximo é de 5 pontos por parecer', () => {
    assert.equal(MAXIMO_DE_PONTOS_POR_PARECER, 5);
  });

  it('limita pontos e o tamanho total a 16 KB', () => {
    const muitos = Array.from({ length: MAXIMO_DE_PONTOS_POR_PARECER + 1 }, (_, i) => ponto(`p${i}`, 'campanhas'));
    assert.equal(lerParecer(parecer('redator', 'aprova_com_ajuste', muitos)).ok, false);

    const urn = urnDeTeste('conhecimento', 'a'.repeat(160));
    const gordos = Array.from({ length: MAXIMO_DE_PONTOS_POR_PARECER }, (_, i) =>
      ponto(`p${i}`, 'campanhas', Array.from({ length: 10 }, () => urn), { problema: 'x'.repeat(500), ajustePedido: 'y'.repeat(500) }),
    );
    const grande = parecer('redator', 'aprova_com_ajuste', gordos);
    assert.ok(tamanhoDoParecer(grande) > TAMANHO_MAXIMO_DO_PARECER_BYTES);
    assert.equal(lerParecer(grande).ok, false);
  });

describe('trecho do gate por modelo', () => {
  it('converte caminho com ponto e prefixo plano na seção, mantém seção/item e zera o que não casa', () => {
    assert.equal(trechoDoGateDoModelo('plano.diagnostico.historico_de_desempenho'), 'diagnostico');
    assert.equal(trechoDoGateDoModelo('metas_e_metricas.metas.0'), 'metas_e_metricas');
    assert.equal(trechoDoGateDoModelo('plano_de_midia/meta'), 'plano_de_midia/meta');
    assert.equal(trechoDoGateDoModelo('Campanhas/Meta Ativação'), 'campanhas/meta_ativacao');
    assert.equal(trechoDoGateDoModelo('   '), '');
    assert.equal(trechoDoGateDoModelo('###'), '');
  });
});
});

describe('nota geral do membro', () => {
  it('o modelo pode devolver a nota, mas o parecer gravado nunca a carrega', () => {
    const lido = esquemaParecerComNota.parse({ ...parecer('redator', 'aprova'), nota_geral: 8.5 });
    const { parecer: limpo, nota } = separarNotaDoParecer(lido);
    assert.equal(nota, 8.5);
    assert.equal('nota_geral' in limpo, false);
    assert.equal(esquemaParecer.safeParse(limpo).success, true);
    assert.equal(esquemaParecer.safeParse({ ...parecer('redator', 'aprova'), nota_geral: 8.5 }).success, false);
    assert.equal(lerParecer({ ...parecer('redator', 'aprova'), nota_geral: 8.5 }).ok, false);
  });

  it('nota ausente vira null; nota fora de 0 a 10 ou não numérica é descartada sem derrubar o parecer', () => {
    assert.equal(separarNotaDoParecer(esquemaParecerComNota.parse(parecer('redator', 'aprova'))).nota, null);
    for (const ruim of [-1, 10.5, '8', Number.NaN, null, {}]) {
      const lido = esquemaParecerComNota.safeParse({ ...parecer('redator', 'aprova'), nota_geral: ruim });
      assert.equal(lido.success, true);
      const separado = separarNotaDoParecer(lido.data!);
      assert.equal(separado.nota, null);
      assert.equal('nota_geral' in separado.parecer, false);
    }
    assert.equal(separarNotaDoParecer(esquemaParecerComNota.parse({ ...parecer('redator', 'aprova'), nota_geral: 0 })).nota, 0);
    assert.equal(separarNotaDoParecer(esquemaParecerComNota.parse({ ...parecer('redator', 'aprova'), nota_geral: 10 })).nota, 10);
  });

  it('as regras do parecer continuam valendo com a nota presente', () => {
    assert.equal(esquemaParecerComNota.safeParse({ ...parecer('redator', 'reprova'), nota_geral: 2 }).success, false);
  });
});

describe('tolerancia do parecer do comite (saidas de Gemini)', () => {
  const base = { persona: 'publicitario', veredito: 'aprova_com_ajuste', motivo: 'ok' };

  it('normaliza trecho e id, descarta fonte com URN invalida e mantem o resto', async () => {
    const { esquemaParecerComNota, separarNotaDoParecer } = await import('./parecer.ts');
    const bruto = esquemaParecerComNota.parse({
      ...base,
      nota_geral: 7,
      pontos: [
        { id: 'Ponto 1!', trecho: 'Público Alvo.segmentos', problema: 'p', ajustePedido: 'a', fontes: ['nao-e-urn', 'x'] },
        { id: 'Ponto 1!', trecho: '###', problema: 'p2', ajustePedido: 'a2', fontes: [] },
      ],
    });
    const { parecer, nota } = separarNotaDoParecer(bruto);
    assert.equal(nota, 7);
    assert.deepEqual(parecer.pontos.map((p) => p.id), ['ponto_1', 'ponto_1_2']);
    assert.equal(parecer.pontos[0]?.trecho, 'publico_alvo/segmentos');
    assert.equal(parecer.pontos[1]?.trecho, 'plano');
    assert.deepEqual(parecer.pontos[0]?.fontes, []);
  });

  it('continua exigindo ponto quando o veredito pede ajuste', async () => {
    const { esquemaParecerComNota } = await import('./parecer.ts');
    assert.equal(esquemaParecerComNota.safeParse({ ...base, pontos: [] }).success, false);
  });
});

describe('id e trecho com dado pessoal', () => {
  it('troca id e trecho contaminados por valores neutros', async () => {
    const { esquemaParecerComNota, separarNotaDoParecer } = await import('./parecer.ts');
    const bruto = esquemaParecerComNota.parse({
      persona: 'publicitario', veredito: 'reprova', motivo: 'm',
      pontos: [{ id: 'joao@empresa.com', trecho: 'maria@x.com', problema: 'p', ajustePedido: 'a', fontes: [] }],
    });
    const { parecer } = separarNotaDoParecer(bruto);
    assert.equal(parecer.pontos[0]?.id, 'ponto_1');
    assert.equal(parecer.pontos[0]?.trecho, 'plano');
  });
});
