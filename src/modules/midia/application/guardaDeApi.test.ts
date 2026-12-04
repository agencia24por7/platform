import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';
import type { LimitesDaPlataforma } from './guardaDeApi.ts';

const { criarGuardaDeApi } = await import('./guardaDeApi.ts');
const { err, ok } = await import('../../../shared/result/result.ts');
const { failure } = await import('../../../shared/result/failure.ts');

const LIMITES: Record<'google' | 'meta', LimitesDaPlataforma> = {
  google: { porMinutoPorConta: 3, simultaneasPorConta: 2, porTurno: 4, porDiaDaPlataforma: 6, porMinutoPorOrganizacao: 100, porDiaPorOrganizacao: 100 },
  meta: { porMinutoPorConta: 3, simultaneasPorConta: 2, porTurno: 4, porDiaDaPlataforma: 6, porMinutoPorOrganizacao: 100, porDiaPorOrganizacao: 100 },
};
const origem = (turno = 't1', conta = 'act_1', plataforma: 'google' | 'meta' = 'meta', organizacao = 'org-a') => ({ organizacao, plataforma, contaExterna: conta, turno });

function montar() {
  let agora = 1_000_000;
  const guarda = criarGuardaDeApi({ limites: LIMITES, relogio: () => agora, cacheTtlMs: 10_000 });
  return { guarda, avancar: (ms: number) => void (agora += ms) };
}

describe('guarda de API', () => {
  it('serve a mesma leitura do cache sem chamar a plataforma de novo', async () => {
    const { guarda } = montar();
    let chamadas = 0;
    const ler = () => guarda.executar(origem(), 'campanhas', async () => (chamadas += 1, ok({ n: chamadas })));
    const primeira = await ler();
    const segunda = await ler();
    assert.equal(chamadas, 1);
    assert.ok(primeira.ok && segunda.ok);
    assert.equal((segunda as { doCache?: boolean }).doCache, true);
  });

  it('limita por minuto na conta e libera quando a janela passa', async () => {
    const { guarda, avancar } = montar();
    const chamar = (chave: string) => guarda.executar(origem(`t-${chave}`), chave, async () => ok(1));
    for (const chave of ['a', 'b', 'c']) assert.ok((await chamar(chave)).ok);
    const quarta = await chamar('d');
    assert.ok(!quarta.ok && quarta.error.code === 'rate_limited' && /dados_consultar/.test(quarta.error.message));
    avancar(61_000);
    assert.ok((await chamar('e')).ok);
  });

  it('limita por turno, e outro turno não é afetado', async () => {
    const { guarda } = montar();
    const outraConta = (n: number) => origem('t1', `act_${100 + n}`);
    for (let n = 0; n < 4; n += 1) assert.ok((await guarda.executar(outraConta(n), `k${n}`, async () => ok(n))).ok);
    const estourou = await guarda.executar(outraConta(9), 'k9', async () => ok(9));
    assert.ok(!estourou.ok && /por pergunta/.test(estourou.error.message));
    assert.ok((await guarda.executar(origem('t2', 'act_200'), 'x', async () => ok(1))).ok);
  });

  it('limita por dia da plataforma', async () => {
    const { guarda } = montar();
    for (let n = 0; n < 6; n += 1) assert.ok((await guarda.executar(origem(`t${n}`, `act_${300 + n}`), `k${n}`, async () => ok(n))).ok);
    const sete = await guarda.executar(origem('t9', 'act_999'), 'k9', async () => ok(1));
    assert.ok(!sete.ok && /cota diária/.test(sete.error.message));
  });

  it('segura chamadas simultâneas na mesma conta', async () => {
    const { guarda } = montar();
    let liberar: () => void = () => undefined;
    const presa = new Promise<void>((resolver) => (liberar = resolver));
    const emAndamento = [1, 2].map((n) => guarda.executar(origem(`s${n}`), `s${n}`, async () => (await presa, ok(n))));
    const terceira = await guarda.executar(origem('s3'), 's3', async () => ok(3));
    assert.ok(!terceira.ok && /em andamento/.test(terceira.error.message));
    liberar();
    await Promise.all(emAndamento);
  });

  it('o limite da plataforma pausa novas leituras da conta, sem afetar outra conta', async () => {
    const { guarda, avancar } = montar();
    const limitada = await guarda.executar(origem('t1', 'act_1'), 'a', async () => err(failure('rate_limited', 'espere')));
    assert.ok(!limitada.ok);
    const bloqueada = await guarda.executar(origem('t2', 'act_1'), 'b', async () => ok(1));
    assert.ok(!bloqueada.ok && /reduzir o ritmo/.test(bloqueada.error.message));
    assert.ok((await guarda.executar(origem('t3', 'act_2'), 'c', async () => ok(1))).ok);
    avancar(61_000);
    assert.ok((await guarda.executar(origem('t4', 'act_1'), 'd', async () => ok(1))).ok);
  });

  it('uso alto informado pela Meta pausa a plataforma inteira e o tempo de espera informado pausa a conta', async () => {
    const { guarda } = montar();
    guarda.registrarUso('meta', { percentualDoApp: 85, porConta: {} });
    const pausada = await guarda.executar(origem('t1', 'act_5'), 'a', async () => ok(1));
    assert.ok(!pausada.ok && pausada.error.code === 'rate_limited');
    const outra = montar();
    outra.guarda.registrarUso('meta', { percentualDoApp: 10, porConta: { '777': { percentual: 10, aguardarSegundos: 300 } } });
    assert.ok(!(await outra.guarda.executar(origem('t1', 'act_777'), 'a', async () => ok(1))).ok);
    assert.ok((await outra.guarda.executar(origem('t1', 'act_778'), 'a', async () => ok(1))).ok);
  });

  it('o cache não atravessa organizações, mesmo com a mesma conta externa e a mesma chave', async () => {
    const { guarda } = montar();
    let chamadas = 0;
    const ler = (organizacao: string) => guarda.executar(origem('t', 'act_1', 'meta', organizacao), 'campanhas', async () => (chamadas += 1, ok({ organizacao })));
    const a = await ler('org-a');
    const b = await ler('org-b');
    assert.equal(chamadas, 2);
    assert.ok(a.ok && b.ok);
    assert.deepEqual(b.value, { organizacao: 'org-b' });
    assert.equal((b as { doCache?: boolean }).doCache, undefined);
  });

  it('o contador de turno é por organização: um turno com o mesmo id em outra organização não consome o limite', async () => {
    const { guarda } = montar();
    for (let n = 0; n < 4; n += 1) assert.ok((await guarda.executar(origem('mesmo', `act_${n}`, 'meta', 'org-a'), `k${n}`, async () => ok(n))).ok);
    assert.ok(!(await guarda.executar(origem('mesmo', 'act_9', 'meta', 'org-a'), 'k9', async () => ok(1))).ok);
    assert.ok((await guarda.executar(origem('mesmo', 'act_9', 'meta', 'org-b'), 'k9', async () => ok(1))).ok);
  });

  it('uma organização que esgota a sua cota por minuto ou por dia não bloqueia as outras', async () => {
    let agora = 1_000_000;
    const guarda = criarGuardaDeApi({
      limites: { google: LIMITES.google, meta: { ...LIMITES.meta, porMinutoPorConta: 50, porTurno: 50, simultaneasPorConta: 9, porMinutoPorOrganizacao: 2, porDiaPorOrganizacao: 3 } },
      relogio: () => agora,
    });
    const ler = (organizacao: string, n: number) => guarda.executar(origem(`t${n}`, `act_${n}`, 'meta', organizacao), `k${n}`, async () => ok(n));
    assert.ok((await ler('org-a', 1)).ok && (await ler('org-a', 2)).ok);
    const bloqueada = await ler('org-a', 3);
    assert.ok(!bloqueada.ok && /desta organização/.test(bloqueada.error.message));
    assert.ok((await ler('org-b', 4)).ok);
    agora += 61_000;
    assert.ok((await ler('org-a', 5)).ok);
    const dia = await ler('org-a', 6);
    assert.ok(!dia.ok && /cota diária de leituras ao vivo desta organização/.test(dia.error.message));
    assert.ok((await ler('org-b', 7)).ok);
  });

  it('erro comum não vai para o cache nem pausa', async () => {
    const { guarda } = montar();
    await guarda.executar(origem(), 'x', async () => err(failure('unavailable', 'fora')));
    assert.ok((await guarda.executar(origem('t2'), 'x', async () => ok(1))).ok);
  });
});
