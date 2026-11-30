import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { z } from 'zod';
import { abreviarUrnsParaCodigos, codigosDoPacote, esquemaQueAceitaCodigos, formaDaRefMalformada, traduzirCodigosParaUrn } from './codigosCurtos.ts';
import { pacoteDeTeste, urnDeTeste } from './fixturesDeTeste.ts';
import { esquemaEvidencia } from './plano.ts';
import { esquemaPontoDoParecer } from './comite/parecer.ts';
import { esquemaVereditoDoJuiz } from './comite/juiz.ts';

const pacote = pacoteDeTeste();
const codigos = codigosDoPacote(pacote);
const urnA = pacote.entradas[0]!.urn;
const urnB = pacote.entradas[1]!.urn;

describe('códigos curtos das entradas', () => {
  it('numera na ordem do catálogo e depois das entradas, sem repetir', () => {
    const extra = urnDeTeste('regra', 'so-no-catalogo');
    const c = codigosDoPacote({ entradas: pacote.entradas, catalogo: [{ urn: extra, tipo: 'regra', titulo: 'x', incluida: false }, { urn: urnA, tipo: 'regra', titulo: 'y', incluida: true }] });
    assert.equal(c.codigoDaUrn.get(extra), 'e1');
    assert.equal(c.codigoDaUrn.get(urnA), 'e2');
    assert.equal(c.urnDoCodigo.get('e1'), extra);
    assert.equal(new Set(c.codigoDaUrn.values()).size, c.codigoDaUrn.size);
  });

  it('é determinístico para o mesmo pacote', () => {
    assert.deepEqual([...codigosDoPacote(pacote).codigoDaUrn], [...codigos.codigoDaUrn]);
  });

  it('traduz só os campos urn e fontes, e só código conhecido', () => {
    const entrada = { evidencias: [{ urn: 'e1', papel: 'favor' }, { urn: 'e999', papel: 'favor' }, { urn: urnB, papel: 'premissa' }], fontes: ['e2', 'texto'], descricao: 'e1', nome: 'e2' };
    const saida = traduzirCodigosParaUrn(entrada, codigos) as typeof entrada;
    assert.equal(saida.evidencias[0]!.urn, urnA);
    assert.equal(saida.evidencias[1]!.urn, 'e999');
    assert.equal(saida.evidencias[2]!.urn, urnB);
    assert.deepEqual(saida.fontes, [urnB, 'texto']);
    assert.equal(saida.descricao, 'e1');
    assert.equal(saida.nome, 'e2');
  });

  it('não altera o objeto de entrada', () => {
    const entrada = { evidencias: [{ urn: 'e1', papel: 'favor' }] };
    const copia = JSON.stringify(entrada);
    traduzirCodigosParaUrn(entrada, codigos);
    assert.equal(JSON.stringify(entrada), copia);
  });

  it('abreviar é o inverso, e URN desconhecida fica como está', () => {
    const desconhecida = urnDeTeste('regra', 'desconhecida');
    const saida = abreviarUrnsParaCodigos({ evidencias: [{ urn: urnA }, { urn: desconhecida }], fontes: [urnB] }, codigos) as { evidencias: { urn: string }[]; fontes: string[] };
    assert.equal(saida.evidencias[0]!.urn, 'e1');
    assert.equal(saida.evidencias[1]!.urn, desconhecida);
    assert.deepEqual(saida.fontes, ['e2']);
  });

  it('o esquema aceita código, aceita URN inteira e recusa código que não existe', () => {
    const esquema = esquemaQueAceitaCodigos(esquemaEvidencia, codigos);
    const doCodigo = esquema.safeParse({ urn: 'e1', papel: 'favor' });
    assert.ok(doCodigo.success && doCodigo.data.urn === urnA);
    assert.ok(esquema.safeParse({ urn: urnB, papel: 'favor' }).success);
    assert.equal(esquema.safeParse({ urn: 'e999', papel: 'favor' }).success, false);
    assert.equal(esquema.safeParse({ urn: 'qualquer coisa', papel: 'favor' }).success, false);
  });

  it('descarta de listas o código que não existe no pacote, conta quantos e mantém só referência verificável', () => {
    const contagens: number[] = [];
    const esquema = esquemaQueAceitaCodigos(z.strictObject({ evidencias: z.array(esquemaEvidencia), fontes: z.array(z.string()) }), codigos, (n) => contagens.push(n));
    const lida = esquema.safeParse({ evidencias: [{ urn: 'e1', papel: 'favor' }, { urn: 'e999', papel: 'favor' }, { urn: 'e888', papel: 'premissa' }], fontes: ['e2', 'e777'] });
    assert.ok(lida.success);
    assert.deepEqual(lida.data.evidencias.map((e) => e.urn), [urnA]);
    assert.deepEqual(lida.data.fontes, [urnB]);
    assert.deepEqual(contagens, [3]);
  });

  it('quando o descarte tira a evidência exigida, o esquema reprova com o caminho, em vez de aceitar plano sem prova', () => {
    const esquema = esquemaQueAceitaCodigos(z.strictObject({ evidencias: z.array(esquemaEvidencia).min(1) }), codigos);
    const lida = esquema.safeParse({ evidencias: [{ urn: 'e999', papel: 'favor' }] });
    assert.equal(lida.success, false);
    if (!lida.success) assert.deepEqual(lida.error.issues[0]!.path, ['evidencias']);
  });

  it('URN inteira segue para a conferência do motor contra o pacote e texto sem ref é descartado e contado', () => {
    const contagens: number[] = [];
    const esquema = esquemaQueAceitaCodigos(z.strictObject({ evidencias: z.array(esquemaEvidencia) }), codigos, (n) => contagens.push(n));
    const inteira = urnDeTeste('regra', 'inexistente');
    const lida = esquema.safeParse({ evidencias: [{ urn: inteira, papel: 'favor' }, { urn: 'texto livre', papel: 'favor' }] });
    assert.ok(lida.success);
    assert.deepEqual(lida.data.evidencias.map((e) => e.urn), [inteira]);
    assert.deepEqual(contagens, [1]);
  });

  it('recupera o ref citado dentro de texto e separa vários refs do mesmo campo em evidências distintas', () => {
    const esquema = esquemaQueAceitaCodigos(z.strictObject({ evidencias: z.array(esquemaEvidencia), fontes: z.array(z.string()) }), codigos);
    const lida = esquema.safeParse({
      evidencias: [{ urn: 'e1 (nota do cliente)', papel: 'favor' }, { urn: 'e1, e2', papel: 'contra' }, { urn: '[E2]', papel: 'premissa' }],
      fontes: ['veja e2', 'e1 e999'],
    });
    assert.ok(lida.success);
    assert.deepEqual(lida.data.evidencias.map((e) => [e.urn, e.papel]), [[urnA, 'favor'], [urnA, 'contra'], [urnB, 'contra'], [urnB, 'premissa']]);
    assert.deepEqual(lida.data.fontes, [urnB, urnA]);
  });

  it('quando só sobra texto sem ref e a lista exige evidência, o esquema reprova com o caminho', () => {
    const esquema = esquemaQueAceitaCodigos(z.strictObject({ evidencias: z.array(esquemaEvidencia).min(1) }), codigos);
    const lida = esquema.safeParse({ evidencias: [{ urn: 'sem ref nenhum', papel: 'favor' }] });
    assert.equal(lida.success, false);
  });

  it('o descarte vale só para evidencias, fontes e prova: lista com campo urn em outro lugar fica intacta', () => {
    const esquema = esquemaQueAceitaCodigos(z.strictObject({ produtos: z.array(z.strictObject({ urn: z.string() })), evidencias: z.array(esquemaEvidencia) }), codigos);
    const lida = esquema.safeParse({ produtos: [{ urn: 'e1' }, { urn: 'e999' }], evidencias: [{ urn: 'e999', papel: 'favor' }, { urn: 'e1', papel: 'contra' }] });
    assert.ok(lida.success);
    assert.deepEqual(lida.data.produtos.map((p) => p.urn), [urnA, 'e999']);
    assert.deepEqual(lida.data.evidencias.map((e) => e.urn), [urnA]);
  });

  it('classifica a forma da referência malformada sem expor o valor', () => {
    assert.equal(formaDaRefMalformada('e1, e3'), 'varios_refs_no_mesmo_campo');
    assert.equal(formaDaRefMalformada('e12 e40'), 'varios_refs_no_mesmo_campo');
    assert.equal(formaDaRefMalformada('E12'), 'ref_em_formato_diferente');
    assert.equal(formaDaRefMalformada('[e 12]'), 'ref_em_formato_diferente');
    assert.equal(formaDaRefMalformada('  '), 'vazia');
    assert.equal(formaDaRefMalformada('texto livre'), 'outra');
  });

  it('o esquema informa só a contagem por forma das referências malformadas, e não conta ref válida nem URN inteira', () => {
    const observado: Record<string, number>[] = [];
    const esquema = esquemaQueAceitaCodigos(z.strictObject({ evidencias: z.array(esquemaEvidencia), fontes: z.array(z.string()) }), codigos, undefined, (formas) => observado.push({ ...formas }));
    esquema.safeParse({
      evidencias: [{ urn: 'e1', papel: 'favor' }, { urn: 'e1, e2', papel: 'favor' }, { urn: 'E2', papel: 'favor' }, { urn: urnA, papel: 'favor' }],
      fontes: ['e2', 'qualquer coisa'],
    });
    assert.deepEqual(observado, [{ varios_refs_no_mesmo_campo: 1, ref_em_formato_diferente: 1, outra: 1 }]);
    assert.equal(JSON.stringify(observado).includes('qualquer'), false);
  });

  it('o esquema com códigos continua gerando JSON Schema nos dois modos', () => {
    const esquema = esquemaQueAceitaCodigos(z.strictObject({ evidencias: z.array(esquemaEvidencia) }), codigos);
    for (const io of ['input', 'output'] as const) assert.doesNotThrow(() => z.toJSONSchema(esquema, { io }));
  });

  it('não tira código de dentro de uma URN inteira cercada de texto', () => {
    const esquema = esquemaQueAceitaCodigos(z.strictObject({ evidencias: z.array(esquemaEvidencia) }), codigos);
    const urnComUuid = 'orla:9b2e4c1a-e5d2-4f3a-8b1c-0123456789ab:regra:x.';
    const lida = esquema.safeParse({ evidencias: [{ urn: urnComUuid, papel: 'favor' }, { urn: `[${urnComUuid}] e1`, papel: 'contra' }] });
    assert.ok(lida.success);
    assert.deepEqual(lida.data.evidencias.map((e) => [e.urn, e.papel]), [[urnA, 'contra']]);
  });

  it('descarta código inexistente em fontes do parecer e prova do veredito, e mantém o válido', () => {
    const ponto = esquemaQueAceitaCodigos(esquemaPontoDoParecer, codigos).safeParse({ id: 'p1', trecho: 'estrategia', problema: 'x', ajustePedido: 'y', fontes: ['e99', 'e1'] });
    assert.ok(ponto.success, JSON.stringify(ponto.error?.issues));
    assert.deepEqual(ponto.data.fontes, [urnA]);
    const veredito = esquemaQueAceitaCodigos(esquemaVereditoDoJuiz, codigos).safeParse({ persona: 'persona_a', pontoId: 'p1', veredito: 'aceito', motivo: 'ok', prova: ['e99', 'e2'] });
    assert.ok(veredito.success, JSON.stringify(veredito.error?.issues));
    assert.deepEqual(veredito.data.prova, [urnB]);
  });

  it('código inexistente na única evidência exigida do plano continua recusado', () => {
    const esquema = esquemaQueAceitaCodigos(z.strictObject({ evidencias: z.array(esquemaEvidencia).min(1) }), codigos);
    assert.equal(esquema.safeParse({ evidencias: [{ urn: 'e99', papel: 'favor' }] }).success, false);
  });
});
