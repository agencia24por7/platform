import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';
import { CATALOGO_DE_DADOS } from './catalogo.ts';

const { montarConsulta, LIMITE_MAXIMO } = await import('./consulta.ts');

const ORG = '11111111-1111-4111-8111-111111111111';
const CLIENTE_A = '22222222-2222-4222-8222-222222222222';
const CLIENTE_B = '33333333-3333-4333-8333-333333333333';
const DESTINO = { projeto: 'projeto', dataset: 'tria_dw' };
const HOJE = new Date('2026-12-03T12:00:00Z');
const TODOS = { organizationId: ORG, clienteIds: null };
const SO_A = { organizationId: ORG, clienteIds: [CLIENTE_A] };

describe('catálogo de dados', () => {
  it('só tem identificadores seguros, sem repetição e sem coluna de controle ou de cliente', () => {
    const nomes = new Set<string>();
    for (const conjunto of CATALOGO_DE_DADOS) {
      assert.ok(!nomes.has(conjunto.nome), `nome repetido ${conjunto.nome}`);
      nomes.add(conjunto.nome);
      assert.match(conjunto.view, /^vw_[a-z0-9_]+$/);
      const colunas = [...conjunto.dimensoes, ...conjunto.metricas.map((metrica) => metrica.nome)];
      for (const coluna of colunas) {
        assert.match(coluna, /^[a-z][a-z0-9_]*$/, `${conjunto.nome}.${coluna}`);
        assert.ok(!/^(organization_id|cliente_|fonte_|execucao_id|inserido_em)/.test(coluna), `${conjunto.nome}.${coluna} é coluna de controle`);
      }
      assert.equal(new Set(colunas).size, colunas.length, `${conjunto.nome} tem coluna repetida`);
    }
  });

  it('nenhum conjunto expõe e-mail, telefone ou nome de pessoa', () => {
    for (const conjunto of CATALOGO_DE_DADOS) {
      for (const dimensao of conjunto.dimensoes) assert.ok(!/(email|e_mail|telefone|phone|cpf|nome_contato|nome_lead)/.test(dimensao), `${conjunto.nome}.${dimensao}`);
    }
  });
});

describe('montarConsulta', () => {
  it('sempre filtra pela organização e pelos clientes do escopo, só com parâmetros', () => {
    const r = montarConsulta({ conjunto: 'meta_entrega_diaria', agrupar: ['campaign_id'], metricas: ['investimento'], de: '2026-11-01', ate: '2026-11-30' }, SO_A, DESTINO, HOJE);
    assert.ok(r.ok);
    assert.match(r.value.sql, /organization_id = @org AND cliente_atual_id IS NOT NULL AND cliente_atual_id IN UNNEST\(@clientes\)/);
    assert.deepEqual(r.value.parametros.clientes, [CLIENTE_A]);
    assert.equal(r.value.parametros.org, ORG);
    assert.ok(!r.value.sql.includes(ORG) && !r.value.sql.includes(CLIENTE_A));
  });

  it('escopo total filtra só pela organização; cliente pedido fora do escopo é not_found', () => {
    const total = montarConsulta({ conjunto: 'meta_entrega_diaria', metricas: ['investimento'] }, TODOS, DESTINO, HOJE);
    assert.ok(total.ok && !total.value.sql.includes('UNNEST'));
    const fora = montarConsulta({ conjunto: 'meta_entrega_diaria', clienteId: CLIENTE_B, metricas: ['investimento'] }, SO_A, DESTINO, HOJE);
    assert.ok(!fora.ok && fora.error.code === 'not_found');
    const dentro = montarConsulta({ conjunto: 'meta_entrega_diaria', clienteId: CLIENTE_A, metricas: ['investimento'] }, SO_A, DESTINO, HOJE);
    assert.ok(dentro.ok && /cliente_atual_id = @cliente/.test(dentro.value.sql));
  });

  it('escopo com lista vazia não devolve cliente nenhum', () => {
    const r = montarConsulta({ conjunto: 'meta_entrega_diaria', metricas: ['investimento'] }, { organizationId: ORG, clienteIds: [] }, DESTINO, HOJE);
    assert.ok(r.ok);
    assert.deepEqual(r.value.parametros.clientes, []);
    assert.match(r.value.sql, /IN UNNEST\(@clientes\)/);
  });

  it('recusa coluna, métrica e conjunto fora do catálogo, inclusive tentativa de injeção', () => {
    for (const pedido of [
      { conjunto: 'nao_existe' },
      { conjunto: 'meta_entrega_diaria', agrupar: ['organization_id'] },
      { conjunto: 'meta_entrega_diaria', agrupar: ['campaign_id) --'] },
      { conjunto: 'meta_entrega_diaria', metricas: ['investimento) FROM x --'] },
      { conjunto: 'meta_entrega_diaria', filtros: [{ coluna: 'cliente_atual_id', valor: 'x' }] },
      { conjunto: 'meta_entrega_diaria', metricas: ['investimento'], ordenarPor: 'organization_id' },
    ]) {
      const r = montarConsulta(pedido, TODOS, DESTINO, HOJE);
      assert.ok(!r.ok, JSON.stringify(pedido));
    }
  });

  it('valor de filtro vai como parâmetro, nunca dentro do SQL', () => {
    const r = montarConsulta({ conjunto: 'meta_entrega_diaria', metricas: ['investimento'], filtros: [{ coluna: 'campaign_id', valor: "1' OR '1'='1" }] }, TODOS, DESTINO, HOJE);
    assert.ok(r.ok);
    assert.equal(r.value.parametros.f0, "1' OR '1'='1");
    assert.ok(!r.value.sql.includes("OR '1'='1"));
  });

  it('valida o período: formato, ordem, tamanho máximo e padrão de 30 dias até ontem', () => {
    const base = { conjunto: 'meta_entrega_diaria', metricas: ['investimento'] };
    assert.ok(!montarConsulta({ ...base, de: '01/11/2026' }, TODOS, DESTINO, HOJE).ok);
    assert.ok(!montarConsulta({ ...base, de: '2026-11-30', ate: '2026-11-01' }, TODOS, DESTINO, HOJE).ok);
    assert.ok(!montarConsulta({ ...base, de: '2025-01-01', ate: '2026-11-01' }, TODOS, DESTINO, HOJE).ok);
    assert.ok(!montarConsulta({ ...base, de: '2026-02-30', ate: '2026-03-01' }, TODOS, DESTINO, HOJE).ok);
    const padrao = montarConsulta(base, TODOS, DESTINO, HOJE);
    assert.ok(padrao.ok);
    assert.deepEqual(padrao.value.periodo, { de: '2026-11-03', ate: '2026-12-02' });
  });

  it('limita linhas e pede uma a mais só para saber se truncou', () => {
    const r = montarConsulta({ conjunto: 'meta_entrega_diaria', limite: 9_999 }, TODOS, DESTINO, HOJE);
    assert.ok(r.ok);
    assert.equal(r.value.limite, LIMITE_MAXIMO);
    assert.match(r.value.sql, new RegExp(`LIMIT ${LIMITE_MAXIMO + 1}$`));
  });

  it('agrupa por moeda automaticamente quando o conjunto tem moeda, para não somar moedas diferentes', () => {
    const r = montarConsulta({ conjunto: 'meta_entrega_diaria', metricas: ['investimento'] }, TODOS, DESTINO, HOJE);
    assert.ok(r.ok);
    assert.ok(r.value.colunas.includes('moeda'));
    assert.match(r.value.sql, /GROUP BY 1/);
  });

  it('foto usa o snapshot mais recente de cada conta, dentro de 14 dias, e a subconsulta também leva o escopo', () => {
    const foto = montarConsulta({ conjunto: 'rd_negociacoes', agrupar: ['situacao'], metricas: ['negociacoes'] }, SO_A, DESTINO, HOJE);
    assert.ok(foto.ok);
    assert.match(foto.value.sql, /`data_snapshot` >= DATE_SUB\(CURRENT_DATE\(\), INTERVAL 14 DAY\)/);
    assert.match(foto.value.sql, /STRUCT\(`conta_id`, `data_snapshot`\) IN \(SELECT AS STRUCT `conta_id`, MAX\(`data_snapshot`\) FROM `projeto\.tria_dw\.vw_rd_negociacoes` WHERE organization_id = @org AND cliente_atual_id IS NOT NULL AND cliente_atual_id IN UNNEST\(@clientes\) AND .* GROUP BY `conta_id`\)/);
    assert.match(foto.value.sql, /COUNT\(DISTINCT `deal_id`\) AS `negociacoes`/);
    assert.equal(foto.value.periodo, null);
    const cadastro = montarConsulta({ conjunto: 'meta_campanha' }, SO_A, DESTINO, HOJE);
    assert.ok(cadastro.ok);
    assert.match(cadastro.value.sql, /atual = TRUE/);
  });

  it('conjuntos do RD não devolvem linha por negociação nem expõem id de negociação ou de vendedor', () => {
    for (const nome of ['rd_negociacoes', 'rd_negociacao_produtos', 'rd_negociacao_etapas']) {
      const bruto = montarConsulta({ conjunto: nome }, TODOS, DESTINO, HOJE);
      assert.ok(!bruto.ok, `${nome} em modo bruto`);
      for (const coluna of ['deal_id', 'deal_produto_id', 'responsavel_id']) {
        assert.ok(!montarConsulta({ conjunto: nome, agrupar: [coluna], metricas: ['negociacoes'] }, TODOS, DESTINO, HOJE).ok, `${nome} agrupa por ${coluna}`);
      }
    }
  });

  it('percentuais agregam como média e ordem e limite inválidos não chegam ao SQL', () => {
    const r = montarConsulta({ conjunto: 'google_campanha_diario', metricas: ['parcela_topo'] }, TODOS, DESTINO, HOJE);
    assert.ok(r.ok && /AVG\(`parcela_topo`\)/.test(r.value.sql));
    const direcao = montarConsulta({ conjunto: 'meta_entrega_diaria', metricas: ['investimento'], direcao: 'asc; DROP' as never }, TODOS, DESTINO, HOJE);
    assert.ok(direcao.ok && /ORDER BY `investimento` DESC/.test(direcao.value.sql) && !direcao.value.sql.includes('DROP'));
    assert.ok(!montarConsulta({ conjunto: 'meta_entrega_diaria', metricas: ['investimento'], limite: Number.NaN }, TODOS, DESTINO, HOJE).ok);
  });

  it('dia e mes_calendario dão série no tempo só em conjunto com data', () => {
    const serie = montarConsulta({ conjunto: 'meta_entrega_diaria', agrupar: ['mes_calendario'], metricas: ['investimento'], ordenarPor: 'mes_calendario', direcao: 'asc' }, TODOS, DESTINO, HOJE);
    assert.ok(serie.ok && /FORMAT_DATE\('%Y-%m'/.test(serie.value.sql) && /ORDER BY `mes_calendario` ASC/.test(serie.value.sql));
    assert.ok(!montarConsulta({ conjunto: 'meta_campanha', agrupar: ['dia'] }, TODOS, DESTINO, HOJE).ok);
  });
});
