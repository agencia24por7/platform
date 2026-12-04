import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { PG_CONTAINER as CONTAINER } from './apoio/pgContainer.mjs';
import { psqlComoRole } from './apoio/psql.mjs';
import { aspas, dono } from './apoio/semearEstrategia.mjs';

const sufixo = randomBytes(4).toString('hex');
const ultimaLinha = (texto) => texto.split('\n').at(-1).trim();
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
    const existe = dono("SELECT to_regclass('core.agent_conversations') IS NOT NULL AND to_regclass('core.agent_actions') IS NOT NULL");
    return existe === 't' ? null : `container ${CONTAINER} sem a migração 0160 aplicada`;
  } catch (falha) {
    return `Postgres do container ${CONTAINER} indisponível (${String(falha.message).split('\n')[0]})`;
  }
})();

if (disponibilidade && process.env.CI) {
  describe('Conversas do agente no banco (0160)', () => {
    it('o Postgres do harness precisa estar disponível e migrado no CI', () => {
      assert.fail(disponibilidade);
    });
  });
}

const PREVIA = JSON.stringify({ clienteId: 'x', titulo: 'Pausar campanha', alvo: 'campanha', mudancas: [], impactoFinanceiro: null, avisos: [], validadaNaPlataforma: true });

describe('Conversas do agente no banco (0160)', { concurrency: false, skip: disponibilidade && !process.env.CI ? disponibilidade : disponibilidade ? true : false }, () => {
  const ids = {};
  const criadas = { orgs: [], usuarios: [] };

  const comoApp = (organizacao, quem, sql, clientes = '*') =>
    ultimaLinha(psqlComoRole('orla_app', `SET app.organization_id = '${organizacao}'; SET app.client_ids = '${clientes}'; SET app.user_id = '${quem}'; ${sql}`));

  const org = (nome) => {
    const id = dono(`INSERT INTO core.organizations (name, slug, type) VALUES ('Chat ${nome} ${sufixo}', 'chat-${nome}-${sufixo}', 'agency') RETURNING id`);
    criadas.orgs.push(id);
    return id;
  };
  const cliente = (organizacao, nome) => dono(`INSERT INTO core.clients (organization_id, name, business_model) VALUES ('${organizacao}', '${nome} ${sufixo}', 'leads') RETURNING id`);
  const usuario = (nome) => {
    const id = dono(`INSERT INTO core.users (email, name) VALUES ('chat-${nome}-${sufixo}@tria.local', '${nome}') RETURNING id`);
    criadas.usuarios.push(id);
    return id;
  };
  const conversa = (organizacao, quem, titulo = 'Conversa') =>
    comoApp(organizacao, quem, `INSERT INTO core.agent_conversations (organization_id, owner_id, title) VALUES ('${organizacao}', '${quem}', ${aspas(titulo)}) RETURNING id;`);
  const acao = (organizacao, quem, conversaId, clienteId, clientes = '*') =>
    comoApp(
      organizacao,
      quem,
      `INSERT INTO core.agent_actions (conversation_id, organization_id, client_id, tool, tool_class, input, preview, automatic, requested_by, request_id)
       VALUES ('${conversaId}', '${organizacao}', '${clienteId}', 'midia_pausar_ou_retomar', 'reversivel_dentro_do_teto', '{}'::jsonb, ${aspas(PREVIA)}::jsonb, false, '${quem}', 'req') RETURNING id;`,
      clientes,
    );

  before(() => {
    ids.orgA = org('a');
    ids.orgB = org('b');
    ids.cliA1 = cliente(ids.orgA, 'a1');
    ids.cliA2 = cliente(ids.orgA, 'a2');
    ids.cliB = cliente(ids.orgB, 'b');
    ids.ana = usuario('ana');
    ids.bia = usuario('bia');
    ids.caio = usuario('caio');
    for (const [organizacao, quem] of [[ids.orgA, ids.ana], [ids.orgA, ids.bia], [ids.orgB, ids.caio]]) {
      dono(`INSERT INTO core.members (organization_id, user_id, role) VALUES ('${organizacao}', '${quem}', 'admin') RETURNING id`);
    }
    ids.leo = usuario('leo');
    dono(`INSERT INTO core.members (organization_id, user_id, role) VALUES ('${ids.orgA}', '${ids.leo}', 'operator') RETURNING id`);
    ids.conversaDaAna = conversa(ids.orgA, ids.ana, 'Da Ana');
  });

  after(() => {
    for (const id of criadas.orgs) {
      dono(`DELETE FROM core.agent_conversations WHERE organization_id = '${id}' RETURNING id`);
      dono(`DELETE FROM core.clients WHERE organization_id = '${id}' RETURNING id`);
      dono(`DELETE FROM core.members WHERE organization_id = '${id}' RETURNING id`);
      dono(`DELETE FROM core.organizations WHERE id = '${id}' RETURNING id`);
    }
    for (const id of criadas.usuarios) dono(`DELETE FROM core.users WHERE id = '${id}' RETURNING id`);
  });

  it('a conversa é só de quem a criou: colega da mesma organização e outra organização não leem', () => {
    assert.equal(comoApp(ids.orgA, ids.ana, `SELECT count(*) FROM core.agent_conversations WHERE id = '${ids.conversaDaAna}';`), '1');
    assert.equal(comoApp(ids.orgA, ids.bia, `SELECT count(*) FROM core.agent_conversations WHERE id = '${ids.conversaDaAna}';`), '0');
    assert.equal(comoApp(ids.orgB, ids.caio, `SELECT count(*) FROM core.agent_conversations WHERE id = '${ids.conversaDaAna}';`), '0');
    assert.equal(comoApp(ids.orgB, ids.ana, `SELECT count(*) FROM core.agent_conversations WHERE id = '${ids.conversaDaAna}';`), '0');
  });

  it('ninguém cria conversa em nome de outra pessoa nem em outra organização', () => {
    assert.match(recusa(() => conversa(ids.orgA, ids.bia).length && comoApp(ids.orgA, ids.bia, `INSERT INTO core.agent_conversations (organization_id, owner_id, title) VALUES ('${ids.orgA}', '${ids.ana}', 'x') RETURNING id;`)) ?? '', /row-level security/);
    assert.match(recusa(() => comoApp(ids.orgA, ids.ana, `INSERT INTO core.agent_conversations (organization_id, owner_id, title) VALUES ('${ids.orgB}', '${ids.ana}', 'x') RETURNING id;`)) ?? '', /row-level security/);
  });

  it('mensagem só entra e só é lida na conversa do dono, e não muda nem some sozinha', () => {
    const inserir = (organizacao, quem) =>
      comoApp(organizacao, quem, `INSERT INTO core.agent_messages (conversation_id, organization_id, role, content, request_id) VALUES ('${ids.conversaDaAna}', '${ids.orgA}', 'usuario', 'Oi', 'req') RETURNING id;`);
    const id = inserir(ids.orgA, ids.ana);
    assert.match(id, /^\d+$/);
    assert.match(recusa(() => inserir(ids.orgA, ids.bia)) ?? '', /row-level security/);
    assert.match(recusa(() => inserir(ids.orgB, ids.caio)) ?? '', /row-level security/);
    assert.equal(comoApp(ids.orgA, ids.bia, `SELECT count(*) FROM core.agent_messages WHERE conversation_id = '${ids.conversaDaAna}';`), '0');
    assert.match(recusa(() => comoApp(ids.orgA, ids.ana, `UPDATE core.agent_messages SET content = 'outro' WHERE id = ${id} RETURNING id;`)) ?? '', /permission denied/);
    assert.match(recusa(() => comoApp(ids.orgA, ids.ana, `DELETE FROM core.agent_messages WHERE id = ${id} RETURNING id;`)) ?? '', /permission denied/);
  });

  it('cliente em foco e ação respeitam o recorte de clientes e a organização do cliente', () => {
    const vincular = (clienteId, clientes = '*') =>
      comoApp(ids.orgA, ids.ana, `INSERT INTO core.agent_conversation_clients (conversation_id, organization_id, client_id) VALUES ('${ids.conversaDaAna}', '${ids.orgA}', '${clienteId}') RETURNING client_id;`, clientes);
    assert.equal(vincular(ids.cliA1), ids.cliA1);
    assert.match(recusa(() => vincular(ids.cliB)) ?? '', /row-level security/);
    assert.match(recusa(() => vincular(ids.cliA2, ids.cliA1)) ?? '', /row-level security/);
    assert.match(recusa(() => acao(ids.orgA, ids.ana, ids.conversaDaAna, ids.cliA2, ids.cliA1)) ?? '', /row-level security/);
    assert.match(recusa(() => acao(ids.orgA, ids.ana, ids.conversaDaAna, ids.cliB)) ?? '', /row-level security/);
    assert.match(
      recusa(() =>
        comoApp(
          ids.orgA,
          ids.ana,
          `INSERT INTO core.agent_actions (conversation_id, organization_id, client_id, tool, tool_class, input, preview, automatic, requested_by, request_id)
           VALUES ('${ids.conversaDaAna}', '${ids.orgA}', '${ids.cliA1}', 'midia_pausar_ou_retomar', 'reversivel_dentro_do_teto', '{}'::jsonb, ${aspas(PREVIA)}::jsonb, false, '${ids.bia}', 'req') RETURNING id;`,
        ),
      ) ?? '',
      /row-level security/,
    );
    const daA2 = acao(ids.orgA, ids.ana, ids.conversaDaAna, ids.cliA2);
    assert.equal(comoApp(ids.orgA, ids.ana, `SELECT count(*) FROM core.agent_actions WHERE id = '${daA2}';`, ids.cliA1), '0');
    assert.equal(comoApp(ids.orgA, ids.bia, `SELECT count(*) FROM core.agent_actions WHERE id = '${daA2}';`), '0');
  });

  it('a ação só anda de pendente para executando e daí para o desfecho, uma vez', () => {
    const id = acao(ids.orgA, ids.ana, ids.conversaDaAna, ids.cliA1);
    const mudar = (de, para) => comoApp(ids.orgA, ids.ana, `UPDATE core.agent_actions SET status = '${para}' WHERE id = '${id}' AND status = '${de}' RETURNING status;`);
    assert.match(recusa(() => mudar('pendente', 'executada')) ?? '', /transição de pendente para executada/);
    assert.equal(mudar('pendente', 'executando'), 'executando');
    assert.equal(mudar('pendente', 'executando'), '');
    assert.equal(dono(`SELECT decided_by = '${ids.ana}' AND decided_at IS NOT NULL FROM core.agent_actions WHERE id = '${id}'`), 't');
    assert.equal(mudar('executando', 'executada'), 'executada');
    assert.match(recusa(() => comoApp(ids.orgA, ids.ana, `UPDATE core.agent_actions SET status = 'pendente' WHERE id = '${id}' RETURNING status;`)) ?? '', /transição de executada para pendente/);
    assert.match(recusa(() => comoApp(ids.orgA, ids.ana, `UPDATE core.agent_actions SET input = '{"a":1}'::jsonb WHERE id = '${id}' RETURNING id;`)) ?? '', /permission denied/);
    assert.match(recusa(() => comoApp(ids.orgA, ids.ana, `DELETE FROM core.agent_actions WHERE id = '${id}' RETURNING id;`)) ?? '', /permission denied/);
  });

  it('soma dos aumentos recentes do cliente: automáticas em curso ou aplicadas e confirmadas aplicadas, na janela de 72 h, de qualquer autor com acesso ao cliente', () => {
    const previa = (antes, depois) => JSON.stringify({ clienteId: ids.cliA1, titulo: 'Mudar orçamento', alvo: 'campanha', mudancas: [], impactoFinanceiro: { moeda: 'BRL', antesPorDia: antes, depoisPorDia: depois }, avisos: [], validadaNaPlataforma: true, podeAumentarGasto: true });
    const inserir = (quem, estado, automatica, impacto, criadaEm = 'now()', entrada = '{}') =>
      dono(`INSERT INTO core.agent_actions (conversation_id, organization_id, client_id, tool, tool_class, input, preview, status, automatic, requested_by, request_id, created_at)
            VALUES ('${ids.conversaDaAna}', '${ids.orgA}', '${ids.cliA1}', 'midia_mudar_orcamento_diario', 'irreversivel_ou_gasto_novo', ${aspas(entrada)}::jsonb, ${aspas(impacto)}::jsonb, '${estado}', ${automatica}, '${quem}', 'req', ${criadaEm}) RETURNING id`);
    inserir(ids.ana, 'executada', true, previa(100, 130));
    inserir(ids.ana, 'executando', true, previa(200, 220));
    inserir(ids.ana, 'executada', true, previa(100, 90));
    inserir(ids.ana, 'executada', true, previa(null, 50));
    inserir(ids.ana, 'executada', false, previa(100, 400));
    inserir(ids.ana, 'pendente', true, previa(100, 500));
    inserir(ids.ana, 'pendente', false, previa(100, 900));
    inserir(ids.ana, 'recusada', false, previa(100, 950));
    inserir(ids.ana, 'executada', true, previa(100, 600), "now() - interval '4 days'");
    inserir(ids.ana, 'executada', true, PREVIA);
    inserir(ids.ana, 'executada', true, previa(100, 120), 'now()', '{"campanhaId": "c1"}');
    const somas = (organizacao, quem, clientes = '*') =>
      comoApp(
        organizacao,
        quem,
        `SELECT COALESCE(SUM(aumento), 0)::float8 || '|' || COALESCE(SUM(aumento) FILTER (WHERE campanha = 'c1'), 0)::float8
           FROM (SELECT GREATEST((preview #>> '{impactoFinanceiro,depoisPorDia}')::numeric - COALESCE((preview #>> '{impactoFinanceiro,antesPorDia}')::numeric, 0), 0) AS aumento, input ->> 'campanhaId' AS campanha
                   FROM core.agent_actions
                  WHERE client_id = '${ids.cliA1}' AND created_at >= now() - interval '72 hours'
                    AND ((automatic AND status IN ('pendente', 'executando', 'executada')) OR status IN ('executando', 'executada'))
                    AND jsonb_typeof(preview #> '{impactoFinanceiro}') = 'object') recentes;`,
        clientes,
      );
    assert.equal(somas(ids.orgA, ids.ana), '820|20');
    assert.equal(somas(ids.orgA, ids.bia), '820|20');
    assert.equal(somas(ids.orgB, ids.caio), '0|0');
    assert.equal(somas(ids.orgA, ids.ana, ids.cliA2), '0|0');
    assert.equal(comoApp(ids.orgA, ids.bia, `SELECT count(*) FROM core.agent_actions WHERE client_id = '${ids.cliA1}' AND status IN ('pendente', 'recusada') AND NOT automatic;`), '0');
  });

  it('ação vencida não entra em execução', () => {
    const id = acao(ids.orgA, ids.ana, ids.conversaDaAna, ids.cliA1);
    dono(`ALTER TABLE core.agent_actions DISABLE TRIGGER agent_actions_transicao; UPDATE core.agent_actions SET expires_at = now() - interval '1 minute' WHERE id = '${id}'; ALTER TABLE core.agent_actions ENABLE TRIGGER agent_actions_transicao; SELECT 1`);
    assert.match(recusa(() => comoApp(ids.orgA, ids.ana, `UPDATE core.agent_actions SET status = 'executando' WHERE id = '${id}' RETURNING status;`)) ?? '', /vencida/);
    assert.equal(comoApp(ids.orgA, ids.ana, `UPDATE core.agent_actions SET status = 'expirada' WHERE id = '${id}' RETURNING status;`), 'expirada');
  });

  it('modo automático: todos leem o da própria organização, só administrador com a organização inteira grava', () => {
    const gravar = (organizacao, quem, clientes = '*') =>
      comoApp(
        organizacao,
        quem,
        `INSERT INTO core.agent_settings (organization_id, auto_mode, updated_by) VALUES ('${ids.orgA}', true, '${quem}')
         ON CONFLICT (organization_id) DO UPDATE SET auto_mode = EXCLUDED.auto_mode, updated_by = EXCLUDED.updated_by, updated_at = now() RETURNING auto_mode;`,
        clientes,
      );
    assert.match(recusa(() => gravar(ids.orgA, ids.ana, ids.cliA1)) ?? '', /row-level security/);
    assert.match(recusa(() => gravar(ids.orgB, ids.caio)) ?? '', /row-level security/);
    assert.match(recusa(() => gravar(ids.orgA, ids.leo)) ?? '', /row-level security/);
    assert.equal(gravar(ids.orgA, ids.ana), 't');
    assert.equal(comoApp(ids.orgA, ids.bia, `SELECT auto_mode FROM core.agent_settings WHERE organization_id = '${ids.orgA}';`, ids.cliA1), 't');
    assert.equal(comoApp(ids.orgB, ids.caio, `SELECT count(*) FROM core.agent_settings WHERE organization_id = '${ids.orgA}';`), '0');
  });

  it('aceite do aviso de escrita: só a própria pessoa lê e grava, uma vez por versão, sem alterar nem apagar', () => {
    const aceitar = (organizacao, quem, alvoOrg, alvoUsuario, versao = 1) =>
      comoApp(organizacao, quem, `INSERT INTO core.agent_write_consents (organization_id, user_id, notice_version) VALUES ('${alvoOrg}', '${alvoUsuario}', ${versao}) RETURNING notice_version;`);
    assert.equal(aceitar(ids.orgA, ids.ana, ids.orgA, ids.ana), '1');
    assert.match(recusa(() => aceitar(ids.orgA, ids.bia, ids.orgA, ids.ana, 2)) ?? '', /row-level security/);
    assert.match(recusa(() => aceitar(ids.orgB, ids.caio, ids.orgA, ids.caio)) ?? '', /row-level security/);
    assert.match(recusa(() => aceitar(ids.orgA, ids.ana, ids.orgA, ids.ana)) ?? '', /duplicate key/);
    assert.equal(
      comoApp(ids.orgA, ids.ana, `INSERT INTO core.agent_write_consents (organization_id, user_id, notice_version) VALUES ('${ids.orgA}', '${ids.ana}', 1) ON CONFLICT DO NOTHING RETURNING notice_version;`),
      '',
    );
    assert.equal(comoApp(ids.orgA, ids.ana, `SELECT count(*) FROM core.agent_write_consents;`), '1');
    assert.equal(comoApp(ids.orgA, ids.bia, `SELECT count(*) FROM core.agent_write_consents;`), '0');
    assert.equal(comoApp(ids.orgB, ids.caio, `SELECT count(*) FROM core.agent_write_consents;`), '0');
    assert.equal(comoApp(ids.orgA, ids.ana, `SELECT count(*) FROM core.agent_write_consents;`, ids.cliA1), '1');
    assert.match(recusa(() => comoApp(ids.orgA, ids.ana, `UPDATE core.agent_write_consents SET notice_version = 9 RETURNING notice_version;`)) ?? '', /permission denied/);
    assert.match(recusa(() => comoApp(ids.orgA, ids.ana, `DELETE FROM core.agent_write_consents RETURNING notice_version;`)) ?? '', /permission denied/);
    assert.match(recusa(() => comoApp(ids.orgA, ids.ana, `INSERT INTO core.agent_write_consents (organization_id, user_id, notice_version, accepted_at) VALUES ('${ids.orgA}', '${ids.ana}', 3, '2020-01-01') RETURNING 1;`)) ?? '', /permission denied/);
  });

  it('apagar a conversa leva mensagens, vínculos e ações, e só o dono apaga', () => {
    assert.equal(comoApp(ids.orgA, ids.bia, `DELETE FROM core.agent_conversations WHERE id = '${ids.conversaDaAna}' RETURNING id;`), '');
    assert.equal(comoApp(ids.orgA, ids.ana, `DELETE FROM core.agent_conversations WHERE id = '${ids.conversaDaAna}' RETURNING id;`), ids.conversaDaAna);
    assert.equal(dono(`SELECT (SELECT count(*) FROM core.agent_messages WHERE conversation_id = '${ids.conversaDaAna}') + (SELECT count(*) FROM core.agent_actions WHERE conversation_id = '${ids.conversaDaAna}') + (SELECT count(*) FROM core.agent_conversation_clients WHERE conversation_id = '${ids.conversaDaAna}')`), '0');
  });
});
