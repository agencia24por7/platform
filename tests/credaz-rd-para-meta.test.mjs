import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const fluxo = JSON.parse(readFileSync('n8n/workflows/clientes/credaz/rd-para-meta-conversoes.json', 'utf8'));
const no = (nome) => fluxo.nodes.find((item) => item.name === nome);
const proximo = (nome) => fluxo.connections[nome].main[0].map((ligacao) => ligacao.node);
const TABELA_DO_LOG = '7Uv41HEzJ0rY1j38';

test('a trava contra reenvio não usa a memória do fluxo, que começa vazia em outro servidor e se perde em execuções simultâneas', () => {
  for (const item of fluxo.nodes) {
    assert.doesNotMatch(JSON.stringify(item.parameters), /getWorkflowStaticData/, item.name);
  }
});

test('nenhum evento chega à API de Conversões sem passar pelo log e pela reserva', () => {
  assert.deepEqual(proximo('Enviar?'), ['Ainda não enviado?']);
  assert.deepEqual(proximo('Ainda não enviado?'), ['Reservar envio']);
  assert.deepEqual(proximo('Reservar envio'), ['Ver reservas do envio']);
  assert.deepEqual(proximo('Ver reservas do envio'), ['Sou o primeiro a enviar?']);
  assert.deepEqual(proximo('Sou o primeiro a enviar?'), ['Enviar à API de Conversões']);
  const quemEnvia = Object.entries(fluxo.connections)
    .filter(([, saidas]) => saidas.main.some((saida) => saida.some((ligacao) => ligacao.node === 'Enviar à API de Conversões')))
    .map(([origem]) => origem);
  assert.deepEqual(quemEnvia, ['Sou o primeiro a enviar?']);
});

test('a consulta, a reserva e a confirmação usam a tabela do log de auditoria pelo event_id', () => {
  const consulta = no('Ainda não enviado?');
  assert.equal(consulta.parameters.operation, 'rowNotExists');
  assert.equal(consulta.parameters.dataTableId.value, TABELA_DO_LOG);
  assert.equal(consulta.parameters.filters.conditions[0].keyName, 'event_id');
  assert.equal(no('Reservar envio').parameters.dataTableId.value, TABELA_DO_LOG);
  assert.match(no('Reservar envio').parameters.columns.value.status_http, /'reservado:' \+ \$execution\.id/);
  const confirmacao = no('Gravar no log de auditoria');
  assert.equal(confirmacao.parameters.operation, 'update');
  assert.deepEqual(confirmacao.parameters.filters.conditions, [{ keyName: 'id', keyValue: '={{ $json.reserva_id }}' }]);
});

function rodarSouOPrimeiro(execucao, linhas) {
  const montado = { enviar: true, chave: 'abc:Perdido', canal: 'formulario', body: { data: [{ event_id: 'rdcrm_abc:Perdido' }] } };
  const codigo = new Function('$execution', '$input', '$', no('Sou o primeiro a enviar?').parameters.jsCode);
  return codigo({ id: execucao }, { all: () => linhas.map((json) => ({ json })) }, () => ({ first: () => ({ json: montado }) }));
}

test('só a execução com a reserva mais antiga envia; a concorrente e o reenvio de evento já enviado param', () => {
  const linhas = [
    { id: 41, status_http: 'reservado:900' },
    { id: 40, status_http: 'reservado:899' },
  ];
  assert.deepEqual(rodarSouOPrimeiro('900', linhas), []);
  const enviado = rodarSouOPrimeiro('899', linhas);
  assert.equal(enviado.length, 1);
  assert.equal(enviado[0].json.reserva_id, 40);
  assert.equal(enviado[0].json.body.data[0].event_id, 'rdcrm_abc:Perdido');
  assert.deepEqual(rodarSouOPrimeiro('901', [{ id: 7, status_http: 'migrado:memoria do n8n antigo' }, { id: 50, status_http: 'reservado:901' }]), []);
  assert.deepEqual(rodarSouOPrimeiro('902', []), []);
});
