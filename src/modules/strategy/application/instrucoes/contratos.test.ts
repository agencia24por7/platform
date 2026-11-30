import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ZodType } from 'zod';
import '../../../../shared/testing/registrarAlias.mjs';
import { MOEDA, UNIDADES, ValorSchema } from '../../../clients/domain/regras/valor.ts';
import { esquemaVereditoDoJuiz, MAXIMO_DE_PONTOS_NO_JUIZ, MAXIMO_DE_PROVAS_POR_VEREDITO } from '../../domain/comite/juiz.ts';
import { esquemaRespostaDoAjuste } from '../../domain/comite/ajuste.ts';
import { esquemaIdEstrito } from '../../domain/plano.ts';
import { COMITES, PERSONAS_DOS_COMITES } from '../../domain/comite/comites.ts';
import { esquemaDivergenciaDaMesa, esquemaRodadaDaMesa, MAXIMO_DE_CONSENSOS_POR_RODADA, MAXIMO_DE_DIVERGENCIAS_POR_RODADA, MAXIMO_DE_FALAS_POR_RODADA, TAMANHO_MAXIMO_DA_POSICAO, TAMANHO_MAXIMO_DO_RESUMO_DA_DIVERGENCIA } from '../../domain/comite/mesa.ts';
import { esquemaParecer, esquemaPontoDoParecer, MAXIMO_DE_PONTOS_POR_PARECER, PADRAO_DO_TRECHO } from '../../domain/comite/parecer.ts';
import { urnDeTeste } from '../../domain/fixturesDeTeste.ts';
import { ORCAMENTO_DIARIO_MINIMO_EM_CENTAVOS, problemasDeDependenciaDaMeta } from '../../domain/gate/dependenciasDaMeta.ts';
import { LIMITES_DE_LISTA, LIMITES_DE_TEXTO, problemasDeDependenciaDoGoogle } from '../../domain/gate/dependenciasDoGoogle.ts';
import { SECOES_OBRIGATORIAS } from '../../domain/gate/secoesObrigatorias.ts';
import { esquemaProducaoDaCampanha } from '../../domain/producao/planoDeProducao.ts';
import { producaoDaBusca } from '../../domain/producao/fixturesDaProducao.ts';
import {
  esquemaId,
  MAXIMO_DE_CAMPOS_DO_PLANO_DE_MIDIA,
  NATUREZAS_DA_REGRA_DA_LACUNA,
  NIVEIS_DE_META,
  TIPOS_DE_LACUNA,
  TIPOS_DE_TESTE_DO_NAO_FAREMOS,
} from '../../domain/plano.ts';

const agente = await import('./agenteDePlano.ts');
const comite = await import('./comite.ts');
const diretor = await import('./diretorDeProducao.ts');
const gate = await import('./gate.ts');
const juiz = await import('./juiz.ts');
const mesa = await import('./mesa.ts');
const { MAXIMO_DE_PROBLEMAS_DO_GATE, esquemaDoGateDoModelo } = await import('../motorDoPlano.ts');

const PLANO = agente.INSTRUCAO_DO_AGENTE_DE_PLANO;
const MIDIA = agente.INSTRUCAO_DO_PLANO_DE_MIDIA;
const LACUNAS = agente.INSTRUCAO_DAS_LACUNAS;
const AJUSTE = agente.TAREFA_PARA_AJUSTAR_AO_COMITE;
const COMITE = comite.INSTRUCAO_BASE_DO_COMITE;
const MESA = mesa.instrucaoComumDaMesa(COMITES[0]!);
const JUIZ = juiz.INSTRUCAO_DO_JUIZ;
const GATE = gate.INSTRUCAO_DO_GATE_POR_MODELO;
const DIRETOR = diretor.INSTRUCAO_DO_DIRETOR_DE_PRODUCAO;

function numeroDo(texto: string, padrao: RegExp): number {
  const achado = padrao.exec(texto);
  assert.ok(achado?.[1], `a instrução não traz ${padrao}`);
  return Number(achado[1]);
}

function limiteConfere(esquema: ZodType, construir: (tamanho: number) => unknown, maximo: number, minimo = 0): void {
  assert.ok(esquema.safeParse(construir(maximo)).success, `esquema recusa ${maximo}`);
  assert.ok(!esquema.safeParse(construir(maximo + 1)).success, `esquema aceita ${maximo + 1}`);
  if (minimo > 0) assert.ok(!esquema.safeParse(construir(minimo - 1)).success, `esquema aceita ${minimo - 1}`);
}

const texto = (tamanho: number) => 'a'.repeat(tamanho);

describe('contrato: plano', () => {
  it('dinheiro, lacunas e valores usam a moeda e as unidades do esquema', () => {
    for (const instrucao of [PLANO, LACUNAS]) assert.ok(instrucao.includes(`moeda "${MOEDA}"`));
    for (const unidade of UNIDADES) assert.ok(LACUNAS.includes(unidade), unidade);
    for (const natureza of NATUREZAS_DA_REGRA_DA_LACUNA) assert.ok(LACUNAS.includes(natureza), natureza);
    assert.ok(TIPOS_DE_LACUNA.includes('limite_ausente'));
    assert.ok(LACUNAS.includes('"limite_ausente" leva "medida"'));
    const exemplo = JSON.parse(/"valor": (\{[^}]*\})/.exec(LACUNAS)![1]!);
    assert.ok(ValorSchema.safeParse(exemplo).success);
  });

  it('metas, nao_faremos e seções obrigatórias citam o que o validador exige', () => {
    for (const nivel of NIVEIS_DE_META) assert.ok(PLANO.includes(`"${nivel}"`), nivel);
    for (const tipo of TIPOS_DE_TESTE_DO_NAO_FAREMOS) assert.ok(PLANO.includes(tipo), tipo);
    const obrigatorias = SECOES_OBRIGATORIAS.map((regra) => regra.secao);
    for (const secao of ['publico_alvo', 'canais_e_plataformas', 'campanhas', 'medicao', 'calendario', 'riscos_e_regras'] as const) assert.ok(obrigatorias.includes(secao), secao);
    for (const nome of ['segmentos', 'canais', 'campanhas', 'medicao.itens', 'calendario.fases', 'riscos']) assert.ok(PLANO.includes(nome), nome);
    for (const trecho of ['resumo_executivo.verba = orcamento.total', 'verba_de_teste <= total', 'texto idêntico', 'inicio <= fim', 'YYYY-MM-DD']) assert.ok(PLANO.includes(trecho), trecho);
  });

  it('plano de mídia da Meta traz o mínimo diário e as dependências do validador', () => {
    assert.ok(MIDIA.includes(`${ORCAMENTO_DIARIO_MINIMO_EM_CENTAVOS} centavos`));
    for (const trecho of ['LOWEST_COST_WITH_BID_CAP', 'LOWEST_COST_WITHOUT_CAP', 'COST_CAP', 'adset_schedule', 'adset_targeting_automation', 'ele é false', '>18', '<65']) assert.ok(MIDIA.includes(trecho), trecho);
    assert.ok(MIDIA.includes(`até ${MAXIMO_DE_CAMPOS_DO_PLANO_DE_MIDIA} campos`));
    const meta = (campos: [string, number][]) => problemasDeDependenciaDaMeta(new Map(campos), new Set(), (chave) => chave);
    assert.equal(meta([['tg_age_min', 18]]).length, 0);
    assert.ok(meta([['tg_age_min', 19]]).length > 0);
    assert.equal(meta([['tg_age_max', 65]]).length, 0);
    assert.ok(meta([['tg_age_max', 64]]).length > 0);
  });

  it('plano de mídia do Google traz os limites de lista e de texto do validador', () => {
    for (const [chave, limite] of LIMITES_DE_LISTA) {
      if (limite.caracteres !== undefined) assert.ok(MIDIA.includes(`${chave} ${limite.minimo}-${limite.maximo}×${limite.caracteres}`), chave);
    }
    for (const [chave, maximo] of LIMITES_DE_TEXTO) assert.ok(MIDIA.includes(chave) && MIDIA.includes(`≤${maximo}`), chave);
    const google = (campos: [string, string | number][], objetivo: string) =>
      problemasDeDependenciaDoGoogle(new Map(campos), objetivo, (chave) => chave, { campos: [] } as never);
    assert.ok(MIDIA.includes('budget_amount_micros >= 50000000'));
    assert.equal(google([['budget_amount_micros', 50_000_000]], 'demand_gen').length, 0);
    assert.ok(google([['budget_amount_micros', 49_990_000]], 'demand_gen').length > 0);
    assert.ok(MIDIA.includes('inteiros de 0 a 24'));
    assert.equal(google([['targeting_ad_schedule_end_hour', 24]], 'search').length, 0);
    assert.ok(google([['targeting_ad_schedule_end_hour', 25]], 'search').length > 0);
    assert.ok(MIDIA.includes('(1 a 1000000)'));
    assert.equal(google([['campaign_target_impression_share_fraction_micros', 1_000_000]], 'search').length, 1);
    assert.ok(google([['campaign_target_impression_share_fraction_micros', 1_000_001]], 'search').length > 1);
    for (const [chave, valor] of [['budget_delivery_method', 'ACCELERATED'], ['budget_period', 'CUSTOM_PERIOD']] as const) {
      assert.ok(MIDIA.includes(valor), valor);
      assert.ok(google([[chave, valor]], 'display').length > 0, valor);
    }
  });

  it('ajuste ao comitê: uma resposta por ponto, motivo no limite do esquema, chaves de "dados"', () => {
    limiteConfere(esquemaRespostaDoAjuste.shape.motivo, texto, numeroDo(AJUSTE, /motivo \(até (\d+) caracteres/), 1);
    for (const trecho of ['"pontos[].pontos"', 'nunca duas pelo mesmo par', 'respostas []', '"pendenciasDoGate" não gera resposta', 'idsDisponiveis', 'intencao']) assert.ok(AJUSTE.includes(trecho), trecho);
  });
});

describe('contrato: comitê, mesa, juiz e gate', () => {
  it('parecer cita o padrão do trecho e os limites do esquema', () => {
    assert.ok(COMITE.includes(PADRAO_DO_TRECHO.source));
    assert.ok(COMITE.includes(`1 a ${MAXIMO_DE_PONTOS_POR_PARECER} pontos`));
    const ponto = esquemaPontoDoParecer.shape;
    limiteConfere(ponto.problema, texto, numeroDo(COMITE, /problema e ajustePedido até (\d+)/), 1);
    limiteConfere(ponto.ajustePedido, texto, numeroDo(COMITE, /problema e ajustePedido até (\d+)/), 1);
    limiteConfere(ponto.fontes, (n) => Array.from({ length: n }, (_, i) => urnDeTeste('regra', `r${i}`)), numeroDo(COMITE, /fontes até (\d+) refs/));
    limiteConfere(esquemaIdEstrito, texto, 32, 1);
    assert.ok(COMITE.includes('id único no parecer'));
    const persona = PERSONAS_DOS_COMITES[0]!.chave;
    const motivo = numeroDo(COMITE, /motivo \(até (\d+) caracteres/);
    limiteConfere(esquemaParecer, (n) => ({ persona, veredito: 'aprova', motivo: texto(n), pontos: [] }), motivo, 1);
  });

  it('mesa cita os limites e a regra das divergências', () => {
    for (const limite of [TAMANHO_MAXIMO_DA_POSICAO, TAMANHO_MAXIMO_DO_RESUMO_DA_DIVERGENCIA, MAXIMO_DE_FALAS_POR_RODADA, MAXIMO_DE_CONSENSOS_POR_RODADA, MAXIMO_DE_DIVERGENCIAS_POR_RODADA]) assert.ok(MESA.includes(String(limite)), String(limite));
    assert.ok(MESA.includes('2 ou 3 chaves distintas'));
    const divergencia = (n: number) => ({ membros: Array.from({ length: n }, (_, i) => `m${i}`), resumo: 'x' });
    assert.ok(!esquemaDivergenciaDaMesa.safeParse(divergencia(1)).success);
    limiteConfere(esquemaDivergenciaDaMesa, divergencia, 3, 2);
    limiteConfere(esquemaRodadaDaMesa.shape.consensos, (n) => Array.from({ length: n }, () => 'x'), MAXIMO_DE_CONSENSOS_POR_RODADA);
    limiteConfere(esquemaRodadaDaMesa.shape.consensos.element, texto, TAMANHO_MAXIMO_DO_RESUMO_DA_DIVERGENCIA, 1);
    for (const trecho of ['a chave do comitê', 'o número da rodada']) assert.ok(MESA.includes(trecho), trecho);
    assert.ok(mesa.instrucaoFinalDaMesa(2).includes('o veredito do comitê não baixa'));
  });

  it('juiz cita motivo, provas, cópia exata e um veredito por ponto', () => {
    limiteConfere(esquemaVereditoDoJuiz.shape.motivo, texto, numeroDo(JUIZ, /motivo \(até (\d+) caracteres/), 1);
    assert.ok(JUIZ.includes(`até ${MAXIMO_DE_PROVAS_POR_VEREDITO} refs`));
    assert.ok(JUIZ.includes(`no máximo ${MAXIMO_DE_PONTOS_NO_JUIZ}`));
    for (const trecho of ['copie persona e pontoId exatamente', 'exatamente um veredito por ponto', 'sem repetir nem inventar']) assert.ok(JUIZ.includes(trecho), trecho);
  });

  it('comitê, mesa, juiz e plano proíbem dado pessoal; gate cita padrão do trecho e limites', () => {
    for (const instrucao of [PLANO, COMITE, MESA, JUIZ, GATE, DIRETOR]) assert.match(instrucao, /Sem dado pessoal \(e-mail, telefone, CPF\/CNPJ/);
    assert.ok(GATE.includes(PADRAO_DO_TRECHO.source));
    assert.ok(GATE.includes(`problemas (até ${MAXIMO_DE_PROBLEMAS_DO_GATE})`));
    assert.ok(GATE.includes('até 80 caracteres') && GATE.includes('problema (até 300)'));
    assert.ok(GATE.includes('reprovado exige ao menos um problema'));
    assert.equal(esquemaDoGateDoModelo.safeParse({ resultado: 'reprovado', problemas: [] }).success, false);
    assert.ok(esquemaDoGateDoModelo.safeParse({ resultado: 'reprovado', problemas: [{ trecho: 'metas', problema: 'x' }] }).success);
    assert.ok(esquemaDoGateDoModelo.safeParse({ resultado: 'aprovado', problemas: [] }).success);
  });
});

describe('contrato: diretor de produção', () => {
  const base = producaoDaBusca();
  const entregavel = base.entregaveis[0]!;
  const cena = { ordem: 1, cena: 'x', texto_em_tela: null, audio: null, duracao_segundos: 1 };
  const comEntregavel = (parte: object) => ({ ...base, entregaveis: [{ ...entregavel, ...parte }] });
  const limites: readonly [RegExp, (n: number) => unknown, number][] = [
    [/até (\d+) entregáveis/, (n) => ({ ...base, entregaveis: Array(n).fill(entregavel) }), 1],
    [/campos de especificacao 1 a (\d+)/, (n) => comEntregavel({ especificacao: { origem: 'catalogo', campos: Array(n).fill('ad_headlines') } }), 1],
    [/textos até (\d+)/, (n) => comEntregavel({ textos: Array(n).fill(entregavel.textos[0]) }), 0],
    [/roteiro até (\d+) cenas/, (n) => comEntregavel({ roteiro: Array(n).fill(cena) }), 0],
    [/prompts 1 a (\d+) de/, (n) => comEntregavel({ prompts: Array(n).fill(entregavel.prompts[0]) }), 1],
    [/prompts 1 a \d+ de até (\d+) caracteres/, (n) => comEntregavel({ prompts: [{ tipo: 'copy', prompt: texto(n) }] }), 1],
    [/evidencias até (\d+)/, (n) => comEntregavel({ evidencias: Array(n).fill(entregavel.evidencias[0]) }), 0],
    [/referencias até (\d+)/, (n) => comEntregavel({ referencias: Array(n).fill(entregavel.referencias[0]) }), 0],
    [/workflow até (\d+) etapas/, (n) => ({ ...base, workflow: Array(n).fill(base.workflow[0]) }), 1],
    [/custos até (\d+)/, (n) => ({ ...base, custos: Array(n).fill(base.custos[0]) }), 0],
    [/lacunas até (\d+)/, (n) => ({ ...base, lacunas: Array(n).fill({ id: 'l1', descricao: 'd', impacto: 'i' }) }), 0],
  ];

  it('limites de tamanho do esquema batem com a instrução', () => {
    for (const [padrao, construir, minimo] of limites) limiteConfere(esquemaProducaoDaCampanha, construir, numeroDo(DIRETOR, padrao), minimo);
  });

  it('formato de id da instrução é o do esquema', () => {
    const padrao = new RegExp(/\/(\^\[a-z\]\[a-z0-9_\]\{0,\d+\}\$)\//.exec(DIRETOR)![1]!);
    for (const id of ['a', 'a_1', `a${'b'.repeat(31)}`, `a${'b'.repeat(32)}`, 'A', '1a', 'a-b', '']) assert.equal(padrao.test(id), esquemaIdEstrito.safeParse(id).success, id);
  });

  it('regras da conferência estão ditas', () => {
    for (const trecho of ['Carrossel, imagem e vídeo: textos []', 'duracao_segundos null', 'carrossel usa "imagem"', 'WhatsApp do cliente', 'mesma proporção', 'orcamento.total', 'null se origem "a_confirmar"', 'inicio <= fim']) assert.ok(DIRETOR.includes(trecho), trecho);
  });
});
