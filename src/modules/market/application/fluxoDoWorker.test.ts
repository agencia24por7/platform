import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';

const { AvancarPesquisasDaRotaSchema, ORCAMENTO_TOTAL_DO_AVANCO_MS } = await import('./pesquisadorService.ts');

const FLUXO = join(import.meta.dirname, '..', '..', '..', '..', 'n8n', 'workflows', 'plataforma', 'market-avancar-execucoes.json');

type No = { name: string; type: string; parameters?: { url?: string; jsonBody?: string; options?: { timeout?: number } }; credentials?: Record<string, { name: string }> };
const fluxo = JSON.parse(readFileSync(FLUXO, 'utf8')) as { name: string; nodes: No[]; settings: Record<string, unknown> };
const chamada = fluxo.nodes.find((no) => no.type === 'n8n-nodes-base.httpRequest');

describe('fluxo do worker do pesquisador de mercado no n8n', () => {
  it('chama a rota do worker com um corpo que o esquema da rota aceita', () => {
    assert.equal(fluxo.name, 'ORLA · market · avançar execuções');
    assert.equal(chamada?.parameters?.url, '=http://app:3000/api/v0/market/execucoes/avancar');
    const corpo = /JSON\.stringify\((\{.*\})\)/.exec(chamada?.parameters?.jsonBody ?? '')?.[1] ?? '';
    const lido = AvancarPesquisasDaRotaSchema.parse(JSON.parse(corpo.replace(/(\w+):/g, '"$1":')));
    assert.deepEqual(lido, { limite: 5, passosPorExecucao: 1 });
  });

  it('a rota recusa mais de um passo por execução (a trava renovada entre lentes depende disso)', () => {
    assert.equal(AvancarPesquisasDaRotaSchema.safeParse({ limite: 5, passosPorExecucao: 2 }).success, false);
    assert.equal(AvancarPesquisasDaRotaSchema.safeParse({ limite: 5, passosPorExecucao: 1 }).success, true);
  });

  it('usa só a credencial do token de worker e cai no alerta da plataforma', () => {
    assert.deepEqual(Object.values(chamada?.credentials ?? {}).map((c) => c.name), ['ORLA · worker token']);
    assert.equal(fluxo.settings['errorWorkflow'], 'origem:n8n/workflows/plataforma/alertas-de-falha.json');
  });

  it('o tempo limite da chamada cobre o orçamento do avanço com margem', () => {
    assert.ok((chamada?.parameters?.options?.timeout ?? 0) >= ORCAMENTO_TOTAL_DO_AVANCO_MS + 60_000);
  });

  it('roda a cada minuto e não tem tag de terceiros', () => {
    const texto = readFileSync(FLUXO, 'utf8');
    assert.match(texto, /"expression": "\* \* \* \* \*"/);
    assert.doesNotMatch(texto, /credaz|agencia"/);
  });
});
