import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const fluxo = JSON.parse(readFileSync('n8n/workflows/clientes/credaz/lead-meta-para-rd.json', 'utf8'));
const codigo = fluxo.nodes.find((item) => item.name === 'Montar negociação').parameters.jsCode;
const montar = (respostas) => new Function('$json', codigo)({
  id: '123456789012345',
  campaign_name: 'Credaz | Leads | Formulário | Luz | Caruaru | dez/26',
  ad_name: 'Conta de luz | Qualificado',
  field_data: Object.entries(respostas).map(([name, valor]) => ({ name, values: [valor] }))
}).json;
const CONTA_DE_ENERGIA = '6afe1e2214058c001fa1b07c';

test('o formulário de luz sem a pergunta de produto vira negociação de conta de energia', () => {
  const resultado = montar({ titular_conta: 'sim', conta_em_dia: 'em_dia', ocupacao: 'aposentado', nome_completo: 'Maria Souza', telefone: '81999990000' });
  assert.equal(resultado.produtoId, CONTA_DE_ENERGIA);
  assert.equal(resultado.qualificado, true);
  assert.equal(resultado.body.deal.name, 'Maria Souza · Crédito na conta de energia (Celpe) · Aposentado ou pensionista');
});

test('quem não é titular ou está com a conta atrasada chega marcado no nome da negociação', () => {
  const resultado = montar({ titular_conta: 'nao', conta_em_dia: 'atrasada', ocupacao: 'clt', nome_completo: 'João Lima', telefone: '81999990000' });
  assert.equal(resultado.qualificado, false);
  assert.equal(resultado.body.deal.name, 'João Lima · Crédito na conta de energia (Celpe) · CLT · ⚠ não é titular da conta · ⚠ conta de luz atrasada');
});

test('a conciliação de hora em hora também busca os leads do formulário de luz qualificado', () => {
  const conciliacao = JSON.parse(readFileSync('n8n/workflows/clientes/credaz/conciliacao-leads.json', 'utf8'));
  const lista = conciliacao.nodes.find((item) => item.name === 'Formulários de lead').parameters.jsCode;
  const formularios = new Function(lista)().map((item) => item.json.form_id);
  assert.deepEqual(formularios, ['2394588564644506', '1100619493022566', '1480850270150176']);
});

test('o formulário antigo, com a pergunta de produto, continua igual', () => {
  const resultado = montar({ produto: 'consignado_inss', nome_completo: 'Ana Reis', telefone: '81999990000' });
  assert.equal(resultado.produtoId, '6afe1dcd60a635001dd87b0d');
  assert.equal(resultado.qualificado, true);
  assert.equal(resultado.body.deal.name, 'Ana Reis · Consignado INSS');
});

const CAMPO_TITULAR = '6b1f40b03dd703001d2c9477';
const CAMPO_CONTA_EM_DIA = '6b1f40b003070f001f73605d';
const CAMPO_OCUPACAO = '6b1f40b1f634d8001dc4d3a5';
const camposDe = (resultado) => Object.fromEntries(resultado.body.deal.deal_custom_fields.map((campo) => [campo.custom_field_id, campo.value]));

test('as respostas do formulário de luz preenchem os campos da negociação', () => {
  const casos = [
    [{ titular_conta: 'sim', conta_em_dia: 'em_dia', ocupacao: 'aposentado' }, ['Sim', 'Em dia', 'Aposentado ou pensionista']],
    [{ titular_conta: 'nao', conta_em_dia: 'atrasada', ocupacao: 'clt' }, ['Não', 'Atrasada', 'CLT']],
    [{ titular_conta: 'sim', conta_em_dia: 'em_dia', ocupacao: 'servidor' }, ['Sim', 'Em dia', 'Servidor público']],
    [{ titular_conta: 'sim', conta_em_dia: 'em_dia', ocupacao: 'autonomo' }, ['Sim', 'Em dia', 'Autônomo ou informal']],
    [{ titular_conta: 'sim', conta_em_dia: 'em_dia', ocupacao: 'sem_renda' }, ['Sim', 'Em dia', 'Sem renda fixa']]
  ];
  for (const [respostas, esperado] of casos) {
    const campos = camposDe(montar({ ...respostas, nome_completo: 'Maria Souza', telefone: '81999990000' }));
    assert.deepEqual([campos[CAMPO_TITULAR], campos[CAMPO_CONTA_EM_DIA], campos[CAMPO_OCUPACAO]], esperado);
  }
});

test('o formulário antigo não envia os campos do formulário de luz', () => {
  const campos = camposDe(montar({ produto: 'consignado_inss', nome_completo: 'Ana Reis', telefone: '81999990000' }));
  assert.deepEqual(Object.keys(campos), ['6afe21ef2fbf58001fcfc746', '6afe22183d2fa7001f66c56c', '6afe222b525dfe001d864664']);
});

const no = (nome) => {
  const achado = fluxo.nodes.find((item) => item.name === nome);
  assert.ok(achado, nome);
  return achado;
};
const saidas = (nome, indice = 0) => ((fluxo.connections[nome] || { main: [] }).main[indice] || []).map((ligacao) => ligacao.node);
const alcancaveis = (inicio) => {
  const vistos = new Set();
  const fila = [inicio];
  while (fila.length) {
    const atual = fila.shift();
    if (vistos.has(atual)) continue;
    vistos.add(atual);
    for (const saida of (fluxo.connections[atual] || { main: [] }).main) for (const ligacao of saida) fila.push(ligacao.node);
  }
  return vistos;
};
const rodar = (nome, { entrada = [], nos = {}, execucao = '100' } = {}) => {
  const $ = (outro) => {
    const valor = nos[outro];
    const lista = Array.isArray(valor) ? valor : valor === undefined ? [] : [valor];
    return { first: () => ({ json: lista[0] }), all: () => lista.map((json) => ({ json })), isExecuted: valor !== undefined };
  };
  const $input = { all: () => entrada.map((json) => ({ json })), first: () => ({ json: entrada[0] }) };
  return new Function('$input', '$', '$execution', no(nome).parameters.jsCode)($input, $, { id: execucao });
};
const LEAD = { leadgen_id: '1234567890123456', page_id: '1000117996519094', form_id: '1480850270150176', origem: 'webhook' };
const agora = () => new Date().toISOString();
const ha = (minutos) => new Date(Date.now() - minutos * 60000).toISOString();

test('o lead é reservado e relido antes de buscar na Meta, e só a execução com a reserva mais antiga segue', () => {
  assert.deepEqual(saidas('Lead recebido'), ['Ver registros do lead']);
  assert.deepEqual(saidas('Ver registros do lead'), ['Ainda não processado?']);
  assert.deepEqual(saidas('Ainda não processado?'), ['Reservar lead']);
  assert.deepEqual(saidas('Reservar lead'), ['Esperar a reserva assentar']);
  assert.deepEqual(saidas('Esperar a reserva assentar'), ['Ver reservas do lead']);
  assert.deepEqual(saidas('Ver reservas do lead'), ['Comparar reservas do lead']);
  assert.deepEqual(saidas('Comparar reservas do lead'), ['Sou o primeiro a processar?']);
  assert.deepEqual(saidas('Sou o primeiro a processar?'), ['Buscar lead na Meta']);
  assert.deepEqual(saidas('Sou o primeiro a processar?', 1), ['Descartar reserva do lead']);
  assert.equal(no('Reservar lead').parameters.dataTableId.value, 'MmdRsOqfcuSZxnqE');
  assert.match(no('Reservar lead').parameters.columns.value.deal_id, /'reserva-' \+ \$execution\.id/);
  assert.equal(no('Registrar processado').parameters.operation, 'update');
  assert.deepEqual(no('Registrar processado').parameters.filters.conditions, [{ keyName: 'deal_id', keyValue: "={{ 'reserva-' + $execution.id }}" }]);
});

test('o POST da negociação não repete sozinho e só é alcançado quando não há negociação aberta', () => {
  const criar = no('Criar negociação no RD');
  assert.equal(criar.retryOnFail, undefined);
  assert.equal(criar.onError, 'continueErrorOutput');
  const quemCria = Object.entries(fluxo.connections).filter(([, s]) => s.main.some((saida) => saida.some((l) => l.node === 'Criar negociação no RD'))).map(([origem]) => origem);
  assert.deepEqual(quemCria, ['Já tem negociação aberta?']);
  assert.deepEqual(saidas('Já tem negociação aberta?', 1), ['Criar negociação no RD']);
});

test('lead já registrado ou com reserva viva de outra execução para; reserva velha ou que falhou não segura o lead', () => {
  const ver = (linhas) => rodar('Ainda não processado?', { entrada: linhas, nos: { 'Lead recebido': LEAD } });
  assert.deepEqual(ver([{}]).map((i) => i.json), [LEAD]);
  assert.deepEqual(ver([{ id: 1, deal_id: '6b1c00000000000000000001', createdAt: ha(600) }]), []);
  assert.deepEqual(ver([{ id: 1, deal_id: '', createdAt: ha(600) }]), []);
  assert.deepEqual(ver([{ id: 1, deal_id: 'reserva-50', createdAt: ha(2) }]), []);
  assert.equal(ver([{ id: 1, deal_id: 'reserva-50', createdAt: ha(30) }]).length, 1);
  assert.equal(ver([{ id: 1, deal_id: 'falhou-50', createdAt: ha(2) }, { id: 2, deal_id: 'descartado-51', createdAt: ha(2) }]).length, 1);
});

test('na disputa, vence a reserva viva mais antiga; reserva abandonada e lead já registrado não contam a favor', () => {
  const comparar = (execucao, linhas) => rodar('Comparar reservas do lead', { entrada: linhas, nos: { 'Lead recebido': LEAD }, execucao })[0].json;
  const linhas = [{ id: 9, deal_id: 'reserva-901', createdAt: agora() }, { id: 8, deal_id: 'reserva-900', createdAt: agora() }];
  assert.equal(comparar('900', linhas).primeiro, true);
  assert.equal(comparar('901', linhas).primeiro, false);
  assert.equal(comparar('901', linhas).minha_reserva, 'reserva-901');
  assert.equal(comparar('900', linhas).leadgen_id, LEAD.leadgen_id);
  assert.equal(comparar('901', [{ id: 3, deal_id: 'reserva-700', createdAt: ha(60) }, { id: 9, deal_id: 'reserva-901', createdAt: agora() }]).primeiro, true);
  assert.equal(comparar('901', [{ id: 3, deal_id: '6b1c00000000000000000001', createdAt: ha(60) }, { id: 9, deal_id: 'reserva-901', createdAt: agora() }]).primeiro, false);
  assert.equal(comparar('901', []).primeiro, false);
});

test('o telefone do lead vira as variantes com e sem 55 e com e sem o nono dígito', () => {
  const variantes = (telefone) => rodar('RD · variantes', { nos: { 'Montar negociação': { telefone } } }).map((i) => i.json.phone);
  assert.deepEqual(variantes('+5581999990000'), ['+5581999990000', '81999990000', '+558199990000']);
  assert.deepEqual(variantes('+558199990000'), ['+558199990000', '8199990000', '+5581999990000']);
  assert.deepEqual(variantes(''), ['']);
  assert.equal(montar({ nome_completo: 'Ana', telefone: '(81) 99999-0000', titular_conta: 'sim' }).telefone, '+5581999990000');
});

const NEGOCIACAO_NOVA = montar({ titular_conta: 'sim', conta_em_dia: 'em_dia', ocupacao: 'clt', nome_completo: 'Maria Souza', telefone: '81999990000' });
const VARIANTES = [{ phone: '+5581999990000' }, { phone: '81999990000' }, { phone: '+558199990000' }];
const contatoRd = (entrada) => rodar('RD · contato', { entrada, nos: { 'Montar negociação': NEGOCIACAO_NOVA, 'RD · variantes': VARIANTES } })[0].json;
const ABERTA = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const FECHADA = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const CONTATO = 'cccccccccccccccccccccccc';

test('com negociação aberta de um contato do mesmo telefone, o fluxo não cria outra', () => {
  const r = contatoRd([{ contacts: [{ _id: CONTATO, phones: [{ phone: '(81) 99999-0000' }], deals: [
    { _id: FECHADA, win: true, closed_at: '2026-11-01T10:00:00-03:00', created_at: '2026-10-01' },
    { _id: ABERTA, win: null, created_at: '2026-12-01' }
  ] }, { _id: 'dddddddddddddddddddddddd', phones: [{ phone: '81988887777' }], deals: [{ _id: 'eeeeeeeeeeeeeeeeeeeeeeee', win: null }] }] }]);
  assert.equal(r.dealId, ABERTA);
  assert.equal(r.contatoId, CONTATO);
  const existente = new Set(alcancaveis('Ler negociação aberta'));
  for (const proibido of ['Criar negociação no RD', 'Gerar tarefa inicial', 'Avisar conversões']) assert.equal(existente.has(proibido), false, proibido);
  assert.ok(existente.has('Registrar processado (negociação existente)'));
});

test('contato conhecido só com negociações encerradas: cria a negociação sem contato novo e vincula o existente', () => {
  const r = contatoRd([{ contacts: [{ _id: CONTATO, phones: [{ phone: '+55 81 9999-0000' }], deals: [{ _id: FECHADA, win: false, closed_at: '2026-11-01' }] }] }, { contacts: [] }]);
  assert.equal(r.dealId, '');
  assert.equal(r.contatoId, CONTATO);
  assert.deepEqual(r.dealIdsDoContato, [FECHADA]);
  assert.equal(r.corpo.contacts, undefined);
  assert.deepEqual(r.corpo.deal, NEGOCIACAO_NOVA.body.deal);
  assert.deepEqual(saidas('Resolver pendência'), ['Tem contato existente?']);
  assert.deepEqual(saidas('Tem contato existente?'), ['Vincular contato existente']);
  const vinculo = no('Vincular contato existente').parameters;
  assert.equal(vinculo.method, 'PUT');
  assert.match(vinculo.url, /contacts\/\{\{ \$\('RD · contato'\)\.first\(\)\.json\.contatoId \}\}$/);
  assert.match(vinculo.jsonBody, /deal_ids: \[\.\.\.new Set\(\[\.\.\.\$\('RD · contato'\)\.first\(\)\.json\.dealIdsDoContato, \$\('Criar negociação no RD'\)\.first\(\)\.json\._id\]\)\]/);
});

test('telefone sem contato no RD cria a negociação com o contato novo; busca que falhou sem achar nada não cria', () => {
  const r = contatoRd([{ contacts: [{ _id: CONTATO, phones: [{ phone: '81911112222' }], deals: [] }] }]);
  assert.equal(r.contatoId, '');
  assert.deepEqual(r.corpo, NEGOCIACAO_NOVA.body);
  assert.throws(() => contatoRd([{ error: { message: 'timeout' } }, { contacts: [] }]), /busca do contato/);
  assert.equal(no('RD · contato').onError, 'continueErrorOutput');
  assert.deepEqual(saidas('RD · contato', 1), ['Motivo da falha']);
});

test('na negociação aberta, os campos do lead só preenchem o que está vazio e a nota cita campanha e anúncio', () => {
  const existente = { _id: ABERTA, deal_custom_fields: [
    { custom_field_id: '6afe21ef2fbf58001fcfc746', value: '' },
    { custom_field: { _id: '6b1f40b1f634d8001dc4d3a5', label: 'Ocupação' }, value: 'Servidor público' },
    { custom_field_id: '6b0e135c8b0bd0001f99d933', value: '2500' }
  ] };
  const lead = { campaign_name: 'Credaz | Luz', ad_name: 'Conta de luz | Qualificado' };
  const r = rodar('Montar complemento', { entrada: [existente], nos: { 'Montar negociação': NEGOCIACAO_NOVA, 'Buscar lead na Meta': lead, 'RD · contato': { dealId: ABERTA } } })[0].json;
  const campos = Object.fromEntries(r.body.deal.deal_custom_fields.map((c) => [c.custom_field_id, c.value]));
  assert.equal(campos['6afe21ef2fbf58001fcfc746'], '123456789012345');
  assert.equal(campos['6b1f40b1f634d8001dc4d3a5'], 'Servidor público');
  assert.equal(campos['6b0e135c8b0bd0001f99d933'], '2500');
  assert.equal(campos['6afe22183d2fa7001f66c56c'], 'Credaz | Leads | Formulário | Luz | Caruaru | dez/26');
  assert.equal(campos[CAMPO_TITULAR], 'Sim');
  assert.equal(r.acrescentados.includes('6b1f40b1f634d8001dc4d3a5'), false);
  assert.equal(r.dealId, ABERTA);
  assert.equal(r.nota.activity.deal_id, ABERTA);
  assert.match(r.nota.activity.text, /^Novo formulário da Meta: Credaz \| Luz\/Conta de luz \| Qualificado/);
  assert.equal(no('Atualizar negociação existente').parameters.method, 'PUT');
  assert.equal(no('Anotar novo formulário').parameters.url, 'https://crm.rdstation.com/api/v1/activities');
  assert.deepEqual(saidas('Montar complemento'), ['Atualizar negociação existente']);
  assert.deepEqual(saidas('Atualizar negociação existente'), ['Anotar novo formulário']);
  assert.deepEqual(saidas('Anotar novo formulário'), ['Registrar processado (negociação existente)']);
});

test('vincular contato, produto, tarefa inicial e aviso de conversões não falham em silêncio: a pendência é gravada e o fluxo para com erro', () => {
  const passos = [['Vincular contato existente', 'Falhou: vincular contato', 'Tem produto?'], ['Vincular produto', 'Falhou: vincular produto', 'Gerar tarefa inicial'],
    ['Gerar tarefa inicial', 'Falhou: tarefa inicial', 'Avisar conversões'], ['Avisar conversões', 'Falhou: avisar conversões', 'Juntar pendências']];
  for (const [passo, falha, seguinte] of passos) {
    assert.equal(no(passo).onError, 'continueErrorOutput', passo);
    assert.deepEqual(saidas(passo), [seguinte], passo);
    assert.deepEqual(saidas(passo, 1), [falha], passo);
    assert.deepEqual(saidas(falha), [seguinte], falha);
  }
  const seguemMesmoComErro = fluxo.nodes.filter((item) => item.onError === 'continueRegularOutput').map((item) => item.name).sort();
  assert.deepEqual(seguemMesmoComErro, ['Descartar reserva do lead', 'Liberar reserva do lead', 'RD · buscar contato', 'Resolver pendência', 'Resolver pendência (negociação existente)']);
  assert.deepEqual(saidas('Juntar pendências'), ['Guardar pendência pós-criação']);
  assert.equal(no('Guardar pendência pós-criação').parameters.operation, 'upsert');
  assert.deepEqual(saidas('Guardar pendência pós-criação'), ['Alertar pendência pós-criação']);
  assert.equal(no('Alertar pendência pós-criação').type, 'n8n-nodes-base.stopAndError');
  const falhou = rodar('Falhou: tarefa inicial', { entrada: [{ error: { message: 'connect ECONNREFUSED' } }] })[0].json.falha;
  assert.equal(falhou, 'Gerar tarefa inicial: connect ECONNREFUSED');
  assert.deepEqual(rodar('Juntar pendências'), []);
  const juntou = rodar('Juntar pendências', { nos: { 'Falhou: vincular produto': { falha: 'Vincular produto: 500' }, 'Falhou: avisar conversões': { falha: 'Avisar conversões: 502' } } });
  assert.equal(juntou[0].json.motivo, 'Vincular produto: 500 | Avisar conversões: 502');
});

test('a pendência do lead é uma linha só por leadgen_id, conta as tentativas e desiste avisando uma vez na quinta', () => {
  const guardar = no('Guardar lead pendente').parameters;
  assert.equal(guardar.operation, 'upsert');
  assert.deepEqual(guardar.filters.conditions.map((c) => c.keyName), ['leadgen_id']);
  assert.equal(guardar.columns.value.tentativas, '={{ $json.tentativas }}');
  const contar = (linhas) => rodar('Contar tentativa', { entrada: linhas, nos: { 'Motivo da falha': { motivo: 'timeout' } } })[0].json;
  assert.deepEqual(contar([{}]), { motivo: 'timeout', tentativas: 1, status: 'pendente', alertar: true });
  assert.deepEqual(contar([{ id: 4, tentativas: 2, status: 'pendente' }]), { motivo: 'timeout', tentativas: 3, status: 'pendente', alertar: false });
  assert.deepEqual(contar([{ id: 4, tentativas: 4, status: 'pendente' }]), { motivo: 'timeout', tentativas: 5, status: 'desistido', alertar: true });
  assert.equal(contar([{ id: 4, tentativas: 5, status: 'desistido' }]).alertar, false);
  for (const origem of ['Buscar lead na Meta', 'RD · contato', 'Ler negociação aberta', 'Atualizar negociação existente', 'Anotar novo formulário', 'Criar negociação no RD']) {
    assert.deepEqual(saidas(origem, 1), ['Motivo da falha'], origem);
  }
  assert.deepEqual(saidas('Motivo da falha'), ['Liberar reserva do lead']);
  assert.deepEqual(no('Liberar reserva do lead').parameters.filters.conditions, [{ keyName: 'deal_id', keyValue: "={{ 'reserva-' + $execution.id }}" }]);
  assert.deepEqual(saidas('Liberar reserva do lead'), ['Ver pendência do lead']);
  assert.deepEqual(saidas('Ver pendência do lead'), ['Contar tentativa']);
  assert.deepEqual(saidas('Contar tentativa'), ['Guardar lead pendente']);
  assert.deepEqual(saidas('Guardar lead pendente'), ['Alertar?']);
  assert.deepEqual(saidas('Alertar?'), ['Disparar alerta']);
  assert.equal(rodar('Motivo da falha', { entrada: [{ error: { message: 'Request failed with status code 500' } }] })[0].json.motivo, 'Request failed with status code 500');
});

const conciliacao = JSON.parse(readFileSync('n8n/workflows/clientes/credaz/conciliacao-leads.json', 'utf8'));
const noConciliacao = (nome) => conciliacao.nodes.find((item) => item.name === nome);

test('a conciliação pagina pela Meta, pede só as últimas 48 h e não engole a falha do lead', () => {
  const listar = noConciliacao('Listar leads do formulário').parameters;
  const filtro = listar.queryParameters.parameters.find((p) => p.name === 'filtering').value;
  const valor = JSON.parse(new Function('Math', 'Date', 'JSON', `return ${filtro.slice(4, -3)};`)(Math, Date, JSON));
  assert.equal(valor[0].field, 'time_created');
  assert.equal(valor[0].operator, 'GREATER_THAN');
  assert.ok(Math.abs(valor[0].value - (Math.floor(Date.now() / 1000) - 48 * 3600)) < 5);
  const paginacao = listar.options.pagination.pagination;
  assert.equal(paginacao.paginationMode, 'responseContainsNextURL');
  assert.equal(paginacao.nextURL, '={{ $response.body.paging.next }}');
  const processar = noConciliacao('Processar lead (ignora os já processados)');
  assert.equal(processar.onError, 'continueErrorOutput');
  assert.deepEqual(conciliacao.connections['Processar lead (ignora os já processados)'].main[1].map((l) => l.node), ['Resumir falhas']);
  assert.deepEqual(conciliacao.connections['Resumir falhas'].main[0].map((l) => l.node), ['Alertar falhas da conciliação']);
  assert.equal(noConciliacao('Alertar falhas da conciliação').type, 'n8n-nodes-base.stopAndError');
});

test('a conciliação junta as páginas, tira repetidos, antigos e desistidos', () => {
  const codigoUm = noConciliacao('Um item por lead').parameters.jsCode;
  const paginas = [{ data: [{ id: '1', form_id: '10', created_time: new Date().toISOString() }, { id: '2', form_id: '10', created_time: new Date(Date.now() - 72 * 3600000).toISOString() }] },
    { data: [{ id: '1', form_id: '10', created_time: new Date().toISOString() }, { id: '3', form_id: '11', created_time: new Date().toISOString() }, { id: '4', form_id: '11' }] }];
  const $ = () => ({ all: () => paginas.map((json) => ({ json })) });
  const saida = new Function('$input', '$', codigoUm)({ all: () => [{ json: { leadgen_id: '3', status: 'desistido' } }] }, $);
  assert.deepEqual(saida.map((i) => i.json.leadgen_id), ['1', '4']);
  assert.deepEqual(saida[0].json, { leadgen_id: '1', page_id: '1000117996519094', form_id: '10', origem: 'conciliacao' });
  const resumo = new Function('$input', '$', noConciliacao('Resumir falhas').parameters.jsCode)(
    { all: () => [{ json: { error: 'x' }, pairedItem: { item: 1 } }] },
    () => ({ all: () => [{ json: { leadgen_id: '1' } }, { json: { leadgen_id: '4' } }] }));
  assert.deepEqual(resumo[0].json, { total: 1, leads: '4' });
});
