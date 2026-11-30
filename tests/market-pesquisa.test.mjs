import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { PG_CONTAINER as CONTAINER } from './apoio/pgContainer.mjs';
import { psqlComoApp, psqlComoDono as dono, psqlComoWorker } from './apoio/psql.mjs';

const sufixo = randomBytes(4).toString('hex');
const ultimaLinha = (texto) => texto.split('\n').at(-1).trim();
const contexto = (organizacao, clientes, usuario) =>
  `SET app.organization_id = '${organizacao}'; SET app.client_ids = '${clientes}'; SET app.user_id = '${usuario ?? ''}'; `;
const comoApp = (organizacao, clientes, usuario, sql) => ultimaLinha(psqlComoApp(contexto(organizacao, clientes, usuario) + sql));
const comoWorker = (organizacao, clientes, sql) => ultimaLinha(psqlComoWorker(contexto(organizacao, clientes, '') + sql));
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
    const existe = dono("SELECT to_regclass('core.client_market_findings') IS NOT NULL");
    return existe === 't' ? null : `container ${CONTAINER} sem a migração 0156 aplicada`;
  } catch (falha) {
    return `Postgres do container ${CONTAINER} indisponível (${String(falha.message).split('\n')[0]})`;
  }
})();

if (disponibilidade && process.env.CI) {
  describe('Mercado: pesquisador (migração 0156)', () => {
    it('o Postgres do harness precisa estar disponível e migrado no CI', () => {
      assert.fail(disponibilidade);
    });
  });
}

const sql = (valor) => `'${String(valor).replace(/'/g, "''")}'`;
const NIVEL = { cliente: 'micro', audiencia: 'micro', concorrencia: 'meso', canais: 'meso', setor: 'macro', regulacao: 'macro' };
const AJUSTE_FONTE = /row-level security|fora do contexto da sessão|exige|só o worker/;

describe('Mercado: pesquisador (migração 0156)', { concurrency: false, skip: disponibilidade && !process.env.CI ? disponibilidade : disponibilidade ? true : false }, () => {
  const ids = {};
  const criadas = { orgs: [], clientes: [], usuarios: [] };

  const org = (nome) => {
    const id = dono(`INSERT INTO core.organizations (name, slug, type) VALUES ('Mercado ${nome} ${sufixo}', 'mercado-${nome}-${sufixo}', 'agency') RETURNING id`).split('\n')[0];
    criadas.orgs.push(id);
    return id;
  };
  const cliente = (organizacao, nome) => {
    const id = dono(`INSERT INTO core.clients (organization_id, name, business_model) VALUES ('${organizacao}', '${nome} ${sufixo}', 'leads') RETURNING id`).split('\n')[0];
    criadas.clientes.push(id);
    return id;
  };
  const usuario = (nome) => {
    const id = dono(`INSERT INTO core.users (email, name) VALUES ('mercado-${nome}-${sufixo}@tria.local', '${nome}') RETURNING id`).split('\n')[0];
    criadas.usuarios.push(id);
    return id;
  };
  const membro = (organizacao, quem, papel) => dono(`INSERT INTO core.members (organization_id, user_id, role) VALUES ('${organizacao}', '${quem}', '${papel}') RETURNING id`);

  const endereco = () => `https://fonte-${randomBytes(4).toString('hex')}.com.br/pesquisa`;
  const dia = (deslocamento) => dono(`SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date + ${deslocamento}`).split('\n')[0];

  const solicitar = (quem, extra = {}, escopo = {}) =>
    comoApp(
      escopo.sessao ?? ids.orgA, escopo.clientes ?? '*', quem,
      `INSERT INTO core.market_research_runs (organization_id, client_id, lentes) VALUES ('${extra.org ?? ids.orgA}', '${extra.cli ?? ids.cliA}', ARRAY['setor','concorrencia']) RETURNING id`,
    );

  const colunas = '(organization_id, client_id, run_id, lente, nivel, tipo, entidade, titulo, resumo, trecho, fonte_url, fonte_url_normalizada, fonte_nome, fonte_dominio, classe_da_fonte, publicado_em, observado_em, valido_ate, nota_evidencia)';
  const valores = (extra = {}) => {
    const lente = extra.lente ?? 'concorrencia';
    const v = {
      org: ids.orgA, cli: ids.cliA, run: ids.runA, lente, nivel: NIVEL[lente], tipo: 'posicionamento', entidade: 'Loja Exemplo Ltda',
      titulo: 'Concorrente reposiciona a marca', resumo: 'A empresa passou a comunicar preço baixo em todos os canais.', trecho: 'Preço baixo todo dia.',
      url: endereco(), fonte: 'Portal do Varejo', dominio: 'portaldovarejo.com.br', classe: 'imprensa', publicado: dia(-5), observado: dia(-2), valido: dia(28), nota: 'B', ...extra,
    };
    const nulo = (x, tratar) => (x === null || x === 'NULL' ? 'NULL' : tratar(x));
    return `('${v.org}', '${v.cli}', '${v.run}', ${sql(v.lente)}, ${sql(v.nivel)}, ${sql(v.tipo)}, ${nulo(v.entidade, sql)}, ${sql(v.titulo)}, ${sql(v.resumo)}, ${sql(v.trecho)}, ${sql(v.url)}, ${sql(v.normalizada ?? v.url)}, ${sql(v.fonte)}, ${sql(v.dominio)}, ${sql(v.classe)}, ${nulo(v.publicado, (x) => `'${x}'`)}, ${nulo(v.observado, (x) => `'${x}'`)}, ${nulo(v.valido, (x) => `'${x}'`)}, ${sql(v.nota)})`;
  };
  const achado = (extra = {}, escopo = {}) =>
    comoWorker(escopo.sessao ?? ids.orgA, escopo.clientes ?? '*', `INSERT INTO core.client_market_findings ${colunas} VALUES ${valores(extra)} RETURNING id`);
  const arquivar = (quem, id, org = ids.orgA) =>
    comoApp(org, '*', quem, `UPDATE core.client_market_findings SET arquivado_em = now() WHERE id = '${id}'`);

  before(() => {
    ids.orgA = org('a');
    ids.orgB = org('b');
    ids.cliA = cliente(ids.orgA, 'cli-a');
    ids.cliA2 = cliente(ids.orgA, 'cli-a2');
    ids.cliB = cliente(ids.orgB, 'cli-b');
    ids.dono = usuario('dono');
    ids.admin = usuario('admin');
    ids.operador = usuario('operador');
    ids.leitor = usuario('leitor');
    ids.donoB = usuario('dono-b');
    membro(ids.orgA, ids.dono, 'owner');
    membro(ids.orgA, ids.admin, 'admin');
    membro(ids.orgA, ids.operador, 'operator');
    membro(ids.orgA, ids.leitor, 'viewer');
    membro(ids.orgB, ids.donoB, 'owner');
    ids.runA = solicitar(ids.operador);
    ids.runA2 = solicitar(ids.operador, { cli: ids.cliA2 });
    ids.runB = comoApp(ids.orgB, '*', ids.donoB, `INSERT INTO core.market_research_runs (organization_id, client_id, lentes) VALUES ('${ids.orgB}', '${ids.cliB}', ARRAY['setor']) RETURNING id`);
  });

  after(() => {
    for (const id of criadas.clientes) dono(`DELETE FROM core.clients WHERE id = '${id}'`);
    for (const id of criadas.orgs) dono(`DELETE FROM core.ai_settings WHERE organization_id = '${id}'`);
    for (const id of criadas.usuarios) dono(`DELETE FROM core.members WHERE user_id = '${id}'`);
    for (const id of criadas.usuarios) dono(`DELETE FROM core.users WHERE id = '${id}'`);
    for (const id of criadas.orgs) dono(`DELETE FROM core.organizations WHERE id = '${id}'`);
  });

  describe('solicitação (market_research_runs)', () => {
    it('owner, admin e operator solicitam; viewer e sem usuário não; versão cresce por cliente', () => {
      for (const quem of [ids.dono, ids.admin]) assert.ok(solicitar(quem));
      assert.match(recusa(() => solicitar(ids.leitor)) ?? '', /exige papel owner, admin ou operator/);
      assert.match(recusa(() => solicitar('')) ?? '', /exige usuário na sessão/);
      assert.equal(dono(`SELECT string_agg(versao::text, ',' ORDER BY versao) FROM core.market_research_runs WHERE client_id = '${ids.cliA}'`), '1,2,3');
      assert.equal(dono(`SELECT string_agg(versao::text, ',') FROM core.market_research_runs WHERE client_id = '${ids.cliA2}'`), '1');
      const forcada = dono(`INSERT INTO core.market_research_runs (organization_id, client_id, versao, lentes) VALUES ('${ids.orgA}', '${ids.cliA2}', 1, ARRAY['setor']) RETURNING versao`).split('\n')[0];
      assert.equal(forcada, '2');
      assert.match(recusa(() => dono(`UPDATE core.market_research_runs SET versao = 1 WHERE id = '${ids.runA2}' OR (client_id = '${ids.cliA2}' AND versao = 2)`)) ?? '', /market_research_runs_versao_cliente/);
    });

    it('a solicitação nasce pendente, zerada e com o solicitante fixado pelo servidor', () => {
      const id = solicitar(ids.operador);
      assert.equal(dono(`SELECT estado = 'pendente' AND buscas = 0 AND achados = 0 AND concluida_em IS NULL AND solicitado_por = '${ids.operador}' AND lentes_concluidas = '{}' AND lentes_com_falha = '{}' AND lease_ate IS NULL AND tentativas = 0 FROM core.market_research_runs WHERE id = '${id}'`), 't');
    });

    it('o app só insere organization_id, client_id e lentes: forjar estado, contagens, lentes_concluidas, lentes_com_falha, lease_ate ou tentativas dá permission denied', () => {
      const forjados = {
        estado: "'concluida'", buscas: '99', achados: '99', solicitado_por: `'${ids.dono}'`, concluida_em: 'now()',
        lentes_concluidas: "ARRAY['setor']", lentes_com_falha: "ARRAY['setor']", lease_ate: "now() + interval '1 day'", tentativas: '5', descartados_invalidos: '9', erro_de_lente: "'sem_fonte_verificavel'",
      };
      const antes = dono(`SELECT count(*) FROM core.market_research_runs WHERE client_id = '${ids.cliA}'`);
      for (const [coluna, valor] of Object.entries(forjados)) {
        assert.match(
          recusa(() => comoApp(ids.orgA, '*', ids.operador, `INSERT INTO core.market_research_runs (organization_id, client_id, lentes, ${coluna}) VALUES ('${ids.orgA}', '${ids.cliA}', ARRAY['setor'], ${valor})`)) ?? '',
          /permission denied/,
          coluna,
        );
      }
      assert.equal(dono(`SELECT count(*) FROM core.market_research_runs WHERE client_id = '${ids.cliA}'`), antes);
    });

    it('lentes fora da lista fixa ou vazias são recusadas', () => {
      for (const lentes of ["ARRAY['politica']", "ARRAY[]::text[]", "ARRAY['setor','astrologia']"]) {
        assert.match(
          recusa(() => comoApp(ids.orgA, '*', ids.dono, `INSERT INTO core.market_research_runs (organization_id, client_id, lentes) VALUES ('${ids.orgA}', '${ids.cliA}', ${lentes})`)) ?? '',
          /violates check constraint "market_research_runs_lentes_check"/,
        );
      }
    });

    it('o app não atualiza nem apaga a execução; o worker só avança de estado', () => {
      assert.match(recusa(() => comoApp(ids.orgA, '*', ids.dono, `UPDATE core.market_research_runs SET estado = 'concluida' WHERE id = '${ids.runA}'`)) ?? '', /permission denied/);
      assert.match(recusa(() => comoApp(ids.orgA, '*', ids.dono, `DELETE FROM core.market_research_runs WHERE id = '${ids.runA}'`)) ?? '', /permission denied/);
      assert.match(recusa(() => comoWorker(ids.orgA, '*', `DELETE FROM core.market_research_runs WHERE id = '${ids.runA}'`)) ?? '', /permission denied/);
      assert.match(recusa(() => comoWorker(ids.orgA, '*', `UPDATE core.market_research_runs SET solicitado_por = NULL WHERE id = '${ids.runA}'`)) ?? '', /permission denied/);
      const id = solicitar(ids.dono);
      comoWorker(ids.orgA, '*', `UPDATE core.market_research_runs SET estado = 'em_andamento', iniciada_em = now(), buscas = 4 WHERE id = '${id}'`);
      assert.match(recusa(() => comoWorker(ids.orgA, '*', `UPDATE core.market_research_runs SET estado = 'pendente' WHERE id = '${id}'`)) ?? '', /só avança de estado/);
      comoWorker(ids.orgA, '*', `UPDATE core.market_research_runs SET estado = 'parcial', erro = 'teto_de_buscas', achados = 2, tokens_entrada = 1000, tokens_saida = 200 WHERE id = '${id}'`);
      assert.equal(dono(`SELECT concluida_em IS NOT NULL AND erro = 'teto_de_buscas' FROM core.market_research_runs WHERE id = '${id}'`), 't');
      assert.match(recusa(() => comoWorker(ids.orgA, '*', `UPDATE core.market_research_runs SET estado = 'concluida' WHERE id = '${id}'`)) ?? '', /só avança de estado/);
      assert.match(recusa(() => comoWorker(ids.orgA, '*', `UPDATE core.market_research_runs SET erro = 'Corpo da resposta com espaço' WHERE id = '${ids.runA2}'`)) ?? '', /violates check constraint/);
    });

    it('isolamento: outra organização e outro cliente não veem nem solicitam', () => {
      assert.equal(comoApp(ids.orgB, '*', ids.donoB, `SELECT count(*) FROM core.market_research_runs WHERE client_id = '${ids.cliA}'`), '0');
      assert.equal(comoApp(ids.orgA, ids.cliA2, ids.dono, `SELECT count(*) FROM core.market_research_runs WHERE client_id = '${ids.cliA}'`), '0');
      assert.match(recusa(() => solicitar(ids.donoB, {}, { sessao: ids.orgB })) ?? '', AJUSTE_FONTE);
      assert.match(recusa(() => solicitar(ids.dono, { cli: ids.cliB })) ?? '', AJUSTE_FONTE);
      assert.match(recusa(() => solicitar(ids.dono, {}, { clientes: ids.cliA2 })) ?? '', AJUSTE_FONTE);
    });
  });

  describe('achados (client_market_findings)', () => {
    it('só o worker grava; o app e o viewer são recusados pelo gatilho', () => {
      assert.ok(achado());
      assert.match(recusa(() => comoApp(ids.orgA, '*', ids.dono, `INSERT INTO core.client_market_findings ${colunas} VALUES ${valores()}`)) ?? '', /só o worker grava achado de mercado/);
      assert.match(recusa(() => comoApp(ids.orgA, '*', ids.leitor, `INSERT INTO core.client_market_findings ${colunas} VALUES ${valores()}`)) ?? '', /só o worker grava achado de mercado/);
      assert.ok(Number(comoApp(ids.orgA, '*', ids.leitor, `SELECT count(*) FROM core.client_market_findings WHERE client_id = '${ids.cliA}'`)) >= 1);
    });

    it('isolamento: organização, cliente e recorte de clientes', () => {
      const id = achado();
      assert.equal(comoApp(ids.orgB, '*', ids.donoB, `SELECT count(*) FROM core.client_market_findings WHERE id = '${id}'`), '0');
      assert.equal(comoApp(ids.orgB, '*', ids.donoB, 'SELECT count(*) FROM core.client_market_findings'), '0');
      assert.equal(comoApp(ids.orgA, ids.cliA2, ids.dono, `SELECT count(*) FROM core.client_market_findings WHERE id = '${id}'`), '0');
      assert.equal(comoApp(ids.orgB, '*', ids.donoB, `WITH a AS (UPDATE core.client_market_findings SET arquivado_em = now() WHERE id = '${id}' RETURNING id) SELECT count(*) FROM a`), '0');
      assert.equal(dono(`SELECT arquivado_em IS NULL FROM core.client_market_findings WHERE id = '${id}'`), 't');
      assert.match(recusa(() => achado({}, { sessao: ids.orgB })) ?? '', AJUSTE_FONTE);
      assert.match(recusa(() => achado({ org: ids.orgB, cli: ids.cliB })) ?? '', AJUSTE_FONTE);
      assert.match(recusa(() => achado({ org: ids.orgA, cli: ids.cliB })) ?? '', AJUSTE_FONTE);
      assert.match(recusa(() => achado({}, { clientes: ids.cliA2 })) ?? '', AJUSTE_FONTE);
      assert.match(recusa(() => achado({ cli: ids.cliA2 })) ?? '', /foreign key|run_fk/);
    });

    it('lente e nível coerentes; classe e nota dentro do conjunto', () => {
      assert.match(recusa(() => achado({ lente: 'setor', nivel: 'micro' })) ?? '', /violates check constraint "client_market_findings_nivel_da_lente"/);
      assert.match(recusa(() => achado({ lente: 'politica' })) ?? '', /violates check constraint/);
      assert.match(recusa(() => achado({ nota: 'E' })) ?? '', /violates check constraint "client_market_findings_nota_evidencia_check"/);
      assert.match(recusa(() => achado({ classe: 'confiavel' })) ?? '', /violates check constraint "client_market_findings_classe_da_fonte_check"/);
      for (const lente of Object.keys(NIVEL)) assert.ok(achado({ lente }));
    });

    it('recusa @perfil, e-mail, telefone e CPF em título, resumo, trecho, nome da fonte e entidade', () => {
      const sujos = ['@fulana comprou', 'fale com maria@exemplo.com.br', 'ligue (11) 99999-8888', 'chame +55 11 99999-8888', 'cadastro 123.456.789-09'];
      const campos = { titulo: 'titulo', resumo: 'resumo', trecho: 'trecho', fonte: 'fonte_nome', entidade: 'entidade' };
      for (const texto of sujos) {
        for (const [campo, coluna] of Object.entries(campos)) {
          assert.match(recusa(() => achado({ [campo]: texto })) ?? '', new RegExp(`violates check constraint "client_market_findings_${coluna}_check"`), `${campo}: ${texto}`);
        }
      }
      assert.ok(achado({ titulo: 'Campanha #verao com 1.500.000 de alcance' }));
    });

    it('recusa controle e invisíveis (Cc e Cf: C0, DEL, C1, bidi, largura zero, BOM, tag Unicode) nos textos e na URL do achado', () => {
      const familias = {
        c0: '\u0007', del: '\u007F', c1: '\u0085', hifenSuave: '\u00AD', larguraZero: '\u200B', joiner: '\u200D', marcaBidi: '\u200F',
        overrideBidi: '\u202E', isoladoBidi: '\u2066', bom: '\uFEFF', tag: '\u{E0041}', cancelaTag: '\u{E007F}', arabe: '\u0600', separadorDeInterlinear: '\uFFF9',
      };
      const campos = { titulo: 'titulo', resumo: 'resumo', trecho: 'trecho', fonte: 'fonte_nome', entidade: 'entidade' };
      for (const [nome, caractere] of Object.entries(familias)) {
        for (const [campo, coluna] of Object.entries(campos)) {
          assert.match(recusa(() => achado({ [campo]: `Marca${caractere}Exemplo` })) ?? '', new RegExp(`violates check constraint "client_market_findings_${coluna}_check"`), `${campo}: ${nome}`);
        }
        assert.match(recusa(() => achado({ url: `https://loja.com.br/a${caractere}b` })) ?? '', /violates check constraint "client_market_findings_fonte_url_check"/, `url: ${nome}`);
      }
      assert.ok(achado({ titulo: 'Café, ação e pão 😀 com acento', resumo: 'Texto com – travessão e “aspas” normais' }));
    });

    it('tamanhos: título 160, resumo 600, trecho 300, entidade 160', () => {
      assert.ok(achado({ titulo: 'x'.repeat(160), resumo: 'y'.repeat(600), trecho: 'z'.repeat(300), entidade: 'e'.repeat(160) }));
      assert.match(recusa(() => achado({ titulo: 'x'.repeat(161) })) ?? '', /client_market_findings_titulo_check/);
      assert.match(recusa(() => achado({ resumo: 'y'.repeat(601) })) ?? '', /client_market_findings_resumo_check/);
      assert.match(recusa(() => achado({ trecho: 'z'.repeat(301) })) ?? '', /client_market_findings_trecho_check/);
      assert.match(recusa(() => achado({ entidade: 'e'.repeat(161) })) ?? '', /client_market_findings_entidade_check/);
      assert.match(recusa(() => achado({ titulo: '' })) ?? '', /client_market_findings_titulo_check/);
    });

    it('URL da fonte: só https, sem credencial, até 2048', () => {
      for (const ruim of ['http://loja.com.br/', ['https://u', 'p@loja.com.br/'].join(':'), 'https:///x', 'ftp://loja.com.br/', `https://loja.com.br/${'a'.repeat(2100)}`]) {
        assert.match(recusa(() => achado({ url: ruim })) ?? '', /violates check constraint "client_market_findings_fonte_url_check"/, ruim.slice(0, 40));
      }
    });

    it('validade: obrigatória, não anterior à observação e no máximo 90 dias; observação até amanhã', () => {
      assert.match(recusa(() => achado({ valido: 'NULL' })) ?? '', /null value in column "valido_ate"/);
      assert.match(recusa(() => achado({ observado: dia(-1), valido: dia(-2) })) ?? '', /client_market_findings_validade/);
      assert.ok(achado({ observado: dia(-1), valido: dia(89) }));
      assert.match(recusa(() => achado({ observado: dia(-1), valido: dia(90) })) ?? '', /client_market_findings_validade/);
      assert.ok(achado({ observado: dia(1), valido: dia(10) }));
      assert.match(recusa(() => achado({ observado: dia(3), valido: dia(10) })) ?? '', /observado_em no futuro/);
    });

    it('publicado_em: nunca depois de observado_em e nunca antes de 2000-01-01; nulo vale', () => {
      assert.match(recusa(() => achado({ publicado: dia(0), observado: dia(-2), valido: dia(20) })) ?? '', /client_market_findings_publicacao/);
      assert.match(recusa(() => achado({ publicado: "1999-12-31" })) ?? '', /client_market_findings_publicacao/);
      assert.ok(achado({ publicado: dia(-2), observado: dia(-2) }));
      assert.ok(achado({ publicado: 'NULL' }));
    });

    it('idempotência: único por cliente, URL normalizada, lente e dia, inclusive arquivado no mesmo dia', () => {
      const url = endereco();
      const id = achado({ url, observado: dia(-3) });
      const unico = /duplicate key value violates unique constraint "client_market_findings_fonte_lente_dia"/;
      assert.match(recusa(() => achado({ url: `${url}?utm_source=x`, normalizada: url, observado: dia(-3) })) ?? '', unico);
      arquivar(ids.dono, id);
      assert.match(recusa(() => achado({ url, observado: dia(-3) })) ?? '', unico);
      assert.ok(achado({ url, observado: dia(-4) }));
      assert.ok(achado({ url, observado: dia(-3), lente: 'canais' }));
      assert.ok(achado({ url, observado: dia(-3), cli: ids.cliA2, run: ids.runA2 }));
      const insercao = `INSERT INTO core.client_market_findings ${colunas} VALUES ${valores({ url: endereco() })} ON CONFLICT (client_id, fonte_url_normalizada, lente, observado_em) DO NOTHING RETURNING id`;
      assert.ok(comoWorker(ids.orgA, '*', insercao).length > 0);
    });

    it('só se arquiva, uma vez, por owner, admin ou operator; conteúdo não se edita; worker não arquiva', () => {
      const id = achado();
      assert.match(recusa(() => comoApp(ids.orgA, '*', ids.dono, `UPDATE core.client_market_findings SET titulo = 'outro' WHERE id = '${id}'`)) ?? '', /permission denied/);
      assert.match(recusa(() => comoApp(ids.orgA, '*', ids.dono, `UPDATE core.client_market_findings SET valido_ate = valido_ate + 1 WHERE id = '${id}'`)) ?? '', /permission denied/);
      assert.match(recusa(() => arquivar(ids.leitor, id)) ?? '', /exige papel owner, admin ou operator/);
      assert.match(recusa(() => arquivar('', id)) ?? '', /exige papel owner, admin ou operator/);
      assert.match(recusa(() => comoWorker(ids.orgA, '*', `UPDATE core.client_market_findings SET arquivado_em = now() WHERE id = '${id}'`)) ?? '', /exige papel owner, admin ou operator/);
      assert.equal(dono(`SELECT arquivado_em IS NULL FROM core.client_market_findings WHERE id = '${id}'`), 't');
      arquivar(ids.operador, id);
      assert.equal(dono(`SELECT arquivado_em IS NOT NULL FROM core.client_market_findings WHERE id = '${id}'`), 't');
      assert.match(recusa(() => arquivar(ids.dono, id)) ?? '', /só se arquiva/);
      assert.match(recusa(() => comoApp(ids.orgA, '*', ids.dono, `UPDATE core.client_market_findings SET arquivado_em = NULL WHERE id = '${id}'`)) ?? '', /só se arquiva/);
    });

    it('vencido e arquivado ficam no banco mas saem da leitura de vigentes', () => {
      const vencido = dono(`INSERT INTO core.client_market_findings ${colunas} VALUES ${valores({ cli: ids.cliA2, run: ids.runA2, observado: dia(-40), valido: dia(-10), publicado: dia(-45) })} RETURNING id`).split('\n')[0];
      const vigente = achado({ cli: ids.cliA2, run: ids.runA2 });
      const arquivado = achado({ cli: ids.cliA2, run: ids.runA2 });
      arquivar(ids.dono, arquivado);
      const lidos = comoApp(
        ids.orgA, '*', ids.leitor,
        `SELECT string_agg(id::text, ',') FROM core.client_market_findings WHERE client_id = '${ids.cliA2}' AND arquivado_em IS NULL AND valido_ate >= (now() AT TIME ZONE 'America/Sao_Paulo')::date`,
      );
      assert.ok(lidos.includes(vigente));
      assert.ok(!lidos.includes(vencido) && !lidos.includes(arquivado));
    });
  });

  describe('tetos e liga da pesquisa (core.ai_settings)', () => {
    const ler = (organizacao) => dono(`SELECT pesquisa_ligada || '|' || pesquisa_max_buscas_por_dossie || '|' || pesquisa_max_tokens_por_dossie || '|' || pesquisa_max_dossies_por_dia || '|' || pesquisa_ttl_dias FROM core.ai_settings WHERE organization_id = '${organizacao}'`);
    const mudar = (quem, definicao) => comoApp(ids.orgA, '*', quem, `UPDATE core.ai_settings SET ${definicao} WHERE organization_id = '${ids.orgA}'`);

    before(() => {
      dono(`INSERT INTO core.ai_settings (organization_id) VALUES ('${ids.orgA}')`);
    });

    it('padrões: desligada, 30 buscas, 300000 tokens, 5 dossiês por dia, 30 dias', () => {
      assert.equal(ler(ids.orgA), 'false|30|300000|5|30');
    });

    it('as colunas anteriores seguem graváveis sem tocar a pesquisa, por qualquer papel que o serviço deixe passar', () => {
      mudar(ids.leitor, 'daily_calls = 150');
      assert.equal(dono(`SELECT daily_calls FROM core.ai_settings WHERE organization_id = '${ids.orgA}'`), '150');
      mudar(ids.leitor, 'daily_calls = 200');
    });

    it('admin liga e desliga a pesquisa, mas não muda teto', () => {
      mudar(ids.admin, 'pesquisa_ligada = true');
      assert.equal(ler(ids.orgA), 'true|30|300000|5|30');
      for (const definicao of ['pesquisa_max_buscas_por_dossie = 50', 'pesquisa_max_tokens_por_dossie = 500000', 'pesquisa_max_dossies_por_dia = 10', 'pesquisa_ttl_dias = 60']) {
        assert.match(recusa(() => mudar(ids.admin, definicao)) ?? '', /só o owner muda os tetos/, definicao);
      }
      mudar(ids.admin, 'pesquisa_ligada = false');
      assert.equal(ler(ids.orgA), 'false|30|300000|5|30');
    });

    it('operator, viewer e sem usuário não ligam nem mudam teto', () => {
      assert.match(recusa(() => mudar(ids.operador, 'pesquisa_ligada = true')) ?? '', /exige papel owner ou admin/);
      assert.match(recusa(() => mudar(ids.leitor, 'pesquisa_ligada = true')) ?? '', /exige papel owner ou admin/);
      assert.match(recusa(() => mudar(ids.operador, 'pesquisa_ttl_dias = 10')) ?? '', /só o owner muda os tetos/);
      assert.match(recusa(() => mudar('', 'pesquisa_ligada = true')) ?? '', /exige usuário na sessão/);
      assert.match(recusa(() => mudar(ids.donoB, 'pesquisa_ligada = true')) ?? '', /exige papel owner ou admin|row-level|0 rows/);
      assert.equal(ler(ids.orgA), 'false|30|300000|5|30');
    });

    it('owner muda os tetos e liga; o CHECK recusa valor fora da faixa', () => {
      mudar(ids.dono, 'pesquisa_ligada = true, pesquisa_max_buscas_por_dossie = 50, pesquisa_max_tokens_por_dossie = 500000, pesquisa_max_dossies_por_dia = 10, pesquisa_ttl_dias = 60');
      assert.equal(ler(ids.orgA), 'true|50|500000|10|60');
      const fora = [
        ['pesquisa_max_buscas_por_dossie', 0, 'ai_settings_pesquisa_max_buscas_por_dossie_check'], ['pesquisa_max_buscas_por_dossie', 201, 'ai_settings_pesquisa_max_buscas_por_dossie_check'],
        ['pesquisa_max_tokens_por_dossie', 9999, 'ai_settings_pesquisa_max_tokens_por_dossie_check'], ['pesquisa_max_tokens_por_dossie', 2000001, 'ai_settings_pesquisa_max_tokens_por_dossie_check'],
        ['pesquisa_max_dossies_por_dia', 0, 'ai_settings_pesquisa_max_dossies_por_dia_check'], ['pesquisa_max_dossies_por_dia', 51, 'ai_settings_pesquisa_max_dossies_por_dia_check'],
        ['pesquisa_ttl_dias', 0, 'ai_settings_pesquisa_ttl_dias_check'], ['pesquisa_ttl_dias', 91, 'ai_settings_pesquisa_ttl_dias_check'],
      ];
      for (const [coluna, valor, restricao] of fora) {
        assert.match(recusa(() => mudar(ids.dono, `${coluna} = ${valor}`)) ?? '', new RegExp(`violates check constraint "${restricao}"`), `${coluna} = ${valor}`);
      }
      assert.equal(ler(ids.orgA), 'true|50|500000|10|60');
    });

    it('isolamento: o dono de outra organização não toca a configuração de A', () => {
      assert.equal(comoApp(ids.orgB, '*', ids.donoB, `WITH a AS (UPDATE core.ai_settings SET pesquisa_ttl_dias = 5 WHERE organization_id = '${ids.orgA}' RETURNING 1) SELECT count(*) FROM a`), '0');
      assert.equal(ler(ids.orgA), 'true|50|500000|10|60');
    });
  });

  it('excluir o cliente apaga execuções e achados em cascata', () => {
    const efemero = cliente(ids.orgA, 'cli-efemero');
    const run = solicitar(ids.dono, { cli: efemero });
    const id = achado({ cli: efemero, run });
    assert.equal(dono(`SELECT count(*) FROM core.client_market_findings WHERE id = '${id}'`), '1');
    dono(`DELETE FROM core.clients WHERE id = '${efemero}'`);
    assert.equal(dono(`SELECT count(*) FROM core.client_market_findings WHERE id = '${id}'`), '0');
    assert.equal(dono(`SELECT count(*) FROM core.market_research_runs WHERE id = '${run}'`), '0');
  });

  it('privilégios: ninguém tem DELETE; o INSERT do app é recusado pelo gatilho (o worker herda o privilégio); RLS forçada nas duas tabelas', () => {
    for (const tabela of ['core.client_market_findings', 'core.market_research_runs']) {
      assert.equal(dono(`SELECT has_table_privilege('orla_app', '${tabela}', 'DELETE') OR has_table_privilege('orla_worker', '${tabela}', 'DELETE') OR has_table_privilege('orla_app', '${tabela}', 'TRUNCATE')`), 'f');
      assert.equal(dono(`SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = '${tabela}'::regclass`), 't');
    }
    assert.equal(dono("SELECT has_table_privilege('orla_app', 'core.client_market_findings', 'INSERT')"), 't');
    assert.equal(dono("SELECT has_table_privilege('orla_worker', 'core.client_market_findings', 'INSERT') AND NOT EXISTS (SELECT 1 FROM information_schema.table_privileges WHERE grantee = 'orla_worker' AND table_name = 'client_market_findings')"), 't');
    assert.equal(dono("SELECT has_table_privilege('orla_app', 'core.client_market_findings', 'UPDATE')"), 'f');
    assert.equal(dono("SELECT has_column_privilege('orla_app', 'core.client_market_findings', 'arquivado_em', 'UPDATE')"), 't');
    assert.equal(dono("SELECT has_table_privilege('orla_app', 'core.market_research_runs', 'UPDATE')"), 'f');
  });
});
