import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';
import type { EscopoDoAgente } from '../../ia/domain/ferramenta.ts';
import type { ConsultaMontada } from '../domain/consulta.ts';
import type { LinhaDeDados, PortaDeDados } from '../application/portas.ts';

const { criarRegistroInterno, executarFerramenta } = await import('../../ia/domain/ferramenta.ts');
const { criarDadosService } = await import('../application/dadosService.ts');
const { ferramentasDeDados } = await import('./ferramentas.ts');
const { err, ok } = await import('../../../shared/result/result.ts');
const { failure } = await import('../../../shared/result/failure.ts');

const ORG = '11111111-1111-4111-8111-111111111111';
const CLIENTE_A = '22222222-2222-4222-8222-222222222222';
const CLIENTE_B = '33333333-3333-4333-8333-333333333333';

function escopo(extra: Partial<EscopoDoAgente> = {}): EscopoDoAgente {
  return { credencialId: 'c', organizationId: ORG, clienteIds: [CLIENTE_A], ferramentas: [], requestId: 'r', sourceIp: null, visao: 'equipe', ...extra };
}

function montar(opcoes: { linhas?: readonly LinhaDeDados[]; falha?: boolean; semPorta?: boolean } = {}) {
  const consultas: ConsultaMontada[] = [];
  const porta: PortaDeDados = {
    async consultar(consulta) {
      consultas.push(consulta);
      return opcoes.falha ? err(failure('unavailable', 'fora')) : ok(opcoes.linhas ?? []);
    },
  };
  const servico = criarDadosService({ porta: opcoes.semPorta ? null : porta, destino: opcoes.semPorta ? null : { projeto: 'p', dataset: 'd' }, relogio: () => new Date('2026-12-03T12:00:00Z') });
  const registro = criarRegistroInterno(ferramentasDeDados(servico));
  const ferramenta = (nome: string) => registro.todas().find((candidata) => candidata.nome === nome)!;
  return { consultas, ferramenta };
}

describe('ferramentas de dados', () => {
  it('são de leitura e vivem no grupo dados', () => {
    const { ferramenta } = montar();
    for (const nome of ['dados_catalogo', 'dados_consultar']) {
      assert.equal(ferramenta(nome).classe, 'leitura');
      assert.equal(ferramenta(nome).grupo, 'dados');
    }
  });

  it('o catálogo lista conjuntos e detalha colunas de um conjunto', async () => {
    const { ferramenta } = montar();
    const lista = await executarFerramenta(ferramenta('dados_catalogo'), { plataforma: 'RD' }, escopo());
    assert.ok(lista.ok);
    assert.ok((lista.value as { total: number }).total >= 3);
    const detalhe = await executarFerramenta(ferramenta('dados_catalogo'), { conjunto: 'meta_entrega_diaria' }, escopo());
    assert.ok(detalhe.ok);
    assert.ok((detalhe.value as { agruparPor: string[] }).agruparPor.includes('dia'));
    assert.ok(!(await executarFerramenta(ferramenta('dados_catalogo'), { conjunto: 'nao_existe' }, escopo())).ok);
  });

  it('consulta usa o escopo do agente, nunca algo vindo do modelo, e devolve período e observações', async () => {
    const { ferramenta, consultas } = montar({ linhas: [{ campaign_id: '1', moeda: 'BRL', investimento: 10 }] });
    const resposta = await executarFerramenta(ferramenta('dados_consultar'), { conjunto: 'meta_entrega_diaria', agrupar: ['campaign_id'], metricas: ['investimento'] }, escopo());
    assert.ok(resposta.ok);
    assert.deepEqual(consultas[0]!.parametros.clientes, [CLIENTE_A]);
    assert.equal(consultas[0]!.parametros.org, ORG);
    const valor = resposta.value as { linhas: unknown[]; periodo: { de: string }; observacoes: string[]; truncado: boolean };
    assert.equal(valor.linhas.length, 1);
    assert.ok(valor.observacoes.some((nota) => /moeda/.test(nota)));
    assert.equal(valor.truncado, false);
  });

  it('entrada com campo de escopo extra é recusada e não consulta', async () => {
    const { ferramenta, consultas } = montar();
    const resposta = await executarFerramenta(ferramenta('dados_consultar'), { conjunto: 'meta_entrega_diaria', organizationId: 'outra', clienteIds: [CLIENTE_B] }, escopo());
    assert.ok(!resposta.ok);
    assert.equal(consultas.length, 0);
  });

  it('cliente fora do escopo é not_found e não consulta', async () => {
    const { ferramenta, consultas } = montar();
    const resposta = await executarFerramenta(ferramenta('dados_consultar'), { conjunto: 'meta_entrega_diaria', clienteId: CLIENTE_B, metricas: ['investimento'] }, escopo());
    assert.ok(!resposta.ok && resposta.error.code === 'not_found');
    assert.equal(consultas.length, 0);
  });

  it('visão de cliente não abre os dados', async () => {
    const { ferramenta, consultas } = montar();
    const resposta = await executarFerramenta(ferramenta('dados_consultar'), { conjunto: 'meta_entrega_diaria', metricas: ['investimento'] }, escopo({ visao: 'cliente' }));
    assert.ok(!resposta.ok && resposta.error.code === 'forbidden');
    assert.equal(consultas.length, 0);
  });

  it('marca truncado quando o warehouse devolve mais que o limite', async () => {
    const linhas = Array.from({ length: 4 }, (_, indice) => ({ campaign_id: String(indice) }));
    const { ferramenta } = montar({ linhas });
    const resposta = await executarFerramenta(ferramenta('dados_consultar'), { conjunto: 'meta_entrega_diaria', agrupar: ['campaign_id'], metricas: ['investimento'], limite: 3 }, escopo());
    assert.ok(resposta.ok);
    const valor = resposta.value as { linhas: unknown[]; truncado: boolean };
    assert.equal(valor.linhas.length, 3);
    assert.equal(valor.truncado, true);
  });

  it('sem warehouse configurado ou com falha dele, responde erro claro sem vazar detalhe', async () => {
    const semPorta = montar({ semPorta: true });
    const a = await executarFerramenta(semPorta.ferramenta('dados_consultar'), { conjunto: 'meta_entrega_diaria', metricas: ['investimento'] }, escopo());
    assert.ok(!a.ok && /não está configurado/.test(a.error.message));
    const falha = montar({ falha: true });
    const b = await executarFerramenta(falha.ferramenta('dados_consultar'), { conjunto: 'meta_entrega_diaria', metricas: ['investimento'] }, escopo());
    assert.ok(!b.ok && b.error.code === 'unavailable');
  });
});
