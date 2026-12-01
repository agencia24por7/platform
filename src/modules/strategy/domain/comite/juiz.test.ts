import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Ajuste } from './ajuste.ts';
import { parecer, ponto } from './fixturesDeParecer.ts';
import {
  argumentosParaAplicar,
  chaveDoPontoDoJuiz,
  conferirAjusteContraOJuiz,
  conferirVereditos,
  destinosDosPontos,
  esquemaSaidaDoJuiz,
  pontosParaJulgar,
  respostasDeRecusaDoJuiz,
  TAMANHO_MAXIMO_DO_VEREDITO_BYTES,
  TETO_DA_SAIDA_DO_JUIZ_BYTES,
  vereditosDoEvento,
  vereditosParaGravar,
  type VereditoDoJuiz,
} from './juiz.ts';
import { consolidarPareceres } from './consolidacao.ts';

const URN = 'urn:orla:11111111-1111-4111-8111-111111111111:22222222-2222-4222-8222-222222222222:conhecimento:benchmark-b';
const veredito = (persona: string, pontoId: string, v: 'aceito' | 'rejeitado', prova: string[] = []): VereditoDoJuiz => ({ persona, pontoId, veredito: v, motivo: `Motivo ${pontoId}.`, prova });
const pareceres = () => [
  parecer('redator', 'aprova_com_ajuste', [ponto('p1', 'campanhas', [URN]), ponto('p2', 'criativos')]),
  parecer('risco_legal', 'reprova', [ponto('p1', 'riscos_e_regras')]),
  parecer('sdr', 'aprova'),
];

describe('juiz do Comitê', () => {
  it('só os pontos que não são reprovação obrigatória vão ao juiz, todos num lote', () => {
    const pontos = pontosParaJulgar(pareceres());
    assert.deepEqual(pontos.map((p) => chaveDoPontoDoJuiz(p.persona, p.pontoId)), ['redator/p1', 'redator/p2']);
    assert.deepEqual(pontos[0]?.fontes, [URN]);
  });

  it('confere um veredito por ponto, sem duplicado nem estranho, e descarta prova fora do pacote', () => {
    const pontos = pontosParaJulgar(pareceres());
    const bom = conferirVereditos(pontos, { vereditos: [veredito('redator', 'p1', 'aceito', [URN, 'urn:orla:x:y:conhecimento:fora']), veredito('redator', 'p2', 'rejeitado')] }, new Set([URN]));
    assert.ok(bom.ok);
    assert.deepEqual(bom.ok && bom.value[0]?.prova, [URN]);
    const faltando = conferirVereditos(pontos, { vereditos: [veredito('redator', 'p1', 'aceito')] }, new Set([URN]));
    assert.deepEqual(!faltando.ok && faltando.error.map((e) => e.codigo), ['ponto_sem_veredito']);
    const duplicado = conferirVereditos(pontos, { vereditos: [veredito('redator', 'p1', 'aceito'), veredito('redator', 'p1', 'rejeitado'), veredito('redator', 'p2', 'aceito')] }, new Set());
    assert.deepEqual(!duplicado.ok && duplicado.error.map((e) => e.codigo), ['veredito_duplicado']);
    const estranho = conferirVereditos(pontos, { vereditos: [veredito('redator', 'p1', 'aceito'), veredito('redator', 'p2', 'aceito'), veredito('sdr', 'p9', 'aceito')] }, new Set());
    assert.deepEqual(!estranho.ok && estranho.error.map((e) => e.codigo), ['veredito_sem_ponto']);
  });

  it('aceito vira acatado, rejeitado vira não acatado com o motivo do juiz, e a obrigatória é sempre acatada', () => {
    const destinos = destinosDosPontos(pareceres(), [veredito('redator', 'p1', 'aceito'), veredito('redator', 'p2', 'rejeitado'), veredito('risco_legal', 'p1', 'rejeitado')]);
    assert.ok(destinos.ok);
    if (!destinos.ok) return;
    assert.deepEqual(destinos.value.get('redator/p1'), { decisao: 'acatado', origem: 'juiz' });
    assert.deepEqual(destinos.value.get('redator/p2'), { decisao: 'nao_acatado', origem: 'juiz', motivo: 'Juiz: Motivo p2.' });
    assert.deepEqual(destinos.value.get('risco_legal/p1'), { decisao: 'acatado', origem: 'obrigatoria' });
    assert.deepEqual(respostasDeRecusaDoJuiz(destinos.value), [{ persona: 'redator', pontoId: 'p2', decisao: 'nao_acatado', motivo: 'Juiz: Motivo p2.' }]);
  });

  it('sem veredito de um ponto não obrigatório falha fechado', () => {
    const destinos = destinosDosPontos(pareceres(), undefined);
    assert.equal(destinos.ok, false);
  });

  it('o agente de ajuste só recebe os pontos a aplicar, sem os rejeitados', () => {
    const lista = pareceres();
    const destinos = destinosDosPontos(lista, [veredito('redator', 'p1', 'aceito'), veredito('redator', 'p2', 'rejeitado')]);
    assert.ok(destinos.ok);
    if (!destinos.ok) return;
    const aplicar = argumentosParaAplicar(consolidarPareceres(lista).argumentos, destinos.value);
    const chaves = aplicar.flatMap((a) => a.pontos.map((p) => chaveDoPontoDoJuiz(p.persona, p.pontoId))).sort();
    assert.deepEqual(chaves, ['redator/p1', 'risco_legal/p1']);
  });

  it('o ajuste que deixa um aceito sem acatar, ou acata um rejeitado, é recusado', () => {
    const lista = pareceres();
    const vereditos = [veredito('redator', 'p1', 'aceito'), veredito('redator', 'p2', 'rejeitado')];
    const resposta = (persona: string, pontoId: string, decisao: 'acatado' | 'nao_acatado') => ({ persona, pontoId, decisao, motivo: 'm' });
    const bom: Ajuste = { responde_a: 'a', respostas: [resposta('redator', 'p1', 'acatado'), resposta('redator', 'p2', 'nao_acatado'), resposta('risco_legal', 'p1', 'acatado')] };
    assert.deepEqual(conferirAjusteContraOJuiz(lista, bom, vereditos), []);
    const mau: Ajuste = { responde_a: 'a', respostas: [resposta('redator', 'p1', 'nao_acatado'), resposta('redator', 'p2', 'acatado'), resposta('risco_legal', 'p1', 'acatado')] };
    assert.deepEqual(conferirAjusteContraOJuiz(lista, mau, vereditos).map((e) => e.codigo), ['aceito_nao_acatado', 'rejeitado_acatado']);
  });

  it('o esquema recusa veredito fora do formato e o evento só vale se o esquema passar', () => {
    assert.equal(esquemaSaidaDoJuiz.safeParse({ vereditos: [{ persona: 'redator', pontoId: 'p1', veredito: 'talvez', motivo: 'm', prova: [] }] }).success, false);
    assert.equal(esquemaSaidaDoJuiz.safeParse({ vereditos: [{ persona: 'redator', pontoId: 'p1', veredito: 'aceito', motivo: 'x'.repeat(161), prova: [] }] }).success, false);
    assert.equal(vereditosDoEvento({ vereditos: [] })?.length, 0);
    assert.equal(vereditosDoEvento({ lixo: true }), undefined);
  });
});

describe('juiz do Comitê: tamanho do veredito e provas compactas', () => {
  const ORG = '11111111-1111-4111-8111-111111111111';
  const CLIENTE = '22222222-2222-4222-8222-222222222222';
  const urnDe = (n: number) => `orla:${ORG}:${CLIENTE}:market_concorrencia:${String(n).padStart(8, '0')}-aaaa-4bbb-8ccc-dddddddddddd`;
  const lote = (pontos: number, provas: number, motivo = 'm'.repeat(60)): VereditoDoJuiz[] =>
    Array.from({ length: pontos }, (_, i) => ({
      persona: 'redator',
      pontoId: `p${i}`,
      veredito: 'aceito' as const,
      motivo,
      prova: Array.from({ length: provas }, (_, j) => urnDe(i * 3 + j)),
    }));

  it('45 vereditos com 3 provas de URN completa cabem: o teto mede o que é gravado, não a URN expandida', () => {
    const saida = { vereditos: lote(45, 3) };
    assert.ok(new TextEncoder().encode(JSON.stringify(saida)).length > TAMANHO_MAXIMO_DO_VEREDITO_BYTES);
    assert.equal(esquemaSaidaDoJuiz.safeParse(saida).success, true);
  });

  it('o payload gravado usa provas compactas, cabe no teto do evento e volta pelo vereditosDoEvento', () => {
    const gravados = vereditosParaGravar(lote(45, 3));
    const payload = { vereditos: gravados };
    assert.ok(new TextEncoder().encode(JSON.stringify(payload)).length <= TETO_DA_SAIDA_DO_JUIZ_BYTES);
    assert.deepEqual(gravados[0]?.prova[0], 'market_concorrencia:00000000-aaaa-4bbb-8ccc-dddddddddddd');
    assert.equal(vereditosDoEvento(payload)?.length, 45);
  });

  it('a saída do modelo deixa folga sob o CHECK do banco, que mede jsonb e não texto', () => {
    assert.ok(TETO_DA_SAIDA_DO_JUIZ_BYTES < TAMANHO_MAXIMO_DO_VEREDITO_BYTES);
    assert.equal(esquemaSaidaDoJuiz.safeParse({ vereditos: lote(45, 3, 'm'.repeat(92)) }).success, false);
  });

  it('evento antigo com URN completa continua legível', () => {
    assert.equal(vereditosDoEvento({ vereditos: lote(2, 3) })?.length, 2);
  });

  it('a recusa por tamanho continua valendo para o que é gravado (motivos longos e multibyte)', () => {
    assert.equal(esquemaSaidaDoJuiz.safeParse({ vereditos: lote(45, 3, 'ç'.repeat(160)) }).success, false);
  });

  it('prova com texto fora do formato não entra no payload gravado', () => {
    assert.equal(vereditosDoEvento({ vereditos: [{ persona: 'redator', pontoId: 'p1', veredito: 'aceito', motivo: 'x', prova: ['x'.repeat(321)] }] }), undefined);
  });
});
