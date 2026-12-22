import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ARQUIVOS = { atendimento: 'atendimento-whatsapp.json', ferramentas: 'cfz-ferramentas.json', retorno: 'cfz-retorno.json' }

function gerar() {
  const pasta = mkdtempSync(join(tmpdir(), 'credaz-'))
  execFileSync('python3', ['-I', join(raiz, 'n8n/geradores/credaz_atendimento.py'), pasta, 'CANAL', 'a-definir-entrada', 'a-definir-cfz', 'homologacao', 'Sergio Gabriel', '81994017872'], { cwd: raiz })
  const fluxos = Object.fromEntries(Object.entries(ARQUIVOS).map(([k, arquivo]) => [k, JSON.parse(readFileSync(join(pasta, arquivo), 'utf8'))]))
  rmSync(pasta, { recursive: true })
  return fluxos
}

const fluxos = gerar()
const no = (fluxo, nome) => {
  const achado = fluxo.nodes.find((n) => n.name === nome)
  assert.ok(achado, 'nó ausente: ' + nome)
  return achado
}

function rodar(fluxo, nome, nos, entrada = {}) {
  const $ = (n) => {
    if (!(n in nos)) return { isExecuted: false, first: () => { throw new Error('nó não executado: ' + n) }, all: () => [] }
    const itens = Array.isArray(nos[n]) ? nos[n] : [nos[n]]
    return { isExecuted: true, first: () => ({ json: itens[0] }), all: () => itens.map((json) => ({ json })) }
  }
  const $input = { first: () => ({ json: entrada }), all: () => [{ json: entrada }] }
  return new Function('$', '$input', '$json', no(fluxo, nome).parameters.jsCode)($, $input, entrada)
}

const ETAPA = {
  analise: '6afe1d632fbf58001fcfc514', condicoes: '6afe1d632fbf58001fcfc515', coleta: '6afe1d632fbf58001fcfc516',
  banco: '6afe242c643baa001fed117b', aprovado: '6afe3f78712e04001dd6f435',
}
const IDS = { 'CFZ - Proposta': 'f1', 'CFZ - Situação': 'f2', 'CFZ - Oferta': 'f3', 'CFZ - Unidade consumidora': 'f4', Valor: 'f5', 'Valor liberado (R$)': 'f6',
  'CFZ - Pré-análise': 'f7', 'CFZ - Limite (R$)': 'f8', 'CFZ - Vencimento': 'f9', 'CFZ - Prazo (meses)': 'f10', 'CFZ - Parcela (R$)': 'f11', 'CFZ - Documentos': 'f12', 'Agente IA - pausado até': 'f13' }
const DEAL = { _id: 'a'.repeat(24), deal_stage: { _id: ETAPA.condicoes }, contacts: [{ name: 'Maria Silva' }], deal_custom_fields: [{ custom_field_id: 'meta1', value: 'lead-123', custom_field: { label: 'Meta - ID do lead' } }] }
const CONV = { prod: 6, id: 1, nome: 'NEOENERGIA PE', tab: 549, dados: [{ id: 12, nome: 'N° da Instalação', tipo: 1, formato: '^(?=.*[1-9])[0-9]{1,10}$' }, { id: 23, nome: 'Data de Leitura', tipo: 4, formato: '' }] }
const BASE = { p: '1028865151', conv: CONV, renda: 2114.57, venc: '2026-12-18', lim: { max: 2500, parc: 381.89, min: 58.19 } }

function planejar(acao, args, estado, extras = {}) {
  const estadoNo = { ok: true, dealId: DEAL._id, deal: DEAL, ids: IDS, nome: 'Maria Silva', telefone: '5581999990000', etapa: extras.etapa || ETAPA.condicoes, estado, titular: extras.titular || 'Sim', ocupacao: 'CLT' }
  const nos = { 'Pedido do agente': { acao, telefone: '5581999990000', ...args }, Estado: estadoNo, Config: { urlRetorno: 'https://x/webhook/r', vendedorNome: 'Sergio Gabriel', vendedorCelular: '81994017872' }, ...(extras.nos || {}) }
  return rodar(fluxos.ferramentas, 'Planejar', nos)[0].json
}

function interpretar(acao, plano, resposta, etapaAtual) {
  const estadoNo = { ok: true, dealId: DEAL._id, deal: DEAL, ids: IDS, etapa: etapaAtual, estado: plano.estadoAntes }
  return rodar(fluxos.ferramentas, 'Interpretar', { Planejar: plano, Estado: estadoNo, 'Pedido do agente': { acao } }, resposta)[0].json
}

test('os três fluxos guardam só execução com erro e a ferramenta só aceita o fluxo de atendimento', () => {
  const manifesto = JSON.parse(readFileSync(join(raiz, 'n8n/clientes-manifesto.json'), 'utf8'))
  for (const [k, arquivo] of Object.entries(ARQUIVOS)) {
    const f = fluxos[k]
    assert.equal(f.settings.saveDataSuccessExecution, 'none')
    assert.equal(f.settings.saveDataErrorExecution, 'all')
    assert.equal(f.settings.saveManualExecutions, false)
    assert.equal(manifesto['clientes/credaz/' + arquivo].nome, f.name)
    assert.ok(!f.nodes.some((n) => n.parameters && n.parameters.options && n.parameters.options.saveExecutionProgress))
  }
  assert.equal(fluxos.ferramentas.settings.callerPolicy, 'workflowsFromAList')
  assert.equal(fluxos.ferramentas.settings.callerIds, manifesto['clientes/credaz/atendimento-whatsapp.json'].id)
  assert.equal(manifesto['clientes/credaz/cfz-ferramentas.json'].ativar, true)
})

test('cada método da API vira uma ferramenta do agente apontando para o subfluxo com a ação fixa', () => {
  const manifesto = JSON.parse(readFileSync(join(raiz, 'n8n/clientes-manifesto.json'), 'utf8'))
  const idFerramentas = manifesto['clientes/credaz/cfz-ferramentas.json'].id
  const ferramentas = fluxos.atendimento.nodes.filter((n) => n.type === '@n8n/n8n-nodes-langchain.toolWorkflow')
  assert.deepEqual(ferramentas.map((n) => n.name).sort(), ['calcular_vencimento', 'consultar_limite', 'consultar_proposta', 'criar_pre_analise', 'enviar_documento',
    'finalizar_proposta', 'listar_documentos', 'listar_ofertas', 'selecionar_oferta', 'simular_oferta'])
  for (const f of ferramentas) {
    assert.equal(f.parameters.workflowId.value, idFerramentas)
    assert.equal(f.parameters.workflowInputs.value.acao, f.name)
    assert.ok(f.parameters.workflowInputs.value.telefone.includes('Normalizar'), 'telefone vem da conversa, não do modelo')
    assert.ok((fluxos.atendimento.connections[f.name].ai_tool || []).flat().some((d) => d.node === 'Agente Credaz'))
  }
})

test('WhatsApp: texto do lead, comando do time e arquivo guardado', () => {
  const omni = ({ texto = 'oi', minha = false, tipo = 'TEXT', extra = {} } = {}) => ({ body: { message: {
    _id: 'MSG1', metadata: { from_me: minha }, sender: { identifier: minha ? '558194017872' : '5581999990000', name: 'Maria' },
    recipient: { identifier: minha ? '5581999990000' : '558194017872' },
    contents: [{ type: tipo, message: texto, external_information: { webhook_type: 'ReceivedCallback', from_me: minha }, internal_information: {}, ...extra }] } } })
  const normalizar = (corpo) => rodar(fluxos.atendimento, 'Normalizar', { 'WhatsApp (Omni)': corpo })[0].json
  const lead = normalizar(omni({ texto: ' quero o crédito ' }))
  assert.equal(lead.ignorar, false)
  assert.equal(lead.telefone, '5581999990000')
  assert.equal(lead.mensagem, 'quero o crédito')
  const pausa = normalizar(omni({ texto: '#pausar', minha: true }))
  assert.equal(pausa.ignorar, true)
  assert.equal(pausa.comando, 'pausar')
  assert.equal(pausa.telefone, '5581999990000')
  assert.equal(normalizar(omni({ texto: '#bot', minha: true })).comando, 'retomar')
  assert.equal(normalizar(omni({ texto: 'oi', minha: true })).comando, '')
  const foto = normalizar(omni({ texto: '', tipo: 'IMAGE', extra: { media_url: 'https://storage.z-api.io/f.jpg' } }))
  assert.equal(foto.arquivo.url, 'https://storage.z-api.io/f.jpg')
  for (const extra of [{ media_url: 'https://169.254.169.254/latest' }, { media_url: 'https://z-api.io.evil.com/f.jpg' }, { media_url: 'https://z-api.io@evil.com/f.jpg' }, { file_name: 'https://storage.z-api.io/f.pdf' }]) {
    assert.equal(normalizar(omni({ texto: '', tipo: 'DOCUMENT', extra })).arquivo, null, JSON.stringify(extra))
  }
  assert.ok(foto.mensagem.includes('enviar_documento'))
  const audio = normalizar(omni({ texto: '', tipo: 'AUDIO' }))
  assert.equal(audio.arquivo, null)
  assert.ok(audio.mensagem.includes('áudio'))
})

test('pré-análise: valida CPF e titularidade, usa o nome do CRM e reserva uma proposta por negociação', () => {
  const cidade = { 'Cidades necessárias': [{ papel: 'endereco', nomeCidade: 'Gravatá', uf: 'PE' }], 'CFZ · cidades': [{ body: { data: { endereco: [{ cidadeId: 1606, uf: 'PE', ufId: 17 }] } } }] }
  assert.equal(planejar('criar_pre_analise', { cpf: '11111111111', nascimento: '10/07/1980', cidade: 'Gravatá', uf: 'PE' }, {}, { nos: cidade }).ok, false)
  assert.equal(planejar('criar_pre_analise', { cpf: '52998224725', nascimento: '10/07/1980' }, {}, { titular: 'Não', nos: cidade }).ok, false)
  const r = planejar('criar_pre_analise', { cpf: '529.982.247-25', nascimento: '10/07/1980', cidade: 'Gravatá', uf: 'PE' }, {}, { nos: cidade })
  assert.equal(r.chamar, true)
  assert.equal(r.reserva, 'pre:' + DEAL._id)
  assert.deepEqual(r.corpo.cliente, { cpf: '52998224725', nome: 'Maria Silva', nascimento: '1980-07-10' })
  assert.equal(r.corpo.profissional.ocupacaoId, 1)
  assert.equal(r.corpo.endereco.cidadeId, 1606)
  assert.equal(r.corpo.operacao.urlNotificacao, 'https://x/webhook/r')
  assert.equal(planejar('criar_pre_analise', { cpf: '52998224725' }, { p: '1' }).ok, false)
})

test('a proposta criada vai na hora para o card do RD sem apagar os campos que já existem', () => {
  const plano = planejar('criar_pre_analise', { cpf: '52998224725', nascimento: '10/07/1980', cidade: 'Gravatá', uf: 'PE' }, {},
    { nos: { 'Cidades necessárias': [{ papel: 'endereco', nomeCidade: 'Gravatá', uf: 'PE' }], 'CFZ · cidades': [{ body: { data: { endereco: [{ cidadeId: 1606, uf: 'PE' }] } } }] } })
  const r = interpretar('criar_pre_analise', plano, { statusCode: 202, body: { success: true, data: { processo: { id: 37031 }, proposta: { id: 1028865151 } } } }, '6afe1d632fbf58001fcfc512')
  assert.equal(r.proposta, '1028865151')
  assert.equal(r.processo, '37031')
  assert.equal(r.situacaoOperacao, 'aguardando')
  const campos = Object.fromEntries(r.corpoRd.deal.deal_custom_fields.map((c) => [c.custom_field_id, c.value]))
  assert.equal(campos.f1, '1028865151')
  assert.equal(campos.meta1, 'lead-123')
  assert.equal(r.corpoRd.deal.deal_stage_id, ETAPA.analise)
})

test('regra do valor: simular outro valor invalida a oferta escolhida e volta a etapa para condições', () => {
  const comOferta = { ...BASE, sim: { v: 1800, pz: [[24, 270.57], [20, 279.4]] }, sel: { v: 1800, pz: 20, parc: 279.4, ok: true }, fin: false }
  const plano = planejar('simular_oferta', { valor: '1.500' }, comOferta)
  assert.equal(plano.valor, 1500)
  const r = interpretar('simular_oferta', plano, { statusCode: 200, body: { success: true, data: { proposta: { prazoValor: [{ prazo: 24, valorParcela: 230.1 }, { prazo: 12, valorParcela: 400 }] } } } }, ETAPA.coleta)
  assert.equal(r.estado.sel.ok, false)
  assert.deepEqual(r.estado.sim.pz, [[24, 230.1]], 'parcela acima do limite sai das opções')
  assert.equal(r.corpoRd.deal.deal_stage_id, ETAPA.condicoes)
  assert.ok(r.mensagem.includes('selecionar_oferta de novo'))
  assert.equal(planejar('simular_oferta', { valor: '3000' }, comOferta).ok, false, 'acima do limite')
})

test('selecionar usa a parcela da simulação vigente, nunca a dita pelo modelo, e finalizar recusa oferta velha', () => {
  const estado = { ...BASE, sim: { v: 1800, pz: [[24, 270.57], [20, 279.4]] } }
  assert.equal(planejar('selecionar_oferta', { prazo: '18', unidade_consumidora: '166003', data_leitura: '26/10/2026' }, estado).ok, false)
  const r = planejar('selecionar_oferta', { prazo: '20x', unidade_consumidora: '0000166003', data_leitura: '26/10/2026' }, estado)
  assert.equal(r.corpo.operacao.valorParcela, 279.4)
  assert.equal(r.corpo.operacao.valorSolicitado, 1800)
  assert.deepEqual(r.corpo.produto.convenio.dadosAdicionais, [{ convenioDadosId: 12, valor: '0000166003', convenioId: 1 }, { convenioDadosId: 23, valor: '2026-10-26', convenioId: 1 }])
  assert.ok(r.reserva.startsWith('sel:1028865151:1800:20:'))
  const velha = { ...BASE, sim: { v: 1500, pz: [[24, 230.1]] }, sel: { v: 1800, pz: 20, parc: 279.4, ok: true }, docs: [{ id: 1 }, { id: 30 }] }
  const fin = planejar('finalizar_proposta', {}, velha)
  assert.equal(fin.ok, false)
  assert.ok(fin.mensagem.includes('Refaça simular_oferta'))
})

test('finalizar monta o cadastro com os códigos da financeira e aponta o que falta', () => {
  const pronto = { ...BASE, ocup: 3, sim: { v: 1800, pz: [[20, 279.4]] }, sel: { v: 1800, pz: 20, parc: 279.4, ok: true }, docs: [{ id: 1 }, { id: 30 }] }
  const cidades = { 'Cidades necessárias': [{ papel: 'endereco', nomeCidade: 'Gravatá', uf: 'PE' }, { papel: 'naturalidade', nomeCidade: 'Caruaru', uf: 'PE' }],
    'CFZ · cidades': [{ body: { data: { endereco: [{ cidadeId: 1606, uf: 'PE', ufId: 17 }] } } }, { body: { data: { endereco: [{ cidadeId: 1500, uf: 'PE', ufId: 17 }] } } }] }
  const dados = { rg: '1234567', rg_emissor: 'sds', rg_uf: 'PE', rg_emissao: '10/11/2013', sexo: 'Feminino', estado_civil: 'solteira', naturalidade_cidade: 'Caruaru', naturalidade_uf: 'PE',
    escolaridade: 'médio completo', nome_mae: 'Ana Silva', pep: 'não', cep: '55642-210', logradouro: 'Av. Agamenon', numero: '280', bairro: 'Prado', cidade: 'Gravatá', uf: 'PE',
    ref1_nome: 'João', ref1_telefone: '(81) 98888-7777', ref1_tipo: 'parente', ref2_nome: 'Rita', ref2_telefone: '81977776666', ref2_tipo: 'vizinha',
    banco: 'Caixa', agencia: '1234', agencia_digito: '', conta: '00012345-6', tipo_conta: 'poupança', tempo_conta: '4', empresa: 'INSS', tempo_emprego: '120' }
  const r = planejar('finalizar_proposta', dados, pronto, { nos: cidades })
  assert.equal(r.chamar, true, r.mensagem)
  const c = r.corpo.proposta
  assert.equal(c.cliente.rgUfId, 17)
  assert.equal(c.cliente.sexo, 1)
  assert.equal(c.cliente.grauInstrucaoId, 4)
  assert.equal(c.cliente.naturalidadeCidadeId, 1500)
  assert.equal(c.bancario.bancoId, '104')
  assert.equal(c.bancario.tipoConta, 1)
  assert.equal(c.bancario.tempoConta, 2)
  assert.equal(c.profissional.tempoEmpregoAtual, 4)
  assert.deepEqual(c.operacao, { produtoId: 6, tipoModalidade: 2, convenioId: 1, vencimento: '2026-12-18', tabelaJurosId: 549, valorSolicitado: 1800, prazo: 20, valorParcela: 279.4, renda: 2114.57, tipoRenda: 0 })
  assert.equal(c.contatos.referencia[1].grau, 2)
  const faltando = planejar('finalizar_proposta', { ...dados, nome_mae: '', banco: 'banco desconhecido' }, pronto, { nos: cidades })
  assert.equal(faltando.ok, false)
  assert.ok(faltando.mensagem.includes('nome_mae') && faltando.mensagem.includes('banco'))
})

test('consultar_proposta lê o CRM primeiro e só chama a financeira quando pedido', () => {
  const r = planejar('consultar_proposta', {}, { p: '1', sit: 'Aguard. Análise' })
  assert.equal(r.chamar, false)
  assert.ok(r.mensagem.includes('Aguard. Análise'))
  assert.equal(planejar('consultar_proposta', { atualizar: 'sim' }, { p: '1', sit: 'Aguard. Análise' }).chamar, true)
  assert.equal(planejar('consultar_proposta', { atualizar: 'sim' }, { p: '1', lido: new Date().toISOString() }).chamar, false)
})

function decidir({ estado, etapa, situacao, evento, acao = '' }) {
  const deal = { ...DEAL, deal_stage: { _id: etapa } }
  const nos = {
    'Localizar proposta': { deal_id: DEAL._id, telefone: '5581999990000', proposta_id: '1028865151', acao },
    'CFZ · proposta': { body: { data: { proposta: { situacao: { nome: situacao, motivo: [] } } } } },
    'RD · negociação': deal, 'IDs dos campos': IDS, 'Estado salvo': { estado: JSON.stringify(estado) },
  }
  if (evento) nos['CFZ · processamento'] = { body: { data: { evento } } }
  return rodar(fluxos.retorno, 'Decidir', nos)[0].json
}

test('retorno: o processo só vale para a proposta a que pertence', () => {
  const sql = no(fluxos.retorno, 'Localizar proposta').parameters.query
  assert.ok(sql.includes('x.processo is null or o.chave is not null'))
  assert.ok(sql.includes('x.proposta = o.proposta_id'))
  const estado = { ...BASE, sel: { v: 1800, pz: 20, parc: 279.4, ok: null } }
  const alheio = decidir({ estado, etapa: ETAPA.condicoes, situacao: 'Seleção Oferta', acao: 'selecionar_oferta',
    evento: { id: 9, status: 'sucesso', detalhes: { proposta: { id: 999, aprovado: false } } } })
  assert.equal(alheio.estado.sel.ok, null)
  assert.equal(alheio.mensagem, '')
})

test('download do arquivo: só hosts de mídia, sem redirecionamento', () => {
  const baixar = no(fluxos.ferramentas, 'Baixar arquivo').parameters.options
  assert.equal(baixar.redirect.redirect.followRedirects, false)
  assert.ok(JSON.stringify(no(fluxos.ferramentas, 'Tem arquivo?').parameters).includes('z-api'))
  assert.ok(!JSON.stringify(no(fluxos.ferramentas, 'Tem arquivo?').parameters).includes('amazonaws'))
  const ligacoes = fluxos.ferramentas.connections
  assert.equal(ligacoes['Tem arquivo?'].main[0][0].node, 'Tamanho do arquivo')
  assert.equal(no(fluxos.ferramentas, 'Tamanho do arquivo').parameters.method, 'HEAD')
  assert.equal(ligacoes['Cabe no limite?'].main[0][0].node, 'URL para baixar')
  assert.equal(ligacoes['Cabe no limite?'].main[1][0].node, 'Arquivo em base64')
  assert.ok(JSON.stringify(no(fluxos.ferramentas, 'Cabe no limite?').parameters).includes('5242880'))
})

test('retorno: a situação da financeira só avança a etapa do RD', () => {
  const r = decidir({ estado: { ...BASE, sit: 'Aguard. Análise' }, etapa: ETAPA.banco, situacao: 'Aguard. Assinatura' })
  assert.equal(r.corpoRd.deal.deal_stage_id, ETAPA.aprovado)
  assert.ok(r.mensagem.includes('assinatura'))
  const atras = decidir({ estado: { ...BASE, sit: 'Aguard. Análise' }, etapa: ETAPA.aprovado, situacao: 'Aguard. Cadastro' })
  assert.equal(atras.corpoRd.deal.deal_stage_id, undefined)
})

test('retorno: novo limite menor que a oferta derruba a oferta e volta para condições', () => {
  const estado = { ...BASE, sim: { v: 1800, pz: [[20, 279.4]] }, sel: { v: 1800, pz: 20, parc: 279.4, ok: null }, proc: { acao: 'selecionar_oferta', id: '37033' } }
  const r = decidir({ estado, etapa: ETAPA.coleta, situacao: 'Seleção Oferta', acao: 'selecionar_oferta',
    evento: { id: 37033, status: 'sucesso', detalhes: { proposta: { aprovado: true, novoLimite: { valorLimiteSolicitado: 1500, valorLimiteParcela: 380 } } } } })
  assert.equal(r.estado.sel.ok, false)
  assert.equal(r.estado.lim.max, 1500)
  assert.equal(r.estado.sim, undefined)
  assert.equal(r.estado.proc, undefined)
  assert.equal(r.corpoRd.deal.deal_stage_id, ETAPA.condicoes)
  assert.ok(r.mensagem.includes('R$ 1.500,00'))
})

test('retorno: operação paga fecha como ganha com o valor liberado, e a recusa não é avisada duas vezes', () => {
  const paga = decidir({ estado: { ...BASE, sit: 'Fila Pagamento', sel: { v: 1800, pz: 20, parc: 279.4, ok: true } }, etapa: ETAPA.aprovado, situacao: 'Operação Paga' })
  assert.equal(paga.final, 'ganha')
  const campos = Object.fromEntries(paga.corpoRd.deal.deal_custom_fields.map((c) => [c.custom_field_id, c.value]))
  assert.equal(campos.f6, '1800')
  const primeira = decidir({ estado: { ...BASE, sit: 'Pré-análise' }, etapa: ETAPA.analise, situacao: 'Pré-análise', acao: 'criar_pre_analise',
    evento: { id: 1, status: 'sucesso', detalhes: { proposta: { aprovado: false } } } })
  assert.ok(primeira.mensagem.includes('não aprovou'))
  const depois = decidir({ estado: primeira.estado, etapa: ETAPA.analise, situacao: 'Negada' })
  assert.equal(depois.final, 'perdida')
  assert.equal(depois.mensagem, '')
})

test('perda por recusa usa o motivo "Crédito não aprovado" do RD da Credaz', () => {
  const r = rodar(fluxos.retorno, 'Ganha ou perdida', {
    Decidir: { final: 'perdida' },
    'RD · motivos de perda': [{ _id: 'x1', name: 'Sem retorno do cliente' }, { _id: 'x2', name: 'Crédito não aprovado' }],
  })[0].json
  assert.deepEqual(r.corpo, { deal: { win: false, deal_lost_reason_id: 'x2' } })
})

const TEL = '5581999990000'
const id24 = (c) => c.repeat(24)
const campo = (label, value) => ({ custom_field_id: IDS[label], value, custom_field: { label } })

test('RD · contato junta todos os contatos do número, escolhe a negociação aberta mais recente e guarda o histórico', () => {
  const variantes = [{ phone: '+' + TEL }, { phone: TEL.slice(2) }]
  const contatos = { contacts: [
    { _id: 'c1', phones: [{ phone: '+55 81 99999-0000' }], deals: [
      { _id: id24('1'), created_at: '2026-10-01', win: false, closed_at: '2026-10-05' },
      { _id: id24('2'), created_at: '2026-12-01' }] },
    { _id: 'c2', phones: [{ phone: '81999990000' }], deals: [{ _id: id24('3'), created_at: '2026-11-01', win: true, closed_at: '2026-11-20' }] },
    { _id: 'c3', phones: [{ phone: '+5511988887777' }], deals: [{ _id: id24('4'), created_at: '2026-12-10' }] }] }
  const r = rodar(fluxos.atendimento, 'RD · contato', { 'RD · variantes': variantes }, contatos)[0].json
  assert.equal(r.conhecido, true)
  assert.equal(r.contatos, 2)
  assert.equal(r.dealId, id24('2'))
  assert.deepEqual(r.historico, [id24('3'), id24('1')])
})

function contexto({ deal = DEAL, estado = {}, historico, pendente = { ate: '', motivo: '' }, contato = { conhecido: true, contatos: 1, historico: [] } } = {}) {
  const nos = {
    Normalizar: { telefone: TEL, mensagem: 'oi', nome: 'Maria' }, 'RD · contato': contato, 'RD · negociação': deal,
    'IDs dos campos': IDS, 'Estado salvo': { estado: JSON.stringify(estado) }, 'Comando pendente': pendente,
  }
  if (historico) nos['RD · histórico'] = historico
  return rodar(fluxos.atendimento, 'Contexto', nos)[0].json
}

test('contexto: o agente vê se o número é novo e as outras negociações dele no CRM', () => {
  const novo = contexto({ contato: { conhecido: false, contatos: 0, historico: [] } })
  assert.ok(novo.entrada.includes('número novo'))
  const antigo = contexto({ historico: [
    { _id: id24('3'), name: 'Maria · Cartão', created_at: '2026-11-01T10:00:00Z', win: true, amount_total: 1500 },
    { _id: id24('1'), name: 'Maria · Conta de luz', created_at: '2026-10-01T10:00:00Z', win: false, deal_lost_reason: { name: 'Crédito não aprovado' } }] })
  assert.ok(antigo.entrada.includes('pedido de 11/2026: já é cliente (contratou)'))
  assert.ok(antigo.entrada.includes('pedido de 10/2026: crédito não aprovado'))
  assert.ok(!antigo.entrada.includes('Maria · Cartão') && !antigo.entrada.includes('1.500'))
  assert.equal(antigo.gravar, false)
  assert.equal(antigo.pausado, false)
})

test('contexto: valor mudado pelo time no CRM derruba a oferta e volta para condições; valor que o fluxo já gravou não', () => {
  const estado = { ...BASE, sim: { v: 1800, pz: [[20, 279.4]] }, sel: { v: 1800, pz: 20, parc: 279.4, ok: true }, vEscrito: 1800 }
  const deal = { ...DEAL, deal_stage: { _id: ETAPA.coleta }, deal_custom_fields: [campo('Valor', 1200)] }
  const r = contexto({ deal, estado })
  assert.equal(r.gravar, true)
  assert.equal(r.estado.sel.ok, false)
  assert.equal(r.estado.sel.v, 1200)
  assert.equal(r.estado.sim, undefined)
  assert.equal(r.corpoRd.deal.deal_stage_id, ETAPA.condicoes)
  assert.ok(r.entrada.includes('O time mudou o valor no CRM para R$ 1.200,00'))
  const valores = Object.fromEntries(r.corpoRd.deal.deal_custom_fields.map((c) => [c.custom_field_id, c.value]))
  assert.equal(valores.f5, 1200)
  for (const igual of [1800, '1800', '1.800,00', 'R$ 1.800,00']) {
    const r2 = contexto({ deal: { ...deal, deal_custom_fields: [campo('Valor', igual)] }, estado })
    assert.equal(r2.gravar, false, String(igual))
    assert.equal(r2.estado.sel.ok, true, String(igual))
  }
  const antigo = contexto({ deal: { ...deal, deal_custom_fields: [campo('Valor', 1500)] }, estado: { ...estado, vEscrito: 1500 } })
  assert.equal(antigo.estado.sel.ok, false)
  const ilegivel = contexto({ deal: { ...deal, deal_custom_fields: [campo('Valor', 'mil e oitocentos')] }, estado })
  assert.equal(ilegivel.estado.sel.ok, false)
  assert.ok(ilegivel.entrada.includes('ilegível'))
})

test('pausa: o campo do CRM manda; #pausar e #bot pendentes são aplicados no CRM na próxima mensagem', () => {
  const futuro = new Date(Date.now() + 2 * 86400000)
  const z = (n) => String(n).padStart(2, '0')
  const recife = new Date(futuro.getTime() - 3 * 3600000)
  const texto = `${z(recife.getUTCDate())}/${z(recife.getUTCMonth() + 1)}/${recife.getUTCFullYear()} 10:00`
  assert.equal(contexto({ deal: { ...DEAL, deal_custom_fields: [campo('Agente IA - pausado até', texto)] } }).pausado, true)
  assert.equal(contexto({ deal: { ...DEAL, deal_custom_fields: [campo('Agente IA - pausado até', '01/01/2020 10:00')] } }).pausado, false)
  const religar = contexto({ deal: { ...DEAL, deal_custom_fields: [campo('Agente IA - pausado até', texto)] }, pendente: { ate: String(Date.now()), motivo: 'religar' } })
  assert.equal(religar.pausado, false)
  assert.equal(religar.gravar, true)
  assert.equal(Object.fromEntries(religar.corpoRd.deal.deal_custom_fields.map((c) => [c.custom_field_id, c.value])).f13, '')
  const pausar = contexto({ pendente: { ate: String(futuro.getTime()), motivo: 'comando' } })
  assert.equal(pausar.pausado, true)
  assert.match(Object.fromEntries(pausar.corpoRd.deal.deal_custom_fields.map((c) => [c.custom_field_id, c.value])).f13, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/)
  assert.ok(pausar.pausarNoCrm)
  assert.equal(contexto({ deal: { ...DEAL, deal_custom_fields: [campo('Agente IA - pausado até', 'amanhã')] } }).pausado, true)
  const semCrm = { error: 'timeout' }
  assert.equal(contexto({ deal: semCrm, pendente: { ate: '', motivo: '', copia: String(futuro.getTime()) } }).pausado, true)
  assert.equal(contexto({ deal: semCrm, pendente: { ate: '', motivo: '', copia: '' } }).pausado, false)
  assert.equal(contexto({ deal: { ...DEAL, deal_custom_fields: [campo('Agente IA - pausado até', texto)] } }).copiaNova !== '', true)
})

test('o card do RD espelha pré-análise, limite, vencimento, prazo, parcela e documentos', () => {
  const estado = { ...BASE, pre: true, sel: { v: 1800, pz: 20, parc: 279.4, ok: true }, docs: [{ id: 1 }, { id: 30 }], sit: 'Aguard. Análise' }
  const r = decidir({ estado, etapa: ETAPA.banco, situacao: 'Aguard. Análise' })
  const v = Object.fromEntries(r.corpoRd.deal.deal_custom_fields.map((c) => [c.custom_field_id, c.value]))
  assert.equal(v.f7, 'Aprovada')
  assert.equal(v.f8, 2500)
  assert.equal(v.f9, '18/12/2026')
  assert.equal(v.f10, 20)
  assert.equal(v.f11, 279.4)
  assert.equal(v.f12, 'Identificação, Conta de luz')
  assert.equal(r.estado.vEscrito, 1800)
})

test('fiação: o agente só roda depois de alinhar com o CRM e conferir a pausa', () => {
  const a = fluxos.atendimento
  assert.ok(!a.nodes.some((n) => n.name === 'Agente pausado?'))
  assert.equal(a.connections['Agente ativo?'].main[0][0].node, 'Agente Credaz')
  assert.equal(a.connections['Contexto'].main[0][0].node, 'Guardar cópia da pausa')
  assert.equal(a.connections['Guardar cópia da pausa'].main[0][0].node, 'Atualizar o CRM?')
  assert.ok(no(a, 'Agente Credaz').parameters.text.includes('$("Contexto")'))
  assert.equal(a.connections['Tem histórico?'].main[0][0].node, 'RD · histórico')
  assert.equal(a.connections['Pausar no CRM?'].main[0][0].node, 'RD · reler negociação')
  const corpo = rodar(a, 'Corpo da pausa', { 'RD · reler negociação': { deal_custom_fields: [campo('CFZ - Proposta', '999'), campo('Agente IA - pausado até', '')] }, 'IDs dos campos': IDS })[0].json.corpo
  const v = Object.fromEntries(corpo.deal.deal_custom_fields.map((c) => [c.custom_field_id, c.value]))
  assert.equal(v.f1, '999')
  assert.match(v.f13, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/)
  assert.ok(no(a, 'Religar o agente').parameters.query.includes("'religar'"))
})

test('retorno: aprovação de uma oferta que já mudou não vale para a oferta nova', () => {
  const estado = { ...BASE, sel: { v: 1200, pz: 20, parc: 190, ok: false }, proc: { acao: 'selecionar_oferta', id: '500', v: 1800, pz: 20, parc: 279.4 } }
  const r = decidir({ estado, etapa: ETAPA.condicoes, situacao: 'Seleção Oferta', acao: 'selecionar_oferta',
    evento: { id: 500, status: 'sucesso', detalhes: { proposta: { aprovado: true } } } })
  assert.equal(r.estado.sel.ok, false)
  assert.ok(r.mensagem.includes('já mudou'))
  const certo = decidir({ estado: { ...estado, sel: { v: 1800, pz: 20, parc: 279.4, ok: null } }, etapa: ETAPA.condicoes, situacao: 'Seleção Oferta', acao: 'selecionar_oferta',
    evento: { id: 500, status: 'sucesso', detalhes: { proposta: { aprovado: true } } } })
  assert.equal(certo.estado.sel.ok, true)
  assert.equal(certo.corpoRd.deal.deal_stage_id, ETAPA.coleta)
})

test('valor ilegível bloqueia simular, selecionar e finalizar, não é sobrescrito e não deixa aprovar a oferta', () => {
  const estado = { ...BASE, sim: { v: 1800, pz: [[20, 279.4]] }, sel: { v: 1800, pz: 20, parc: 279.4, ok: null }, vEscrito: 1800 }
  const deal = { ...DEAL, deal_custom_fields: [campo('Valor', 'mil e oitocentos')] }
  const r = contexto({ deal, estado })
  assert.equal(r.estado.bloqueio, 'valor-ilegivel')
  assert.ok(!r.corpoRd.deal.deal_custom_fields.some((c) => c.custom_field_id === 'f5' && c.value === 1800))
  for (const acao of ['simular_oferta', 'selecionar_oferta', 'finalizar_proposta']) {
    const p = planejar(acao, { valor: '1800', prazo: '20', unidade_consumidora: '123', data_leitura: '01/12/2026' }, r.estado)
    assert.equal(p.ok, false, acao)
    assert.ok(p.mensagem.includes('ilegível'), acao)
  }
  const aprovada = decidir({ estado: { ...r.estado, proc: { acao: 'selecionar_oferta', id: '7', v: 1800, pz: 20, parc: 279.4 } }, etapa: ETAPA.condicoes, situacao: 'Seleção Oferta', acao: 'selecionar_oferta',
    evento: { id: 7, status: 'sucesso', detalhes: { proposta: { aprovado: true } } } })
  assert.equal(aprovada.estado.sel.ok, false)
})

test('pausa de 24 h: releitura com erro não grava no card, e o sucesso atualiza a cópia local', () => {
  const a = fluxos.atendimento
  assert.equal(a.connections['RD · reler negociação'].main[0][0].node, 'Releu a negociação?')
  assert.equal(a.connections['Releu a negociação?'].main[0][0].node, 'Corpo da pausa')
  assert.equal(a.connections['Releu a negociação?'].main[1][0].node, 'Pausar para o time')
  assert.equal(a.connections['Pausou no CRM?'].main[0][0].node, 'Copiar pausa de 24h')
})

test('valor ilegível sem oferta selecionada também bloqueia a simulação', () => {
  const deal = { ...DEAL, deal_custom_fields: [campo('Valor', 'mil e oitocentos')] }
  const r = contexto({ deal, estado: { ...BASE } })
  assert.equal(r.estado.bloqueio, 'valor-ilegivel')
  const p = planejar('simular_oferta', { valor: '1800', unidade_consumidora: '123', data_leitura: '01/12/2026' }, r.estado)
  assert.equal(p.ok, false)
})
