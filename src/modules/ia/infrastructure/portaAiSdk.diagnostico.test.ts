import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { APICallError, RetryError } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { z } from 'zod';

await import('../../brain/testes/ganchos.ts');
const { criarPortaAiSdk, esquemaRelaxado } = await import('./portaAiSdk.ts');

const CHAVE = 'chave-do-fornecedor-de-teste';

const pedido = () => ({
  modelo: { fornecedor: 'google' as const, modelo: 'modelo-x', chave: CHAVE },
  sistema: 'Responda só com o objeto.',
  dados: '<dados>\n{}\n</dados>',
  saida: z.object({ ok: z.boolean() }),
  orcamento: { passos: 3, tokensDeSaida: 100, tempoMs: 5_000 },
  ferramentas: [],
});

function portaQueFalhaCom(erro: unknown) {
  const falso = new MockLanguageModelV4({ doGenerate: (async () => { throw erro; }) as never });
  return criarPortaAiSdk(() => falso as never);
}

const erroDoFornecedor = (status: number) =>
  new APICallError({ message: `API key ${CHAVE} inválida`, url: `https://fornecedor.test/v1?key=${CHAVE}`, requestBodyValues: {}, statusCode: status, responseBody: 'corpo', isRetryable: false });

describe('porta do AI SDK: diagnóstico da falha do fornecedor', () => {
  it('registra o código HTTP e o tipo do erro, sem mensagem nem chave', async () => {
    const r = await portaQueFalhaCom(erroDoFornecedor(503)).gerar(pedido());
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.equal(r.error.details?.['statusHttp'], '503');
    assert.equal(r.error.details?.['tipoDoErro'], 'APICallError');
    assert.equal(JSON.stringify(r.error).includes(CHAVE), false);
  });

  it('429 depois das repetições do SDK (RetryError) segue classificado como limite de chamadas, com o código HTTP do último erro', async () => {
    const ultimo = erroDoFornecedor(429);
    const r = await portaQueFalhaCom(new RetryError({ message: 'falhou', reason: 'maxRetriesExceeded', errors: [ultimo] })).gerar(pedido());
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.equal(r.error.code, 'rate_limited');
    assert.equal(r.error.details?.['statusHttp'], '429');
    assert.equal(r.error.details?.['tipoDoErro'], 'RetryError');
    assert.equal(JSON.stringify(r.error).includes(CHAVE), false);
  });

  it('erro que não é do fornecedor sai como desconhecido, sem código HTTP e sem a mensagem', async () => {
    const r = await portaQueFalhaCom(new TypeError(`falha com ${CHAVE}`)).gerar(pedido());
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.equal(r.error.details?.['tipoDoErro'], 'desconhecido');
    assert.equal(r.error.details?.['statusHttp'], undefined);
    assert.equal(JSON.stringify(r.error).includes(CHAVE), false);
  });
});

const parada = { unified: 'stop' as const, raw: 'stop' };
const uso = { inputTokens: { total: 11, noCache: 11, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 5, text: 5, reasoning: 0 } };
const respostaOk = { content: [{ type: 'text' as const, text: '{"ok":true}' }], finishReason: parada, usage: uso, warnings: [] };
const ferramenta = { nome: 'consultar', descricao: 'Consulta o Brain.', entrada: z.object({}).strict(), executar: async () => ({}) };

function portaQueResponde(doGenerate: (opcoes: Record<string, unknown>) => Promise<unknown>) {
  const chamadas: Record<string, unknown>[] = [];
  const falso = new MockLanguageModelV4({ doGenerate: (async (opcoes: Record<string, unknown>) => { chamadas.push(opcoes); return doGenerate(opcoes); }) as never });
  return { porta: criarPortaAiSdk(() => falso as never), chamadas };
}

const quantasFerramentas = (opcoes: Record<string, unknown> | undefined) => (Array.isArray(opcoes?.['tools']) ? (opcoes['tools'] as unknown[]).length : 0);

describe('porta do AI SDK: ferramentas e saída estruturada', () => {
  it('no Google a chamada vai sem ferramentas, porque o Gemini 2.5 não combina function calling com saída estruturada', async () => {
    const { porta, chamadas } = portaQueResponde(async () => respostaOk);
    const r = await porta.gerar({ ...pedido(), ferramentas: [ferramenta] });
    assert.equal(r.ok, true);
    assert.equal(quantasFerramentas(chamadas[0]), 0);
  });

  it('nos demais fornecedores as ferramentas da tarefa seguem na chamada', async () => {
    const { porta, chamadas } = portaQueResponde(async () => respostaOk);
    const base = pedido();
    const r = await porta.gerar({ ...base, modelo: { ...base.modelo, fornecedor: 'anthropic' as const }, ferramentas: [ferramenta] });
    assert.equal(r.ok, true);
    assert.equal(quantasFerramentas(chamadas[0]), 1);
  });
});

describe('porta do AI SDK: recusa do esquema lembrada por nível', () => {
  const recusa = (mensagem: string) => new APICallError({ message: mensagem, url: 'https://fornecedor.test/v1', requestBodyValues: {}, statusCode: 400, responseBody: mensagem, isRetryable: false });

  it('depois que o completo e o relaxado foram recusados, a chamada seguinte vai direto ao JSON livre', async () => {
    let chamada = 0;
    const { porta, chamadas } = portaQueResponde(async () => {
      chamada += 1;
      if (chamada === 1) throw recusa('The specified schema produces a constraint that has too many states for serving.');
      if (chamada === 2) throw recusa('The specified schema produces a constraint that has too much branching for serving.');
      return respostaOk;
    });
    assert.equal((await porta.gerar(pedido())).ok, true);
    assert.equal(chamadas.length, 3);
    const segunda = await porta.gerar(pedido());
    assert.equal(segunda.ok, true);
    assert.equal(chamadas.length, 4);
    if (segunda.ok) assert.equal(segunda.value.telemetria?.caminho, 'json_livre');
  });

  it('se só o completo foi recusado, a chamada seguinte vai direto ao relaxado', async () => {
    let chamada = 0;
    const { porta, chamadas } = portaQueResponde(async () => {
      chamada += 1;
      if (chamada === 1) throw recusa('The specified schema produces a constraint that has too many states for serving.');
      return respostaOk;
    });
    assert.equal((await porta.gerar(pedido())).ok, true);
    assert.equal(chamadas.length, 2);
    const segunda = await porta.gerar(pedido());
    assert.equal(chamadas.length, 3);
    if (segunda.ok) assert.equal(segunda.value.telemetria?.caminho, 'estruturado_relaxado');
  });
});

describe('esquema relaxado: restrições viram dica para o modelo', () => {
  const esquema = z.object({
    id: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/),
    texto: z.string().min(1).max(500),
    itens: z.array(z.string()).max(8),
    nota: z.number().int().min(0).max(10),
  });

  it('remove as restrições do esquema enviado e as descreve em description', () => {
    const relaxado = esquemaRelaxado(esquema) as { required: string[]; properties: Record<string, Record<string, unknown>> };
    const { id, texto, itens, nota } = relaxado.properties;
    for (const campo of [id, texto, itens, nota]) {
      for (const proibida of ['pattern', 'minLength', 'maxLength', 'maxItems', 'minimum', 'maximum']) assert.equal(campo![proibida], undefined, proibida);
    }
    assert.match(String(id!['description']), /formato \^\[a-z\]\[a-z0-9_\]\{0,31\}\$/);
    assert.match(String(texto!['description']), /no máximo 500 caracteres/);
    assert.match(String(itens!['description']), /no máximo 8 itens/);
    assert.match(String(nota!['description']), /valor mínimo 0; valor máximo 10/);
    assert.deepEqual([...relaxado.required].sort(), ['id', 'itens', 'nota', 'texto']);
  });

  it('mantém a descrição existente e não inventa dica onde não há restrição', () => {
    const relaxado = esquemaRelaxado(z.object({ livre: z.string(), curto: z.string().max(10).describe('Nome curto') })) as { properties: Record<string, Record<string, unknown>> };
    assert.equal(relaxado.properties['livre']!['description'], undefined);
    assert.match(String(relaxado.properties['curto']!['description']), /^Nome curto Restrições: no máximo 10 caracteres\.$/);
  });

  it('a validação local continua sendo a do esquema completo', () => {
    assert.equal(esquema.safeParse({ id: 'Id Inválido', texto: 'a', itens: [], nota: 1 }).success, false);
  });
});
