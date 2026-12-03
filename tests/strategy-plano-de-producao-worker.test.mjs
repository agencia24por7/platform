import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { BASE, appIsUp, workerHeaders } from './helpers.mjs';
import { PG_CONTAINER } from './apoio/pgContainer.mjs';
import { criarSemeadorDeEstrategia, dono } from './apoio/semearEstrategia.mjs';

const sufixo = randomBytes(4).toString('hex');

const disponibilidade = await (async () => {
  try {
    const existe = dono("SELECT to_regclass('core.strategy_production_plans') IS NOT NULL");
    if (existe !== 't') return `container ${PG_CONTAINER} sem a migração 0154 aplicada`;
  } catch (falha) {
    return `Postgres do container ${PG_CONTAINER} indisponível (${String(falha.message).split('\n')[0]})`;
  }
  return (await appIsUp()) ? null : 'App fora do ar';
})();

if (disponibilidade && process.env.CI) {
  describe('Plano de produção: rota do worker', () => {
    it('o app e o Postgres do harness precisam estar disponíveis no CI', () => {
      assert.fail(disponibilidade);
    });
  });
}

const pular = disponibilidade && !process.env.CI ? disponibilidade : disponibilidade ? true : false;
const fixtures = pular ? null : await import('../src/modules/strategy/domain/fixturesDeTeste.ts');

const trocarIds = (valor, organizacao, cliente) =>
  JSON.parse(JSON.stringify(valor).replaceAll(fixtures.ORGANIZACAO_ID, organizacao).replaceAll(fixtures.CLIENTE_ID, cliente));

describe('Plano de produção: rota do worker (ADR 0074)', { concurrency: false, skip: pular }, () => {
  const ids = {};
  const criadas = { orgs: [], clientes: [], usuarios: [] };

  before(() => {
    ids.org = dono(`INSERT INTO core.organizations (name, slug, type) VALUES ('Prod worker ${sufixo}', 'prod-worker-${sufixo}', 'agency') RETURNING id`);
    criadas.orgs.push(ids.org);
    ids.operador = dono(`INSERT INTO core.users (email, name) VALUES ('prod-worker-${sufixo}@tria.local', 'operator') RETURNING id`);
    criadas.usuarios.push(ids.operador);
    dono(`INSERT INTO core.members (organization_id, user_id, role) VALUES ('${ids.org}', '${ids.operador}', 'operator') RETURNING id`);
    ids.cli = dono(`INSERT INTO core.clients (organization_id, name, business_model) VALUES ('${ids.org}', 'Doceria Exemplo ${sufixo}', 'leads') RETURNING id`);
    criadas.clientes.push(ids.cli);
    const semear = criarSemeadorDeEstrategia({ org: ids.org, operador: ids.operador });
    ids.plano = semear.planoNovo(ids.cli);
    ids.versao = semear.versaoRascunho(ids.cli, ids.plano, trocarIds(fixtures.planoCompletoBruto(), ids.org, ids.cli));
    dono(`SET session_replication_role = replica; UPDATE core.strategy_plan_versions SET status = 'vigente' WHERE id = '${ids.versao}' RETURNING id`);
    dono(`INSERT INTO core.strategy_production_plans (organization_id, client_id, plan_id, version_id, numero, status, agent_run_id) VALUES ('${ids.org}', '${ids.cli}', '${ids.plano}', '${ids.versao}', 1, 'pendente', 'producao-worker-${sufixo}') RETURNING id`);
  });

  after(() => {
    const tentar = (sql) => {
      try {
        dono(sql);
      } catch {
        return;
      }
    };
    for (const id of criadas.clientes) tentar(`DELETE FROM core.clients WHERE id = '${id}'`);
    for (const id of criadas.usuarios) tentar(`DELETE FROM core.members WHERE user_id = '${id}'`);
    for (const id of criadas.usuarios) tentar(`DELETE FROM core.users WHERE id = '${id}'`);
    for (const id of criadas.orgs) tentar(`DELETE FROM core.organizations WHERE id = '${id}'`);
  });

  it('a rota do worker exige o token e, sem modelo configurado, encerra a geração com motivo da lista', async () => {
    const sem = await fetch(`${BASE}/api/v0/strategy/producao/avancar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(sem.status, 401);
    const resposta = await fetch(`${BASE}/api/v0/strategy/producao/avancar`, { method: 'POST', headers: workerHeaders(), body: JSON.stringify({ limite: 20 }) });
    assert.equal(resposta.status, 200);
    const corpo = await resposta.json();
    assert.deepEqual(Object.keys(corpo).sort(), ['adiadas', 'chamadas', 'codigos', 'encontradas', 'falhas', 'perdidas', 'prontas', 'reservadas']);
    const final = dono(`SELECT status || ':' || coalesce(erro_codigo, '') FROM core.strategy_production_plans WHERE plan_id = '${ids.plano}'`);
    assert.equal(final, 'falhou:ia_nao_configurada');
  });
});
