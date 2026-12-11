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
