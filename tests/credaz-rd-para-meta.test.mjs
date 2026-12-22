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
  assert.deepEqual(proximo('Reservar envio'), ['Esperar a reserva assentar']);
  assert.deepEqual(proximo('Esperar a reserva assentar'), ['Ver reservas do envio']);
  assert.deepEqual(proximo('Ver reservas do envio'), ['Comparar reservas']);
  assert.deepEqual(proximo('Comparar reservas'), ['Sou o primeiro a enviar?']);
  assert.deepEqual(proximo('Sou o primeiro a enviar?'), ['Enviar à API de Conversões']);
  assert.deepEqual(fluxo.connections['Sou o primeiro a enviar?'].main[1].map((ligacao) => ligacao.node), ['Descartar reserva']);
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
  assert.deepEqual(confirmacao.parameters.filters.conditions, [{ keyName: 'status_http', keyValue: '={{ $json.reserva_status }}' }]);
  assert.equal(confirmacao.onError, undefined);
  const descarte = no('Descartar reserva');
  assert.equal(descarte.parameters.operation, 'update');
  assert.deepEqual(descarte.parameters.filters.conditions, [{ keyName: 'status_http', keyValue: '={{ $json.minha_reserva }}' }]);
  assert.match(descarte.parameters.columns.value.status_http, /'descartado:' \+ \$execution\.id/);
});

function rodarComparacao(execucao, linhas) {
  const montado = { enviar: true, chave: 'abc:Perdido', canal: 'formulario', body: { data: [{ event_id: 'rdcrm_abc:Perdido' }] } };
  const codigo = new Function('$execution', '$input', '$', no('Comparar reservas').parameters.jsCode);
  const saida = codigo({ id: execucao }, { all: () => linhas.map((json) => ({ json })) }, () => ({ first: () => ({ json: montado }) }));
  assert.equal(saida.length, 1);
  return saida[0].json;
}

test('só a execução com a reserva mais antiga envia; a concorrente e o reenvio de evento já enviado descartam a própria reserva', () => {
  const linhas = [
    { id: 41, status_http: 'reservado:900' },
    { id: 40, status_http: 'reservado:899' },
  ];
  const perdedora = rodarComparacao('900', linhas);
  assert.equal(perdedora.primeiro, false);
  assert.equal(perdedora.minha_reserva, 'reservado:900');
  const vencedora = rodarComparacao('899', linhas);
  assert.equal(vencedora.primeiro, true);
  assert.equal(vencedora.minha_reserva, 'reservado:899');
  assert.equal(vencedora.body.data[0].event_id, 'rdcrm_abc:Perdido');
  assert.equal(rodarComparacao('901', [{ id: 7, status_http: 'migrado:memoria do n8n antigo' }, { id: 50, status_http: 'reservado:901' }]).primeiro, false);
  assert.equal(rodarComparacao('902', []).primeiro, false);
});

const LUZ = { id: '6afe1e2214058c001fa1b07c', nome: 'Crédito na conta de energia (Celpe)' };
const CARTAO = { id: '6afe1e378558d70022a630d7', nome: 'Empréstimo no cartão de crédito' };

function montarVenda({ liberado = null, valor = null, produto = null, vinculados = [], fechada = new Date(Date.now() - 2 * 86400000).toISOString(), leadId = null }) {
  const negociacao = {
    id: '6b1c00000000000000000001',
    name: 'Cliente',
    win: true,
    closed_at: fechada,
    deal_stage: { name: 'Aprovado' },
    deal_source: { _id: '6afe1e7f7d2654001dbc1dc1' },
    deal_products: vinculados.map((id) => ({ product_id: id })),
    deal_custom_fields: [
      { custom_field_id: '6afe225670678a001d492675', value: liberado },
      { custom_field_id: '6b0e135c8b0bd0001f99d933', value: valor },
      { custom_field_id: '6b0e13444cba98001f6f0ffd', value: produto },
      ...(leadId ? [{ custom_field_id: '6afe21ef2fbf58001fcfc746', value: leadId }] : [])
    ]
  };
  const preparo = { dealId: negociacao.id, telefone: '5581999990000', ph: 'a', externo: 'b' };
  const codigo = new Function('$', '$json', no('Montar evento da Meta').parameters.jsCode);
  return codigo(() => ({ first: () => ({ json: negociacao }) }), preparo).json;
}
const valorEnviado = (venda) => montarVenda(venda).body.data[0].custom_data.value;

test('a venda preenchida em "Valor" e "Produto", sem produto vinculado, é enviada com a comissão certa', () => {
  const saida = montarVenda({ valor: '1700', produto: [LUZ.nome] });
  assert.equal(saida.enviar, true);
  assert.equal(saida.body.data[0].event_name, 'Purchase');
  assert.equal(saida.body.data[0].custom_data.currency, 'BRL');
  assert.equal(saida.body.data[0].custom_data.value, 161.5);
});

test('"Valor liberado" e o produto vinculado têm prioridade sobre "Valor" e "Produto"', () => {
  assert.equal(valorEnviado({ liberado: '1000', valor: '1700', produto: [LUZ.nome], vinculados: [CARTAO.id] }), 30);
});

test('a venda sem nenhum valor continua sem envio e a venda sem produto sai com valor zero', () => {
  assert.deepEqual([montarVenda({ produto: [LUZ.nome] }).enviar, montarVenda({ produto: [LUZ.nome] }).motivo], [false, 'venda_sem_valor_liberado']);
  assert.equal(valorEnviado({ valor: '1700' }), 0);
});

test('toda opção com comissão do campo "Produto" do RD é reconhecida pelo nome', () => {
  const esperado = { 'Antecipação FGTS': 200, 'Consignado CLT': 30, 'Consignado INSS': 75, [LUZ.nome]: 95, 'Empréstimo Bolsa Família': 100, [CARTAO.nome]: 30 };
  for (const [nome, valor] of Object.entries(esperado)) assert.equal(valorEnviado({ valor: '1000', produto: [nome] }), valor, nome);
});

const PESSOAL = { id: '6afe1e2c60a6350021d87d54', nome: 'Empréstimo pessoal' };

test('empréstimo pessoal, sem comissão definida, não é enviado com valor zero: vira venda_sem_comissao e alerta', () => {
  for (const venda of [{ valor: '1000', produto: [PESSOAL.nome] }, { liberado: '1000', vinculados: [PESSOAL.id] }]) {
    const saida = montarVenda(venda);
    assert.deepEqual([saida.enviar, saida.motivo, saida.chave], [false, 'venda_sem_comissao', '6b1c00000000000000000001:Purchase']);
  }
  assert.equal(valorEnviado({ valor: '1000', produto: [PESSOAL.nome, LUZ.nome] }), 95);
  assert.deepEqual(fluxo.connections['Enviar?'].main[1].map((l) => l.node), ['Venda não enviada?']);
  assert.deepEqual(proximo('Venda não enviada?'), ['Alertar venda não enviada']);
  assert.equal(no('Alertar venda não enviada').type, 'n8n-nodes-base.stopAndError');
  const condicao = no('Venda não enviada?').parameters.conditions.conditions[0].leftValue.slice(4, -3);
  const alerta = (motivo) => new Function('$json', `return ${condicao};`)({ motivo });
  assert.deepEqual(['venda_sem_comissao', 'venda_sem_valor_liberado', 'valor_liberado_suspeito', 'etapa_sem_evento', 'perda_antiga'].map(alerta), [true, true, true, false, false]);
});

test('Purchase fechado há mais de 7 dias sai com event_time de agora; o recente mantém a data do fechamento', () => {
  const antigo = montarVenda({ valor: '1000', produto: [LUZ.nome], fechada: new Date(Date.now() - 9 * 86400000).toISOString() }).body.data[0];
  assert.ok(Math.abs(antigo.event_time - Math.floor(Date.now() / 1000)) < 5);
  assert.equal(antigo.custom_data.value, 95);
  assert.equal(antigo.event_name, 'Purchase');
  const fechada = new Date(Date.now() - 2 * 86400000);
  assert.equal(montarVenda({ valor: '1000', produto: [LUZ.nome], fechada: fechada.toISOString() }).body.data[0].event_time, Math.floor(fechada.getTime() / 1000));
});

test('o lead_id vai como texto, sem perder dígitos em IDs grandes', () => {
  const evento = montarVenda({ valor: '1000', produto: [LUZ.nome], leadId: '1234567890123456789' }).body.data[0];
  assert.equal(evento.user_data.lead_id, '1234567890123456789');
  assert.doesNotMatch(no('Montar evento da Meta').parameters.jsCode, /Number\(leadId\)/);
});
