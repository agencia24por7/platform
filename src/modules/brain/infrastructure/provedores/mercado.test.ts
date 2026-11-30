import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

await import('../../testes/ganchos.ts');
const fx = await import('../../testes/fixtures.ts');
const { provedorDeMercado } = await import('./mercado.ts');
const { TIPOS_NO_CATALOGO_DE_MERCADO, MOTIVO_DOSSIE_AUSENTE } = await import('../../domain/mercado.ts');
const { contextoDeDescoberta } = await import('../../domain/provedor.ts');
const { entradaSemSelo, selar } = await import('../../domain/entrada.ts');
const { aplicarPoliticaDeUso } = await import('../../domain/politica.ts');
const { piiNaEntrada } = await import('../../domain/privacidade.ts');
const { construirCatalogo } = await import('../../application/construirCatalogo.ts');
const { PROVEDORES } = await import('./index.ts');
type Achado = ReturnType<typeof fx.achadosDeMercado>[number];

const ctx = (mercado: readonly Achado[] | null = fx.achadosDeMercado(), agora = fx.AGORA) =>
  contextoDeDescoberta({
    organizationId: fx.ORG,
    clienteId: fx.CLIENTE,
    agora,
    conjuntoDeDados: 'tria_dw',
    bytesMaximosPorConsulta: 1,
    inventario: fx.inventario(),
    contexto: null,
    mercado,
  });

const descobrir = (mercado?: readonly Achado[] | null, agora?: Date) => provedorDeMercado.descobrir(ctx(mercado, agora)) as ReturnType<typeof selar>[];
const porId = <T extends { id: string }>(entradas: readonly T[], id: string): T => entradas.find((e) => e.id === id)!;
const A1 = 'a0de0001-0000-4000-8000-000000000001';
const A2 = 'a0de0002-0000-4000-8000-000000000002';
const A3 = 'a0de0003-0000-4000-8000-000000000003';
const A4 = 'a0de0004-0000-4000-8000-000000000004';
const VENCIDO = 'a0de0007-0000-4000-8000-000000000007';

describe('provedor market', () => {
  it('declara os seis tipos, fase primária, id market e está registrado', () => {
    assert.equal(provedorDeMercado.id, 'market');
    assert.equal(provedorDeMercado.fase, 'primaria');
    assert.deepEqual([...provedorDeMercado.tiposDeclarados], [...TIPOS_NO_CATALOGO_DE_MERCADO]);
    assert.deepEqual([...provedorDeMercado.tiposDeclarados], ['market_cliente', 'market_audiencia', 'market_concorrencia', 'market_canais', 'market_setor', 'market_regulacao']);
    assert.ok(PROVEDORES.includes(provedorDeMercado));
  });

  it('projeta URN, evidência de benchmark com nota, datas e conteúdo não confiável', () => {
    const entradas = descobrir();
    const a = porId(entradas, A1);
    assert.equal(a.tipo, 'market_cliente');
    assert.equal(a.urn, `orla:${fx.ORG}:${fx.CLIENTE}:market_cliente:${A1}`);
    assert.equal(a.valorResumido, `Resumo do achado ${A1}.`);
    assert.equal(a.evidencia?.categoria, 'benchmark');
    assert.equal(a.evidencia?.nota, 'A');
    assert.equal(a.evidencia?.validoAte, '2026-12-10');
    assert.equal(a.evidencia?.dataDaFonte, '2026-11-01');
    const semData = porId(entradas, A2);
    assert.equal(semData.evidencia?.dataDaFonte, undefined);
    assert.equal('dataDaFonte' in (semData.evidencia ?? {}), false);
    assert.equal(semData.evidencia?.validoAte, '2026-12-10');
    assert.equal(semData.frescor?.dadoAte, '2026-11-10');
    assert.equal(a.epistemico?.revisao, 'sugerido');
    assert.ok(entradas.every((e) => e.conteudoNaoConfiavel === true && e.tags.includes('conteudo_nao_confiavel')));
    for (const e of entradas) assert.ok(entradaSemSelo.safeParse(e).success, e.id);
  });

  it('marca epistêmica: fato para A e B, hipótese para C e D; nota D avisa que não sustenta meta', () => {
    const entradas = descobrir();
    assert.equal(porId(entradas, A1).epistemico?.marca, 'fato');
    assert.equal(porId(entradas, A2).epistemico?.marca, 'fato');
    assert.equal(porId(entradas, A3).epistemico?.marca, 'hipotese');
    assert.equal(porId(entradas, A4).epistemico?.marca, 'hipotese');
    assert.ok(porId(entradas, A4).qualidade.avisos.some((x) => x.includes('Nota D')));
    assert.ok(!porId(entradas, A3).qualidade.avisos.some((x) => x.includes('Nota D')));
  });

  it('a URL completa não vai ao catálogo; só nome e domínio da fonte', () => {
    const serializado = JSON.stringify(descobrir());
    assert.ok(!serializado.includes('https://'));
    assert.ok(!serializado.includes('/relatorio/'));
    assert.ok(serializado.includes('www.fonte-mercado.exemplo.com.br'));
    assert.ok(serializado.includes('Fonte de mercado'));
  });

  it('achado vencido sai e o último dia de validade ainda entra', () => {
    assert.ok(!descobrir().some((e) => e.id === VENCIDO));
    assert.equal(descobrir().length, 6);
    assert.equal(descobrir(undefined, new Date('2026-12-10T15:00:00Z')).length, 6);
    assert.equal(descobrir(undefined, new Date('2026-12-11T15:00:00Z')).length, 0);
  });

  it('achado arquivado não chega ao provedor: a leitura o exclui e o provedor não o inventa', () => {
    const semArquivado = fx.achadosDeMercado().filter((a) => a.id !== A2);
    const ids = descobrir(semArquivado).map((e) => e.id);
    assert.ok(!ids.includes(A2));
    assert.equal(ids.length, 5);
  });

  it('política de uso: permitido, público, sem dado pessoal', () => {
    const selada = descobrir().map((e) => selar(e));
    assert.ok(selada.every((e) => e.sensibilidade.usoPorAgente === 'permitido' && e.sensibilidade.nivel === 'publico' && !e.sensibilidade.piiPossivel));
    const politica = aplicarPoliticaDeUso(selada);
    assert.equal(politica.omitidas, 0);
    assert.equal(politica.restritas, 0);
    for (const e of selada) assert.deepEqual(piiNaEntrada(e), [], e.urn);
  });

  it('entidade (concorrente) entra como texto na descrição; e-mail na entidade tira o achado do catálogo', () => {
    const entradas = descobrir();
    assert.ok(porId(entradas, A3).descricao.includes('Concorrente Exemplo Ltda'));
    const sujo: Achado = { ...fx.achadosDeMercado()[2]!, entidade: 'Loja contato maria@exemplo.com.br' };
    const lista = descobrir([sujo]);
    assert.equal(lista.length, 0);
  });

  it('entidade ou texto com pessoa é descartado e o catálogo não carrega o dado', async () => {
    const base = fx.achadosDeMercado()[2]!;
    const comPessoa: Achado[] = [
      { ...base, id: 'a0de0010-0000-4000-8000-000000000010', entidade: '@fulano_silva' },
      { ...base, id: 'a0de0011-0000-4000-8000-000000000011', resumo: 'Ligue (11) 99999-8888 para o dono' },
      base,
    ];
    const snapshot = await construirCatalogo(
      { provedores: [provedorDeMercado], capacidades: [], conectores: [], plataformasDaTabela: () => [] },
      { organizationId: fx.ORG, clienteId: fx.CLIENTE, agora: fx.AGORA, conjuntoDeDados: 'tria_dw', bytesMaximosPorConsulta: 1, inventario: fx.inventario(), contexto: null, mercado: comPessoa },
    );
    const mercado = snapshot.entradas.filter((e) => e.provedor === 'market');
    assert.deepEqual(mercado.map((e) => e.id), [base.id]);
    const serializado = JSON.stringify(snapshot.entradas);
    assert.ok(!serializado.includes('fulano_silva'));
    assert.ok(!serializado.includes('99999-8888'));
  });

  it('saída determinística e URNs únicas', () => {
    const a = descobrir();
    const b = descobrir();
    assert.deepEqual(a.map((e) => selar(e).hash), b.map((e) => selar(e).hash));
    assert.equal(new Set(a.map((e) => e.urn)).size, a.length);
  });

  it('saúde: indisponível sem leitura; ok com motivo sem dossiê vigente ou vazio; ok limpo com vigente', () => {
    assert.equal(provedorDeMercado.saude(ctx(null)).status, 'indisponivel');
    assert.deepEqual(provedorDeMercado.saude(ctx()), { status: 'ok', motivo: null });
    assert.deepEqual(provedorDeMercado.saude(ctx([fx.achadosDeMercado()[6]!])), { status: 'ok', motivo: MOTIVO_DOSSIE_AUSENTE });
    assert.deepEqual(provedorDeMercado.saude(ctx([])), { status: 'ok', motivo: 'Dossiê de mercado ausente ou vencido' });
    assert.deepEqual(provedorDeMercado.descobrir(ctx(null)), []);
  });

  it('saúde aplica o mesmo filtro de pessoa do descobrir: se todos os vigentes são filtrados, a lacuna aparece', () => {
    const base = fx.achadosDeMercado()[2]!;
    const todosComPessoa: Achado[] = [{ ...base, entidade: '@fulano_silva' }, { ...base, id: 'a0de0012-0000-4000-8000-000000000012', resumo: 'Ligue (11) 99999-8888 para o dono' }];
    assert.equal(descobrir(todosComPessoa).length, 0);
    assert.deepEqual(provedorDeMercado.saude(ctx(todosComPessoa)), { status: 'ok', motivo: MOTIVO_DOSSIE_AUSENTE });
    assert.deepEqual(provedorDeMercado.saude(ctx([...todosComPessoa, base])), { status: 'ok', motivo: null });
  });
});
