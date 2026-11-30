import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { register } from 'node:module';
import { donoPorDocker } from './bancoDeTeste.mjs';
import { psqlComoDono } from './psql.mjs';

register('../../src/shared/testing/aliasHooks.mjs', import.meta.url);
register('./stubsDoNext.mjs', import.meta.url);

Object.assign(process.env, {
  TRIA_WORKER_TOKEN: 'w'.repeat(40),
  TRIA_SESSION_SECRET: 's'.repeat(40),
  TRIA_APP_BASE_URL: 'http://localhost:3000',
  LOG_LEVEL: 'error',
});

const dono = donoPorDocker();
const { issueSession } = await import('@/modules/identity/domain/session.ts');
const { createModelosRepository } = await import('@/modules/ia/infrastructure/modelosRepository.ts');
const { createModelosService } = await import('@/modules/ia/application/modelosService.ts');

const repo = createModelosRepository();
const sufixo = randomBytes(4).toString('hex');
const PADRAO = { ligada: false, maxBuscasPorDossie: 30, maxTokensPorDossie: 300000, maxDossiesPorDia: 5, ttlDias: 30 };
const TETOS = { maxBuscasPorDossie: 12, maxTokensPorDossie: 40000, maxDossiesPorDia: 2, ttlDias: 20 };

const como = (usuario, trabalho) => {
  process.env.TESTE_SESSAO_DO_CENARIO = issueSession(usuario, process.env.TRIA_SESSION_SECRET, Date.now());
  return trabalho();
};
const recusa = async (trabalho) => {
  try {
    await trabalho();
    return null;
  } catch (falha) {
    return String(falha.cause?.message ?? falha.message ?? falha);
  }
};

const criadas = { orgs: [], usuarios: [] };
async function org(nome) {
  const [linha] = await dono`INSERT INTO core.organizations (name, slug, type) VALUES (${`IA ${nome} ${sufixo}`}, ${`ia-pesq-${nome}-${sufixo}`}, 'agency') RETURNING id`;
  criadas.orgs.push(linha.id);
  return linha.id;
}
async function usuario(nome) {
  const [linha] = await dono`INSERT INTO core.users (email, name) VALUES (${`ia-pesq-${nome}-${sufixo}@tria.local`}, ${nome}) RETURNING id`;
  criadas.usuarios.push(linha.id);
  return linha.id;
}
async function membro(organizacao, quem, papel) {
  await dono`INSERT INTO core.members (organization_id, user_id, role) VALUES (${organizacao}, ${quem}, ${papel}) RETURNING 1`;
}

try {
  const orgA = await org('a');
  const orgB = await org('b');
  const donoA = await usuario('dono-a');
  const adminA = await usuario('admin-a');
  const operadorA = await usuario('operador-a');
  const adminB = await usuario('admin-b');
  await membro(orgA, donoA, 'owner');
  await membro(orgA, adminA, 'admin');
  await membro(orgA, operadorA, 'operator');
  await membro(orgB, adminB, 'admin');

  assert.deepEqual(await como(donoA, () => repo.configuracaoDePesquisa(orgA)), PADRAO);

  await como(adminA, () => repo.salvarPesquisaLigada(orgA, true, adminA));
  assert.deepEqual(await como(donoA, () => repo.configuracaoDePesquisa(orgA)), { ...PADRAO, ligada: true });
  assert.equal((await dono`SELECT enabled FROM core.ai_settings WHERE organization_id = ${orgA}`)[0].enabled, true);

  assert.match(await recusa(() => como(operadorA, () => repo.salvarPesquisaLigada(orgA, false, operadorA))), /exige papel owner ou admin/);
  assert.equal((await como(donoA, () => repo.configuracaoDePesquisa(orgA))).ligada, true);

  assert.match(await recusa(() => como(adminA, () => repo.salvarTetosDePesquisa(orgA, TETOS, adminA))), /só o owner muda os tetos/);
  assert.deepEqual(await como(donoA, () => repo.configuracaoDePesquisa(orgA)), { ...PADRAO, ligada: true });

  await como(donoA, () => repo.salvarTetosDePesquisa(orgA, TETOS, donoA));
  assert.deepEqual(await como(donoA, () => repo.configuracaoDePesquisa(orgA)), { ligada: true, ...TETOS });

  await como(adminA, () => repo.salvarPesquisaLigada(orgA, false, adminA));
  assert.deepEqual(await como(donoA, () => repo.configuracaoDePesquisa(orgA)), { ligada: false, ...TETOS });

  await como(donoA, () => repo.salvarTetos(orgA, { chamadasPorDia: 77, tokensPorDia: 7777 }, donoA));
  const apos = (await dono`SELECT daily_calls, pesquisa_ttl_dias, pesquisa_max_buscas_por_dossie FROM core.ai_settings WHERE organization_id = ${orgA}`)[0];
  assert.deepEqual(apos, { daily_calls: 77, pesquisa_ttl_dias: 20, pesquisa_max_buscas_por_dossie: 12 });

  const foraDaFaixa = await recusa(() => como(donoA, () => repo.salvarTetosDePesquisa(orgA, { ...TETOS, ttlDias: 91 }, donoA)));
  assert.match(foraDaFaixa, /pesquisa_ttl_dias_check/);

  assert.deepEqual(await como(adminB, () => repo.configuracaoDePesquisa(orgB)), PADRAO);
  assert.match(await recusa(() => como(adminB, () => repo.configuracaoDePesquisa(orgA))), /./);
  assert.match(await recusa(() => como(adminB, () => repo.salvarPesquisaLigada(orgA, true, adminB))), /./);
  assert.equal((await dono`SELECT pesquisa_ligada FROM core.ai_settings WHERE organization_id = ${orgA}`)[0].pesquisa_ligada, false);

  await como(adminB, () => repo.salvarPesquisaLigada(orgB, true, adminB));
  assert.deepEqual(await como(adminB, () => repo.configuracaoDePesquisa(orgB)), { ...PADRAO, ligada: true });
  assert.match(await recusa(() => como(adminB, () => repo.salvarTetosDePesquisa(orgB, TETOS, adminB))), /só o owner muda os tetos/);

  const servico = createModelosService({
    repositorio: repo,
    selador: { selar: async () => { throw new Error('nao usado'); }, abrir: async () => { throw new Error('nao usado'); } },
    catalogo: { listar: async () => { throw new Error('nao usado'); } },
    audit: { record: async () => undefined },
    fornecedores: ['anthropic'],
    tarefas: [],
  });
  const painel = await como(donoA, () => servico.painel({ organizationId: orgA, papelDeQuemAge: 'owner' }));
  assert.ok(painel.ok);
  assert.deepEqual(painel.value.pesquisa, { ligada: false, ...TETOS });

  console.log('cenario ok');
} catch (falha) {
  console.error(falha);
  process.exitCode = 1;
} finally {
  for (const organizacao of criadas.orgs) {
    try {
      psqlComoDono(`DELETE FROM core.ai_settings WHERE organization_id = '${organizacao}';`);
    } catch {
      continue;
    }
  }
  process.exit(process.exitCode ?? 0);
}
