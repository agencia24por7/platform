import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, describe, it } from 'node:test';
import { BASE, acaoComCampo, appIsUp, browse, ensureUser, makeOwner, sessionCookie, signIn, signOut, submitAction } from './helpers.mjs';
import { psqlDonoPrimeiraLinha as query } from './apoio/psql.mjs';

const sufixo = () => randomUUID().slice(0, 8);
const chaveDeTeste = () => `orla-teste:${randomUUID()}${randomUUID()}`;

function organizacao(rotulo) {
  const s = sufixo();
  const org = query(`insert into core.organizations (name, slug, type) values ('Agência ${rotulo} ${s}', 'chat-${rotulo}-${s}', 'agency') returning id`);
  const cliente = query(`insert into core.clients (organization_id, name, business_model) values ('${org}', 'Cliente ${rotulo} ${s}', 'leads') returning id`);
  const dono = ensureUser(`chat-dono-${s}@tria.local`);
  makeOwner(dono, org);
  return { org, cliente, dono };
}

function membro(org, papel) {
  const id = ensureUser(`chat-${papel}-${sufixo()}@tria.local`);
  query(`insert into core.members (organization_id, user_id, role) values ('${org}', '${id}', '${papel}')`);
  return id;
}

const conversaDe = (org, dono, titulo) => query(`insert into core.agent_conversations (organization_id, owner_id, title) values ('${org}', '${dono}', '${titulo}') returning id`);

function enviarMensagem(conversaId, userId, texto, { origem = BASE, corpo } = {}) {
  return fetch(`${BASE}/api/chat/${conversaId}/mensagens`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origem, ...(userId ? { Cookie: sessionCookie(userId) } : {}) },
    body: corpo ?? JSON.stringify({ texto }),
    redirect: 'manual',
  });
}

const eventosDe = async (resposta) => (await resposta.text()).split('\n').filter(Boolean).map((linha) => JSON.parse(linha));

describe('Chat com o agente', { concurrency: false }, () => {
  let a;
  let b;
  let colega;
  let conversa;

  before(async () => {
    assert.ok(await appIsUp(), `app fora do ar em ${BASE}`);
    a = organizacao('a');
    b = organizacao('b');
    colega = membro(a.org, 'admin');
    conversa = conversaDe(a.org, a.dono, 'Conversa da dona');
  });

  it('sem sessão a rota de mensagens não responde ao pedido', async () => {
    const resposta = await enviarMensagem(conversa, null, 'Oi');
    assert.notEqual(resposta.status, 200);
    assert.equal(query(`select count(*) from core.agent_messages where conversation_id = '${conversa}'`), '0');
  });

  it('a página do chat lista as conversas da pessoa e mostra o que o agente pode fazer', async () => {
    signIn(a.dono);
    const lista = await browse('/chat');
    assert.equal(lista.status, 200);
    const html = await lista.text();
    assert.match(html, /Conversa da dona/);
    assert.match(html, /O que o agente pode fazer/);
    for (const ferramenta of ['Listar clientes', 'Consultar o catálogo do Brain', 'Mudar orçamento diário', 'Criar campanha pausada', 'Consultar um especialista']) {
      assert.ok(html.includes(ferramenta), `ferramenta "${ferramenta}" visível na tela`);
    }
    assert.equal((await browse(`/chat/${conversa}`)).status, 200);
    signOut();
  });

  it('colega da mesma organização e pessoa de outra organização não abrem nem escrevem na conversa', async () => {
    for (const intruso of [colega, b.dono]) {
      signIn(intruso);
      assert.equal((await browse(`/chat/${conversa}`)).status, 404);
      assert.equal((await browse('/chat').then((r) => r.text())).includes('Conversa da dona'), false);
      signOut();
      assert.equal((await enviarMensagem(conversa, intruso, 'Oi')).status, 404);
    }
    assert.equal(query(`select count(*) from core.agent_messages where conversation_id = '${conversa}'`), '0');
  });

  it('recusa origem de fora, corpo que não é JSON e mensagem vazia ou longa demais', async () => {
    assert.equal((await enviarMensagem(conversa, a.dono, 'Oi', { origem: 'https://exemplo.invalid' })).status, 403);
    assert.equal((await enviarMensagem(conversa, a.dono, '', { corpo: 'texto=oi' })).status, 400);
    assert.equal((await enviarMensagem(conversa, a.dono, '   ')).status, 400);
    assert.equal((await enviarMensagem(conversa, a.dono, 'a'.repeat(8_001))).status, 400);
    assert.equal((await enviarMensagem('nao-e-uuid', a.dono, 'Oi')).status, 404);
    assert.equal(query(`select count(*) from core.agent_messages where conversation_id = '${conversa}'`), '0');
  });

  it('sem modelo configurado o turno termina com erro claro e fica registrado na conversa', async () => {
    const resposta = await enviarMensagem(conversa, a.dono, 'Quais clientes eu tenho?');
    assert.equal(resposta.status, 200);
    const eventos = await eventosDe(resposta);
    assert.deepEqual(eventos.map((evento) => evento.tipo), ['mensagem_do_usuario', 'resposta', 'erro']);
    assert.match(eventos.at(-1).mensagem, /não tem fornecedor e modelo configurados/);
    assert.equal(query(`select string_agg(role, ',' order by id) from core.agent_messages where conversation_id = '${conversa}'`), 'usuario,registro');
  });

  it('com modelo configurado o agente responde, grava a conversa e registra o uso sem guardar texto', async () => {
    signIn(a.dono);
    const guardada = await submitAction('/config/ia', await acaoComCampo('/config/ia', 'chave'), { fornecedor: 'google', chave: chaveDeTeste() });
    assert.ok(guardada.status < 400);
    signOut();
    query(`insert into core.ai_task_models (organization_id, task, provider, model) values ('${a.org}', 'agente_conversacional', 'google', 'modelo-de-teste-a') returning task`);

    const nova = conversaDe(a.org, a.dono, 'Com modelo');
    const resposta = await enviarMensagem(nova, a.dono, 'Quais clientes eu tenho?');
    assert.equal(resposta.status, 200);
    assert.match(resposta.headers.get('content-type') ?? '', /application\/x-ndjson/);
    const eventos = await eventosDe(resposta);
    assert.deepEqual(eventos.map((evento) => evento.tipo), ['mensagem_do_usuario', 'resposta']);
    assert.equal(eventos[1].mensagem.papel, 'assistente');
    assert.ok(eventos[1].mensagem.texto.length > 0);
    assert.equal(query(`select string_agg(role, ',' order by id) from core.agent_messages where conversation_id = '${nova}'`), 'usuario,assistente');
    assert.equal(query(`select result || '|' || (steps > 0) from core.ai_usage where organization_id = '${a.org}' and task = 'agente_conversacional' order by id desc limit 1`), 'ok|true');
  });

  it('o aviso de escrita aparece para quem opera contas até aceitar, é gravado na auditoria e não aparece para leitor', async () => {
    const aviso = /O agente pode alterar as suas contas de anúncio/;
    const leitor = membro(a.org, 'viewer');
    signIn(leitor);
    assert.equal(aviso.test(await (await browse('/chat')).text()), false);
    signOut();

    signIn(a.dono);
    const antes = await (await browse('/chat')).text();
    assert.match(antes, aviso);
    assert.match(antes, /Li e autorizo/);
    const formulario = antes.split('<form').slice(1).map((pedaco) => pedaco.slice(0, pedaco.indexOf('</form>'))).find((candidato) => candidato.includes('Li e autorizo'));
    assert.ok(formulario, 'formulário do aceite');
    const idDaAcao = formulario.match(/name="\$ACTION_ID_([a-f0-9]+)"/)?.[1];
    assert.ok(idDaAcao, 'ação do aceite');
    const base = Number(query(`select coalesce(max(id), 0) from audit.audit_log`));
    const resposta = await submitAction('/chat', idDaAcao, { voltarPara: '/chat' });
    assert.ok(resposta.status < 400, `status ${resposta.status}`);

    assert.equal(query(`select count(*) from core.agent_write_consents where organization_id = '${a.org}' and user_id = '${a.dono}' and notice_version = 2`), '1');
    assert.equal(query(`select metadata::text from audit.audit_log where id > ${base} and action = 'agente.aviso_de_escrita.aceito' and organization_id = '${a.org}'`), '{"versao": 2}');
    assert.equal(aviso.test(await (await browse('/chat')).text()), false);
    signOut();
  });

  it('a tela antiga da estratégia leva ao chat', async () => {
    signIn(a.dono);
    const resposta = await browse(`/clientes/${a.cliente}/estrategia`);
    assert.ok([303, 307, 308].includes(resposta.status), `status ${resposta.status}`);
    assert.match(resposta.headers.get('location') ?? '', /\/chat$/);
    signOut();
  });
});
