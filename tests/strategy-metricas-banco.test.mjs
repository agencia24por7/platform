import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { PG_CONTAINER as CONTAINER } from './apoio/pgContainer.mjs';
import { comoApp, comoWorker, criarSemeadorDeEstrategia, dono } from './apoio/semearEstrategia.mjs';

const sufixo = randomBytes(4).toString('hex');
const recusa = (fn) => {
  try {
    fn();
    return null;
  } catch (falha) {
    return String(falha.stderr ?? falha.message);
  }
};

const disponibilidade = (() => {
  try {
    return dono("SELECT to_regclass('core.strategy_plan_metricas') IS NOT NULL") === 't' ? null : `container ${CONTAINER} sem a migração 0157 aplicada`;
  } catch (falha) {
    return `Postgres do container ${CONTAINER} indisponível (${String(falha.message).split('\n')[0]})`;
  }
})();

if (disponibilidade && process.env.CI) {
  describe('Métricas internas do planejador no banco (0157)', () => {
    it('o Postgres do harness precisa estar disponível e migrado no CI', () => {
      assert.fail(disponibilidade);
    });
  });
}

describe('Métricas internas do planejador no banco (0157)', { concurrency: false, skip: disponibilidade && !process.env.CI ? disponibilidade : disponibilidade ? true : false }, () => {
  const ids = {};
  const criadas = { orgs: [], clientes: [], usuarios: [] };
  const org = (nome) => {
    const id = dono(`INSERT INTO core.organizations (name, slug, type) VALUES ('Met ${nome} ${sufixo}', 'met-${nome}-${sufixo}', 'agency') RETURNING id`);
    criadas.orgs.push(id);
    return id;
  };
  const cliente = (organizacao, nome) => {
    const id = dono(`INSERT INTO core.clients (organization_id, name, business_model) VALUES ('${organizacao}', '${nome} ${sufixo}', 'leads') RETURNING id`);
    criadas.clientes.push(id);
    return id;
  };
  const usuario = (nome) => {
    const id = dono(`INSERT INTO core.users (email, name) VALUES ('met-${nome}-${sufixo}@tria.local', '${nome}') RETURNING id`);
    criadas.usuarios.push(id);
    return id;
  };
  const membro = (organizacao, quem, papel) => dono(`INSERT INTO core.members (organization_id, user_id, role) VALUES ('${organizacao}', '${quem}', '${papel}') RETURNING id`);

  const nota = (organizacao, c, valor = 7.5, comite = 'redator', quem = 'redator') =>
    comoWorker(
      organizacao,
      `INSERT INTO core.strategy_plan_metricas (organization_id, client_id, plan_id, version_id, execution_id, tipo, comite, membro, nota)
       VALUES ('${organizacao}', '${c.cli}', '${c.plano}', '${c.versao}', '${c.execucao.id}', 'nota_de_membro', '${comite}', '${quem}', ${valor}) ; SELECT 'ok';`,
    );
  const uso = (organizacao, c, tokens = 1000) =>
    comoWorker(
      organizacao,
      `INSERT INTO core.strategy_plan_metricas (organization_id, client_id, plan_id, execution_id, tipo, chamadas, tokens_entrada, tokens_entrada_cache, tokens_saida, ms_ia)
       VALUES ('${organizacao}', '${c.cli}', '${c.plano}', '${c.execucao.id}', 'uso_do_passo', 3, ${tokens}, 100, 200, 4000) ; SELECT 'ok';`,
    );

  before(() => {
    ids.orgA = org('a');
    ids.orgB = org('b');
    ids.cliA = cliente(ids.orgA, 'cli-a');
    ids.cliB = cliente(ids.orgB, 'cli-b');
    ids.donoA = usuario('dono-a');
    ids.operador = usuario('operador');
    ids.donoB = usuario('dono-b');
    membro(ids.orgA, ids.donoA, 'owner');
    membro(ids.orgA, ids.operador, 'operator');
    membro(ids.orgB, ids.donoB, 'owner');
    ids.semA = criarSemeadorDeEstrategia({ org: ids.orgA, operador: ids.operador });
    ids.semB = criarSemeadorDeEstrategia({ org: ids.orgB, operador: ids.donoB });
  });

  after(() => {
    for (const id of criadas.clientes) dono(`DELETE FROM core.clients WHERE id = '${id}'`);
    for (const id of criadas.usuarios) dono(`DELETE FROM core.members WHERE user_id = '${id}'`);
    for (const id of criadas.usuarios) dono(`DELETE FROM core.users WHERE id = '${id}'`);
    for (const id of criadas.orgs) dono(`DELETE FROM core.organizations WHERE id = '${id}'`);
  });

  const cenario = (sem = ids.semA, cli = ids.cliA) => {
    const plano = sem.planoNovo(cli);
    const execucao = sem.iniciarExecucao({ cli, plano });
    const versao = sem.versaoRascunho(cli, plano, { intencao: { horizonte: '12m' } });
    return { cli, plano, versao, execucao };
  };

  it('o worker grava a nota de cada membro e o uso do passo; a mesma nota de novo é recusada pelo único', () => {
    const c = cenario();
    assert.match(nota(ids.orgA, c), /^ok$/);
    assert.match(nota(ids.orgA, c, 4, 'redator', 'checador_de_promessas'), /^ok$/);
    assert.match(recusa(() => nota(ids.orgA, c, 9)) ?? '', /strategy_plan_metricas_nota_unica/);
    assert.match(uso(ids.orgA, c), /^ok$/);
    assert.match(uso(ids.orgA, c, 500), /^ok$/);
    assert.equal(dono(`SELECT count(*) FROM core.strategy_plan_metricas WHERE plan_id = '${c.plano}'`), '4');
  });

  it('o formato é conferido pelo banco: nota entre 0 e 10, nota só no tipo nota e uso só no tipo uso', () => {
    const c = cenario();
    assert.match(recusa(() => nota(ids.orgA, c, 10.5)) ?? '', /violates check|metricas_nota_check/);
    assert.match(recusa(() => nota(ids.orgA, c, -1)) ?? '', /violates check|metricas_nota_check/);
    assert.match(recusa(() => nota(ids.orgA, c, 5, 'Redator Sênior', 'redator')) ?? '', /violates check/);
    const insercao = (colunas, valores) =>
      comoWorker(ids.orgA, `INSERT INTO core.strategy_plan_metricas (organization_id, client_id, plan_id, version_id, execution_id, ${colunas}) VALUES ('${ids.orgA}', '${c.cli}', '${c.plano}', '${c.versao}', '${c.execucao.id}', ${valores}) ; SELECT 'ok';`);
    assert.match(recusa(() => insercao("tipo, nota", "'uso_do_passo', 5")) ?? '', /strategy_plan_metricas_forma/);
    assert.match(recusa(() => insercao("tipo, comite, membro, nota, tokens_entrada, chamadas, tokens_saida", "'nota_de_membro', 'redator', 'redator', 5, 10, 1, 1")) ?? '', /strategy_plan_metricas_forma/);
    assert.match(recusa(() => insercao("tipo, chamadas, tokens_entrada, tokens_saida", "'uso_do_passo', -1, 1, 1")) ?? '', /violates check/);
  });

  it('pessoa pelo app não grava, mesmo sendo dono; só a credencial do worker grava', () => {
    const c = cenario();
    const sql = `INSERT INTO core.strategy_plan_metricas (organization_id, client_id, plan_id, version_id, execution_id, tipo, comite, membro, nota)
      VALUES ('${ids.orgA}', '${c.cli}', '${c.plano}', '${c.versao}', '${c.execucao.id}', 'nota_de_membro', 'redator', 'redator', 9)`;
    assert.match(recusa(() => comoApp(ids.orgA, ids.donoA, sql)) ?? '', /so pela credencial do worker/);
    assert.match(recusa(() => comoApp(ids.orgA, '', sql)) ?? '', /so pela credencial do worker/);
  });

  it('ninguém lê pela aplicação: o app e o worker recebem permission denied no SELECT, inclusive o dono da organização', () => {
    const c = cenario();
    nota(ids.orgA, c);
    assert.match(recusa(() => comoApp(ids.orgA, ids.donoA, 'SELECT nota FROM core.strategy_plan_metricas')) ?? '', /permission denied/);
    assert.match(recusa(() => comoApp(ids.orgA, ids.operador, 'SELECT count(*) FROM core.strategy_plan_metricas')) ?? '', /permission denied/);
    assert.match(recusa(() => comoWorker(ids.orgA, 'SELECT nota FROM core.strategy_plan_metricas')) ?? '', /permission denied/);
    assert.match(recusa(() => comoApp(ids.orgA, ids.donoA, "SELECT nota FROM core.strategy_plan_metricas WHERE tipo = 'nota_de_membro' FOR UPDATE")) ?? '', /permission denied/);
    assert.equal(dono(`SELECT count(*) FROM core.strategy_plan_metricas WHERE plan_id = '${c.plano}'`), '1');
  });

  it('a nota nunca aparece nas tabelas que a UI lê (deliberações, eventos, versões)', () => {
    const c = cenario();
    nota(ids.orgA, c, 3.3);
    for (const tabela of ['strategy_plan_deliberations', 'strategy_plan_events', 'strategy_plan_versions']) {
      assert.equal(dono(`SELECT count(*) FROM core.${tabela} WHERE (to_jsonb(${tabela}.*))::text LIKE '%nota_geral%' AND client_id = '${c.cli}'`), '0', tabela);
    }
  });

  it('imutável: UPDATE e DELETE direto são recusados para o app e o worker; UPDATE até para o dono do banco', () => {
    const c = cenario();
    nota(ids.orgA, c);
    assert.match(recusa(() => dono(`UPDATE core.strategy_plan_metricas SET nota = 10 WHERE plan_id = '${c.plano}'`)) ?? '', /imutavel/);
    assert.match(recusa(() => comoWorker(ids.orgA, `UPDATE core.strategy_plan_metricas SET nota = 10 WHERE plan_id = '${c.plano}'`)) ?? '', /permission denied|imutavel/);
    assert.match(recusa(() => comoApp(ids.orgA, ids.donoA, `DELETE FROM core.strategy_plan_metricas WHERE plan_id = '${c.plano}'`)) ?? '', /permission denied/);
  });

  it('isolamento: a organização B não grava métrica no plano da A, nem apontando para a execução da A', () => {
    const a = cenario();
    const b = cenario(ids.semB, ids.cliB);
    assert.match(recusa(() => nota(ids.orgB, a)) ?? '', /row-level security|violates|foreign key/);
    assert.match(recusa(() => nota(ids.orgB, { ...b, execucao: a.execucao })) ?? '', /row-level security|violates|foreign key/);
    assert.match(recusa(() => uso(ids.orgA, { ...a, cli: ids.cliB })) ?? '', /row-level security|violates|foreign key/);
    assert.match(nota(ids.orgB, b), /^ok$/);
    assert.equal(dono(`SELECT count(*) FROM core.strategy_plan_metricas WHERE organization_id = '${ids.orgB}' AND plan_id = '${a.plano}'`), '0');
  });

  it('o operador com papel proprietário lê o resumo por plano; o expurgo do cliente leva as métricas', () => {
    const c = cenario();
    nota(ids.orgA, c, 8);
    nota(ids.orgA, c, 6, 'redator', 'checador_de_promessas');
    uso(ids.orgA, c, 1000);
    const resumo = dono(`SELECT round(avg(nota), 1) || '|' || coalesce(sum(tokens_entrada + tokens_saida), 0) FROM core.strategy_plan_metricas WHERE plan_id = '${c.plano}'`);
    assert.equal(resumo, '7.0|1200');
    const cli = cliente(ids.orgA, 'cli-expurgo');
    const d = cenario(ids.semA, cli);
    nota(ids.orgA, d);
    assert.equal(dono(`SELECT count(*) FROM core.strategy_plan_metricas WHERE client_id = '${cli}'`), '1');
    dono(`DELETE FROM core.clients WHERE id = '${cli}' RETURNING id`);
    assert.equal(dono(`SELECT count(*) FROM core.strategy_plan_metricas WHERE client_id = '${cli}'`), '0');
  });

  it('o SQL do repositório (sem RETURNING nem ON CONFLICT) funciona sem permissão de leitura; a nota repetida é violação de unicidade que o código trata como já registrada', () => {
    const c = cenario();
    const gravar = (valor) =>
      comoWorker(
        ids.orgA,
        `INSERT INTO core.strategy_plan_metricas (organization_id, client_id, plan_id, version_id, execution_id, tipo, comite, membro, nota)
         SELECT v.organization_id, v.client_id, v.plan_id, v.id, '${c.execucao.id}'::uuid, 'nota_de_membro', 'redator'::text, 'redator'::text, ${valor}::numeric
           FROM core.strategy_plan_versions v
          WHERE v.id = '${c.versao}' AND v.organization_id = '${ids.orgA}' AND v.plan_id = '${c.plano}'; SELECT 'ok';`,
      );
    assert.equal(gravar(6), 'ok');
    assert.match(recusa(() => gravar(9)) ?? '', /23505|duplicate key|strategy_plan_metricas_nota_unica/);
    assert.equal(dono(`SELECT string_agg(nota::text, ',') FROM core.strategy_plan_metricas WHERE plan_id = '${c.plano}'`), '6.0');
  });
});
