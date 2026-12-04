import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';
import type { EscopoDoAgente } from '../../ia/domain/ferramenta.ts';

const { criarRegistroInterno, alteraConta } = await import('../../ia/domain/ferramenta.ts');
const { ok } = await import('../../../shared/result/result.ts');
const { ferramentasDeMidia } = await import('./ferramentas.ts');

const CONTA = '11111111-1111-4111-8111-111111111111';
const escopo: EscopoDoAgente = { credencialId: 'c', organizationId: 'o', clienteIds: null, ferramentas: [], requestId: 'r', sourceIp: null };

function servicoFalso() {
  const chamadas: { metodo: string; entrada: unknown }[] = [];
  const registrar = (metodo: string, valor: unknown) => async (_escopo: unknown, entrada: unknown) => {
    chamadas.push({ metodo, entrada });
    return ok(valor);
  };
  const servico = new Proxy(
    {},
    {
      get: (_alvo, metodo: string) =>
        registrar(metodo, metodo.startsWith('listar') || metodo === 'desempenho' ? { moeda: 'BRL', dados: [] } : { aplicado: true }),
    },
  );
  return { servico: servico as never, chamadas };
}

describe('ferramentas de mídia', () => {
  const { servico } = servicoFalso();
  const ferramentas = ferramentasDeMidia(servico);

  it('o conjunto passa pelo registro interno', () => {
    const registro = criarRegistroInterno(ferramentas);
    assert.deepEqual(registro.nomes(), [
      'midia_consultar_desempenho',
      'midia_criar_campanha_pausada',
      'midia_listar_anuncios',
      'midia_listar_campanhas',
      'midia_listar_contas',
      'midia_listar_grupos',
      'midia_mudar_orcamento_diario',
      'midia_pausar_ou_retomar',
      'midia_relatorio_ao_vivo',
    ]);
  });

  it('todas têm grupo midia, título e descrição curta', () => {
    for (const ferramenta of ferramentas) {
      assert.equal(ferramenta.grupo, 'midia');
      assert.ok(ferramenta.titulo && ferramenta.titulo.length <= 40);
      assert.ok(ferramenta.descricao.length <= 600);
    }
  });

  it('classes: leitura, reversível dentro do teto e gasto novo', () => {
    const classes = Object.fromEntries(ferramentas.map((ferramenta) => [ferramenta.nome, ferramenta.classe]));
    assert.equal(classes.midia_listar_contas, 'leitura');
    assert.equal(classes.midia_consultar_desempenho, 'leitura');
    assert.equal(classes.midia_pausar_ou_retomar, 'reversivel_dentro_do_teto');
    assert.equal(classes.midia_mudar_orcamento_diario, 'irreversivel_ou_gasto_novo');
    assert.equal(classes.midia_criar_campanha_pausada, 'irreversivel_ou_gasto_novo');
    for (const ferramenta of ferramentas) assert.equal(alteraConta(ferramenta), Boolean(ferramenta.previa));
  });

  it('esquemas são estritos e orçamento exige exatamente um entre valor e variação', () => {
    const orcamento = ferramentas.find((ferramenta) => ferramenta.nome === 'midia_mudar_orcamento_diario')!;
    const base = { contaId: CONTA, campanhaId: '10' };
    assert.ok(orcamento.entrada.safeParse({ ...base, valor: 100 }).success);
    assert.ok(orcamento.entrada.safeParse({ ...base, variacaoPercentual: -20 }).success);
    assert.ok(!orcamento.entrada.safeParse({ ...base, valor: 100, variacaoPercentual: 10 }).success);
    assert.ok(!orcamento.entrada.safeParse(base).success);
    assert.ok(!orcamento.entrada.safeParse({ ...base, variacaoPercentual: 301 }).success);
    assert.ok(!orcamento.entrada.safeParse({ ...base, variacaoPercentual: -91 }).success);
    assert.ok(!orcamento.entrada.safeParse({ ...base, valor: 100, extra: 1 }).success);
    const leitura = ferramentas.find((ferramenta) => ferramenta.nome === 'midia_listar_campanhas')!;
    assert.ok(!leitura.entrada.safeParse({ contaId: CONTA, intruso: true }).success);
    assert.ok(!leitura.entrada.safeParse({ contaId: 'nao-uuid' }).success);
  });

  it('escrita: previa chama prever e executar chama aplicar', async () => {
    const { servico: falso, chamadas } = servicoFalso();
    const pausar = ferramentasDeMidia(falso).find((ferramenta) => ferramenta.nome === 'midia_pausar_ou_retomar')!;
    const entrada = { contaId: CONTA, nivel: 'campanha', id: '10', status: 'pausada' } as never;
    await pausar.previa!(entrada, escopo);
    await pausar.executar(entrada, escopo);
    assert.deepEqual(chamadas.map((chamada) => chamada.metodo), ['preverMudarStatus', 'aplicarMudarStatus']);
  });

  it('leitura chama o serviço e embrulha a resposta', async () => {
    const { servico: falso, chamadas } = servicoFalso();
    const campanhas = ferramentasDeMidia(falso).find((ferramenta) => ferramenta.nome === 'midia_listar_campanhas')!;
    const resposta = await campanhas.executar({ contaId: CONTA, limite: 5 } as never, escopo);
    assert.ok(resposta.ok);
    assert.deepEqual(resposta.value, { moeda: 'BRL', campanhas: [] });
    assert.equal(chamadas[0]?.metodo, 'listarCampanhas');
  });
});
