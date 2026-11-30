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
const { comoWorker } = await import('@/shared/db/client.ts');
const { issueSession } = await import('@/modules/identity/domain/session.ts');
const { createMercadoRepository } = await import('@/modules/market/infrastructure/mercadoRepository.ts');

const repo = createMercadoRepository();
const sufixo = randomBytes(4).toString('hex');
const PRIVADO = 'META_SECRETA_9000';
const LENTES = ['cliente', 'audiencia', 'concorrencia', 'canais', 'setor', 'regulacao'];

const noWorker = (trabalho) => comoWorker(trabalho);
const como = (usuario, trabalho) => {
  process.env.TESTE_SESSAO_DO_CENARIO = issueSession(usuario, process.env.TRIA_SESSION_SECRET, Date.now());
  return trabalho();
};
const recusa = async (trabalho) => {
  try {
    await trabalho();
    return null;
  } catch (falha) {
    return String(falha.message ?? falha);
  }
};

const criadas = { orgs: [], usuarios: [] };

async function org(nome) {
  const [linha] = await dono`INSERT INTO core.organizations (name, slug, type) VALUES (${`Mercado ${nome} ${sufixo}`}, ${`mercado-svc-${nome}-${sufixo}`}, 'agency') RETURNING id`;
  criadas.orgs.push(linha.id);
  return linha.id;
}
async function cliente(organizacao, nome) {
  const [linha] = await dono`INSERT INTO core.clients (organization_id, name, segment, business_model) VALUES (${organizacao}, ${`${nome} ${sufixo}`}, 'Segmento do cadastro', 'leads') RETURNING id`;
  return linha.id;
}
async function usuario(nome) {
  const [linha] = await dono`INSERT INTO core.users (email, name) VALUES (${`mercado-svc-${nome}-${sufixo}@tria.local`}, ${nome}) RETURNING id`;
  criadas.usuarios.push(linha.id);
  return linha.id;
}
async function membro(organizacao, quem, papel) {
  const [linha] = await dono`INSERT INTO core.members (organization_id, user_id, role) VALUES (${organizacao}, ${quem}, ${papel}) RETURNING id`;
  return linha.id;
}

const novoAchado = (extra = {}) => ({
  lente: 'concorrencia',
  nivel: 'meso',
  tipo: 'posicionamento',
  entidade: 'Padaria Rival',
  titulo: 'Posicionamento premium',
  resumo: 'Posiciona-se como padaria artesanal.',
  trecho: 'Padaria artesanal desde 1990',
  fonteUrl: 'https://www.exemplo.com.br/rival',
  fonteNome: 'Exemplo',
  fonteDominio: 'exemplo.com.br',
  classeDaFonte: 'aberta',
  publicadoEm: '2026-10-01',
  observadoEm: new Date().toISOString().slice(0, 10),
  validoAte: new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10),
  nota: 'C',
  ...extra,
});

const lenteProcessada = (lente, achados, extra = {}) => ({
  lente,
  achados,
  buscas: 3,
  descartadosSemFonte: 1,
  descartadosPessoa: 0,
  descartadosInvalidos: 0,
  tokensEntrada: 1000,
  tokensSaida: 400,
  falhou: false,
  ...extra,
});

try {
  const orgA = await org('a');
  const orgB = await org('b');
  const cliA1 = await cliente(orgA, 'cli-a1');
  const cliA2 = await cliente(orgA, 'cli-a2');
  const cliB1 = await cliente(orgB, 'cli-b1');
  const donoA = await usuario('dono-a');
  const operadorA = await usuario('operador-a');
  const leitorA = await usuario('leitor-a');
  const recortadoA = await usuario('recortado-a');
  const donoB = await usuario('dono-b');
  await membro(orgA, donoA, 'owner');
  await membro(orgA, operadorA, 'operator');
  await membro(orgA, leitorA, 'viewer');
  const idRecortado = await membro(orgA, recortadoA, 'operator');
  await dono`INSERT INTO core.member_clients (member_id, client_id) VALUES (${idRecortado}, ${cliA2}) RETURNING 1`;
  await membro(orgB, donoB, 'owner');
  await dono`INSERT INTO core.ai_settings (organization_id, pesquisa_ligada, pesquisa_max_dossies_por_dia, enabled) VALUES (${orgA}, true, 5, true) RETURNING 1`;

  const escopoA1 = { organizationId: orgA, clientId: cliA1 };
  const escopoA2 = { organizationId: orgA, clientId: cliA2 };
  const escopoB1 = { organizationId: orgB, clientId: cliB1 };

  assert.deepEqual(await noWorker(() => repo.lerConfiguracao(orgA)), { ligada: true, maxBuscasPorDossie: 30, maxTokensPorDossie: 300000, maxDossiesPorDia: 5, ttlDias: 30 });
  assert.equal((await noWorker(() => repo.lerConfiguracao(orgB))).ligada, false);

  const desligada = await como(donoB, () => repo.solicitar(escopoB1, LENTES));
  assert.deepEqual(desligada, { ok: false, motivo: 'desligada' });

  const fora = await como(operadorA, () => repo.solicitar({ organizationId: orgA, clientId: cliB1 }, LENTES));
  assert.deepEqual(fora, { ok: false, motivo: 'cliente_inexistente' });

  const leitor = await recusa(() => como(leitorA, () => repo.solicitar(escopoA1, LENTES)));
  assert.match(leitor ?? '', /owner, admin ou operator/);

  const solicitada = await como(operadorA, () => repo.solicitar(escopoA1, LENTES));
  assert.equal(solicitada.ok, true);
  const run1 = solicitada.execucao;
  assert.equal(run1.estado, 'pendente');
  assert.equal(run1.versao, 1);
  assert.deepEqual(run1.lentes, LENTES);
  assert.deepEqual(run1.lentesConcluidas, []);
  assert.equal(run1.buscas, 0);

  assert.deepEqual(await como(operadorA, () => repo.solicitar(escopoA1, LENTES)), { ok: false, motivo: 'ja_em_andamento' });

  const concorrentes = await Promise.all([1, 2, 3].map(() => como(operadorA, () => repo.solicitar(escopoA1, ['setor'])))).then((r) => r.map((x) => x.motivo));
  assert.deepEqual(concorrentes, ['ja_em_andamento', 'ja_em_andamento', 'ja_em_andamento']);

  await dono`UPDATE core.ai_settings SET pesquisa_max_dossies_por_dia = 1 WHERE organization_id = ${orgA} RETURNING 1`;
  assert.deepEqual(await como(operadorA, () => repo.solicitar(escopoA2, ['setor'])), { ok: false, motivo: 'teto_do_dia' });
  await dono`UPDATE core.ai_settings SET pesquisa_max_dossies_por_dia = 5 WHERE organization_id = ${orgA} RETURNING 1`;

  const pendentes = await noWorker(() => repo.descobrirPendentes(50));
  assert.ok(pendentes.some((p) => p.id === run1.id && p.organizationId === orgA && p.clientId === cliA1));
  assert.deepEqual(Object.keys(pendentes[0]).sort(), ['clientId', 'id', 'organizationId']);
  assert.equal(await recusa(() => como(operadorA, () => repo.descobrirPendentes(5))) !== null, true);

  const disputa = await Promise.all([1, 2, 3, 4].map(() => noWorker(() => repo.reivindicar(orgA, run1.id, { leaseMs: 60_000 }))));
  const vencedoras = disputa.filter((r) => r !== null);
  assert.equal(vencedoras.length, 1);
  assert.equal(vencedoras[0].tipo, 'reivindicada');
  assert.equal(vencedoras[0].execucao.estado, 'em_andamento');
  assert.ok(vencedoras[0].execucao.iniciadaEm instanceof Date);
  assert.equal((await noWorker(() => repo.descobrirPendentes(50))).some((p) => p.id === run1.id), false);

  await dono`UPDATE core.market_research_runs SET lease_ate = now() - interval '1 second' WHERE id = ${run1.id} RETURNING 1`;
  assert.equal((await noWorker(() => repo.descobrirPendentes(50))).some((p) => p.id === run1.id), true);
  const retomada = await noWorker(() => repo.reivindicar(orgA, run1.id, { leaseMs: 60_000 }));
  assert.equal(retomada.tipo, 'reivindicada');
  assert.equal(await noWorker(() => repo.reivindicar(orgB, run1.id, { leaseMs: 60_000 })), null);

  await dono`INSERT INTO core.client_context_entries (organization_id, client_id, section, field_key, value, review) VALUES
    (${orgA}, ${cliA1}, 'empresa', 'nome_empresa', '"Padaria Boa"'::jsonb, 'confirmado'),
    (${orgA}, ${cliA1}, 'empresa', 'segmento', '"Alimentação"'::jsonb, 'confirmado'),
    (${orgA}, ${cliA1}, 'empresa', 'site', '"https://padariaboa.com.br"'::jsonb, 'confirmado'),
    (${orgA}, ${cliA1}, 'empresa', 'cidade', '"Recife"'::jsonb, 'sugerido'),
    (${orgA}, ${cliA1}, 'investimento', 'verba_mensal', ${JSON.stringify(PRIVADO)}::jsonb, 'confirmado'),
    (${orgA}, ${cliA1}, 'empresa', 'notas_internas', ${JSON.stringify(PRIVADO)}::jsonb, 'confirmado') RETURNING 1`;
  await dono`INSERT INTO core.client_context_items (organization_id, client_id, section, list_key, position, data, review) VALUES
    (${orgA}, ${cliA1}, 'mercado', 'concorrentes', 0, '{"nome":"Padaria Rival"}'::jsonb, 'confirmado'),
    (${orgA}, ${cliA1}, 'mercado', 'concorrentes', 1, '{"nome":"Rival Sugerida"}'::jsonb, 'sugerido'),
    (${orgA}, ${cliA1}, 'objetivos', 'metas', 0, ${JSON.stringify({ nome: PRIVADO })}::jsonb, 'confirmado') RETURNING 1`;
  const publico = await noWorker(() => repo.lerClientePublico(escopoA1));
  assert.equal(publico.setor, 'Alimentação');
  assert.equal(publico.praca, undefined);
  assert.deepEqual(publico.concorrentes, ['Padaria Rival']);
  assert.deepEqual(publico.produtos, []);
  assert.equal(publico.nomeFantasia, undefined);
  assert.equal(publico.site, undefined);
  assert.equal(publico.nomesParaOcultar.includes('Padaria Boa'), true);
  assert.equal(JSON.stringify(publico).includes(PRIVADO), false);
  const publicoDoOutro = await noWorker(() => repo.lerClientePublico(escopoA2));
  assert.equal(publicoDoOutro.setor, 'Segmento do cadastro');
  assert.equal(await noWorker(() => repo.lerClientePublico({ organizationId: orgB, clientId: cliA1 })), null);

  const primeiro = novoAchado();
  const segundo = novoAchado({ titulo: 'Preço público', tipo: 'preco_publico', fonteUrl: 'https://ibge.gov.br/dados', fonteDominio: 'ibge.gov.br', classeDaFonte: 'oficial', nota: 'A' });
  const comTelefone = novoAchado({ titulo: 'Ligue (81) 99999-9999', fonteUrl: 'https://exemplo.com.br/telefone' });
  const avanco = await noWorker(() => repo.gravarLente(orgA, run1.id, lenteProcessada('concorrencia', [primeiro, segundo, primeiro, comTelefone], { descartadosPessoa: 2 }), { leaseMs: 90_000 }));
  assert.equal(avanco.criados, 2);
  assert.equal(avanco.repetidos, 1);
  assert.equal(avanco.recusadosPeloBanco, 1);
  assert.deepEqual(
    [avanco.execucao.buscas, avanco.execucao.achados, avanco.execucao.descartadosSemFonte, avanco.execucao.descartadosPessoa, avanco.execucao.descartadosInvalidos, avanco.execucao.tokensEntrada, avanco.execucao.tokensSaida],
    [3, 2, 1, 2, 1, 1000, 400],
  );
  assert.deepEqual(avanco.execucao.lentesConcluidas, ['concorrencia']);
  assert.equal(avanco.execucao.estado, 'em_andamento');
  assert.equal(await noWorker(() => repo.gravarLente(orgA, run1.id, lenteProcessada('concorrencia', [primeiro]), { leaseMs: 90_000 })), null);
  const restanteDaTrava = (await dono`SELECT extract(epoch FROM lease_ate - now())::float8 AS restante FROM core.market_research_runs WHERE id = ${run1.id}`)[0].restante;
  assert.ok(restanteDaTrava > 60 && restanteDaTrava <= 90, `trava renovada com o intervalo da reivindicação, restante ${restanteDaTrava}`);
  assert.equal((await noWorker(() => repo.descobrirPendentes(50))).some((p) => p.id === run1.id), false);

  const falha = await noWorker(() => repo.gravarLente(orgA, run1.id, lenteProcessada('setor', [], { falhou: true, buscas: 0, tokensEntrada: 0, tokensSaida: 0, descartadosSemFonte: 0, codigoDaFalha: 'sem_fonte_verificavel' }), { leaseMs: 90_000 }));
  assert.deepEqual(falha.execucao.lentesComFalha, ['setor']);
  assert.equal(falha.execucao.erroDeLente, 'sem_fonte_verificavel');
  assert.deepEqual(falha.execucao.lentesConcluidas, ['concorrencia']);

  assert.notEqual((await dono`SELECT lease_ate FROM core.market_research_runs WHERE id = ${run1.id}`)[0].lease_ate, null);
  await noWorker(() => repo.liberarTrava(orgB, run1.id));
  assert.notEqual((await dono`SELECT lease_ate FROM core.market_research_runs WHERE id = ${run1.id}`)[0].lease_ate, null);
  await noWorker(() => repo.liberarTrava(orgA, run1.id));
  assert.deepEqual((await dono`SELECT estado, lease_ate FROM core.market_research_runs WHERE id = ${run1.id}`)[0], { estado: 'em_andamento', lease_ate: null });
  assert.equal((await noWorker(() => repo.descobrirPendentes(50))).some((p) => p.id === run1.id), true);

  const parcial = await noWorker(() => repo.encerrar(orgA, run1.id, 'parcial', 'lente_falhou'));
  assert.equal(parcial.estado, 'parcial');
  assert.equal(parcial.erro, 'lente_falhou');
  assert.equal((await dono`SELECT lease_ate FROM core.market_research_runs WHERE id = ${run1.id}`)[0].lease_ate, null);
  await dono`UPDATE core.market_research_runs SET lease_ate = now() + interval '1 hour' WHERE id = ${run1.id} RETURNING 1`;
  await noWorker(() => repo.liberarTrava(orgA, run1.id));
  assert.equal((await dono`SELECT estado, lease_ate IS NOT NULL AS com_trava FROM core.market_research_runs WHERE id = ${run1.id}`)[0].com_trava, true);
  await dono`UPDATE core.market_research_runs SET lease_ate = NULL WHERE id = ${run1.id} RETURNING 1`;
  assert.ok(parcial.concluidaEm instanceof Date);
  assert.equal(await noWorker(() => repo.encerrar(orgA, run1.id, 'concluida', null)), null);
  assert.equal(await noWorker(() => repo.reivindicar(orgA, run1.id, { leaseMs: 60_000 })), null);
  assert.equal(await noWorker(() => repo.gravarLente(orgA, run1.id, lenteProcessada('canais', []), { leaseMs: 90_000 })), null);

  const solicitada2 = await como(operadorA, () => repo.solicitar(escopoA1, ['concorrencia']));
  assert.equal(solicitada2.ok, true);
  assert.equal(solicitada2.execucao.versao, 2);
  const run2 = solicitada2.execucao;
  await noWorker(() => repo.reivindicar(orgA, run2.id, { leaseMs: 60_000 }));
  const repetida = await noWorker(() => repo.gravarLente(orgA, run2.id, lenteProcessada('concorrencia', [primeiro, segundo]), { leaseMs: 90_000 }));
  assert.equal(repetida.criados, 0);
  assert.equal(repetida.repetidos, 2);
  assert.equal(repetida.execucao.achados, 0);
  const total = await dono`SELECT count(*)::int AS n FROM core.client_market_findings WHERE client_id = ${cliA1}`;
  assert.equal(total[0].n, 2);
  await noWorker(() => repo.encerrar(orgA, run2.id, 'concluida', null));
  await dono`UPDATE core.market_research_runs SET lease_ate = now() + interval '1 hour' WHERE id = ${run2.id} RETURNING 1`;
  await noWorker(() => repo.liberarTrava(orgA, run2.id));
  assert.deepEqual((await dono`SELECT estado, lease_ate IS NOT NULL AS com_trava FROM core.market_research_runs WHERE id = ${run2.id}`)[0], { estado: 'concluida', com_trava: true });
  await dono`UPDATE core.market_research_runs SET lease_ate = NULL WHERE id = ${run2.id} RETURNING 1`;

  const lista = await como(leitorA, () => repo.listarAchados(escopoA1));
  assert.equal(lista.length, 2);
  assert.deepEqual(lista.map((a) => a.nota).sort(), ['A', 'C']);
  assert.equal(lista.every((a) => a.runId === run1.id && a.nivel === 'meso'), true);
  assert.equal(lista.find((a) => a.nota === 'A').classeDaFonte, 'oficial');
  assert.equal(lista.find((a) => a.nota === 'C').publicadoEm, '2026-10-01');
  assert.match((await recusa(() => como(donoB, () => repo.listarAchados(escopoA1)))) ?? '', /sem vínculo vivo/);
  assert.equal((await como(donoB, () => repo.listarAchados(escopoB1))).length, 0);
  assert.equal((await como(recortadoA, () => repo.listarAchados(escopoA1))).length, 0);
  assert.equal((await como(donoA, () => repo.ultimaExecucao(escopoA1))).versao, 2);
  assert.match((await recusa(() => como(donoB, () => repo.ultimaExecucao(escopoA1)))) ?? '', /sem vínculo vivo/);

  const alvo = lista.find((a) => a.nota === 'C');
  const leitorArquiva = await recusa(() => como(leitorA, () => repo.arquivarAchado(escopoA1, alvo.id)));
  assert.match(leitorArquiva ?? '', /owner, admin ou operator/);
  assert.match((await recusa(() => como(donoB, () => repo.arquivarAchado(escopoA1, alvo.id)))) ?? '', /sem vínculo vivo/);
  assert.equal(await como(donoB, () => repo.arquivarAchado({ organizationId: orgB, clientId: cliB1 }, alvo.id)), null);
  assert.equal(await como(recortadoA, () => repo.arquivarAchado(escopoA1, alvo.id)), null);
  const semUsuario = await recusa(() => noWorker(() => repo.arquivarAchado(escopoA1, alvo.id)));
  assert.match(semUsuario ?? '', /owner, admin ou operator/);

  const arquivado = await como(operadorA, () => repo.arquivarAchado(escopoA1, alvo.id));
  assert.equal(arquivado.id, alvo.id);
  assert.equal(await como(operadorA, () => repo.arquivarAchado(escopoA1, alvo.id)), null);
  assert.equal((await como(leitorA, () => repo.listarAchados(escopoA1))).length, 1);

  const run3 = await como(donoA, () => repo.solicitar(escopoA1, ['concorrencia']));
  await noWorker(() => repo.reivindicar(orgA, run3.execucao.id, { leaseMs: 60_000 }));
  const naoRecria = await noWorker(() => repo.gravarLente(orgA, run3.execucao.id, lenteProcessada('concorrencia', [primeiro]), { leaseMs: 90_000 }));
  assert.equal(naoRecria.criados, 0);
  assert.equal(naoRecria.repetidos, 1);
  assert.equal((await como(leitorA, () => repo.listarAchados(escopoA1))).length, 1);

  assert.deepEqual(await como(recortadoA, () => repo.solicitar(escopoA2, ['setor'])), { ok: false, motivo: 'desligada' });

  await noWorker(() => repo.encerrar(orgA, run3.execucao.id, 'concluida', null));
  const ontem = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const run3b = await como(donoA, () => repo.solicitar(escopoA1, ['concorrencia']));
  assert.equal(run3b.ok, true);
  await noWorker(() => repo.reivindicar(orgA, run3b.execucao.id, { leaseMs: 60_000 }));
  const variante = novoAchado({ fonteUrl: 'HTTPS://WWW.Exemplo.com.br/rival/?utm_source=x#topo', observadoEm: ontem, validoAte: novoAchado().validoAte });
  const inedito = novoAchado({ titulo: 'Outro fato', fonteUrl: 'https://novo.exemplo.com.br/fato', observadoEm: ontem });
  const ordenado = novoAchado({ titulo: 'Ordem dos parametros', fonteUrl: 'https://www.Exemplo.com.br/x/?b=2&a=1&fbclid=z&utm_source=y&ref=home', observadoEm: ontem });
  const outroDia = await noWorker(() => repo.gravarLente(orgA, run3b.execucao.id, lenteProcessada('concorrencia', [variante, inedito, ordenado]), { leaseMs: 90_000 }));
  assert.equal(outroDia.criados, 2);
  assert.equal(outroDia.repetidos, 1);
  const gravadosDoArquivado = await dono`SELECT count(*)::int AS n FROM core.client_market_findings WHERE client_id = ${cliA1} AND lente = 'concorrencia' AND fonte_url_normalizada = 'https://exemplo.com.br/rival'`;
  assert.equal(gravadosDoArquivado[0].n, 1);
  assert.equal((await dono`SELECT fonte_url_normalizada FROM core.client_market_findings WHERE client_id = ${cliA1} AND titulo = 'Ordem dos parametros'`)[0].fonte_url_normalizada, 'https://exemplo.com.br/x?a=1&b=2');
  assert.equal((await dono`SELECT fonte_url_normalizada FROM core.client_market_findings WHERE client_id = ${cliA1} AND fonte_url = 'https://novo.exemplo.com.br/fato'`)[0].fonte_url_normalizada, 'https://novo.exemplo.com.br/fato');
  await noWorker(() => repo.encerrar(orgA, run3b.execucao.id, 'concluida', null));

  const orgC = await org('c');
  const donoC = await usuario('dono-c');
  await membro(orgC, donoC, 'owner');
  await dono`INSERT INTO core.ai_settings (organization_id, pesquisa_ligada, pesquisa_max_dossies_por_dia, enabled) VALUES (${orgC}, true, 50, true) RETURNING 1`;
  const clientesC = [];
  for (const nome of ['c1', 'c2', 'c3', 'c4', 'c5']) clientesC.push(await cliente(orgC, nome));

  await dono`UPDATE core.ai_settings SET pesquisa_max_dossies_por_dia = 2 WHERE organization_id = ${orgC} RETURNING 1`;
  const disputaDoDia = await Promise.all(clientesC.map((clientId) => como(donoC, () => repo.solicitar({ organizationId: orgC, clientId }, ['setor']))));
  assert.equal(disputaDoDia.filter((r) => r.ok).length, 2);
  assert.equal(disputaDoDia.filter((r) => !r.ok && r.motivo === 'teto_do_dia').length, 3);
  assert.equal((await dono`SELECT count(*)::int AS n FROM core.market_research_runs WHERE organization_id = ${orgC}`)[0].n, 2);

  await dono`UPDATE core.market_research_runs SET estado = 'falhou', erro = 'teste' WHERE organization_id = ${orgC} RETURNING 1`;
  await dono`DELETE FROM core.market_research_runs WHERE organization_id = ${orgC} RETURNING 1`;
  await dono`UPDATE core.ai_settings SET pesquisa_max_dossies_por_dia = 3 WHERE organization_id = ${orgC} RETURNING 1`;
  const pendentesC = [];
  for (const clientId of clientesC) pendentesC.push((await dono`INSERT INTO core.market_research_runs (organization_id, client_id, lentes) VALUES (${orgC}, ${clientId}, ARRAY['setor']) RETURNING id`)[0].id);
  const disputaDeInicio = await Promise.all(pendentesC.map((id) => noWorker(() => repo.reivindicar(orgC, id, { leaseMs: 60_000 }))));
  assert.equal(disputaDeInicio.filter((r) => r?.tipo === 'reivindicada').length, 3);
  assert.equal(disputaDeInicio.filter((r) => r?.tipo === 'recusada' && r.motivo === 'teto_do_dia').length, 2);

  await dono`UPDATE core.ai_settings SET pesquisa_max_dossies_por_dia = 50 WHERE organization_id = ${orgC} RETURNING 1`;
  const emAndamento = disputaDeInicio.filter((r) => r?.tipo === 'reivindicada').map((r) => r.execucao);
  assert.equal(emAndamento.every((e) => e.estado === 'em_andamento'), true);
  assert.equal((await dono`SELECT tentativas FROM core.market_research_runs WHERE id = ${emAndamento[0].id}`)[0].tentativas, 1);
  await noWorker(() => repo.gravarLente(orgC, emAndamento[0].id, lenteProcessada('setor', []), { leaseMs: 90_000 }));
  assert.equal((await dono`SELECT tentativas FROM core.market_research_runs WHERE id = ${emAndamento[0].id}`)[0].tentativas, 0);

  const semProgresso = emAndamento[1].id;
  for (let volta = 2; volta <= 5; volta += 1) {
    await dono`UPDATE core.market_research_runs SET lease_ate = now() - interval '1 second' WHERE id = ${semProgresso} RETURNING 1`;
    const retomada5 = await noWorker(() => repo.reivindicar(orgC, semProgresso, { leaseMs: 60_000 }));
    assert.equal(retomada5.tipo, 'reivindicada');
    assert.equal((await dono`SELECT tentativas FROM core.market_research_runs WHERE id = ${semProgresso}`)[0].tentativas, volta);
  }
  await dono`UPDATE core.market_research_runs SET lease_ate = now() - interval '1 second' WHERE id = ${semProgresso} RETURNING 1`;
  assert.equal((await noWorker(() => repo.descobrirPendentes(50))).some((p) => p.id === semProgresso), true);
  const esgotada = await noWorker(() => repo.reivindicar(orgC, semProgresso, { leaseMs: 60_000 }));
  assert.deepEqual(esgotada, { tipo: 'recusada', motivo: 'tentativas_esgotadas' });
  assert.deepEqual((await dono`SELECT estado, erro, tentativas FROM core.market_research_runs WHERE id = ${semProgresso}`)[0], { estado: 'falhou', erro: 'tentativas_esgotadas', tentativas: 6 });
  assert.equal((await noWorker(() => repo.descobrirPendentes(50))).some((p) => p.id === semProgresso), false);
  await dono`UPDATE core.market_research_runs SET tentativas = 6 WHERE id = ${emAndamento[2].id} RETURNING 1`;
  await dono`UPDATE core.market_research_runs SET lease_ate = now() - interval '1 second' WHERE id = ${emAndamento[2].id} RETURNING 1`;
  assert.equal((await noWorker(() => repo.descobrirPendentes(50))).some((p) => p.id === emAndamento[2].id), false);

  const usoParcial = await noWorker(() => repo.encerrar(orgC, emAndamento[0].id, 'falhou', 'pedido_invalido', { buscas: 4, tokensEntrada: 250, tokensSaida: 30 }));
  assert.deepEqual([usoParcial.buscas, usoParcial.tokensEntrada, usoParcial.tokensSaida], [3 + 4, 1000 + 250, 400 + 30]);
  await dono`UPDATE core.market_research_runs SET lease_ate = now() + interval '1 hour' WHERE id = ${emAndamento[0].id} RETURNING 1`;
  await noWorker(() => repo.liberarTrava(orgC, emAndamento[0].id));
  assert.deepEqual((await dono`SELECT estado, lease_ate IS NOT NULL AS com_trava FROM core.market_research_runs WHERE id = ${emAndamento[0].id}`)[0], { estado: 'falhou', com_trava: true });
  await dono`UPDATE core.market_research_runs SET lease_ate = NULL WHERE id = ${emAndamento[0].id} RETURNING 1`;

  const run4B = (await dono`INSERT INTO core.market_research_runs (organization_id, client_id, lentes) VALUES (${orgB}, ${cliB1}, ARRAY['setor']) RETURNING id`)[0].id;
  const recusada = await noWorker(() => repo.reivindicar(orgB, run4B, { leaseMs: 60_000 }));
  assert.deepEqual(recusada, { tipo: 'recusada', motivo: 'desligada' });
  const estadoB = (await dono`SELECT estado, erro FROM core.market_research_runs WHERE id = ${run4B}`)[0];
  assert.deepEqual(estadoB, { estado: 'falhou', erro: 'pesquisa_desligada' });

  await dono`UPDATE core.ai_settings SET pesquisa_max_dossies_por_dia = 1 WHERE organization_id = ${orgA} RETURNING 1`;
  const run5 = (await dono`INSERT INTO core.market_research_runs (organization_id, client_id, lentes) VALUES (${orgA}, ${cliA2}, ARRAY['setor']) RETURNING id`)[0].id;
  const tetoNoWorker = await noWorker(() => repo.reivindicar(orgA, run5, { leaseMs: 60_000 }));
  assert.deepEqual(tetoNoWorker, { tipo: 'recusada', motivo: 'teto_do_dia' });
  assert.equal((await dono`SELECT erro FROM core.market_research_runs WHERE id = ${run5}`)[0].erro, 'teto_de_dossies_do_dia');

  console.log('cenario ok');
} catch (falha) {
  console.error(falha);
  process.exitCode = 1;
} finally {
  for (const organizacao of criadas.orgs) {
    try {
      psqlComoDono(`DELETE FROM core.client_market_findings WHERE organization_id = '${organizacao}'; DELETE FROM core.market_research_runs WHERE organization_id = '${organizacao}';`);
    } catch {
      continue;
    }
  }
  process.exit(process.exitCode ?? 0);
}
