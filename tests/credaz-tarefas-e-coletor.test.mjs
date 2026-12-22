import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const tarefas = JSON.parse(readFileSync('n8n/workflows/clientes/credaz/tarefas-por-etapa.json', 'utf8'));
const codigoTarefa = tarefas.nodes.find((item) => item.name === 'Escolher tarefa da etapa').parameters.jsCode;
const FONTE_DIGITAL = '6afe1e7f7d2654001dbc1dc1';
const OUTRA_FONTE = '6afe1e7f7d2654001dbc1dc2';
const NOVO_LEAD = '6afe1d632fbf58001fcfc512';
const ANALISE = '6afe1d632fbf58001fcfc514';

const relogio = (iso) => class extends Date {
  constructor(...args) { if (args.length) super(...args); else super(iso); }
  static now() { return new Date(iso).getTime(); }
};
const escolher = (negociacao, agora = '2026-12-22T13:00:00Z') => new Function('$input', 'Date', codigoTarefa)(
  { first: () => ({ json: { id: 'aaaaaaaaaaaaaaaaaaaaaaaa', user: { id: 'u1' }, win: null, ...negociacao } }) }, relogio(agora));
const campo = (label, value) => ({ custom_field: { label }, value });
const prazo = (agora) => {
  const saida = escolher({ deal_stage: { id: ANALISE }, deal_source: { _id: OUTRA_FONTE } }, agora);
  return `${saida[0].json.body.task.date} ${saida[0].json.body.task.hour}`;
};

test('negociação conduzida pelo agente (fonte Digital sem pausa ou com pausa vencida) não gera tarefa para o time', () => {
  assert.deepEqual(escolher({ deal_stage: { id: ANALISE }, deal_source: { _id: FONTE_DIGITAL } }), []);
  assert.deepEqual(escolher({ deal_stage: { id: ANALISE }, deal_source: { _id: FONTE_DIGITAL }, deal_custom_fields: [campo('Agente IA - pausado até', '')] }), []);
  assert.deepEqual(escolher({ deal_stage: { id: ANALISE }, deal_source: { _id: FONTE_DIGITAL }, deal_custom_fields: [campo('Agente IA - pausado até', '21/12/2026 09:00')] }), []);
});

test('pausada para o time, com pausa ilegível ou de outra fonte, a tarefa sai normalmente', () => {
  const casos = [
    { deal_source: { _id: FONTE_DIGITAL }, deal_custom_fields: [campo('Agente IA - pausado até', '29/12/2026 10:00')] },
    { deal_source: { _id: FONTE_DIGITAL }, deal_custom_fields: [campo('Agente IA - pausado até', '22/12/2026 10:30')] },
    { deal_source: { _id: FONTE_DIGITAL }, deal_custom_fields: [campo('Agente IA - pausado até', 'semana que vem')] },
    { deal_source: { _id: OUTRA_FONTE } },
    {}
  ];
  for (const caso of casos) assert.equal(escolher({ deal_stage: { id: ANALISE }, ...caso }).length, 1, JSON.stringify(caso));
  assert.deepEqual(escolher({ deal_stage: { id: ANALISE }, deal_source: { _id: FONTE_DIGITAL }, deal_custom_fields: [campo('Agente IA - pausado até', '22/12/2026 09:30')] }), []);
});

test('o lead do formulário continua com a tarefa de primeiro contato mesmo com fonte Digital', () => {
  const formulario = { deal_source: { _id: FONTE_DIGITAL }, deal_custom_fields: [{ custom_field_id: '6afe21ef2fbf58001fcfc746', value: '123' }] };
  assert.equal(escolher({ deal_stage: { id: NOVO_LEAD }, ...formulario }).length, 1);
  assert.deepEqual(escolher({ deal_stage: { id: ANALISE }, ...formulario }), []);
  assert.deepEqual(escolher({ deal_stage: { id: NOVO_LEAD }, deal_source: { _id: FONTE_DIGITAL } }), []);
});

test('o prazo é montado na data de Recife, empurrado para o horário comercial e para dia útil', () => {
  assert.equal(prazo('2026-12-22T13:00:00Z'), '2026-12-22 12:00');
  assert.equal(prazo('2026-12-01T01:30:00Z'), '2026-12-01 09:00');
  assert.equal(prazo('2026-11-30T19:30:00Z'), '2026-12-01 09:00');
  assert.equal(prazo('2026-11-30T10:00:00Z'), '2026-11-30 09:00');
  assert.equal(prazo('2026-12-31T22:00:00Z'), '2027-01-01 09:00');
  assert.equal(prazo('2026-12-19T13:00:00Z'), '2026-12-21 09:00');
  assert.equal(prazo('2026-12-18T20:00:00Z'), '2026-12-21 09:00');
  assert.equal(prazo('2026-12-20T23:00:00Z'), '2026-12-21 09:00');
  assert.equal(prazo('2026-12-22T18:30:00Z'), '2026-12-22 17:30');
  assert.equal(prazo('2026-12-22T19:00:00Z'), '2026-12-23 09:00');
});

test('negociação encerrada ou em etapa sem tarefa continua sem tarefa', () => {
  assert.deepEqual(escolher({ deal_stage: { id: ANALISE }, win: true }), []);
  assert.deepEqual(escolher({ deal_stage: { id: 'ffffffffffffffffffffffff' } }), []);
});

const coletor = JSON.parse(readFileSync('n8n/workflows/clientes/credaz/coletor-diario.json', 'utf8'));
const codigoConciliacao = coletor.nodes.find((item) => item.name === 'Linhas: conciliacao').parameters.jsCode;

test('aprovadas sem valor liberado conta todas as abertas em Aprovado, no retrato do dia de hoje, e ignora reservas de lead', () => {
  const deal = (id, criada, extra) => ({ id, created_at: criada, deal_stage: { name: 'Aprovado' }, win: null, deal_custom_fields: [], deal_source: { name: 'Digital' }, ...extra });
  const deals = [
    deal('1', '2026-11-02T10:00:00-03:00'),
    deal('2', '2026-12-22T10:00:00-03:00'),
    deal('3', '2026-11-02T10:00:00-03:00', { deal_custom_fields: [{ custom_field: { label: 'Valor liberado (R$)' }, value: '1.500,00' }] }),
    deal('4', '2026-11-02T10:00:00-03:00', { win: true }),
    deal('5', '2026-11-02T10:00:00-03:00', { deal_stage: { name: 'Proposta no banco' } })
  ];
  const nos = {
    'RD: negociações': [{ json: { deals, has_more: false } }],
    'Config': [{ json: { desde: '2026-12-21', ate: '2026-12-22', hoje: '2026-12-22', agora: '2026-12-22T15:00:00Z' } }],
    'Linhas: meta_insights': []
  };
  const $ = (nome) => ({ all: () => nos[nome], first: () => nos[nome][0] });
  const registrados = [{ createdAt: '2026-12-22T13:00:00Z', deal_id: 'x' }, { createdAt: '2026-12-22T13:00:00Z', deal_id: 'reserva-9' }, { createdAt: '2026-12-22T13:00:00Z', deal_id: 'falhou-9' }];
  const linhas = new Function('$', '$input', codigoConciliacao)($, { all: () => registrados.map((json) => ({ json })) }).map((i) => i.json);
  const porDia = Object.fromEntries(linhas.map((l) => [l.data, l]));
  assert.equal(porDia['2026-12-22'].aprovadas_sem_valor_liberado, 2);
  assert.equal('aprovadas_sem_valor_liberado' in porDia['2026-12-21'], false);
  assert.equal(porDia['2026-12-22'].leads_registrados_n8n, 1);
});
