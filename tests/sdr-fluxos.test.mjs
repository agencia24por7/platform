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
  assert.deepEqual(chat.connections['Buscar lead'].main[0].map((d) => d.node), ['Contexto'])
  assert.ok(!/estagio|reuniao_marcada|\.email|\.nome/.test(contexto.split('leadConhecido')[1].split('\n')[0]))
  assert.match(contexto, /leadConhecido = msg\.primeira === true && Boolean\(\(\$\('Buscar lead'\)\.first\(\)\.json \|\| \{\}\)\.telefone\)/)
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
  assert.deepEqual(nao, ['RD · criar negociação'])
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

function contextoCom(fluxo, lead, prepara) {
  const codigo = no(fluxo, 'Contexto').parameters.jsCode
  return new Function('$', '$input', codigo)(prepara(lead), { first: () => ({ json: lead }) })[0].json.entrada
}

test('lead conhecido recebe cumprimento de reencontro sem dados nos dois canais', () => {
  const { chat, atendimento } = gerar()
  const corpoSite = { telefone: '5581900000001', nome: 'Ana Souza', email: 'a@e.com', mensagem: 'oi', primeira: true }
  const site = (lead) => (nomeNo) => ({ first: () => ({ json: nomeNo === 'Buscar lead' ? lead : corpoSite }) })
  const siteConhecido = contextoCom(chat, { telefone: '5581900000001', estagio: 'interessado', nome: 'Segredo' }, (lead) => (n) => site(lead)(n))
  assert.match(siteConhecido, /que bom te ver de novo, Ana/)
  assert.doesNotMatch(siteConhecido, /Segredo|interessado/)
  assert.doesNotMatch(contextoCom(chat, {}, (lead) => (n) => site(lead)(n)), /te ver de novo/)
  const wa = (lead) => () => ({ first: () => ({ json: { telefone: '5581900000001', nome: 'Ana', mensagem: 'oi' } }) })
  assert.match(contextoCom(atendimento, { telefone: '5581900000001' }, wa), /Lead já conhecido da agência: sim/)
  assert.doesNotMatch(contextoCom(atendimento, {}, wa), /te ver de novo/)
})

test('reencontro no site só na primeira mensagem; no WhatsApp o nome vem do perfil e a falha da leitura não cria lead', () => {
  const { chat, atendimento } = gerar()
  const base = { telefone: '5581900000001', nome: 'Ana Souza', email: 'a@e.com', mensagem: 'oi' }
  const site = (primeira) => (n) => ({ first: () => ({ json: n === 'Buscar lead' ? { telefone: '5581900000001' } : { ...base, primeira } }) })
  assert.doesNotMatch(contextoCom(chat, { telefone: '5581900000001' }, () => site(false)), /te ver de novo/)
  const wa = () => () => ({ first: () => ({ json: { telefone: '5581900000001', nome: 'Perfil Zap', mensagem: 'oi' } }) })
  const texto = contextoCom(atendimento, { telefone: '5581900000001', nome: 'Maria da Tabela' }, wa)
  assert.match(texto, /que bom te ver de novo, Perfil\)/)
  assert.doesNotMatch(texto, /de novo, Maria/)
  assert.equal(no(chat, 'Buscar lead').onError, 'continueRegularOutput')
  assert.match(no(chat, 'Lead novo?').parameters.conditions.conditions[0].leftValue, /json\.error/)
})
