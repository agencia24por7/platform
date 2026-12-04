import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';
import { err, ok } from '../../../shared/result/result.ts';
import { failure } from '../../../shared/result/failure.ts';

const { ferramentasDaWeb } = await import('./ferramentas.ts');
const escopo = { credencialId: 'c', organizationId: 'o1', clienteIds: null, ferramentas: [], requestId: 'r', sourceIp: null } as never;

function ferramenta(resposta: unknown) {
  const pedidos: { buscaNaWeb?: { maxBuscas: number; dominiosBloqueados?: readonly string[] } }[] = [];
  const [web] = ferramentasDaWeb({ executor: { executar: async (pedido: never) => (pedidos.push(pedido), resposta as never) } });
  return { web: web!, pedidos };
}

describe('web_pesquisar', () => {
  it('pede busca com teto e domínios bloqueados e devolve resposta com fontes', async () => {
    const { web, pedidos } = ferramenta(ok({ saida: { resposta: 'ok', lacunas: [] }, uso: { buscas: 2 }, fontes: [{ url: 'https://a.com/x', titulo: 'A' }] }));
    const r = await web.executar(web.entrada.parse({ pergunta: 'preço médio de leads no setor' }) as never, escopo);
    assert.ok(r.ok);
    assert.deepEqual((r.value as { fontes: unknown[] }).fontes, [{ titulo: 'A', url: 'https://a.com/x' }]);
    assert.equal(pedidos[0]!.buscaNaWeb!.maxBuscas, 3);
    assert.ok((pedidos[0]!.buscaNaWeb!.dominiosBloqueados ?? []).length > 0);
  });

  it('sem busca realizada ou sem fonte não finge pesquisa', async () => {
    for (const resposta of [ok({ saida: { resposta: 'x', lacunas: [] }, uso: { buscas: 0 }, fontes: [{ url: 'https://a.com' }] }), ok({ saida: { resposta: 'x', lacunas: [] }, uso: { buscas: 2 }, fontes: [] })]) {
      const { web } = ferramenta(resposta);
      assert.equal((await web.executar(web.entrada.parse({ pergunta: 'qualquer pergunta aqui' }) as never, escopo)).ok, false);
    }
  });

  it('falha do executor chega como falha e a entrada recusa campo extra e busca acima de 5', async () => {
    const { web } = ferramenta(err(failure('unavailable', 'fora do ar')));
    assert.equal((await web.executar(web.entrada.parse({ pergunta: 'qualquer pergunta aqui' }) as never, escopo)).ok, false);
    assert.equal(web.entrada.safeParse({ pergunta: 'qualquer pergunta aqui', maxBuscas: 6 }).success, false);
    assert.equal(web.entrada.safeParse({ pergunta: 'qualquer pergunta aqui', url: 'http://x' }).success, false);
  });
});
