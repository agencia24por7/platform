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
  const fluxos = { atendimento: ler('sdr-atendimento.json'), agendar: ler('sdr-agendar-reuniao.json') }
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
