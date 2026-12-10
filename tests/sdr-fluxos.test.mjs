import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function gerar() {
  const pasta = mkdtempSync(join(tmpdir(), 'sdr-'))
  execFileSync('python3', ['-I', join(raiz, 'n8n/geradores/sdr.py'), pasta, 'CANAL', 'EntradaHook', 'PgMemoria', 'AgendaCred'], { cwd: raiz })
  const ler = (nome) => JSON.parse(readFileSync(join(pasta, nome), 'utf8'))
  const fluxos = { atendimento: ler('sdr-atendimento.json'), agendar: ler('sdr-agendar-reuniao.json'), chat: ler('sdr-chat-site.json') }
  rmSync(pasta, { recursive: true })
  return fluxos
}

const no = (fluxo, nome) => fluxo.nodes.find((n) => n.name === nome)

test('prompt do SDR embute a base de conhecimento e as regras de honestidade', () => {
  const { atendimento } = gerar()
  const prompt = no(atendimento, 'Agente SDR').parameters.options.systemMessage
  const base = readFileSync(join(raiz, 'n8n/conhecimento/agencia-24por7.md'), 'utf8').trim()
  assert.ok(prompt.includes(base))
  assert.ok(prompt.includes('R$ 5.000 por mês'))
  assert.ok(prompt.includes('NÃO afirme que a agência faz'))
  assert.ok(!/n8n/i.test(prompt))
})

test('resposta longa vira até 3 mensagens e o lead e o aviso são gravados uma vez só', () => {
  const { atendimento } = gerar()
  for (const nome of ['Atualizar lead', 'Chamar humano?', 'Avisar o time']) {
    assert.equal(no(atendimento, nome).executeOnce, true, nome)
  }
  const envio = no(atendimento, 'Responder no WhatsApp').parameters.options.batching.batch
  assert.deepEqual(envio, { batchSize: 1, batchInterval: 1800 })
})

test('agendamento só segue com e-mail dito pelo lead, limite diário e texto restrito', () => {
  const { agendar } = gerar()
  for (const nome of ['Mensagens do lead', 'E-mail veio do lead?', 'Limite diário', 'RD · criar negociação']) {
    assert.ok(no(agendar, nome), nome)
  }
  assert.equal(no(agendar, 'Todas as reuniões').parameters.returnAll, true)
})

test('o parser de saída com correção automática tem o modelo de linguagem ligado', () => {
  const fluxo = gerar().atendimento
  const parser = no(fluxo, 'Formato da resposta')
  assert.equal(parser.parameters.autoFix, true)
  const modelos = Object.entries(fluxo.connections)
    .filter(([, saidas]) => (saidas.ai_languageModel ?? []).flat().some((destino) => destino.node === 'Formato da resposta'))
    .map(([origem]) => origem)
  assert.equal(modelos.length, 1)
})

function normalizarChat(corpo) {
  const { chat } = gerar()
  const codigo = no(chat, 'Normalizar').parameters.jsCode
  const executar = new Function('$input', codigo)
  return executar({ first: () => ({ json: { body: corpo } }) })[0].json
}

const pedidoBase = { sessao: '123e4567-e89b-42d3-a456-426614174000', nome: 'Ana Souza', whatsapp: '(81) 99141-2770', email: 'Ana@Exemplo.com', mensagem: 'Quero saber mais', primeira: true }

test('chat do site normaliza o WhatsApp para o formato do Omni e valida o pedido', () => {
  const ok = normalizarChat(pedidoBase)
  assert.equal(ok.invalido, '')
  assert.equal(ok.telefone, '5581991412770')
  assert.equal(ok.email, 'ana@exemplo.com')
  assert.equal(normalizarChat({ ...pedidoBase, whatsapp: '8191412770' }).telefone, '5581991412770')
  assert.equal(normalizarChat({ ...pedidoBase, whatsapp: '123' }).invalido, 'whatsapp')
  assert.equal(normalizarChat({ ...pedidoBase, email: 'sem-arroba' }).invalido, 'email')
  assert.equal(normalizarChat({ ...pedidoBase, sessao: 'abc' }).invalido, 'sessao')
  assert.equal(normalizarChat({ ...pedidoBase, mensagem: '   ' }).invalido, 'mensagem')
  assert.equal(normalizarChat({ ...pedidoBase, mensagem: 'x'.repeat(5000) }).mensagem.length, 1000)
})

test('chat do site exige segredo no webhook, tem memória própria por sessão e usa o mesmo agendamento', () => {
  const { chat } = gerar()
  const gatilho = no(chat, 'Chat do site')
  assert.equal(gatilho.parameters.authentication, 'headerAuth')
  assert.ok(gatilho.credentials.httpHeaderAuth.id)
  const memoria = no(chat, 'Memória da conversa').parameters.sessionKey
  assert.ok(memoria.includes('"site:"') && memoria.includes('.sessao'))
  assert.ok(no(chat, 'agendar_reuniao'))
  assert.ok(!no(chat, 'Responder ao site').parameters.options.batching)
  for (const nome of ['Buscar lead', 'Criar lead', 'Chamar humano?', 'Avisar o time', 'Resultado']) {
    assert.equal(no(chat, nome).executeOnce, true, nome)
  }
})

test('chat do site só sabe se o lead existe, sem ler dados nem sobrescrever; só cria quando o telefone é novo', () => {
  const { chat } = gerar()
  const contexto = no(chat, 'Contexto').parameters.jsCode
  assert.ok(!contexto.includes('lead.'))
  const daValidacao = chat.connections['Pedido válido?'].main[0].map((d) => d.node)
  assert.deepEqual(daValidacao, ['Buscar lead'])
  assert.deepEqual(chat.connections['Buscar lead'].main[0].map((d) => d.node), ['RD busca · variantes'])
  assert.deepEqual(chat.connections['RD busca · contato'].main[0].map((d) => d.node), ['Contexto'])
  assert.ok(!/estagio|reuniao_marcada|\.email|\.nome/.test(contexto.split('leadConhecido')[1].split('\n')[0]))
  assert.match(contexto, /leadConhecido = msg\.primeira === true && \(Boolean\(\(\$\('Buscar lead'\)\.first\(\)\.json \|\| \{\}\)\.telefone\) \|\| Boolean\(\(\$\('RD busca · contato'\)\.first\(\)\.json \|\| \{\}\)\.conhecido\)\)/)
  assert.equal(no(chat, 'Criar lead').parameters.operation, undefined)
  assert.ok(chat.connections['Lead novo?'])
  assert.ok(!chat.nodes.some((n) => n.name === 'Atualizar lead'))
})

test('o agendamento confere o e-mail só na sessão exata e não manda WhatsApp a número do site', () => {
  const { agendar, chat } = gerar()
  const consulta = no(agendar, 'Mensagens do lead').parameters
  assert.ok(consulta.query.includes('session_id = $1'))
  assert.ok(!consulta.query.includes('like'))
  assert.ok(consulta.options.queryReplacement.includes('"site:"'))
  const canal = no(agendar, 'Pedido veio do WhatsApp?')
  assert.ok(canal)
  const sim = agendar.connections['Pedido veio do WhatsApp?'].main[0].map((d) => d.node)
  const nao = agendar.connections['Pedido veio do WhatsApp?'].main[1].map((d) => d.node)
  assert.deepEqual(sim, ['WhatsApp de confirmação'])
  assert.deepEqual(nao, ['RD · variantes'])
  const entradas = no(chat, 'agendar_reuniao').parameters.workflowInputs.value
  assert.equal(entradas.canal, 'site')
  assert.ok(entradas.sessao.includes('sessao'))
})

test('o formato de resposta não usa lista em type, que o Gemini recusa nas declarações de função', () => {
  const { atendimento, chat } = gerar()
  for (const fluxo of [atendimento, chat]) {
    const esquema = no(fluxo, 'Formato da resposta').parameters.inputSchema
    const achados = []
    JSON.parse(esquema, (chave, valor) => { if (chave === 'type' && Array.isArray(valor)) achados.push(valor) ; return valor })
    assert.deepEqual(achados, [])
  }
})

function prepararResposta(saida) {
  const { chat } = gerar()
  const codigo = no(chat, 'Preparar resposta').parameters.jsCode
  const ctx = { telefone: '5581900000001', nomeFinal: 'Ana', emailFinal: 'ana@exemplo.com', estagioAtual: 'qualificando', reuniaoAtual: '' }
  const executar = new Function('$', '$json', codigo)
  return executar(() => ({ first: () => ({ json: ctx }) }), { output: saida })[0].json
}

test('chat do site devolve horários como opções, limitados a quatro e sem texto vazio', () => {
  const r = prepararResposta({ resposta: 'Qual horário fica melhor?', estagio: 'interessado', opcoes_de_horario: ['Segunda, 07/12 às 10h', ' ', 'Segunda, 07/12 às 14h', 'c', 'd', 'e'] })
  assert.deepEqual(r.opcoes, ['Segunda, 07/12 às 10h', 'Segunda, 07/12 às 14h', 'c', 'd'])
  assert.deepEqual(prepararResposta({ resposta: 'Oi', estagio: 'novo' }).opcoes, [])
})

test('chat do site converte barra e n literal em quebra de linha real', () => {
  const r = prepararResposta({ resposta: 'Primeira parte.\\n\\nSegunda parte.', estagio: 'novo' })
  assert.deepEqual(r.respostas, ['Primeira parte.', 'Segunda parte.'])
})

test('chat do site responde com opcoes e o prompt do site proíbe citar valores', () => {
  const { chat } = gerar()
  assert.match(no(chat, 'Responder ao site').parameters.responseBody, /opcoes: \$json\.opcoes/)
  const prompt = no(chat, 'Agente SDR').parameters.options.systemMessage
  assert.match(prompt, /Nunca informe valores/)
  assert.match(prompt, /opcoes_de_horario/)
})

test('prompts do chat do site e do WhatsApp pedem respostas curtas, cordiais e sem valores', () => {
  const { chat, atendimento } = gerar()
  const prompt = no(chat, 'Agente SDR').parameters.options.systemMessage
  assert.match(prompt, /Seja breve e direto/)
  assert.match(prompt, /cordial/)
  const whatsapp = no(atendimento, 'Agente SDR').parameters.options.systemMessage
  assert.match(whatsapp, /Seja breve e direto/)
  assert.match(whatsapp, /Nunca informe valores/)
  assert.doesNotMatch(whatsapp, /opcoes_de_horario, no formato/)
})

function rodar(fluxo, nomeNo, nos, entradas = [{ json: {} }]) {
  const codigo = no(fluxo, nomeNo).parameters.jsCode
  const mock = (n) => ({ first: () => ({ json: Array.isArray(nos[n]) ? nos[n][0] : (nos[n] ?? {}) }), all: () => (Array.isArray(nos[n]) ? nos[n] : [nos[n] ?? {}]).map((json) => ({ json })) })
  return new Function('$', '$json', '$input', codigo)(mock, entradas[0].json, { first: () => entradas[0], all: () => entradas })
}

const ETAPA = { semContato: '6aab79e3731f130028c05cbb', contatoFeito: '6aab79e3731f130028c05cbc', apresentacao: '6aab79e3731f130028c05cbe', proposta: '6aab79e3731f130028c05cbf' }
const FONTE = { site: '6b15d8f35e782f001d2d8688' }
const dadosRd = { telefone: '5581991412770', nome: 'Ana Souza', email: 'a@e.com' }

test('reencontro no site e no WhatsApp: só sabe que existe, usa o nome digitado ou do perfil, e o site só na primeira mensagem', () => {
  const { chat, atendimento } = gerar()
  const site = (primeira, tabela, rd) => rodar(chat, 'Contexto', { Normalizar: { telefone: '5581991412770', nome: 'Ana Souza', email: 'a@e.com', mensagem: 'oi', primeira }, 'Buscar lead': tabela, 'RD busca · contato': rd })[0].json.entrada
  assert.match(site(true, { telefone: '5581991412770', nome: 'Segredo', estagio: 'interessado' }, {}), /que bom te ver de novo, Ana/)
  assert.doesNotMatch(site(true, { telefone: '5581991412770', nome: 'Segredo', estagio: 'interessado' }, {}), /Segredo|interessado/)
  assert.match(site(true, {}, { conhecido: true }), /que bom te ver de novo, Ana/)
  assert.doesNotMatch(site(true, {}, {}), /te ver de novo/)
  assert.doesNotMatch(site(false, { telefone: '5581991412770' }, { conhecido: true }), /te ver de novo/)
  const wa = (tabela, rd) => rodar(atendimento, 'Contexto', { Normalizar: { telefone: '5581991412770', nome: 'Perfil Zap', mensagem: 'oi' }, 'Buscar lead': tabela, 'RD busca · contato': rd })[0].json.entrada
  assert.match(wa({ telefone: '5581991412770', nome: 'Maria da Tabela' }, {}), /que bom te ver de novo, Perfil\)/)
  assert.doesNotMatch(wa({ telefone: '5581991412770', nome: 'Maria da Tabela' }, {}), /de novo, Maria/)
  assert.match(wa({}, { conhecido: true }), /Lead já conhecido da agência: sim/)
  assert.doesNotMatch(wa({}, {}), /te ver de novo/)
  assert.equal(no(chat, 'Buscar lead').onError, 'continueRegularOutput')
  assert.match(no(chat, 'Lead novo?').parameters.conditions.conditions[0].leftValue, /json\.error/)
})

test('RD: telefone vira variantes de busca e só vale o contato que tem mesmo aquele telefone, sem negociação fechada', () => {
  const { chat } = gerar()
  const v = rodar(chat, 'RD busca · variantes', { Normalizar: { telefone: '5581991412770' } }).map((i) => i.json.phone)
  assert.deepEqual(v, ['+5581991412770', '81991412770', '+558191412770'])
  const consolidar = (itens) => rodar(chat, 'RD busca · contato', { 'RD busca · variantes': v.map((phone) => ({ phone })) }, itens.map((json) => ({ json })))[0].json
  const dele = (extra) => ({ _id: 'c1', phones: [{ phone: '(81) 99141-2770' }], ...extra })
  assert.deepEqual(consolidar([{ contacts: [] }, { contacts: [dele({ deals: [{ _id: 'd1', closed_at: '2026-01-01' }, { _id: 'd2' }] })] }]),
    { conhecido: true, falhou: false, contatoId: 'c1', dealId: 'd2', emails: [] })
  assert.deepEqual(consolidar([{ contacts: [dele({ emails: [{ email: ' Ana@E.com ' }, { email: '' }, {}] })] }]).emails, ['ana@e.com'])
  assert.equal(consolidar([{ contacts: [{ _id: 'x', phones: [{ phone: '+5511988887777' }] }] }]).conhecido, false)
  assert.equal(consolidar([{ contacts: [{ _id: 'x', phones: [] }] }]).conhecido, false)
  assert.equal(consolidar([{ contacts: [dele({ phones: [{ phone: '+55 81 9141-2770' }] })] }]).conhecido, true)
  assert.equal(consolidar([{ contacts: [] }, { contacts: [] }]).conhecido, false)
  assert.equal(consolidar([{ error: { message: 'x' } }, { error: { message: 'y' } }]).falhou, true)
  assert.equal(consolidar([{ contacts: [] }, { error: { message: '429' } }, { contacts: [] }]).falhou, true)
  assert.equal(consolidar([{ error: { message: '429' } }, { contacts: [dele()] }]).falhou, false)
})

test('RD: plano cria com a fonte do canal, respeita o teto do modelo e só mexe em negociação existente pelo site com a prova de e-mail do agendamento', () => {
  const { chat, atendimento, agendar } = gerar()
  const plano = (fluxo, dados, rd) => rodar(fluxo, 'RD · plano', { Resultado: dados, 'Validar pedido': dados, 'RD · contato': rd })[0].json
  const site = { ...dadosRd, canal: 'site', estagio: 'novo', teto: 'interessado' }
  const novo = plano(chat, site, { conhecido: false, falhou: false, dealId: '' })
  assert.equal(novo.acao, 'criar')
  assert.equal(novo.corpoCriar.deal.deal_stage_id, ETAPA.semContato)
  assert.equal(novo.corpoCriar.deal_source._id, FONTE.site)
  assert.deepEqual(novo.corpoCriar.contacts[0].phones, [{ phone: '+5581991412770', type: 'cellphone' }])
  assert.equal(plano(chat, { ...site, email: '' }, { conhecido: false }).corpoCriar.contacts[0].emails, undefined)
  const wa = { ...dadosRd, canal: 'wa', estagio: 'interessado', teto: 'interessado' }
  const criaWa = plano(atendimento, wa, { conhecido: false })
  assert.equal(criaWa.corpoCriar.deal_source, undefined)
  assert.equal(criaWa.corpoCriar.deal.deal_stage_id, ETAPA.contatoFeito)
  assert.equal(plano(atendimento, { ...wa, estagio: 'reuniao_marcada' }, { conhecido: false }).corpoCriar.deal.deal_stage_id, ETAPA.contatoFeito)
  assert.equal(plano(chat, { ...site, estagio: 'chamar_humano' }, { conhecido: false }).corpoCriar.deal.deal_stage_id, ETAPA.semContato)
  const id = 'aaaaaaaaaaaaaaaaaaaaaaaa'
  assert.equal(plano(atendimento, wa, { conhecido: true, dealId: id }).acao, 'avaliar')
  assert.equal(plano(atendimento, wa, { conhecido: true, dealId: 'abc/../x' }).acao, 'nada')
  assert.equal(plano(chat, site, { conhecido: true, dealId: id }).acao, 'nada')
  assert.equal(plano(atendimento, wa, { conhecido: true, dealId: '' }).acao, 'nada')
  assert.equal(plano(atendimento, wa, { conhecido: false, falhou: true }).acao, 'nada')
  const reuniao = { ...dadosRd, canal: 'site', estagio: 'reuniao_marcada' }
  const criaB = plano(agendar, reuniao, { conhecido: false })
  assert.equal(criaB.corpoCriar.deal.deal_stage_id, ETAPA.apresentacao)
  assert.equal(criaB.corpoCriar.deal_source._id, FONTE.site)
  assert.equal(plano(agendar, reuniao, { conhecido: true, dealId: id }).acao, 'nada')
  const prova = { ...reuniao, exigeEmail: true }
  assert.equal(plano(agendar, prova, { conhecido: true, dealId: id, emails: ['a@e.com'] }).acao, 'avaliar')
  assert.equal(plano(agendar, { ...prova, email: ' A@E.COM ' }, { conhecido: true, dealId: id, emails: ['a@e.com'] }).acao, 'avaliar')
  assert.equal(plano(agendar, prova, { conhecido: true, dealId: id, emails: ['outra@e.com'] }).acao, 'nada')
  assert.equal(plano(agendar, prova, { conhecido: true, dealId: id, emails: [] }).acao, 'nada')
  assert.equal(plano(agendar, prova, { conhecido: true, dealId: id }).acao, 'nada')
  assert.equal(plano(agendar, { ...prova, email: '' }, { conhecido: true, dealId: id, emails: [''] }).acao, 'nada')
  assert.equal(plano(agendar, prova, { conhecido: true, dealId: 'abc/../x', emails: ['a@e.com'] }).acao, 'nada')
  assert.equal(plano(agendar, prova, { conhecido: true, falhou: true, dealId: id, emails: ['a@e.com'] }).acao, 'nada')
  assert.equal(plano(chat, { ...site, exigeEmail: 'sim' }, { conhecido: true, dealId: id, emails: ['a@e.com'] }).acao, 'nada')
  assert.equal(plano(chat, { ...site, email: 'a@e.com' }, { conhecido: true, dealId: id, emails: ['a@e.com'] }).acao, 'nada')
  const codigo = (fluxo) => fluxo.nodes.find((n) => n.name === 'RD · plano').parameters.jsCode
  assert.ok(!codigo(chat).includes('exigeEmail: true'), 'a conversa do site nunca pede prova de e-mail')
  assert.ok(!codigo(atendimento).includes('exigeEmail: true'))
  assert.equal(plano(agendar, { ...reuniao, canal: 'wa' }, { conhecido: true, dealId: id }).acao, 'avaliar')
})

test('RD: só avança a negociação nas quatro etapas do SDR e anota quando o lead não tem interesse', () => {
  const { atendimento } = gerar()
  const decidir = (atual, alvo, estagio, extra = {}, anterior = '') => rodar(atendimento, 'RD · decidir', { 'RD · plano': { alvo, dealId: 'd1', estagio, anterior } }, [{ json: { deal_stage: { _id: atual }, ...extra } }])[0].json
  assert.equal(decidir(ETAPA.contatoFeito, ETAPA.apresentacao, 'reuniao_marcada').mover, true)
  assert.equal(decidir(ETAPA.apresentacao, ETAPA.contatoFeito, 'interessado').mover, false)
  assert.equal(decidir(ETAPA.apresentacao, ETAPA.apresentacao, 'reuniao_marcada').mover, false)
  assert.equal(decidir(ETAPA.proposta, ETAPA.apresentacao, 'reuniao_marcada').mover, false)
  assert.equal(decidir('6b15c677dc4279001f56017a', ETAPA.apresentacao, 'reuniao_marcada').mover, false)
  assert.equal(decidir(ETAPA.semContato, '', 'chamar_humano').mover, false)
  assert.equal(decidir(ETAPA.semContato, '', 'sem_interesse').nota, true)
  assert.equal(decidir(ETAPA.semContato, ETAPA.contatoFeito, 'interessado').nota, false)
  assert.equal(decidir(ETAPA.proposta, '', 'sem_interesse').nota, false)
  assert.equal(decidir(ETAPA.semContato, '', 'sem_interesse', {}, 'sem_interesse').nota, false)
  assert.equal(decidir(ETAPA.semContato, ETAPA.apresentacao, 'reuniao_marcada', { closed_at: '2026-01-01' }).mover, false)
  assert.equal(decidir(ETAPA.semContato, '', 'sem_interesse', { error: { message: '500' } }).nota, false)
  assert.equal(decidir('6b15c677dc4279001f56017a', '', 'sem_interesse').nota, false)
})

test('RD: os três fluxos usam a mesma sincronização e o agendamento não cria mais contato por conta própria', () => {
  const { atendimento, chat, agendar } = gerar()
  for (const fluxo of [atendimento, chat, agendar]) {
    for (const nome of ['RD · variantes', 'RD · buscar contato', 'RD · contato', 'RD · plano', 'RD · criar negociação', 'RD · mover etapa', 'RD · fim']) assert.ok(no(fluxo, nome), nome)
  }
  assert.ok(!agendar.nodes.some((n) => ['RD · criar contato', 'RD · definir fonte'].includes(n.name)))
  assert.ok(chat.connections['Responder ao site'].main[0].some((d) => d.node === 'RD · variantes'))
  assert.ok(atendimento.connections['Atualizar lead'].main[0].some((d) => d.node === 'RD · variantes'))
  for (const fluxo of [atendimento, chat, agendar]) {
    for (const n of fluxo.nodes.filter((x) => x.name.startsWith('RD') && x.type === 'n8n-nodes-base.httpRequest')) {
      assert.equal(n.onError, 'continueRegularOutput', n.name)
      assert.equal(n.credentials.httpQueryAuth.id, 'cmhYT19a3Pk9teQi', n.name)
    }
  }
})

test('agendamento pergunta o período e oferece 4 horários; só o site usa botões para períodos e horários', () => {
  const { chat, atendimento } = gerar()
  const site = no(chat, 'Agente SDR').parameters.options.systemMessage
  const wa = no(atendimento, 'Agente SDR').parameters.options.systemMessage
  for (const prompt of [site, wa]) {
    assert.match(prompt, /primeiro pergunte o melhor período/)
    assert.match(prompt, /ofereça 4 horários/)
    assert.match(prompt, /sugerir um horário que não está nas opções/)
    assert.match(prompt, /esse horário não está livre/)
    assert.match(prompt, /noite das 18:00 às 21:00/)
    assert.match(prompt, /o último começa às 21:00/)
  }
  assert.match(site, /Manhã, Tarde e Noite em opcoes_de_horario/)
  assert.doesNotMatch(wa, /opcoes_de_horario, no formato/)
  const esquema = JSON.parse(no(chat, 'Formato da resposta').parameters.inputSchema)
  assert.match(esquema.properties.opcoes_de_horario.description, /Manhã, Tarde e Noite/)
})

test('agendamento aceita início de 09:00 a 21:00 em dia útil e recusa fora disso', () => {
  const { agendar } = gerar()
  const validar = (iso) => rodar(agendar, 'Validar pedido', { 'Pedido do agente': { email: 'a@e.com', telefone: '5581991412770', inicio_iso: iso, nome: 'Ana', resumo: 'x', canal: 'site' } })[0].json
  const futuro = (hora, minuto, dia = 3) => {
    const d = new Date(Date.now() + 5 * 24 * 3600 * 1000)
    while (d.getUTCDay() !== dia) d.setUTCDate(d.getUTCDate() + 1)
    return `${d.toISOString().slice(0, 10)}T${String(hora).padStart(2, '0')}:${String(minuto).padStart(2, '0')}:00-03:00`
  }
  assert.equal(validar(futuro(9, 0)).ok, true)
  assert.equal(validar(futuro(20, 30)).ok, true)
  assert.equal(validar(futuro(21, 0)).ok, true)
  assert.equal(validar(futuro(21, 30)).ok, false)
  assert.equal(validar(futuro(22, 0)).ok, false)
  assert.equal(validar(futuro(8, 30)).ok, false)
  assert.equal(validar(futuro(10, 15)).ok, false)
  assert.equal(validar(futuro(10, 0, 6)).ok, false)
})

test('pergunta sobre o período ganha os botões Manhã, Tarde e Noite mesmo que o modelo não preencha as opções', () => {
  const r = prepararResposta({ resposta: 'Ótimo!\n\nQual período do dia fica melhor para você?', estagio: 'interessado', opcoes_de_horario: [] })
  assert.deepEqual(r.opcoes, ['Manhã', 'Tarde', 'Noite'])
  assert.deepEqual(prepararResposta({ resposta: 'Qual período fica melhor?', estagio: 'interessado', opcoes_de_horario: ['Segunda, 07/12 às 10h'] }).opcoes, ['Segunda, 07/12 às 10h'])
  assert.deepEqual(prepararResposta({ resposta: 'Esse período é bom para anúncios.', estagio: 'novo' }).opcoes, [])
  assert.deepEqual(prepararResposta({ resposta: 'Oi, tudo bem?', estagio: 'novo' }).opcoes, [])
})

test('a ferramenta de agendamento só aceita chamada dos dois fluxos de conversa do SDR', () => {
  const { atendimento, agendar, chat } = gerar()
  const manifesto = JSON.parse(readFileSync(join(raiz, 'n8n/clientes-manifesto.json'), 'utf8'))
  const itens = manifesto.fluxos ?? manifesto
  const idAtendimento = itens['agencia/sdr-atendimento.json'].id
  const idChat = itens['agencia/sdr-chat-site.json'].id
  assert.equal(agendar.settings.callerPolicy, 'workflowsFromAList')
  assert.deepEqual(agendar.settings.callerIds.split(',').sort(), [idAtendimento, idChat].sort())
  assert.equal(atendimento.settings.callerPolicy, undefined)
  assert.equal(chat.settings.callerPolicy, undefined)
})

function normalizarWhatsapp(corpo, envelope = 'body') {
  const { atendimento } = gerar()
  const codigo = no(atendimento, 'Normalizar').parameters.jsCode
  const executar = new Function('$input', '$', codigo)
  const entrada = envelope === 'body' ? { body: corpo } : corpo
  const saidaDoConfig = { first: () => ({ json: { canalId: 'CANAL' } }) }
  const doNo = (nome) => {
    assert.equal(nome, 'WhatsApp (Omni)')
    return { first: () => ({ json: entrada }) }
  }
  return executar(saidaDoConfig, doNo)[0].json
}

function mensagemOmni({ tipo = 'TEXT', texto = 'oi', minha = false, grupo = false, evento = 'ReceivedCallback' } = {}) {
  return {
    message: {
      _id: '01A25DB69E487820976AF59D011ED254',
      metadata: { from_me: minha, middleware: 'Z_API_WHATSAPP' },
      sender: { identifier: '558199141277', name: 'Ana' },
      recipient: { identifier: '558192944339', name: '' },
      contents: [{
        type: tipo,
        message: texto,
        external_information: { webhook_type: evento, from_me: minha, status: 'RECEIVED' },
        internal_information: grupo ? { group_id: '120363430845284251-group', group_name: 'Grupo' } : { chat_lid: '1@lid' },
      }],
    },
  }
}

test('WhatsApp: mensagem de texto no formato padrão do Omni vira conversa do lead', () => {
  const ok = normalizarWhatsapp(mensagemOmni({ texto: ' oi ' }))
  assert.equal(ok.ignorar, false)
  assert.equal(ok.telefone, '558199141277')
  assert.equal(ok.mensagem, 'oi')
  assert.equal(ok.message_id, '01A25DB69E487820976AF59D011ED254')
  assert.equal(ok.nome, 'Ana')
})

test('WhatsApp: formato padrão do Omni ignora o que não é conversa do lead', () => {
  assert.equal(normalizarWhatsapp(mensagemOmni({ minha: true })).ignorar, true)
  assert.equal(normalizarWhatsapp(mensagemOmni({ grupo: true })).ignorar, true)
  assert.equal(normalizarWhatsapp(mensagemOmni({ evento: 'MessageStatusCallback' })).ignorar, true)
  assert.equal(normalizarWhatsapp(mensagemOmni({ texto: '   ' })).ignorar, true)
  assert.equal(normalizarWhatsapp({ message: { contents: [] } }).ignorar, true)
  assert.equal(normalizarWhatsapp({ status: 'DELIVERED', ids: ['1'] }).ignorar, true)
})

test('WhatsApp: áudio e imagem sem legenda pedem que o lead escreva', () => {
  const audio = normalizarWhatsapp(mensagemOmni({ tipo: 'AUDIO', texto: '' }))
  assert.equal(audio.ignorar, false)
  assert.ok(audio.mensagem.includes('um áudio'))
  const imagem = normalizarWhatsapp(mensagemOmni({ tipo: 'IMAGE', texto: 'olha isso' }))
  assert.equal(imagem.mensagem, 'olha isso')
})

test('WhatsApp: o formato clássico da Z-API continua aceito', () => {
  const classico = { type: 'ReceivedCallback', phone: '558199141277', messageId: 'ABC', text: { message: 'oi' }, senderName: 'Ana' }
  const ok = normalizarWhatsapp(classico)
  assert.equal(ok.ignorar, false)
  assert.equal(ok.telefone, '558199141277')
  assert.equal(normalizarWhatsapp({ ...classico, fromMe: true }).ignorar, true)
  assert.equal(normalizarWhatsapp({ ...classico, isGroup: true }).ignorar, true)
  assert.equal(normalizarWhatsapp({ ...classico, type: 'MessageStatusCallback' }).ignorar, true)
})
