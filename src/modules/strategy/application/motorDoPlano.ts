import { z } from 'zod';
import type { AuditRecorder } from '@/modules/audit/application/auditRecorder';
import { registrarSemFalhar } from '@/modules/audit/application/registrarSemFalhar';
import { textoSeguro } from '@/modules/brain/domain/privacidade';
import {
  CHAVE_DO_COMITE_OBRIGATORIO,
  COMITES,
  MAXIMO_DE_PONTOS_NO_JUIZ,
  NUMERO_DE_MESAS_DO_COMITE,
  SCHEMA_VERSION,
  comitesConvocados,
  comitesDesligados,
  alinharSecoesAoCatalogo,
  mesclarCorrecaoPorCampo,
  conferirMesa,
  detalheSeguroDaMesa,
  diagnosticoDaFalha,
  motivoDaExcecaoDoExecutor,
  esquemaParecerDeMembro,
  esquemaRodadaDaMesa,
  personaDoComite,
  secoesAlteradas,
  sintetizarComitesComCota,
  ajustarRespostasAoTamanho,
  type Comite,
  type EntradaDaSintese,
  type MembroDoComite,
  type ParecerDeMembro,
  type RodadaDaMesa,
  combinarReferencias,
  consolidarPareceres,
  esquemaAjuste,
  esquemaDoGrupo,
  esquemaDaMidiaDaPlataforma,
  esquemaIntencao,
  mesclarMidiaDaPlataforma,
  secoesDoGrupo,
  secoesDoPlano,
  planoParaOGateDeModelo,
  problemasDaPlataforma,
  catalogoDaPlataforma,
  CATALOGOS_DISPONIVEIS,
  catalogoParaModelo,
  INDICE_DO_PLANO_DE_MIDIA,
  urnsCitadasNasSecoes,
  urnsDeRegraOuLimite,
  type CatalogoDeCampos,
  type Plataforma,
  esquemaParecer,
  esquemaParecerComNota,
  separarNotaDoParecer,
  PADRAO_DO_TRECHO,
  PADRAO_DO_CODIGO_CURTO,
  esquemaRespostaDoAjuste,
  gruposDaPendenciaDoGate,
  grupoDoTrecho,
  hashesDoPacote,
  lerPlano,
  montarPlanoDeSecoes,
  pacoteParaEntrada,
  payloadDoGate,
  parecerSemDadoPessoal,
  planoSemDadoPessoal,
  problemasDoGateSemDadoPessoal,
  problemasDoRascunho,
  respostasDoAjusteSemDadoPessoal,
  sanitizarIntencao,
  referenciasDoPlano,
  referenciasImplicitasDoPacote,
  rodarGates,
  validarAjuste,
  GRUPOS_DE_REDACAO,
  CHAVE_NAO_FAREMOS_PRESERVADO,
  argumentosParaAplicar,
  checagensCorrigiveis,
  conferirAjusteContraOJuiz,
  conferirVereditos,
  destinosDosPontos,
  esquemaSaidaDoJuiz,
  falhasDoGate,
  pontosParaJulgar,
  respostasDeRecusaDoJuiz,
  restaurarNaoFaremos,
  vereditosDoEvento,
  INDICE_DO_ULTIMO_GRUPO,
  MAXIMO_DE_BYTES_DO_PACOTE_POR_CHAMADA,
  MAXIMO_DE_MEMBROS_DO_COMITE,
  pacotesComPrefixoComum,
  abreviarUrnsParaCodigos,
  codigosDoPacote,
  esquemaQueAceitaCodigos,
  esquemaQueApara,
  reconciliarOrcamento,
  reconciliarOrcamentoDaMidia,
  declararLimitesAusentes,
  medidasDeLimiteNaoDeclaradas,
  trechoDoGateDoModelo,
  reconciliarTestesDoAjuste,
  reconciliarRascunho,
  normalizarReferenciasDeSegmento,
  type CodigosDoPacote,
  type FocoDoPlano,
  urnsDoFoco,
  MAXIMO_DE_ENTRADAS_NO_PACOTE,
  type Ajuste,
  type ChecagemReprovada,
  type EventoDaCadeia,
  type ProblemaDoModelo,
  type VereditoDoJuiz,
  type Argumento,
  type Intencao,
  type PacoteDeLeitura,
  type Parecer,
  type PendenciaObrigatoria,
  type Persona,
  type Plano,
  type RespostaDoAjuste,
  type SecoesRedigidas,
  type StatusDaVersao,
  type TipoDeEvento,
} from '@/modules/strategy/domain/index';
import { carregarCadeia, pareceresDe, versaoDaRaizDaCadeia } from '@/modules/strategy/application/cadeiaDoComite';
import {
  INSTRUCAO_DO_GATE_POR_MODELO,
  INSTRUCAO_DO_JUIZ,
  TAREFA_PARA_CORRIGIR_O_GATE,
  TAREFA_PARA_AJUSTAR_AO_COMITE,
  TAREFA_PARA_AJUSTAR_PLANO,
  TAREFA_PARA_ATUALIZAR_AO_BRAIN,
  TAREFA_PARA_CRIAR_PLANO,
  instrucaoComumDaMesa,
  instrucaoFinalDaMesa,
  INSTRUCAO_COMUM_DOS_MEMBROS,
  INSTRUCAO_DO_AGENTE_DE_PLANO,
  instrucaoFinalDoMembro,
  instrucaoDoGrupo,
  instrucaoFinalDoGrupo,
  instrucaoDoPlanoDeMidia,
} from '@/modules/strategy/application/instrucoes/index';
import { MAXIMO_DE_RESERVAS, type TelemetriaDeIA } from '@/modules/strategy/application/portas';
import { SEM_REGISTRO_DE_METRICAS, type RegistroDeMetricas } from '@/modules/strategy/application/metricas';
import { notaValida } from '@/modules/strategy/domain/metricas';
import type {
  AvaliadorDeLimites,
  CatalogoDeLimites,
  CodigoDeErroDaExecucao,
  CodigoDeErroDeIA,
  Deliberacao,
  ErroDeEstrategia,
  EtapaDaExecucao,
  EventoDaVersao,
  ExecutorDeIA,
  Execucao,
  LeitorDoBrain,
  LeitorDosComites,
  MudancaDaExecucao,
  PedidoDeIA,
  Relogio,
  RepositorioDeEstrategia,
  RodadaDaDeliberacao,
  TarefaDeIA,
  Versao,
  VersaoResumo,
} from '@/modules/strategy/application/portas';

export const MAXIMO_DE_RODADAS = 2;
export const MAXIMO_DE_REPETICOES_POR_ETAPA = 2;
export const MAXIMO_DE_FALHAS_TRANSITORIAS = 6;
const LIMITE_DE_LINHAS_DA_AUDITORIA_DA_EXECUCAO = 200;
export const PARALELISMO_DO_COMITE = 6;
export const PARALELISMO_DO_COMITE_APOS_FALHA = 3;
export const COMITES_EM_ANDAMENTO = 3;
export const DURACAO_ESPERADA_DA_CHAMADA_DO_COMITE_MS = 30_000;
export { MAXIMO_DE_RESERVAS };
export const LEASE_DA_EXECUCAO_MS = 300_000;
export const LIMITE_DO_PAYLOAD_DO_GATE_BYTES = 15_000;
export const MAXIMO_DE_PROBLEMAS_DO_GATE = 10;
export const MAXIMO_DE_VERSOES_LIDAS = 50;
export const AGENTE_DE_PLANO = 'agente_de_plano';
export const AGENTE_DO_GATE = 'gates';
export const AGENTE_DO_JUIZ = 'juiz';

type OrcamentoDaChamada = { readonly tempoMaximoMs: number };

const ORCAMENTO_DO_COMITE: OrcamentoDaChamada = { tempoMaximoMs: 90_000 };

export const ORCAMENTO_DA_IA: Readonly<Record<TarefaDeIA, OrcamentoDaChamada>> = {
  strategy_plan: { tempoMaximoMs: 115_000 },
  comite: ORCAMENTO_DO_COMITE,
  juiz: { tempoMaximoMs: 60_000 },
  gate: { tempoMaximoMs: 60_000 },
  diretor_de_producao: { tempoMaximoMs: 115_000 },
  ...Object.fromEntries(COMITES.map((comite) => [comite.tarefa, ORCAMENTO_DO_COMITE])),
};

export function piorCasoDaEtapaComiteMs(paralelismo: number, comitesEmAndamento: number = COMITES_EM_ANDAMENTO): number {
  const aquecimento = 1;
  const ondasDeMembros = Math.ceil((comitesEmAndamento * MAXIMO_DE_MEMBROS_DO_COMITE) / paralelismo);
  const ondasDeMesa = NUMERO_DE_MESAS_DO_COMITE * Math.ceil(comitesEmAndamento / paralelismo);
  return (aquecimento + ondasDeMembros + ondasDeMesa) * ORCAMENTO_DO_COMITE.tempoMaximoMs;
}

export const MAXIMO_DE_RESPOSTAS_NO_AJUSTE = 80;

const CODIGO_DA_FALHA_DE_IA: Readonly<Record<CodigoDeErroDeIA, CodigoDeErroDaExecucao>> = {
  nao_configurada: 'ia_nao_configurada',
  limite_atingido: 'ia_limite',
  saida_invalida: 'ia_saida_invalida',
  falha_do_fornecedor: 'ia_falha',
  tempo_esgotado: 'ia_tempo',
};

const ESTADOS_FINAIS = ['concluida', 'falhou', 'cancelada'];

export const esquemaDoGateDoModelo = z
  .strictObject({
    resultado: z.enum(['aprovado', 'reprovado']),
    problemas: z
      .array(z.strictObject({ trecho: z.string().min(1).max(80), problema: z.string().min(1).max(300), gravidade: z.enum(['bloqueia', 'aviso']).optional() }))
      .max(MAXIMO_DE_PROBLEMAS_DO_GATE),
  })
  .refine((saida) => saida.resultado !== 'reprovado' || saida.problemas.length > 0, {
    path: ['problemas'],
    message: 'Gate reprovado exige ao menos um problema.',
  });
type SaidaDoGateDoModelo = z.infer<typeof esquemaDoGateDoModelo>;

const esquemaDoAjusteDoGrupo = (indice: number) =>
  z.strictObject({
    secoes: esquemaDoGrupo(indice),
    respostas: z.array(esquemaRespostaDoAjuste).max(80),
  });

type PontosDoGrupo = {
  readonly argumentos: Argumento[];
  readonly obrigatorias: PendenciaObrigatoria[];
  readonly doGate: string[];
  readonly pendenciasDoGate: PendenciaDoGate[];
};

export type PendenciaDoGate = { readonly texto: string; readonly grupos: readonly number[]; readonly trechos?: readonly string[] };

const esquemaDoAjusteDaMidia = (plataforma: Plataforma) =>
  z.strictObject({
    secoes: esquemaDaMidiaDaPlataforma(plataforma),
    respostas: z.array(esquemaRespostaDoAjuste).max(80),
  });

type PerfilDoPacote = 'completo' | 'regras' | 'citadas';

const SECOES_QUE_O_PLANO_DE_MIDIA_USA = ['publico_alvo', 'posicionamento_e_mensagem', 'campanhas', 'orcamento', 'calendario', 'metas_e_metricas'] as const;

function perfilDoGrupo(indice: number): PerfilDoPacote {
  const grupo: readonly string[] = GRUPOS_DE_REDACAO[indice] ?? [];
  if (grupo.includes('lacunas')) return 'citadas';
  if (grupo.some((secao) => secao === 'plano_de_midia' || secao === 'orcamento' || secao === 'riscos_e_regras')) return 'regras';
  return 'completo';
}

function pacoteDoGrupo(pacote: PacoteDeLeitura, perfil: PerfilDoPacote, jaEscrito: unknown): PacoteDeLeitura {
  const citadas = urnsCitadasNasSecoes(jaEscrito);
  if (perfil === 'completo') return pacoteParaEntrada(pacote, MAXIMO_DE_BYTES_DO_PACOTE_POR_CHAMADA.redigir, { primeiras: citadas });
  const regras = urnsDeRegraOuLimite(pacote);
  return pacoteParaEntrada(pacote, MAXIMO_DE_BYTES_DO_PACOTE_POR_CHAMADA[perfil], {
    somenteUrns: new Set([...regras, ...citadas]),
    primeiras: regras,
    comCatalogo: false,
  });
}

function idsReferenciaveis(plano: Record<string, unknown>) {
  const ids = (secao: unknown, colecao: string) => {
    const lista = (secao as Record<string, unknown> | undefined)?.[colecao];
    return Array.isArray(lista) ? lista.map((item) => (item as { id?: unknown }).id).filter((id): id is string => typeof id === 'string') : [];
  };
  return {
    segmentos: ids(plano.publico_alvo, 'segmentos'),
    canais: ids(plano.canais_e_plataformas, 'canais'),
    metas: ids(plano.metas_e_metricas, 'metas'),
  };
}

const PALAVRAS_DA_PLATAFORMA: Readonly<Record<string, RegExp>> = {
  google: /(^|[^a-z])(google|pmax|performance_max|demand_gen)([^a-z]|$)/i,
  meta: /(^|[^a-z])(meta_ads|facebook|instagram|advantage)([^a-z]|$)/i,
};

function plataformaCitadaNoTexto(texto: string, candidatas: readonly Plataforma[]): Plataforma | null {
  const citadas = candidatas.filter((plataforma) => PALAVRAS_DA_PLATAFORMA[plataforma]?.test(texto) === true);
  return citadas.length === 1 ? citadas[0]! : null;
}

function plataformaDoTrecho(trecho: string, escolhidas: readonly Plataforma[]): Plataforma | null {
  const [secao, plataforma] = trecho.split('/');
  return secao === 'plano_de_midia' && escolhidas.includes(plataforma as Plataforma) ? (plataforma as Plataforma) : null;
}

export type EstadoDoPasso = 'avancou' | 'adiado' | 'final' | 'nao_reservada' | 'inexistente' | 'perdida';

export type ResultadoDoPasso = { readonly estado: EstadoDoPasso; readonly execucao: Execucao | null };

export type ResumoDoAvanco = { readonly estado: EstadoDoPasso; readonly passos: number; readonly execucao: Execucao | null };

export type OpcoesDoAvanco = { readonly orcamentoMs: number; readonly ficha: number };

export type DependenciasDoMotor = {
  readonly repositorio: RepositorioDeEstrategia;
  readonly executorDeIA: ExecutorDeIA;
  readonly leitorDoBrain: LeitorDoBrain;
  readonly avaliadorDeLimites: AvaliadorDeLimites;
  readonly catalogoDeLimites?: CatalogoDeLimites;
  readonly audit: AuditRecorder;
  readonly relogio?: Relogio;
  readonly comites?: readonly Comite[];
  readonly leitorDosComites?: LeitorDosComites;
  readonly maximoDeRodadas?: number;
  readonly repeticoesPorEtapa?: number;
  readonly maximoDeFalhasTransitorias?: number;
  readonly paralelismoDoComite?: number;
  readonly comitesEmAndamento?: number;
  readonly leaseMs?: number;
  readonly catalogos?: readonly CatalogoDeCampos[];
  readonly metricas?: RegistroDeMetricas;
  readonly avisar?: (evento: string, dados: Record<string, unknown>) => void;
};

export type MotorDoPlano = {
  passo(organizationId: string, execucaoId: string, ficha: number): Promise<ResultadoDoPasso>;
  avancarExecucao(organizationId: string, execucaoId: string, opcoes: OpcoesDoAvanco): Promise<ResumoDoAvanco>;
};

class FalhaDaEtapa extends Error {
  readonly codigo: CodigoDeErroDaExecucao;
  readonly transitoria: boolean;
  readonly perdida: boolean;
  readonly motivo: string | null;
  readonly problemas: readonly string[];
  readonly truncada: boolean;
  tarefa: string | null = null;
  chamada: string | null = null;

  constructor(codigo: CodigoDeErroDaExecucao, transitoria: boolean, perdida = false, motivo: string | null = null, problemas: readonly string[] = [], truncada = false) {
    super(codigo);
    this.problemas = problemas;
    this.truncada = truncada;
    this.codigo = codigo;
    this.transitoria = transitoria;
    this.perdida = perdida;
    this.motivo = motivo;
  }
}

type ChamadaDeIaNaAuditoria = TelemetriaDeIA & { readonly tarefa: string; readonly chamada: string; readonly duracaoMs: number; readonly resultado: 'ok' | 'falha' };

type UsoDoPasso = { chamadas: number; tokensDeEntrada: number; tokensDeEntradaEmCache: number; tokensDeSaida: number; msDeIA: number; maiorChamadaMs: number };

const usoZerado = (): UsoDoPasso => ({ chamadas: 0, tokensDeEntrada: 0, tokensDeEntradaEmCache: 0, tokensDeSaida: 0, msDeIA: 0, maiorChamadaMs: 0 });

type ExtrasDaChamada = { readonly instrucaoFinal?: string; readonly prefixoEstavelDosDados?: number };

type Contexto = {
  uso?: UsoDoPasso;
  repeticoes?: number;
  pacote?: PacoteDeLeitura;
  foco?: FocoDoPlano | null;
  corrigir?: readonly ProblemaParaCorrigir[];
  truncada?: boolean;
  telemetria?: ChamadaDeIaNaAuditoria[];
  iniciouEmMs?: number;
  refsDescartados?: number;
  refsMalformadas?: Record<string, number>;
  camposRealocados?: number;
  valoresNormalizados?: number;
  recuperacoesDaSaida?: Record<string, number>;
  camposPreservadosNaCorrecao?: number;
  reparos?: number;
  readonly ficha: number;
  readonly limiteMs?: number;
};

type Efeito = {
  readonly proximo: Partial<MudancaDaExecucao>;
  readonly contagens?: Readonly<Record<string, number | string>>;
};

type MotivoDaFalha = { readonly motivo: string; readonly problemas: readonly string[]; readonly truncada?: boolean };

function falhaDeIA(codigo: CodigoDeErroDeIA, motivo: string | MotivoDaFalha | null = null): FalhaDaEtapa {
  const texto = typeof motivo === 'string' || motivo === null ? motivo : motivo.motivo;
  const problemas = typeof motivo === 'object' && motivo !== null ? motivo.problemas : [];
  const truncada = typeof motivo === 'object' && motivo !== null && motivo.truncada === true;
  return new FalhaDaEtapa(CODIGO_DA_FALHA_DE_IA[codigo], codigo !== 'nao_configurada' && codigo !== 'limite_atingido', false, texto, problemas, truncada);
}

const MAXIMO_DE_PROBLEMAS_DEVOLVIDOS = 10;
const AVISO_DE_CORRECAO_DA_MIDIA =
  'A entrada traz "problemasDeIntegridade": a versão anterior desta plataforma ficou inconsistente com o catálogo ou com a intenção. "planoDeMidiaAnterior" é essa versão: devolva a plataforma completa mantendo os campos que os problemas não citam exatamente como estão, e altere, adicione ou remova só os campos citados. Em "secao" use SEMPRE uma chave de seção de "catalogosDeCampos" e coloque cada campo na seção do catálogo; nunca invente nome de seção.';
const AVISO_DE_CORRECAO_DE_INTEGRIDADE =
  'A entrada traz "problemasDeIntegridade": a versão anterior deste grupo ficou inconsistente com as seções já redigidas ou com ela mesma. Devolva o grupo corrigido, citando só ids que existem em "secoesJaRedigidas" ou neste grupo.';

const TETO_DO_MOTIVO = 480;
const MAXIMO_DE_ITENS_NO_MOTIVO = 3;
const LIMITE_DO_ONDE_NO_MOTIVO = 48;
const LIMITE_DO_PORQUE_NO_MOTIVO = 200;
export const MAXIMO_DE_PROBLEMAS_PARA_CORRIGIR = 8;
export const MENSAGEM_DE_TRUNCAMENTO = 'a resposta anterior foi cortada por tamanho: seja mais conciso, mantenha só o pedido';
const MAXIMO_DE_CHAMADAS_NA_AUDITORIA = 24;
export const LIMITE_DE_CARACTERES_DO_CORRIGIR = 800;
const LIMITE_DO_PROBLEMA = 300;

type ProblemaBruto = { readonly caminho: string; readonly mensagem: string };

function partesDoProblema(problema: ProblemaBruto): { readonly caminho: string; readonly repetido: boolean; readonly onde: string; readonly porque: string } {
  const caminho = problema.caminho.replace(/[^a-z0-9_.]/gi, '').slice(0, 60);
  const segura = mensagemSegura(problema.mensagem);
  const repetido = segura.startsWith(`${caminho}/`);
  const texto = repetido ? segura.slice(caminho.length + 1) : segura;
  const corte = texto.indexOf(' (');
  const onde = corte < 0 ? texto : texto.slice(0, corte);
  const porque = corte < 0 ? '' : texto.slice(corte);
  return { caminho, repetido, onde, porque };
}

function itemDoMotivo(problema: ProblemaBruto): string {
  const { caminho, repetido, onde, porque } = partesDoProblema(problema);
  const ondeCurto = onde.length > LIMITE_DO_ONDE_NO_MOTIVO ? onde.slice(onde.length - LIMITE_DO_ONDE_NO_MOTIVO) : onde;
  const porqueCurto = porque.length > LIMITE_DO_PORQUE_NO_MOTIVO ? `${porque.slice(0, LIMITE_DO_PORQUE_NO_MOTIVO - 2)}…)` : porque;
  return repetido ? `${ondeCurto}${porqueCurto}` : `${caminho}=${ondeCurto}${porqueCurto}`;
}

const TEXTO_DE_FONTE_FIXA = /^[\p{L}\p{N}_./ ():,;=+×-]+$/u;
const MENSAGEM_DE_PROBLEMA_OMITIDA = '(detalhe omitido: fora do formato seguro)';

function mensagemSegura(mensagem: string): string {
  const normalizada = mensagem.replace(/\s+/g, ' ').trim();
  return normalizada.length <= LIMITE_DO_PROBLEMA && TEXTO_DE_FONTE_FIXA.test(normalizada) ? normalizada : MENSAGEM_DE_PROBLEMA_OMITIDA;
}

function textoDoProblema(problema: ProblemaBruto): string {
  const caminho = problema.caminho.replace(/[^a-z0-9_.]/gi, '').slice(0, 60);
  const mensagem = mensagemSegura(problema.mensagem);
  const texto = mensagem.startsWith(`${caminho}/`) || mensagem.startsWith(caminho) ? mensagem : `${caminho}: ${mensagem}`;
  return texto.slice(0, LIMITE_DO_PROBLEMA);
}

function motivoDoPlano(rotulo: string, problemas: readonly ProblemaBruto[]): MotivoDaFalha {
  const prefixo = `${rotulo}:`;
  const itens: string[] = [];
  for (const problema of problemas.slice(0, MAXIMO_DE_ITENS_NO_MOTIVO)) {
    const item = itemDoMotivo(problema);
    if (itens.length > 0 && prefixo.length + [...itens, item].join(';').length > TETO_DO_MOTIVO) break;
    itens.push(item);
  }
  return { motivo: `${prefixo}${itens.join(';')}`.slice(0, TETO_DO_MOTIVO), problemas: problemas.slice(0, MAXIMO_DE_PROBLEMAS_PARA_CORRIGIR).map(textoDoProblema) };
}

export function motivoDaIntegridade(problemas: readonly ProblemaBruto[]): MotivoDaFalha {
  return motivoDoPlano('rascunho_fora_da_integridade', problemas);
}

const DICA_DO_TIPO_DE_PROBLEMA: Readonly<Record<string, string>> = {
  too_big: 'valor ou texto grande demais: reescreva mais curto (campo texto de afirmação: até 600 caracteres, cerca de 100 palavras)',
  too_small: 'valor ou texto pequeno demais',
  invalid_type: 'tipo errado',
  invalid_value: 'valor fora das opções',
  invalid_format: 'formato inválido',
  unrecognized_keys: 'campo não previsto no esquema',
  custom: 'viola uma regra do esquema',
};

const DICA_DO_CAMPO_URN = 'urn deve ser um único ref de "refsValidos", ex.: e12';
const DICA_DO_CAMPO_ID = 'id em minúsculas, dígitos e _, começa por letra, até 32 caracteres';

function dicaDoProblema(caminho: string, tipo: string): string {
  if (/(^|\.)urn$/.test(caminho)) return DICA_DO_CAMPO_URN;
  if (tipo === 'invalid_format' && /(^|\.|_)id$/.test(caminho)) return DICA_DO_CAMPO_ID;
  return DICA_DO_TIPO_DE_PROBLEMA[tipo] ?? 'fora do esquema';
}

function problemaDoEsquema(caminho: string, tipo: string): string {
  const limpo = caminho.replace(/[^a-z0-9_.]/gi, '').slice(0, 60) || 'raiz';
  return `${limpo} (${dicaDoProblema(limpo, tipo)})`;
}

function motivoDoEsquema(erro: { readonly issues: readonly { readonly path: readonly PropertyKey[]; readonly code?: string }[] }): MotivoDaFalha {
  const itens = erro.issues.slice(0, MAXIMO_DE_PROBLEMAS_PARA_CORRIGIR);
  const caminhos = [...new Set(itens.slice(0, 3).map((problema) => problema.path.map(String).join('.').replace(/[^a-z0-9_.]/gi, '').slice(0, 60)))];
  return {
    motivo: `esquema:${caminhos.join(',')}`.slice(0, 160),
    problemas: itens.map((problema) => problemaDoEsquema(problema.path.map(String).join('.'), problema.code ?? '')),
  };
}

function motivoDaFalhaDeIA(erro: { readonly codigo: string; readonly mensagem: string; readonly telemetria?: { readonly primeiroProblema?: string } }): MotivoDaFalha {
  if (erro.codigo === 'saida_invalida' && /\[saida:truncada\]$/.test(erro.mensagem)) {
    return { motivo: 'ia:saida_invalida:saida:truncada', problemas: [MENSAGEM_DE_TRUNCAMENTO], truncada: true };
  }
  const caminhos = erro.codigo === 'saida_invalida' ? /\[(esquema:[a-z0-9_.,:]*)\]$/i.exec(erro.mensagem)?.[1] : undefined;
  if (!caminhos) return { motivo: `ia:${erro.codigo}`, problemas: [] };
  const problemas = caminhos
    .slice('esquema:'.length)
    .split(',')
    .filter((item) => item !== '')
    .map((item) => {
      const corte = item.lastIndexOf(':');
      return corte < 0 ? problemaDoEsquema(item, '') : problemaDoEsquema(item.slice(0, corte), item.slice(corte + 1));
    });
  const regra = erro.telemetria?.primeiroProblema;
  const comRegra = regra === undefined || problemas.length === 0 ? problemas : [`${problemas[0]}: ${regra}`, ...problemas.slice(1)];
  return { motivo: `ia:${erro.codigo}:${caminhos}`, problemas: comRegra };
}

export function pendenciasDoGate(eventos: readonly EventoDaVersao[]): PendenciaDoGate[] {
  const ultimo = [...eventos].reverse().find((e) => e.tipo === 'gate');
  if (!ultimo) return [];
  const checagens = Array.isArray(ultimo.payload.checagens)
    ? (ultimo.payload.checagens as { chave?: unknown; resultado?: unknown; motivo?: unknown; onde?: unknown }[])
    : [];
  const reprovadas = checagens
    .filter((c) => c.resultado !== 'aprovado')
    .map((c): ChecagemReprovada => ({ chave: String(c.chave), motivo: String(c.motivo), onde: Array.isArray(c.onde) ? c.onde.map(String) : [] }));
  const doCodigo = checagensCorrigiveis({ checagens: reprovadas, modelo: [] }).map((c) => ({
    texto: `${c.chave}: ${c.motivo}`,
    grupos: gruposDaPendenciaDoGate(c.chave, c.onde),
    trechos: [...c.onde],
  }));
  const modelo = ultimo.payload.modelo as { problemas?: { trecho?: unknown; problema?: unknown }[] } | null | undefined;
  const doModelo = (modelo?.problemas ?? []).map((p) => ({
    texto: `${String(p.trecho)}: ${String(p.problema)}`,
    grupos: [grupoDoTrecho(String(p.trecho))],
  }));
  return [...doCodigo, ...doModelo];
}

type ProblemaParaCorrigir = { readonly texto: string; readonly secao: string | null; readonly plataforma: string | null };

export function problemaParaCorrigir(texto: string): ProblemaParaCorrigir {
  const plataforma = /^plano_de_midia\/([a-z_]+)\//.exec(texto)?.[1] ?? null;
  const secao = plataforma ? 'plano_de_midia' : (/^([a-z_]+)[.\s(:]/.exec(texto)?.[1] ?? null);
  return { texto, secao, plataforma };
}

export function corrigirDaChamada(problemas: readonly ProblemaParaCorrigir[], chave: string): readonly string[] {
  const alvo = /:g(\d+)(?::([a-z_]+))?$/.exec(chave);
  const grupo = alvo ? (GRUPOS_DE_REDACAO[Number(alvo[1])] ?? null) : null;
  const plataformaDaChamada = alvo?.[2] ?? null;
  const cabem = problemas.filter((problema) => {
    if (problema.plataforma !== null) return plataformaDaChamada === problema.plataforma;
    if (problema.secao !== null && grupo !== null && GRUPOS_DE_REDACAO.some((g) => (g as readonly string[]).includes(problema.secao as string))) {
      return (grupo as readonly string[]).includes(problema.secao);
    }
    return true;
  });
  const escolhidos: string[] = [];
  let usados = 0;
  for (const problema of cabem.slice(0, MAXIMO_DE_PROBLEMAS_PARA_CORRIGIR)) {
    if (usados + problema.texto.length > LIMITE_DE_CARACTERES_DO_CORRIGIR) break;
    escolhidos.push(problema.texto);
    usados += problema.texto.length;
  }
  return escolhidos;
}

const MAXIMO_DE_REFS_VALIDOS = 200;
const REGRA_DO_REPARO = '- Em "dados.corrigir" estão os problemas da sua resposta anterior, recusada pelo esquema: gere o JSON de novo sem repeti-los, respeitando o formato dos ids, o tamanho dos textos e o limite de itens descritos no esquema.';

function urnsDoPacoteDaChamada(dados: unknown): string[] {
  if (typeof dados !== 'object' || dados === null) return [];
  const pacote = (dados as { pacote?: unknown }).pacote;
  const entradas = Array.isArray(pacote) ? pacote : (pacote as { entradas?: unknown } | undefined)?.entradas;
  const catalogo = Array.isArray(pacote) ? [] : (pacote as { catalogo?: unknown } | undefined)?.catalogo;
  return [entradas, catalogo].flatMap((lista) => (Array.isArray(lista) ? lista : [])).flatMap((item) => {
    const urn = (item as { urn?: unknown } | null)?.urn;
    return typeof urn === 'string' && PADRAO_DO_CODIGO_CURTO.test(urn) ? [urn] : [];
  });
}

export function dadosComRefsValidos(dados: unknown): unknown {
  if (typeof dados !== 'object' || dados === null || Array.isArray(dados)) return dados;
  const refs = [...new Set(urnsDoPacoteDaChamada(dados))].slice(0, MAXIMO_DE_REFS_VALIDOS);
  return refs.length === 0 ? dados : { ...dados, refsValidos: refs };
}

function dadosComCorrigir(dados: unknown, corrigir: readonly string[]): unknown {
  if (corrigir.length === 0) return dados;
  if (typeof dados === 'object' && dados !== null && !Array.isArray(dados)) return { ...dados, corrigir };
  return { entrada: dados, corrigir };
}

function falhaDoBanco(erro: ErroDeEstrategia): FalhaDaEtapa {
  if (erro.codigo === 'execucao_perdida') return new FalhaDaEtapa('interno', false, true);
  return new FalhaDaEtapa('interno', false);
}

export function modeloAprova(modelo: SaidaDoGateDoModelo): boolean {
  if (modelo.resultado === 'aprovado') return true;
  return modelo.problemas.length > 0 && modelo.problemas.every((problema) => problema.gravidade === 'aviso');
}

export function truncarPayloadDoGate(
  payload: { readonly resultado: 'aprovado' | 'reprovado'; readonly checagens: readonly { chave: string; resultado: string; motivo: string; onde: string[] }[] },
  modelo: SaidaDoGateDoModelo | null,
  limiteEmBytes = LIMITE_DO_PAYLOAD_DO_GATE_BYTES,
): Record<string, unknown> {
  const tamanho = (valor: unknown) => new TextEncoder().encode(JSON.stringify(valor)).length;
  for (const maximoDeLocais of [40, 20, 10, 5, 2, 0]) {
    const montado = {
      resultado: payload.resultado,
      checagens: payload.checagens.map((c) => ({
        chave: c.chave,
        resultado: c.resultado,
        motivo: c.motivo,
        onde: c.onde.slice(0, maximoDeLocais),
      })),
      modelo,
    };
    if (tamanho(montado) <= limiteEmBytes) return montado;
  }
  return { resultado: payload.resultado, checagens: payload.checagens.map((c) => ({ chave: c.chave, resultado: c.resultado, motivo: c.motivo.slice(0, 80), onde: [] })), modelo: null };
}

export function resumoDoPacote(pacote: PacoteDeLeitura) {
  return pacote.entradas.map((e) => ({
    urn: e.urn,
    tipo: e.tipo,
    titulo: e.titulo,
    resumo: e.resumo.slice(0, 160),
    nota: e.evidencia?.nota ?? null,
    validoAte: e.evidencia?.validoAte ?? null,
    somenteMetadados: e.somenteMetadados,
  }));
}

export function distribuirPontos(
  argumentos: readonly Argumento[],
  obrigatorias: readonly PendenciaObrigatoria[],
  doGate: readonly PendenciaDoGate[],
): Map<number, PontosDoGrupo> {
  const porGrupo = new Map<number, PontosDoGrupo>();
  const grupo = (indice: number): PontosDoGrupo => {
    const existente = porGrupo.get(indice);
    if (existente) return existente;
    const novo: PontosDoGrupo = { argumentos: [], obrigatorias: [], doGate: [], pendenciasDoGate: [] };
    porGrupo.set(indice, novo);
    return novo;
  };
  for (const argumento of argumentos) grupo(grupoDoTrecho(argumento.trecho)).argumentos.push(argumento);
  for (const pendencia of obrigatorias) grupo(grupoDoTrecho(pendencia.trecho)).obrigatorias.push(pendencia);
  for (const pendencia of doGate) {
    for (const indice of pendencia.grupos) {
      grupo(indice).doGate.push(pendencia.texto);
      grupo(indice).pendenciasDoGate.push(pendencia);
    }
  }
  if (porGrupo.size === 0) grupo(INDICE_DO_ULTIMO_GRUPO);
  return porGrupo;
}

type LinhaDaAuditoriaDoPasso = { readonly metadata?: Readonly<Record<string, unknown>> | undefined; readonly occurredAt?: Date | undefined };

export function estadoDaEtapaNaAuditoria(linhas: readonly LinhaDaAuditoriaDoPasso[], etapa: string, rodada: number): { readonly repeticoes: number; readonly problemas: readonly ProblemaParaCorrigir[]; readonly truncada: boolean } {
  const daEtapaEDaRodada = (linha: LinhaDaAuditoriaDoPasso) => linha.metadata?.['etapa'] === etapa && linha.metadata?.['rodada'] === rodada;
  const statusDe = (linha: LinhaDaAuditoriaDoPasso) => linha.metadata?.['status'];
  const ordenadas = [...linhas].sort((a, b) => (a.occurredAt?.getTime() ?? 0) - (b.occurredAt?.getTime() ?? 0));
  const ultimaPosicao = (criterio: (linha: LinhaDaAuditoriaDoPasso) => boolean) => {
    for (let posicao = ordenadas.length - 1; posicao >= 0; posicao -= 1) if (criterio(ordenadas[posicao]!)) return posicao;
    return -1;
  };
  const posicaoDaRetomada = ultimaPosicao((linha) => daEtapaEDaRodada(linha) && statusDe(linha) === 'retomada');
  const adiadas = ordenadas.filter((linha, posicao) => daEtapaEDaRodada(linha) && statusDe(linha) === 'adiada' && posicao > posicaoDaRetomada);
  const posicaoDaMaisRecente = ultimaPosicao((linha) => statusDe(linha) !== 'retomada');
  const maisRecente = posicaoDaMaisRecente < 0 ? undefined : ordenadas[posicaoDaMaisRecente];
  const valeParaCorrigir =
    maisRecente !== undefined &&
    daEtapaEDaRodada(maisRecente) &&
    (statusDe(maisRecente) === 'adiada' || (statusDe(maisRecente) === 'falhou' && posicaoDaRetomada > posicaoDaMaisRecente));
  const brutos = valeParaCorrigir ? maisRecente.metadata?.['problemas'] : undefined;
  const problemas = Array.isArray(brutos) ? brutos.filter((item): item is string => typeof item === 'string').map(problemaParaCorrigir) : [];
  const anteriorTruncada = valeParaCorrigir && maisRecente.metadata?.['truncada'] === true;
  return { repeticoes: adiadas.length, problemas, truncada: anteriorTruncada };
}

export function createMotorDoPlano(deps: DependenciasDoMotor): MotorDoPlano {
  const metricas = deps.metricas ?? SEM_REGISTRO_DE_METRICAS;
  const { repositorio, executorDeIA, leitorDoBrain, avaliadorDeLimites, audit } = deps;
  const relogio = deps.relogio ?? { agora: () => new Date() };
  const comites = deps.comites ?? COMITES;
  const personas: readonly Persona[] = comites.map(personaDoComite);
  const maximoDeRodadas = deps.maximoDeRodadas ?? MAXIMO_DE_RODADAS;
  const repeticoesPorEtapa = deps.repeticoesPorEtapa ?? MAXIMO_DE_REPETICOES_POR_ETAPA;
  const maximoDeFalhasTransitorias = deps.maximoDeFalhasTransitorias ?? MAXIMO_DE_FALHAS_TRANSITORIAS;
  const paralelismo = deps.paralelismoDoComite ?? PARALELISMO_DO_COMITE;
  const paralelismoAposFalha = Math.min(paralelismo, PARALELISMO_DO_COMITE_APOS_FALHA);
  const comitesEmAndamento = deps.comitesEmAndamento ?? COMITES_EM_ANDAMENTO;
  const leaseMs = deps.leaseMs ?? LEASE_DA_EXECUCAO_MS;
  const catalogos = deps.catalogos ?? CATALOGOS_DISPONIVEIS;

  const novoLease = () => new Date(relogio.agora().getTime() + leaseMs);

  const EVENTO_DE_DESCARTE: Readonly<Partial<Record<StatusDaVersao, TipoDeEvento>>> = {
  rejeitado: 'rejeitada',
  revogado: 'revogada',
  cancelado: 'cancelada',
};

function autoria(execucao: Execucao, agentId: string, chave: string, contexto: Contexto) {
    return { tipo: 'agente', agentId, agentRunId: execucao.agentRunId, chaveDeIdempotencia: chave, ficha: contexto.ficha } as const;
  }

  function requestIdDe(execucao: Execucao, etapa: string): string {
    return `motor:${execucao.id}:${etapa}`.slice(0, 120);
  }

  async function focoDaExecucao(execucao: Execucao, contexto: Contexto): Promise<FocoDoPlano | null> {
    if (contexto.foco !== undefined) return contexto.foco;
    let foco: FocoDoPlano | null = null;
    if (execucao.tipo === 'criar') {
      foco = esquemaIntencao.safeParse(execucao.pedido).data?.foco ?? null;
    } else if (execucao.versaoBaseId) {
      const base = await repositorio.lerVersao(execucao.organizationId, execucao.versaoBaseId);
      const lido = base ? lerPlano(base.conteudo) : null;
      foco = lido?.ok ? (lido.value.intencao.foco ?? null) : null;
    }
    contexto.foco = foco;
    return foco;
  }

  async function pacoteComOFoco(execucao: Execucao, contexto: Contexto, pacote: PacoteDeLeitura): Promise<PacoteDeLeitura> {
    const foco = await focoDaExecucao(execucao, contexto);
    const urns = new Set(urnsDoFoco(foco ?? undefined));
    if (urns.size === 0) return pacote;
    if (leitorDoBrain.produtosDoContexto === undefined) throw new FalhaDaEtapa('brain_indisponivel', true);
    const lidos = await leitorDoBrain.produtosDoContexto(execucao.organizationId, execucao.clientId);
    if (!lidos.ok) throw new FalhaDaEtapa('brain_indisponivel', true);
    const doFoco = lidos.value.filter((produto) => urns.has(produto.urn)).map((produto) => ({ ...produto.entrada, foco: true as const }));
    return { ...pacote, entradas: [...doFoco, ...pacote.entradas.filter((entrada) => !urns.has(entrada.urn))] };
  }

  async function lerPacote(execucao: Execucao, contexto: Contexto, forcar: boolean): Promise<PacoteDeLeitura> {
    if (contexto.pacote && !forcar) return contexto.pacote;
    const lido = await leitorDoBrain.lerPacote(execucao.organizationId, execucao.clientId);
    if (!lido.ok) throw new FalhaDaEtapa('brain_indisponivel', true);
    const pacote = await pacoteComOFoco(execucao, contexto, lido.value);
    contexto.pacote = pacote;
    return pacote;
  }

  async function tiposDeLimiteDoGrupo(execucao: Execucao, indice: number): Promise<Record<string, unknown>> {
    const grupo: readonly string[] = GRUPOS_DE_REDACAO[indice] ?? [];
    if (!grupo.includes('lacunas') || deps.catalogoDeLimites === undefined) return {};
    try {
      return { tiposDeLimite: await deps.catalogoDeLimites.listar(execucao.organizationId) };
    } catch {
      throw new FalhaDaEtapa('interno', true);
    }
  }

  async function renovarLease(execucao: Execucao, contexto: Contexto): Promise<void> {
    const renovada = await repositorio.atualizarExecucao(execucao.organizationId, execucao.id, { leaseAte: novoLease() }, contexto.ficha);
    if (renovada.ok) return;
    if (renovada.error.codigo === 'execucao_perdida') throw new FalhaDaEtapa('interno', false, true);
    throw new FalhaDaEtapa('interno', true);
  }

  function orcamentoDaChamada(tarefa: TarefaDeIA): PedidoDeIA<unknown>['orcamento'] {
    const base = ORCAMENTO_DA_IA[tarefa] as OrcamentoDaChamada | undefined;
    if (base === undefined) throw new FalhaDaEtapa('interno', false, false, `tarefa_sem_orcamento:${tarefa}`.slice(0, 80));
    return base;
  }

  async function executarIA<T>(
    execucao: Execucao,
    contexto: Contexto,
    tarefa: TarefaDeIA,
    instrucoes: string,
    dados: unknown,
    esquema: z.ZodType<T>,
    chave: string,
    codigos?: CodigosDoPacote,
    extras: ExtrasDaChamada = {},
  ): Promise<T> {
    const anotar = (falha: FalhaDaEtapa, chaveDaChamada: string) => {
      if (falha.tarefa !== null) return;
      falha.tarefa = tarefa;
      falha.chamada = nomeDaChamada(execucao, chaveDaChamada);
    };
    try {
      return await chamarIA(execucao, contexto, tarefa, instrucoes, dados, esquema, chave, codigos, undefined, extras);
    } catch (erro) {
      if (!(erro instanceof FalhaDaEtapa)) throw erro;
      const semTempoParaReparar = contexto.limiteMs !== undefined && relogio.agora().getTime() + (ORCAMENTO_DA_IA[tarefa]?.tempoMaximoMs ?? 0) > contexto.limiteMs;
      const reparavel = erro.codigo === 'ia_saida_invalida' && !erro.perdida && !erro.truncada && erro.problemas.length > 0 && !semTempoParaReparar;
      if (!reparavel) {
        anotar(erro, chave);
        throw erro;
      }
      contexto.reparos = (contexto.reparos ?? 0) + 1;
      const chaveDoReparo = `${chave}:reparo`;
      try {
        return await chamarIA(execucao, contexto, tarefa, instrucoes, dados, esquema, chaveDoReparo, codigos, erro.problemas, extras);
      } catch (segundo) {
        if (segundo instanceof FalhaDaEtapa) anotar(segundo, chaveDoReparo);
        throw segundo;
      }
    }
  }

  function nomeDaChamada(execucao: Execucao, chave: string): string {
    return chave.startsWith(`${execucao.id}:`) ? chave.slice(execucao.id.length + 1) : chave;
  }

  async function chamarIA<T>(
    execucao: Execucao,
    contexto: Contexto,
    tarefa: TarefaDeIA,
    instrucoes: string,
    dados: unknown,
    esquema: z.ZodType<T>,
    chave: string,
    codigos?: CodigosDoPacote,
    reparo?: readonly string[],
    extras: ExtrasDaChamada = {},
  ): Promise<T> {
    const esquemaComCodigos = codigos === undefined ? esquema : esquemaQueAceitaCodigos(esquema, codigos, (quantidade) => { contexto.refsDescartados = (contexto.refsDescartados ?? 0) + quantidade; }, (formas) => {
      const acumulado = (contexto.refsMalformadas ??= {});
      for (const [forma, quantidade] of Object.entries(formas)) acumulado[forma] = (acumulado[forma] ?? 0) + quantidade;
    }, (recuperacoes) => {
      const acumulado = (contexto.recuperacoesDaSaida ??= {});
      for (const [forma, quantidade] of Object.entries(recuperacoes)) if (quantidade > 0) acumulado[forma] = (acumulado[forma] ?? 0) + quantidade;
    });
    const esquemaDaChamada = esquemaQueApara(esquema, esquemaComCodigos, (quantidade) => {
      const acumulado = (contexto.recuperacoesDaSaida ??= {});
      acumulado['textosAparados'] = (acumulado['textosAparados'] ?? 0) + quantidade;
    });
    if ((ORCAMENTO_DA_IA[tarefa] as OrcamentoDaChamada | undefined) === undefined) throw new FalhaDaEtapa('interno', false, false, `tarefa_sem_orcamento:${tarefa}`.slice(0, 80));
    await renovarLease(execucao, contexto);
    const uso = (contexto.uso ??= usoZerado());
    const inicio = relogio.agora().getTime();
    const medirDuracao = () => {
      const duracao = Math.max(0, relogio.agora().getTime() - inicio);
      uso.chamadas += 1;
      uso.msDeIA += duracao;
      uso.maiorChamadaMs = Math.max(uso.maiorChamadaMs, duracao);
    };
    let resposta;
    try {
      resposta = await executorDeIA.executar<T>({
        tarefa,
        ...extras,
        instrucoes: reparo === undefined ? instrucoes : `${instrucoes}\n${REGRA_DO_REPARO}`,
        dados: dadosComRefsValidos(
          reparo !== undefined
            ? dadosComCorrigir(dados, [...new Set([...reparo, ...(tarefa === 'strategy_plan' ? corrigirDaChamada(contexto.corrigir ?? [], chave.replace(/:reparo$/, '')) : [])])].slice(0, MAXIMO_DE_PROBLEMAS_PARA_CORRIGIR))
            : tarefa === 'strategy_plan'
              ? dadosComCorrigir(dados, corrigirDaChamada(contexto.corrigir ?? [], chave))
              : dados,
        ),
        esquema: esquemaDaChamada,
        orcamento: orcamentoDaChamada(tarefa),
        organizacaoId: execucao.organizationId,
        clienteId: execucao.clientId,
        execucaoId: execucao.id,
        chaveDeIdempotencia: chave,
      } satisfies PedidoDeIA<T>);
    } catch (excecao) {
      medirDuracao();
      await renovarLease(execucao, contexto);
      throw new FalhaDaEtapa('ia_falha', true, false, motivoDaExcecaoDoExecutor(excecao instanceof Error ? excecao.name : null));
    }
    medirDuracao();
    if (resposta.ok) {
      uso.tokensDeEntrada += resposta.value.uso.tokensDeEntrada;
      uso.tokensDeEntradaEmCache += resposta.value.uso.tokensDeEntradaEmCache ?? 0;
      uso.tokensDeSaida += resposta.value.uso.tokensDeSaida;
    }
    await renovarLease(execucao, contexto);
    const telemetria = resposta.ok ? resposta.value.telemetria : resposta.error.telemetria;
    if (telemetria !== undefined && (contexto.telemetria?.length ?? 0) < MAXIMO_DE_CHAMADAS_NA_AUDITORIA) {
      (contexto.telemetria ??= []).push({ tarefa, chamada: nomeDaChamada(execucao, chave), duracaoMs: relogio.agora().getTime() - inicio, resultado: resposta.ok ? 'ok' : 'falha', ...telemetria });
    }
    if (!resposta.ok) throw falhaDeIA(resposta.error.codigo, motivoDaFalhaDeIA(resposta.error));
    const lida = esquemaDaChamada.safeParse(resposta.value.saida);
    if (!lida.success) throw falhaDeIA('saida_invalida', motivoDoEsquema(lida.error));
    return lida.data;
  }

  async function pacoteComAsCitadas(execucao: Execucao, contexto: Contexto, plano: Plano, pacote: PacoteDeLeitura): Promise<PacoteDeLeitura> {
    const referencias = referenciasDoPlano(plano, { organizacaoId: execucao.organizationId, clienteId: execucao.clientId });
    if (!referencias.ok) throw falhaDeIA('saida_invalida', 'referencias_invalidas');
    const presentes = new Set(pacote.entradas.map((entrada) => entrada.urn));
    const faltantes = [...new Set(referencias.value.map((referencia) => referencia.urn))].filter((urn) => !presentes.has(urn));
    if (faltantes.length === 0 || leitorDoBrain.entradasPorUrn === undefined) return pacote;
    const lidas = await leitorDoBrain.entradasPorUrn(execucao.organizationId, execucao.clientId, faltantes);
    if (!lidas.ok) throw new FalhaDaEtapa('brain_indisponivel', true);
    const ampliado = { ...pacote, entradas: [...pacote.entradas, ...lidas.value].slice(0, MAXIMO_DE_ENTRADAS_NO_PACOTE) };
    contexto.pacote = ampliado;
    return ampliado;
  }

  function referenciasConferidas(plano: Plano, execucao: Execucao, pacote: PacoteDeLeitura) {
    const referencias = referenciasDoPlano(plano, { organizacaoId: execucao.organizationId, clienteId: execucao.clientId });
    if (!referencias.ok) throw falhaDeIA('saida_invalida', 'referencias_invalidas');
    const hashes = hashesDoPacote(pacote);
    const comHash = referencias.value.map((ref) => ({ urn: ref.urn, papel: ref.papel, hash: hashes.get(ref.urn) }));
    if (comHash.some((ref) => ref.hash === undefined)) throw falhaDeIA('saida_invalida', `urn_fora_do_pacote:${comHash.filter((ref) => ref.hash === undefined).length}`);
    const citadas = comHash.map((ref) => ({ urn: ref.urn, papel: ref.papel, hash: ref.hash! }));
    return combinarReferencias(citadas, referenciasImplicitasDoPacote(pacote));
  }

  async function estadoDoPlano(execucao: Execucao) {
    return repositorio.estadoDoPlano(execucao.organizationId, execucao.planoId);
  }

  async function versoesDaExecucao(execucao: Execucao): Promise<VersaoResumo[]> {
    const todas = await repositorio.listarVersoes(execucao.organizationId, execucao.planoId, MAXIMO_DE_VERSOES_LIDAS);
    return todas.filter((v) => v.agentRunId === execucao.agentRunId);
  }

  async function versaoCorrente(execucao: Execucao): Promise<Versao> {
    const [maisRecente] = await versoesDaExecucao(execucao);
    const alvo = maisRecente?.id ?? execucao.versaoBaseId;
    if (!alvo) throw new FalhaDaEtapa('interno', false);
    const versao = await repositorio.lerVersao(execucao.organizationId, alvo);
    if (!versao || versao.status !== 'rascunho') throw new FalhaDaEtapa('interno', false);
    return versao;
  }

  function aplicarCorrecaoPorCampo<P extends { readonly plataforma: string; readonly secoes: readonly { readonly secao: string; readonly campos: readonly { readonly campo: string }[] }[] }>(
    contexto: Contexto,
    anterior: P,
    corrigida: P,
    mensagens: readonly string[],
  ): P {
    const mesclada = mesclarCorrecaoPorCampo(anterior, corrigida, mensagens);
    contexto.camposPreservadosNaCorrecao = (contexto.camposPreservadosNaCorrecao ?? 0) + mesclada.preservados;
    return mesclada.plataforma;
  }

  function alinharMidia<M extends { readonly plataformas: readonly { readonly plataforma: string; readonly secoes: readonly { readonly secao: string; readonly campos: readonly { readonly campo: string }[] }[] }[] }>(
    midia: M,
    catalogo: CatalogoDeCampos,
    contexto: Contexto,
  ): M {
    const alinhada = alinharSecoesAoCatalogo(midia, catalogo);
    contexto.camposRealocados = (contexto.camposRealocados ?? 0) + alinhada.realocados;
    contexto.valoresNormalizados = (contexto.valoresNormalizados ?? 0) + alinhada.valoresNormalizados;
    anotarRecuperacao(contexto, 'aConfirmarOmitidos', alinhada.aConfirmarOmitidos);
    anotarRecuperacao(contexto, 'foraDoCatalogoRemovidos', alinhada.foraDoCatalogoRemovidos);
    anotarRecuperacao(contexto, 'inaplicaveisRemovidos', alinhada.inaplicaveisRemovidos);
    return alinhada.midia;
  }

  function normalizarSegmentosDasSecoes<R extends Record<string, unknown>>(contexto: Contexto, secoes: R): R {
    const normalizado = normalizarReferenciasDeSegmento(secoes);
    anotarRecuperacao(contexto, 'campanhasReatribuidas', normalizado.campanhasReatribuidas);
    anotarRecuperacao(contexto, 'testesDePublicoRemovidos', normalizado.testesDePublicoRemovidos);
    if (normalizado.secoes === secoes) return secoes;
    Object.assign(secoes, normalizado.secoes);
    return secoes;
  }

  function anotarRecuperacao(contexto: Contexto, chave: string, quantidade: number): void {
    if (quantidade <= 0) return;
    const acumulado = (contexto.recuperacoesDaSaida ??= {});
    acumulado[chave] = (acumulado[chave] ?? 0) + quantidade;
  }

  function planoDe(conteudo: unknown): Plano {
    const lido = lerPlano(conteudo);
    if (!lido.ok) throw new FalhaDaEtapa('interno', false);
    return lido.value;
  }

  function aprovadoPeloComite(pareceres: readonly Parecer[]): boolean {
    return pareceres.every((p) => p.veredito === 'aprova');
  }

  function motivoDeRevisao(execucao: Execucao): 'edicao_manual' | 'brain_mudou' | null {
    if (execucao.tipo !== 'revisar') return null;
    return execucao.pedido.motivo === 'brain_mudou' ? 'brain_mudou' : 'edicao_manual';
  }

  async function etapaLerBrain(execucao: Execucao, contexto: Contexto): Promise<Efeito> {
    const pacote = await lerPacote(execucao, contexto, true);
    const pulaRedigir = motivoDeRevisao(execucao) === 'edicao_manual';
    return { proximo: { etapa: pulaRedigir ? 'comite' : 'redigir' }, contagens: { entradas: pacote.entradas.length } };
  }

  function intencaoCompleta(candidata: unknown): Intencao {
    const lida = esquemaIntencao.safeParse(candidata);
    if (!lida.success) throw new FalhaDaEtapa('interno', false);
    return lida.data;
  }

  type EntradaDaRedacao = {
    readonly tarefa: string;
    readonly intencaoConfiavel: Intencao;
    readonly planoBase: Plano | null;
    readonly instrucaoDaPessoa: string | null;
  };

  function criarEntradaDaRedacao(execucao: Execucao, base: Versao | null): EntradaDaRedacao {
    if (execucao.tipo === 'criar') {
      const intencao = intencaoCompleta(execucao.pedido);
      const limpa = sanitizarIntencao(intencao);
      if (!limpa.ok) throw new FalhaDaEtapa('interno', false);
      return { tarefa: TAREFA_PARA_CRIAR_PLANO, intencaoConfiavel: limpa.value, planoBase: null, instrucaoDaPessoa: null };
    }
    if (!base) throw new FalhaDaEtapa('interno', false);
    const planoBase = planoDe(base.conteudo);
    const intencaoConfiavel = intencaoCompleta(planoBase.intencao);
    if (execucao.tipo === 'ajustar') {
      const pedida = execucao.pedido.instrucao;
      if (typeof pedida !== 'string') throw new FalhaDaEtapa('interno', false);
      return { tarefa: TAREFA_PARA_AJUSTAR_PLANO, intencaoConfiavel, planoBase, instrucaoDaPessoa: textoSeguro(pedida) };
    }
    return { tarefa: TAREFA_PARA_ATUALIZAR_AO_BRAIN, intencaoConfiavel, planoBase, instrucaoDaPessoa: null };
  }

  function entradaDoGrupo(entrada: EntradaDaRedacao, indice: number) {
    return {
      intencao: entrada.intencaoConfiavel,
      ...(entrada.instrucaoDaPessoa === null ? {} : { instrucaoDaPessoa: entrada.instrucaoDaPessoa }),
      ...(entrada.planoBase === null ? {} : { secoesDoPlanoBase: secoesDoGrupo(entrada.planoBase as unknown as Record<string, unknown>, indice) }),
    };
  }

  type PedidoDoGrupo = { readonly instrucoes: string; readonly dados: Record<string, unknown>; readonly extras: ExtrasDaChamada };

  function pedidoDoGrupo(
    pacote: PacoteDeLeitura,
    indice: number,
    jaEscrito: unknown,
    demais: Record<string, unknown>,
    instrucao: { readonly tarefa: string; readonly comRespostas: boolean },
    haOutraChamadaComOMesmoPacote: boolean,
  ): PedidoDoGrupo {
    const perfil = perfilDoGrupo(indice);
    const grupo = GRUPOS_DE_REDACAO[indice] ?? [];
    const total = GRUPOS_DE_REDACAO.length;
    const pacoteInteiro = perfil === 'completo' && haOutraChamadaComOMesmoPacote ? pacoteParaEntrada(pacote, MAXIMO_DE_BYTES_DO_PACOTE_POR_CHAMADA.redigir) : null;
    if (pacoteInteiro === null || pacoteInteiro.entradas.length !== pacote.entradas.length) {
      return {
        instrucoes: instrucaoDoGrupo(instrucao.tarefa, grupo, indice + 1, total, instrucao.comRespostas),
        dados: { ...demais, pacote: pacoteDoGrupo(pacote, perfil, jaEscrito) },
        extras: {},
      };
    }
    const dados = { pacote: pacoteInteiro, ...demais };
    const prefixoEstavel = executorDeIA.prefixoEstavel?.([dados, { pacote: pacoteInteiro, intencao: demais.intencao }]) ?? 0;
    return {
      instrucoes: INSTRUCAO_DO_AGENTE_DE_PLANO,
      dados,
      extras: {
        instrucaoFinal: instrucaoFinalDoGrupo(instrucao.tarefa, grupo, indice + 1, total, instrucao.comRespostas),
        ...(prefixoEstavel > 0 ? { prefixoEstavelDosDados: prefixoEstavel } : {}),
      },
    };
  }

  function secoesParaOPlanoDeMidia(secoes: SecoesRedigidas, plataforma: Plataforma): Record<string, unknown> {
    const escolhidas: Record<string, unknown> = {};
    for (const chave of SECOES_QUE_O_PLANO_DE_MIDIA_USA) {
      const secao = secoes[chave];
      if (secao === undefined) continue;
      escolhidas[chave] =
        chave === 'campanhas'
          ? { campanhas: ((secao as { campanhas: { plataforma?: string }[] }).campanhas ?? []).filter((c) => c.plataforma === undefined || c.plataforma === plataforma) }
          : secao;
    }
    return escolhidas;
  }

  function problemasDaMidia(saida: { plano_de_midia: { plataformas: readonly unknown[] } }, catalogo: CatalogoDeCampos, intencao: Intencao, secoes: SecoesRedigidas, atual: unknown) {
    const entrada = saida.plano_de_midia.plataformas[0] as Parameters<typeof problemasDaPlataforma>[0];
    const daCobertura = problemasDaPlataforma(entrada, catalogo, intencao).map((mensagem) => ({ caminho: 'plano_de_midia', mensagem }));
    const mesclado = mesclarMidiaDaPlataforma(atual as { plataformas: { plataforma: string }[] } | undefined, saida.plano_de_midia as never, intencao.plataformas);
    return [...daCobertura, ...problemasDoRascunho({ ...secoes, plano_de_midia: mesclado } as SecoesRedigidas)];
  }

  async function redigirMidia(
    execucao: Execucao,
    contexto: Contexto,
    entrada: EntradaDaRedacao,
    secoes: SecoesRedigidas,
    pacote: PacoteDeLeitura,
    codigos: CodigosDoPacote,
  ): Promise<Record<string, unknown>> {
    const { intencaoConfiavel: intencao, tarefa } = entrada;
    const comCatalogo = intencao.plataformas.filter((plataforma) => catalogoDaPlataforma(catalogos, plataforma) !== undefined);
    let midia: ReturnType<typeof mesclarMidiaDaPlataforma> | undefined;
    for (const [posicao, plataforma] of comCatalogo.entries()) {
      const catalogo = catalogoDaPlataforma(catalogos, plataforma)!;
      const baseDaPlataforma = entrada.planoBase?.plano_de_midia.plataformas.find((item) => item.plataforma === plataforma);
      const chamar = (problemasAnteriores: readonly { readonly caminho: string; readonly mensagem: string }[], anterior?: unknown) => {
        const jaEscrito = secoesParaOPlanoDeMidia(secoes, plataforma);
        return executarIA(
          execucao,
          contexto,
          'strategy_plan',
          instrucaoDoPlanoDeMidia(problemasAnteriores.length === 0 ? tarefa : `${tarefa}\n${AVISO_DE_CORRECAO_DA_MIDIA}`, plataforma, posicao + 1, comCatalogo.length),
          {
            ...(abreviarUrnsParaCodigos(
              {
                intencao,
                plataforma,
                ...(entrada.instrucaoDaPessoa === null ? {} : { instrucaoDaPessoa: entrada.instrucaoDaPessoa }),
                ...(baseDaPlataforma === undefined ? {} : { planoDeMidiaBase: baseDaPlataforma }),
                ...(anterior === undefined ? {} : { planoDeMidiaAnterior: anterior }),
                secoesJaRedigidas: jaEscrito,
              },
              codigos,
            ) as Record<string, unknown>),
            catalogosDeCampos: [catalogoParaModelo(catalogo)],
            ...(problemasAnteriores.length === 0 ? {} : { problemasDeIntegridade: problemasAnteriores.slice(0, MAXIMO_DE_PROBLEMAS_DEVOLVIDOS) }),
            pacote: pacoteDoGrupo(pacote, 'regras', { jaEscrito, baseDaPlataforma }),
          },
          esquemaDaMidiaDaPlataforma(plataforma),
          problemasAnteriores.length === 0
            ? `${execucao.id}:redigir:${execucao.rodada}:g${INDICE_DO_PLANO_DE_MIDIA}:${plataforma}`
            : `${execucao.id}:redigir:${execucao.rodada}:corrigir:g${INDICE_DO_PLANO_DE_MIDIA}:${plataforma}`,
          codigos,
        );
      };
      const chamarAlinhado = async (problemasAnteriores: readonly { readonly caminho: string; readonly mensagem: string }[], anterior?: unknown) => {
        const bruta = await chamar(problemasAnteriores, anterior);
        return { ...bruta, plano_de_midia: alinharMidia(bruta.plano_de_midia, catalogo, contexto) };
      };
      let saida = await chamarAlinhado([]);
      let problemas = problemasDaMidia(saida, catalogo, intencao, secoes, midia);
      if (problemas.length > 0) {
        const anterior = saida.plano_de_midia.plataformas[0];
        const corrigida = await chamarAlinhado(problemas, anterior);
        const nova = corrigida.plano_de_midia.plataformas[0];
        saida = anterior === undefined || nova === undefined
          ? corrigida
          : { ...corrigida, plano_de_midia: { ...corrigida.plano_de_midia, plataformas: [aplicarCorrecaoPorCampo(contexto, anterior, nova, problemas.map((problema) => problema.mensagem))] } };
        problemas = problemasDaMidia(saida, catalogo, intencao, secoes, midia);
      }
      if (problemas.length > 0) throw falhaDeIA('saida_invalida', motivoDaIntegridade(problemas));
      midia = mesclarMidiaDaPlataforma(midia, saida.plano_de_midia, intencao.plataformas);
    }
    return { plano_de_midia: midia ?? { plataformas: [] } };
  }

  async function etapaRedigir(execucao: Execucao, contexto: Contexto): Promise<Efeito> {
    if (execucao.tipo === 'corrigir_gate') return etapaCorrigir(execucao, contexto);
    if ((await versoesDaExecucao(execucao)).length > 0) return { proximo: { etapa: 'comite' }, contagens: { jaRedigido: 1 } };
    const pacote = await lerPacote(execucao, contexto, false);
    const base = execucao.versaoBaseId ? await repositorio.lerVersao(execucao.organizationId, execucao.versaoBaseId) : null;
    const entrada = criarEntradaDaRedacao(execucao, base);
    const { tarefa, intencaoConfiavel } = entrada;
    const codigos = codigosDoPacote(pacote);
    const secoes: SecoesRedigidas = {};
    for (const [indice, grupo] of GRUPOS_DE_REDACAO.entries()) {
      if (indice === INDICE_DO_PLANO_DE_MIDIA) {
        Object.assign(secoes, await redigirMidia(execucao, contexto, entrada, secoes, pacote, codigos));
        continue;
      }
      const doGrupo = entradaDoGrupo(entrada, indice);
      const tiposDoGrupo = await tiposDeLimiteDoGrupo(execucao, indice);
      const redigirGrupo = (problemasAnteriores: readonly { readonly caminho: string; readonly mensagem: string }[]) => {
        const pedido = pedidoDoGrupo(
          pacote,
          indice,
          { secoes, base: doGrupo },
          {
            ...(abreviarUrnsParaCodigos({ ...doGrupo, secoesJaRedigidas: { ...secoes }, idsDisponiveis: idsReferenciaveis(secoes) }, codigos) as Record<string, unknown>),
            ...(problemasAnteriores.length === 0 ? {} : { problemasDeIntegridade: problemasAnteriores.slice(0, MAXIMO_DE_PROBLEMAS_DEVOLVIDOS) }),
            ...tiposDoGrupo,
          },
          { tarefa: problemasAnteriores.length === 0 ? tarefa : `${tarefa}\n${AVISO_DE_CORRECAO_DE_INTEGRIDADE}`, comRespostas: false },
          true,
        );
        return executarIA(
          execucao,
          contexto,
          'strategy_plan',
          pedido.instrucoes,
          pedido.dados,
          esquemaDoGrupo(indice),
          problemasAnteriores.length === 0 ? `${execucao.id}:redigir:${execucao.rodada}:g${indice}` : `${execucao.id}:redigir:${execucao.rodada}:corrigir:g${indice}`,
          codigos,
          pedido.extras,
        );
      };
      Object.assign(secoes, await redigirGrupo([]));
      normalizarSegmentosDasSecoes(contexto, secoes);
      let problemas = problemasDoRascunho(secoes);
      if (problemas.length > 0) {
        Object.assign(secoes, await redigirGrupo(problemas));
        normalizarSegmentosDasSecoes(contexto, secoes);
        problemas = problemasDoRascunho(secoes);
      }
      if (problemas.length > 0) throw falhaDeIA('saida_invalida', motivoDaIntegridade(problemas));
    }
    const lido = lerPlano(montarPlanoDeSecoes(intencaoConfiavel, secoes));
    if (!lido.ok) throw falhaDeIA('saida_invalida', motivoDoPlano('plano_fora_do_esquema', lido.error.problemas));
    const reconciliado = reconciliarRascunho(lido.value);
    anotarRecuperacao(contexto, 'orcamentoPorCanalRecalculado', reconciliado.orcamentoPorCanalRecalculado ? 1 : 0);
    anotarRecuperacao(contexto, 'campanhasEscaladas', reconciliado.campanhasEscaladas ? 1 : 0);
    anotarRecuperacao(contexto, 'testesContraditoriosRemovidos', reconciliado.testesContraditoriosRemovidos);
    const midiaReconciliada = reconciliarOrcamentoDaMidia(reconciliado.plano);
    anotarRecuperacao(contexto, 'orcamentosDaMidiaRecalculados', midiaReconciliada.camposRecalculados);
    const plano = midiaReconciliada.plano;
    if (!planoSemDadoPessoal(plano, catalogos, intencaoConfiavel.whatsapp).ok) throw falhaDeIA('saida_invalida', 'dado_pessoal_no_plano');
    const referencias = referenciasConferidas(plano, execucao, await pacoteComAsCitadas(execucao, contexto, plano, pacote));
    const estado = await estadoDoPlano(execucao);
    const chave = `${execucao.id}:redigir:${execucao.rodada}`;
    const criada = await repositorio.criarVersaoRascunho(execucao.organizationId, {
      planoId: execucao.planoId,
      conteudo: plano,
      schemaVersion: SCHEMA_VERSION,
      supersedesId: estado?.vigente?.id ?? null,
      autoria: autoria(execucao, AGENTE_DE_PLANO, chave, contexto),
      referencias,
      requestId: requestIdDe(execucao, 'redigir'),
    });
    if (!criada.ok && criada.error.codigo !== 'ja_feito') throw falhaDoBanco(criada.error);
    return { proximo: { etapa: 'comite' }, contagens: { referencias: referencias.length, chamadas: GRUPOS_DE_REDACAO.length } };
  }

  type GuardadasDoComite = ReadonlyMap<string, Deliberacao>;

  type CoorteDosMembros = { readonly dados: ReadonlyMap<string, unknown>; readonly prefixoEstavel: number };

  const assentoNaCoorte = (comite: Comite, membro: MembroDoComite) => `${comite.chave}:${membro.chave}`;

  function coorteDosMembros(convocados: readonly Comite[], plano: Plano, pacote: PacoteDeLeitura, codigos: CodigosDoPacote): CoorteDosMembros {
    const assentos = convocados.flatMap((comite) => comite.membros.map((membro) => ({ comite, membro, visao: secoesDoPlano(plano, membro.secoes) })));
    const regras = urnsDeRegraOuLimite(pacote);
    const pacotes = pacotesComPrefixoComum(
      pacote,
      MAXIMO_DE_BYTES_DO_PACOTE_POR_CHAMADA.comite,
      assentos.map(({ visao }) => ({ primeiras: new Set([...regras, ...urnsCitadasNasSecoes(visao)]), comCatalogo: false })),
    );
    const dados = new Map<string, unknown>(
      assentos.map(({ comite, membro, visao }, indice) => [
        assentoNaCoorte(comite, membro),
        {
          pacote: pacotes[indice]!,
          comite: { chave: comite.chave, nome: comite.nome, proposito: comite.proposito },
          persona: { chave: membro.chave, nome: membro.nome, foco: membro.foco },
          plano: abreviarUrnsParaCodigos(visao, codigos),
        },
      ]),
    );
    return { dados, prefixoEstavel: executorDeIA.prefixoEstavel?.([...dados.values()]) ?? 0 };
  }

  function criarAquecimento() {
    let primeira: Promise<void> | null = null;
    return async function aposAquecer<T>(trabalho: () => Promise<T>): Promise<T> {
      if (primeira === null) {
        const chamada = trabalho();
        primeira = chamada.then(
          () => undefined,
          () => undefined,
        );
        return chamada;
      }
      await primeira;
      return trabalho();
    };
  }

  const chaveDaDeliberacao = (comite: string, rodada: RodadaDaDeliberacao, membro: string | null) => `${comite}:${rodada}:${membro ?? ''}`;

  function criarLimitador(maximo: number) {
    let ativos = 0;
    const espera: (() => void)[] = [];
    return async function limitar<T>(trabalho: () => Promise<T>): Promise<T> {
      if (ativos >= maximo) await new Promise<void>((liberar) => espera.push(liberar));
      ativos += 1;
      try {
        return await trabalho();
      } finally {
        ativos -= 1;
        espera.shift()?.();
      }
    };
  }

  async function desligadosDaOrganizacao(organizationId: string): Promise<readonly string[]> {
    if (deps.leitorDosComites === undefined) return [];
    try {
      return comitesDesligados(await deps.leitorDosComites.listar(organizationId), comites);
    } catch {
      throw new FalhaDaEtapa('interno', true, false, 'configuracao_dos_comites_indisponivel');
    }
  }

  async function secoesTocadasNaRodada(execucao: Execucao, versao: Versao): Promise<readonly string[] | undefined> {
    if (execucao.tipo !== 'corrigir_gate' || execucao.versaoBaseId === null) return undefined;
    const base = await lerPlanoDaVersao(execucao, execucao.versaoBaseId);
    if (base === null) return undefined;
    return secoesAlteradas(base as unknown as Record<string, unknown>, planoDe(versao.conteudo) as unknown as Record<string, unknown>);
  }

  async function comitesDaEtapa(execucao: Execucao, versao: Versao, deliberacoes: readonly Deliberacao[]): Promise<readonly Comite[]> {
    const desligados = await desligadosDaOrganizacao(execucao.organizationId);
    const secoesTocadas = await secoesTocadasNaRodada(execucao, versao);
    const doFiltro = new Set(
      comitesConvocados(comites, { desligados, ...(secoesTocadas === undefined ? {} : { secoesTocadas: secoesTocadas as Comite['secoes'] }) }).map((comite) => comite.chave),
    );
    const jaIniciados = new Set(deliberacoes.map((deliberacao) => deliberacao.comite));
    return comites.filter((comite) => doFiltro.has(comite.chave) || jaIniciados.has(comite.chave));
  }

  function motivoDoComite(comite: Comite, falha: FalhaDaEtapa): FalhaDaEtapa {
    if (falha.perdida) return falha;
    const nova = new FalhaDaEtapa(falha.codigo, falha.transitoria, false, `comite:${comite.chave}:${falha.motivo ?? falha.codigo}`.slice(0, 200), falha.problemas, falha.truncada);
    nova.tarefa = falha.tarefa;
    nova.chamada = falha.chamada;
    return nova;
  }

  function lerGuardada<T>(esquema: z.ZodType<T>, deliberacao: Deliberacao): T {
    const lido = esquema.safeParse(deliberacao.payload);
    if (!lido.success) throw new FalhaDaEtapa('interno', false, false, `deliberacao_ilegivel:r${deliberacao.rodada}`);
    return lido.data;
  }

  async function gravarDeliberacao(
    execucao: Execucao,
    contexto: Contexto,
    versao: Versao,
    comite: Comite,
    rodada: RodadaDaDeliberacao,
    membro: string | null,
    payload: Record<string, unknown>,
  ): Promise<Deliberacao> {
    const chave = `${execucao.id}:deliberacao:${comite.chave}:${rodada}${membro === null ? '' : `:${membro}`}`;
    const gravada = await repositorio.registrarDeliberacao(execucao.organizationId, {
      planoId: execucao.planoId,
      versaoId: versao.id,
      execucaoId: execucao.id,
      comite: comite.chave,
      rodada,
      membro,
      payload,
      autoria: autoria(execucao, comite.chave, chave, contexto),
      requestId: requestIdDe(execucao, `deliberacao:${comite.chave}:${rodada}`),
    });
    if (!gravada.ok) throw falhaDoBanco(gravada.error);
    return gravada.value;
  }

  type EntradaDoComite = {
    readonly execucao: Execucao;
    readonly contexto: Contexto;
    readonly versao: Versao;
    readonly plano: Plano;
    readonly pacote: PacoteDeLeitura;
    readonly codigos: CodigosDoPacote;
    readonly guardadas: GuardadasDoComite;
    readonly limitar: <T>(trabalho: () => Promise<T>) => Promise<T>;
    readonly aposAquecer: <T>(trabalho: () => Promise<T>) => Promise<T>;
    readonly coorte: CoorteDosMembros;
    readonly contagem: { chamadas: number; reaproveitadas: number; fontesDescartadas: number; pontosDeDivergenciaDescartados: number };
  };

  async function parecerDoMembro(entrada: EntradaDoComite, comite: Comite, membro: MembroDoComite): Promise<ParecerDeMembro> {
    const { execucao, contexto, versao, pacote, codigos, guardadas, limitar, aposAquecer, coorte, contagem } = entrada;
    const guardada = guardadas.get(chaveDaDeliberacao(comite.chave, 0, membro.chave));
    if (guardada) {
      contagem.reaproveitadas += 1;
      return lerGuardada(esquemaParecerDeMembro, guardada);
    }
    const dados = coorte.dados.get(assentoNaCoorte(comite, membro));
    if (dados === undefined) throw new FalhaDaEtapa('interno', false, false, `comite_fora_da_coorte:${comite.chave}`.slice(0, 80));
    const chave = `${execucao.id}:deliberacao:${comite.chave}:0:${membro.chave}`;
    const chamar = () =>
      limitar(() =>
        executarIA(execucao, contexto, comite.tarefa as TarefaDeIA, INSTRUCAO_COMUM_DOS_MEMBROS, dados, esquemaParecerComNota, chave, codigos, {
          instrucaoFinal: instrucaoFinalDoMembro(comite, membro),
          ...(coorte.prefixoEstavel > 0 ? { prefixoEstavelDosDados: coorte.prefixoEstavel } : {}),
        }),
      );
    const comNota = await (coorte.prefixoEstavel > 0 ? aposAquecer(chamar) : chamar());
    contagem.chamadas += 1;
    let separado: ReturnType<typeof separarNotaDoParecer>;
    try {
      separado = separarNotaDoParecer(comNota);
    } catch {
      throw falhaDeIA('saida_invalida', 'parecer_invalido_apos_normalizar');
    }
    const { parecer: bruto, nota } = separado;
    const urns = new Set(pacote.entradas.map((e) => e.urn));
    const parecer: ParecerDeMembro = {
      ...bruto,
      persona: membro.chave,
      pontos: bruto.pontos.map((ponto) => {
        const fontes = ponto.fontes.filter((urn) => urns.has(urn));
        contagem.fontesDescartadas += ponto.fontes.length - fontes.length;
        return { ...ponto, fontes };
      }),
    };
    if (!parecerSemDadoPessoal(parecer).ok) throw falhaDeIA('saida_invalida', 'dado_pessoal_no_parecer');
    const gravada = await gravarDeliberacao(execucao, contexto, versao, comite, 0, membro.chave, parecer);
    if (nota !== null && notaValida(nota)) {
      await metricas
        .registrarNota({ organizationId: execucao.organizationId, clientId: execucao.clientId, planoId: execucao.planoId, execucaoId: execucao.id, versaoId: versao.id, comite: comite.chave, membro: membro.chave, nota })
        .catch(() => undefined);
    }
    return lerGuardada(esquemaParecerDeMembro, gravada);
  }

  function falhaDaMesa(problemas: readonly { readonly codigo: string; readonly detalhe: string }[]): FalhaDaEtapa {
    const codigos = [...new Set(problemas.map((problema) => problema.codigo))].slice(0, 4).join(',');
    const detalhes = problemas.slice(0, MAXIMO_DE_PROBLEMAS_PARA_CORRIGIR).map((problema) => `mesa:${problema.codigo}:${detalheSeguroDaMesa(problema.detalhe)}`.slice(0, LIMITE_DO_PROBLEMA));
    return falhaDeIA('saida_invalida', { motivo: `mesa_invalida:${codigos}`, problemas: detalhes });
  }

  function mesaSemPontoDesconhecido(mesa: RodadaDaMesa, pareceres: readonly ParecerDeMembro[]): { readonly mesa: RodadaDaMesa; readonly descartados: number } {
    let descartados = 0;
    const divergencias = mesa.divergencias.map((divergencia) => {
      if (divergencia.pontoId === undefined) return divergencia;
      const citado = pareceres
        .filter((parecer) => divergencia.membros.includes(parecer.persona))
        .some((parecer) => parecer.pontos.some((ponto) => ponto.id === divergencia.pontoId));
      if (citado) return divergencia;
      descartados += 1;
      const { pontoId: _descartado, ...semPonto } = divergencia;
      return semPonto;
    });
    return { mesa: { ...mesa, divergencias }, descartados };
  }

  async function rodadaDaMesa(
    entrada: EntradaDoComite,
    comite: Comite,
    pareceres: readonly ParecerDeMembro[],
    anteriores: readonly RodadaDaMesa[],
  ): Promise<RodadaDaMesa> {
    const { execucao, contexto, versao, plano, pacote, codigos, guardadas, limitar, contagem } = entrada;
    const rodada = (anteriores.length + 1) as 1 | 2;
    const guardada = guardadas.get(chaveDaDeliberacao(comite.chave, rodada, null));
    if (guardada) {
      contagem.reaproveitadas += 1;
      return lerGuardada(esquemaRodadaDaMesa, guardada);
    }
    const citadas = new Set(pareceres.flatMap((parecer) => parecer.pontos.flatMap((ponto) => ponto.fontes)));
    const comunsAsDuasRodadas = abreviarUrnsParaCodigos(
      {
        comite: comite.chave,
        membros: comite.membros.map((membro) => ({ chave: membro.chave, nome: membro.nome, foco: membro.foco, relatora: membro.relatora })),
        pareceres,
        plano: secoesDoPlano(plano, comite.secoes),
        pacote: resumoDoPacote(pacoteParaEntrada(pacote, MAXIMO_DE_BYTES_DO_PACOTE_POR_CHAMADA.comite, { somenteUrns: citadas, primeiras: citadas, comCatalogo: false })),
      },
      codigos,
    ) as Record<string, unknown>;
    const comMesa1 = (mesa1: unknown) => ({ ...comunsAsDuasRodadas, mesa1 });
    const dados = rodada === 1 ? comunsAsDuasRodadas : comMesa1(abreviarUrnsParaCodigos(anteriores[0], codigos));
    const prefixoEstavel = executorDeIA.prefixoEstavel?.([comunsAsDuasRodadas, comMesa1(null)]) ?? 0;
    const chave = `${execucao.id}:deliberacao:${comite.chave}:${rodada}`;
    const devolvida = await limitar(() =>
      executarIA(execucao, contexto, comite.tarefa as TarefaDeIA, instrucaoComumDaMesa(comite), dados, esquemaRodadaDaMesa, chave, undefined, {
        instrucaoFinal: instrucaoFinalDaMesa(rodada),
        ...(prefixoEstavel > 0 ? { prefixoEstavelDosDados: prefixoEstavel } : {}),
      }),
    );
    contagem.chamadas += 1;
    const { mesa, descartados } = mesaSemPontoDesconhecido(devolvida, pareceres);
    contagem.pontosDeDivergenciaDescartados += descartados;
    const conferida = conferirMesa(comite, pareceres, [...anteriores, mesa]);
    if (!conferida.ok) throw falhaDaMesa(conferida.error.problemas);
    const textos = { posicoes: mesa.debate.map((fala) => fala.posicao), consensos: mesa.consensos, divergencias: mesa.divergencias.map((d) => d.resumo) };
    if (!planoSemDadoPessoal(textos).ok) throw falhaDeIA('saida_invalida', 'dado_pessoal_na_mesa');
    const gravada = await gravarDeliberacao(execucao, contexto, versao, comite, rodada, null, mesa);
    return lerGuardada(esquemaRodadaDaMesa, gravada);
  }

  async function deliberarComite(entrada: EntradaDoComite, comite: Comite): Promise<void> {
    const { execucao, contexto } = entrada;
    await renovarLease(execucao, contexto);
    const resultados = await Promise.allSettled(comite.membros.map((membro) => parecerDoMembro(entrada, comite, membro)));
    const falhou = resultados.find((resultado): resultado is PromiseRejectedResult => resultado.status === 'rejected');
    if (falhou) throw falhou.reason;
    const pareceres = resultados.map((resultado) => (resultado as PromiseFulfilledResult<ParecerDeMembro>).value);
    const mesa1 = await rodadaDaMesa(entrada, comite, pareceres, []);
    await rodadaDaMesa(entrada, comite, pareceres, [mesa1]);
  }

  function entradaDeSintese(comite: Comite, deliberacoes: readonly Deliberacao[]): EntradaDaSintese | null {
    const doComite = deliberacoes.filter((deliberacao) => deliberacao.comite === comite.chave);
    const mesa2 = doComite.find((deliberacao) => deliberacao.rodada === 2);
    if (mesa2 === undefined) return null;
    const membros = new Set(comite.membros.map((membro) => membro.chave));
    const pareceres = doComite
      .filter((deliberacao) => deliberacao.rodada === 0 && deliberacao.membro !== null && membros.has(deliberacao.membro))
      .map((deliberacao) => lerGuardada(esquemaParecerDeMembro, deliberacao));
    return { comite, pareceres, mesa2: lerGuardada(esquemaRodadaDaMesa, mesa2) };
  }

  async function registrarPareceresDosComites(
    execucao: Execucao,
    contexto: Contexto,
    versao: Versao,
    convocados: readonly Comite[],
    jaOpinaram: ReadonlySet<string>,
  ): Promise<number> {
    const deliberacoes = await repositorio.deliberacoesDaVersao(execucao.organizationId, versao.id);
    const entradas = convocados.flatMap((comite) => {
      const entrada = entradaDeSintese(comite, deliberacoes);
      return entrada === null ? [] : [entrada];
    });
    const sinteses = sintetizarComitesComCota(entradas);
    if (!sinteses.ok) throw falhaDaMesa(sinteses.error.problemas);
    let registrados = 0;
    for (const { comite } of entradas) {
      if (jaOpinaram.has(comite.chave)) continue;
      const sintese = sinteses.value.get(comite.chave)!;
      if (!parecerSemDadoPessoal(sintese.parecer).ok) throw falhaDeIA('saida_invalida', 'dado_pessoal_no_parecer');
      const chave = `${execucao.id}:parecer:${comite.chave}`;
      const gravado = await repositorio.registrarEvento(execucao.organizationId, {
        versaoId: versao.id,
        tipo: 'parecer',
        payload: sintese.parecer,
        autoria: autoria(execucao, comite.chave, chave, contexto),
        requestId: requestIdDe(execucao, `parecer:${comite.chave}`),
      });
      if (!gravado.ok && gravado.error.codigo !== 'ja_feito') throw falhaDoBanco(gravado.error);
      registrados += 1;
    }
    return registrados;
  }

  function tempoEstimadoDoComite(contexto: Contexto): number {
    const observada = contexto.uso?.maiorChamadaMs ?? 0;
    const porChamada = Math.min(ORCAMENTO_DO_COMITE.tempoMaximoMs, Math.max(DURACAO_ESPERADA_DA_CHAMADA_DO_COMITE_MS, observada));
    return (1 + NUMERO_DE_MESAS_DO_COMITE) * porChamada;
  }

  function semTempoParaOComite(contexto: Contexto): boolean {
    if (contexto.limiteMs === undefined) return false;
    return relogio.agora().getTime() + tempoEstimadoDoComite(contexto) > contexto.limiteMs;
  }

  async function etapaComite(execucao: Execucao, contexto: Contexto): Promise<Efeito> {
    const versao = await versaoCorrente(execucao);
    const eventos = await repositorio.eventosDaVersao(execucao.organizationId, versao.id);
    if (eventos.some((e) => e.tipo === 'ajuste')) return { proximo: { etapa: 'gates' }, contagens: { versaoId: versao.id } };

    const deliberacoes = await repositorio.deliberacoesDaVersao(execucao.organizationId, versao.id);
    const jaOpinaram = new Set(eventos.filter((e) => e.tipo === 'parecer').map((e) => String(e.payload.persona)));
    const convocados = await comitesDaEtapa(execucao, versao, deliberacoes);
    const jaDeliberaram = new Set(deliberacoes.filter((d) => d.rodada === 2).map((d) => d.comite));
    const fila = convocados.filter((comite) => !jaOpinaram.has(comite.chave) && !jaDeliberaram.has(comite.chave));
    const faltavamPareceres = convocados.some((comite) => !jaOpinaram.has(comite.chave));
    const contagem = { chamadas: 0, reaproveitadas: 0, fontesDescartadas: 0, pontosDeDivergenciaDescartados: 0 };
    const total = fila.length;
    if (fila.length > 0) {
      const pacote = await lerPacote(execucao, contexto, false);
      const plano = planoDe(versao.conteudo);
      const codigos = codigosDoPacote(pacote);
      const entrada: EntradaDoComite = {
        execucao,
        contexto,
        versao,
        plano,
        pacote,
        codigos,
        guardadas: new Map(deliberacoes.map((d) => [chaveDaDeliberacao(d.comite, d.rodada, d.membro), d] as const)),
        limitar: criarLimitador((contexto.repeticoes ?? 0) > 0 ? paralelismoAposFalha : paralelismo),
        aposAquecer: criarAquecimento(),
        coorte: coorteDosMembros(convocados, plano, pacote, codigos),
        contagem,
      };
      const andamento: { falha: FalhaDaEtapa | null; iniciados: number } = { falha: null, iniciados: 0 };
      const trabalhador = async () => {
        while (fila.length > 0 && andamento.falha === null) {
          if (andamento.iniciados > 0 && semTempoParaOComite(contexto)) return;
          const comite = fila.shift()!;
          andamento.iniciados += 1;
          try {
            await deliberarComite(entrada, comite);
          } catch (erro) {
            const falha = erro instanceof FalhaDaEtapa ? motivoDoComite(comite, erro) : new FalhaDaEtapa('interno', true, false, `comite:${comite.chave}`);
            if (falha.perdida || andamento.falha === null) andamento.falha = falha;
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(comitesEmAndamento, fila.length) }, trabalhador));
      if (andamento.falha) throw andamento.falha;
      if (fila.length > 0) {
        return { proximo: { etapa: 'comite' }, contagens: { versaoId: versao.id, comites: total - fila.length, restantes: fila.length, ...contagem } };
      }
    }
    if (faltavamPareceres) await registrarPareceresDosComites(execucao, contexto, versao, convocados, jaOpinaram);
    return { proximo: { etapa: 'ajustar' }, contagens: { versaoId: versao.id, comites: total, convocados: convocados.length, ...contagem } };
  }

  async function comitesConvocadosNaRaiz(execucao: Execucao, raiz: string | null, pareceres: readonly Parecer[]): Promise<readonly string[] | undefined> {
    if (raiz === null) return [];
    const deliberacoes = await repositorio.deliberacoesDaVersao(execucao.organizationId, raiz);
    const chaves = new Set(comites.map((comite) => comite.chave));
    const comParecer = pareceres.map((p) => p.persona).filter((persona) => chaves.has(persona));
    const gravados = [...deliberacoes.map((d) => d.comite), ...comParecer];
    if (gravados.length === 0) return undefined;
    return [...new Set([...gravados, CHAVE_DO_COMITE_OBRIGATORIO])];
  }

  function pendenciasDeFalhas(checagens: readonly ChecagemReprovada[], modelo: readonly ProblemaDoModelo[]): PendenciaDoGate[] {
    const doCodigo = checagens.map((c) => ({
      texto: `${c.chave}: ${c.motivo}`,
      grupos: gruposDaPendenciaDoGate(c.chave, c.onde),
      trechos: [...c.onde],
    }));
    const doModelo = modelo.map((p) => ({ texto: `${p.trecho}: ${p.problema}`, grupos: [grupoDoTrecho(p.trecho)] }));
    return [...doCodigo, ...doModelo];
  }

  type EntradaDoAjusteDeGrupos = {
    readonly execucao: Execucao;
    readonly contexto: Contexto;
    readonly plano: Plano;
    readonly pacote: PacoteDeLeitura;
    readonly codigos: CodigosDoPacote;
    readonly pontosPorGrupo: ReadonlyMap<number, PontosDoGrupo>;
    readonly tarefa: string;
    readonly prefixoDaChave: 'ajustar' | 'corrigir';
  };

  async function ajustarGrupos(entrada: EntradaDoAjusteDeGrupos): Promise<{ corrente: Record<string, unknown>; respostas: RespostaDoAjuste[]; chamadas: number }> {
    const { execucao, contexto, plano, pacote, codigos, pontosPorGrupo, tarefa, prefixoDaChave } = entrada;
    const intencao = intencaoCompleta(plano.intencao);
    let corrente: Record<string, unknown> = { ...plano };
    const respostas: RespostaDoAjuste[] = [];
    let chamadas = 0;
    const gruposDePacoteCompleto = [...pontosPorGrupo.keys()].filter((indice) => perfilDoGrupo(indice) === 'completo').length;

    const validarRespostas = (indice: number, plataforma: Plataforma | null, esperadas: ReadonlySet<string>, recebidas: readonly RespostaDoAjuste[]): RespostaDoAjuste[] => {
      const vistas = new Set<string>();
      const dadas = recebidas.filter((resposta) => {
        const chave = `${resposta.persona}/${resposta.pontoId}`;
        if (!esperadas.has(chave) || vistas.has(chave)) return false;
        vistas.add(chave);
        return true;
      });
      const excedentes = recebidas.length - dadas.length;
      if (excedentes > 0) {
        const acumulado = (contexto.recuperacoesDaSaida ??= {});
        acumulado['respostasExcedentes'] = (acumulado['respostasExcedentes'] ?? 0) + excedentes;
      }
      const alvo = `g${indice}${plataforma ? `:${plataforma}` : ''}`;
      const faltantes = [...esperadas].filter((chave) => !vistas.has(chave));
      const naoAcatadas = dadas.filter((r) => r.decisao !== 'acatado').map((r) => `${r.persona}/${r.pontoId}`);
      if (process.env['ORLA_DIAGNOSTICO_DO_AJUSTE'] === '1' && naoAcatadas.length > 0) {
        console.error('DIAGNOSTICO_AJUSTE', alvo, JSON.stringify(dadas.filter((r) => r.decisao !== 'acatado').map((r) => ({ ponto: `${r.persona}/${r.pontoId}`, motivo: r.motivo.slice(0, 140) }))));
      }
      const problemas = [
        ...faltantes.map((chave) => `Falta a resposta ao ponto ${chave}: responda a todos os pontos pedidos, uma resposta por ponto.`),
        ...naoAcatadas.map((chave) => `O ponto ${chave} é para aplicar: aplique a mudança no plano e responda com decisao "acatado".`),
      ];
      if (faltantes.length > 0) throw falhaDeIA('saida_invalida', { motivo: `respostas_do_grupo:${alvo}:esperadas${esperadas.size}:dadas${dadas.length}`, problemas });
      if (naoAcatadas.length > 0) throw falhaDeIA('saida_invalida', { motivo: `ponto_a_aplicar_nao_acatado:${alvo}`, problemas });
      return dadas;
    };
    const comReparoDasRespostas = async <S extends { readonly respostas: readonly RespostaDoAjuste[] }>(
      primeira: S,
      indice: number,
      plataforma: Plataforma | null,
      esperadas: ReadonlySet<string>,
      refazer: (problemas: readonly string[]) => Promise<S>,
      integridade: (saida: S) => readonly { readonly caminho: string; readonly mensagem: string }[] = () => [],
    ): Promise<{ readonly saida: S; readonly respostas: RespostaDoAjuste[] }> => {
      const conferir = (saida: S) => {
        const respostas = validarRespostas(indice, plataforma, esperadas, saida.respostas);
        const problemas = integridade(saida);
        if (problemas.length > 0) throw falhaDeIA('saida_invalida', motivoDaIntegridade(problemas));
        return { saida, respostas };
      };
      try {
        return conferir(primeira);
      } catch (erro) {
        if (!(erro instanceof FalhaDaEtapa) || erro.problemas.length === 0) throw erro;
        contexto.reparos = (contexto.reparos ?? 0) + 1;
        const segunda = await refazer(erro.problemas);
        chamadas += 1;
        return conferir(segunda);
      }
    };
    const esperadasDe = (argumentos: readonly Argumento[]) => new Set(argumentos.flatMap((argumento) => argumento.pontos.map((p) => `${p.persona}/${p.pontoId}`)));

    for (const [indice, pontos] of [...pontosPorGrupo.entries()].sort(([a], [b]) => a - b)) {
      if (indice === INDICE_DO_PLANO_DE_MIDIA) {
        const comCatalogo = intencao.plataformas.filter((plataforma) => catalogoDaPlataforma(catalogos, plataforma) !== undefined);
        if (comCatalogo.length === 0) throw falhaDeIA('saida_invalida', 'plano_de_midia_sem_catalogo');
        for (const [posicao, plataforma] of comCatalogo.entries()) {
          const daPlataforma = (trecho: string, texto = '') => (plataformaDoTrecho(trecho, intencao.plataformas) ?? plataformaCitadaNoTexto(texto, comCatalogo) ?? comCatalogo[0]) === plataforma;
          const argumentos = pontos.argumentos.filter((argumento) => daPlataforma(argumento.trecho, `${argumento.pontos.map((ponto) => ponto.pontoId).join(' ')} ${argumento.problemas.join(' ')}`));
          const obrigatorias = pontos.obrigatorias.filter((pendencia) => daPlataforma(pendencia.trecho, pendencia.pontoId));
          const doGate = pontos.pendenciasDoGate
            .filter((pendencia) => {
              const alvos = (pendencia.trechos ?? []).map((trecho) => plataformaDoTrecho(trecho, intencao.plataformas)).filter((alvo): alvo is Plataforma => alvo !== null);
              return alvos.length === 0 || alvos.includes(plataforma);
            })
            .map((pendencia) => pendencia.texto);
          if (argumentos.length === 0 && obrigatorias.length === 0 && doGate.length === 0) continue;
          const catalogo = catalogoDaPlataforma(catalogos, plataforma)!;
          const baseDaPlataforma = (corrente.plano_de_midia as Plano['plano_de_midia'] | undefined)?.plataformas.find((item) => item.plataforma === plataforma);
          const planoAtual = baseDaPlataforma === undefined ? {} : { plano_de_midia: { plataformas: [baseDaPlataforma] } };
          const dadosDaPlataforma = {
            ...(abreviarUrnsParaCodigos({ intencao, planoAtual, pontos: argumentos, pendenciasObrigatorias: obrigatorias, pendenciasDoGate: doGate }, codigos) as Record<string, unknown>),
            catalogosDeCampos: [catalogoParaModelo(catalogo)],
            pacote: pacoteDoGrupo(pacote, 'regras', { planoAtual, argumentos }),
          };
          const saida = await executarIA(
            execucao,
            contexto,
            'strategy_plan',
            instrucaoDoPlanoDeMidia(tarefa, plataforma, posicao + 1, comCatalogo.length, true),
            dadosDaPlataforma,
            esquemaDoAjusteDaMidia(plataforma),
            `${execucao.id}:${prefixoDaChave}:${execucao.rodada}:g${indice}:${plataforma}`,
            codigos,
          );
          chamadas += 1;
          const esperadasDaPlataforma = esperadasDe(argumentos);
          const conferida = await comReparoDasRespostas(saida, indice, plataforma, esperadasDaPlataforma, (problemas) =>
            chamarIA(
              execucao,
              contexto,
              'strategy_plan',
              instrucaoDoPlanoDeMidia(tarefa, plataforma, posicao + 1, comCatalogo.length, true),
              dadosDaPlataforma,
              esquemaDoAjusteDaMidia(plataforma),
              `${execucao.id}:${prefixoDaChave}:${execucao.rodada}:g${indice}:${plataforma}:respostas`,
              codigos,
              problemas,
            ),
          );
          const respostasDaPlataforma = conferida.respostas;
          const midiaAlinhada = alinharMidia(conferida.saida.secoes.plano_de_midia, catalogo, contexto);
          const mesclado = mesclarMidiaDaPlataforma(corrente.plano_de_midia as { plataformas: { plataforma: string }[] } | undefined, midiaAlinhada, intencao.plataformas);
          const problemasDaPlataformaAjustada = problemasDaPlataforma(midiaAlinhada.plataformas[0], catalogo, intencao);
          if (problemasDaPlataformaAjustada.length > 0) throw falhaDeIA('saida_invalida', motivoDaIntegridade(problemasDaPlataformaAjustada.map((mensagem) => ({ caminho: 'plano_de_midia', mensagem }))));
          corrente = { ...corrente, plano_de_midia: mesclado };
          respostas.push(...respostasDaPlataforma);
        }
        continue;
      }
      const planoAtual = secoesDoGrupo(corrente, indice);
      const tiposDoGrupo = await tiposDeLimiteDoGrupo(execucao, indice);
      const pedido = pedidoDoGrupo(
        pacote,
        indice,
        { planoAtual, argumentos: pontos.argumentos },
        {
          ...(abreviarUrnsParaCodigos({ intencao, planoAtual, idsDisponiveis: idsReferenciaveis(corrente), pontos: pontos.argumentos, pendenciasObrigatorias: pontos.obrigatorias, pendenciasDoGate: pontos.doGate }, codigos) as Record<string, unknown>),
          ...tiposDoGrupo,
        },
        { tarefa, comRespostas: true },
        gruposDePacoteCompleto >= 2,
      );
      const doGrupo = await executarIA(
        execucao,
        contexto,
        'strategy_plan',
        pedido.instrucoes,
        pedido.dados,
        esquemaDoAjusteDoGrupo(indice),
        `${execucao.id}:${prefixoDaChave}:${execucao.rodada}:g${indice}`,
        codigos,
        pedido.extras,
      );
      chamadas += 1;
      const conferidaDoGrupo = await comReparoDasRespostas(doGrupo, indice, null, esperadasDe(pontos.argumentos), (problemas) =>
        chamarIA(
          execucao,
          contexto,
          'strategy_plan',
          pedido.instrucoes,
          pedido.dados,
          esquemaDoAjusteDoGrupo(indice),
          `${execucao.id}:${prefixoDaChave}:${execucao.rodada}:g${indice}:respostas`,
          codigos,
          problemas,
          pedido.extras,
        ),
        (saida) => problemasDoRascunho({ ...corrente, ...saida.secoes } as SecoesRedigidas),
      );
      const respostasDoGrupo = conferidaDoGrupo.respostas;
      corrente = { ...corrente, ...conferidaDoGrupo.saida.secoes };
      respostas.push(...respostasDoGrupo);
    }
    return { corrente, respostas, chamadas };
  }

  async function julgarPontos(
    execucao: Execucao,
    contexto: Contexto,
    versao: Versao,
    plano: Plano,
    pareceres: readonly Parecer[],
    pacote: PacoteDeLeitura,
    codigos: CodigosDoPacote,
  ): Promise<readonly VereditoDoJuiz[]> {
    const pontos = pontosParaJulgar(pareceres, personas);
    if (pontos.length > MAXIMO_DE_PONTOS_NO_JUIZ) throw new FalhaDaEtapa('ia_saida_invalida', false, false, `juiz_acima_do_teto:${pontos.length}`);
    const citadas = new Set(pontos.flatMap((ponto) => ponto.fontes));
    const doJuiz = pacoteParaEntrada(pacote, MAXIMO_DE_BYTES_DO_PACOTE_POR_CHAMADA.comite, { somenteUrns: citadas, primeiras: citadas, comCatalogo: false });
    const { utm: _utm, whatsapp: _whatsapp, destino: _destino, plataformas: _plataformas, ...intencaoEssencial } = plano.intencao;
    const chave = `${execucao.id}:juiz`;
    const saida = await executarIA(
      execucao,
      contexto,
      'juiz',
      INSTRUCAO_DO_JUIZ,
      abreviarUrnsParaCodigos({ intencao: intencaoEssencial, resumo: plano.resumo_executivo, pontos, pacote: resumoDoPacote(doJuiz) }, codigos),
      esquemaSaidaDoJuiz,
      chave,
      codigos,
    );
    const conferidos = conferirVereditos(pontos, saida, new Set(pacote.entradas.map((entrada) => entrada.urn)));
    if (!conferidos.ok) throw falhaDeIA('saida_invalida', `juiz_incompleto:${conferidos.error.length}`);
    if (!planoSemDadoPessoal({ motivos: conferidos.value.map((veredito) => veredito.motivo) }).ok) throw falhaDeIA('saida_invalida', 'dado_pessoal_no_juiz');
    const gravado = await repositorio.registrarEvento(execucao.organizationId, {
      versaoId: versao.id,
      tipo: 'veredito_juiz',
      payload: { vereditos: conferidos.value },
      autoria: autoria(execucao, AGENTE_DO_JUIZ, chave, contexto),
      requestId: requestIdDe(execucao, 'juiz'),
    });
    if (!gravado.ok && gravado.error.codigo !== 'ja_feito') throw falhaDoBanco(gravado.error);
    return conferidos.value;
  }

  async function vereditosParaOAjuste(
    execucao: Execucao,
    contexto: Contexto,
    versao: Versao,
    raiz: string | null,
    cadeia: ReadonlyMap<string, readonly EventoDaCadeia[]>,
    pareceres: readonly Parecer[],
    plano: Plano,
    pacote: PacoteDeLeitura,
    codigos: CodigosDoPacote,
  ): Promise<readonly VereditoDoJuiz[] | undefined> {
    const existente = vereditosDoEvento(raiz === null ? undefined : (cadeia.get(raiz) ?? []).find((evento) => evento.tipo === 'veredito_juiz')?.payload);
    if (existente !== undefined || pontosParaJulgar(pareceres, personas).length === 0) return existente;
    if (raiz !== versao.id) throw falhaDeIA('saida_invalida', 'juiz_ausente_na_cadeia');
    return julgarPontos(execucao, contexto, versao, plano, pareceres, pacote, codigos);
  }

  async function etapaAjustar(execucao: Execucao, contexto: Contexto): Promise<Efeito> {
    const versao = await versaoCorrente(execucao);
    const eventos = await repositorio.eventosDaVersao(execucao.organizationId, versao.id);
    const temAjuste = eventos.some((e) => e.tipo === 'ajuste');
    const ultimoGate = [...eventos].reverse().find((e) => e.tipo === 'gate');
    const reprovouNoGate = ultimoGate?.payload.resultado === 'reprovado';

    const cadeia = await carregarCadeia(repositorio, execucao.organizationId, versao.id, eventos);
    const raiz = versaoDaRaizDaCadeia(cadeia, versao.id, execucao.agentRunId);
    const pareceres = raiz === null ? [] : pareceresDe(cadeia.get(raiz) ?? []);
    const comitePediuAjuste = !temAjuste && !aprovadoPeloComite(pareceres);
    if (!reprovouNoGate && !comitePediuAjuste) return { proximo: { etapa: 'gates' }, contagens: { versaoId: versao.id } };

    const pacote = await lerPacote(execucao, contexto, false);
    const codigos = codigosDoPacote(pacote);
    const plano = planoDe(versao.conteudo);
    const consolidacao = consolidarPareceres(pareceres, personas);
    const totalDePontos = pareceres.reduce((soma, parecer) => soma + parecer.pontos.length, 0);
    if (totalDePontos > MAXIMO_DE_RESPOSTAS_NO_AJUSTE) throw new FalhaDaEtapa('ia_saida_invalida', false, false, `ajuste_acima_do_teto:${totalDePontos}`);

    const vereditos = await vereditosParaOAjuste(execucao, contexto, versao, raiz, cadeia, pareceres, plano, pacote, codigos);
    const destinos = destinosDosPontos(pareceres, vereditos, personas);
    if (!destinos.ok) throw falhaDeIA('saida_invalida', `juiz_sem_veredito:${destinos.error.length}`);
    const aplicar = argumentosParaAplicar(consolidacao.argumentos, destinos.value);
    let doGate = reprovouNoGate ? pendenciasDoGate(eventos) : [];
    let planoParaAjustar = plano;
    let basesDoNaoFaremos: Plano[] = [];
    if (doGate.some((pendencia) => pendencia.texto.startsWith(`${CHAVE_NAO_FAREMOS_PRESERVADO}:`))) {
      const bases = await planosBaseParaRestaurar(execucao, versao);
      basesDoNaoFaremos = bases;
      const restaurado = restaurarNaoFaremos(plano, bases);
      if (restaurado.restauradas.length > 0 && restaurarNaoFaremos(restaurado.plano, bases).restauradas.length === 0) {
        planoParaAjustar = restaurado.plano;
        doGate = doGate.filter((pendencia) => !pendencia.texto.startsWith(`${CHAVE_NAO_FAREMOS_PRESERVADO}:`));
        anotarRecuperacao(contexto, 'naoFaremosRestaurados', restaurado.restauradas.length);
      }
    }
    const limitesPendentes = doGate.filter((pendencia) => pendencia.texto.startsWith('limites_do_cliente:'));
    const medidasSemLimite = medidasDeLimiteNaoDeclaradas(limitesPendentes.flatMap((pendencia) => pendencia.trechos ?? []));
    const declaracao = declararLimitesAusentes(planoParaAjustar, medidasSemLimite);
    if (declaracao.declaradas.length > 0) {
      planoParaAjustar = declaracao.plano;
      anotarRecuperacao(contexto, 'lacunasDeLimiteDeclaradas', declaracao.declaradas.length);
      doGate = doGate.flatMap((pendencia) => {
        if (!pendencia.texto.startsWith('limites_do_cliente:')) return [pendencia];
        const restantes = (pendencia.trechos ?? []).filter((trecho) => medidasDeLimiteNaoDeclaradas([trecho]).every((medida) => !declaracao.declaradas.includes(medida)));
        return restantes.length === 0 ? [] : [{ ...pendencia, trechos: restantes }];
      });
    }
    const haPontos = aplicar.length > 0 || consolidacao.pendenciasObrigatorias.length > 0 || doGate.length > 0;
    const pontosPorGrupo = haPontos ? distribuirPontos(aplicar, consolidacao.pendenciasObrigatorias, doGate) : new Map<number, PontosDoGrupo>();

    const ajustado = await ajustarGrupos({ execucao, contexto, plano: planoParaAjustar, pacote, codigos, pontosPorGrupo, tarefa: TAREFA_PARA_AJUSTAR_AO_COMITE, prefixoDaChave: 'ajustar' });
    const respostas = ajustarRespostasAoTamanho(versao.id, [...ajustado.respostas, ...respostasDeRecusaDoJuiz(destinos.value)]);

    const chave = `${execucao.id}:ajustar:${execucao.rodada}`;
    const ajuste: Ajuste = { responde_a: versao.id, respostas };
    const validado = esquemaAjuste.safeParse(ajuste);
    if (!validado.success) throw falhaDeIA('saida_invalida', motivoDoEsquema(validado.error));
    if (!validarAjuste(pareceres, validado.data, personas).ok) throw falhaDeIA('saida_invalida', 'ajuste_nao_responde_aos_pontos');
    if (conferirAjusteContraOJuiz(pareceres, validado.data, vereditos, personas).length > 0) throw falhaDeIA('saida_invalida', 'ajuste_contra_o_veredito_do_juiz');
    if (!respostasDoAjusteSemDadoPessoal(validado.data.respostas).ok) throw falhaDeIA('saida_invalida', 'dado_pessoal_no_ajuste');
    const lido = lerPlano(normalizarSegmentosDasSecoes(contexto, ajustado.corrente));
    if (!lido.ok) throw falhaDeIA('saida_invalida', motivoDoPlano('plano_ajustado_fora_do_esquema', lido.error.problemas));
    const orcamentoReconciliado = reconciliarOrcamento(lido.value);
    anotarRecuperacao(contexto, 'orcamentoPorCanalRecalculado', orcamentoReconciliado.orcamentoPorCanalRecalculado ? 1 : 0);
    anotarRecuperacao(contexto, 'campanhasEscaladas', orcamentoReconciliado.campanhasEscaladas ? 1 : 0);
    const midiaReconciliada = reconciliarOrcamentoDaMidia(orcamentoReconciliado.plano);
    anotarRecuperacao(contexto, 'orcamentosDaMidiaRecalculados', midiaReconciliada.camposRecalculados);
    const testesReconciliados = reconciliarTestesDoAjuste(midiaReconciliada.plano, plano);
    anotarRecuperacao(contexto, 'testesContraditoriosRemovidosNoAjuste', testesReconciliados.removidos);
    const aposRestauracao = basesDoNaoFaremos.length > 0 ? restaurarNaoFaremos(testesReconciliados.plano, basesDoNaoFaremos) : null;
    if (aposRestauracao !== null) anotarRecuperacao(contexto, 'naoFaremosRestaurados', aposRestauracao.restauradas.length);
    const aposRestauracaoDoPlano = aposRestauracao === null ? testesReconciliados.plano : aposRestauracao.plano;
    const limitesDeclarados = declararLimitesAusentes(aposRestauracaoDoPlano, medidasSemLimite);
    anotarRecuperacao(contexto, 'lacunasDeLimiteDeclaradas', limitesDeclarados.declaradas.length);
    const planoAjustado = limitesDeclarados.plano;
    if (!planoSemDadoPessoal(planoAjustado, catalogos, plano.intencao.whatsapp).ok) throw falhaDeIA('saida_invalida', 'dado_pessoal_no_plano_ajustado');
    const referencias = referenciasConferidas(planoAjustado, execucao, await pacoteComAsCitadas(execucao, contexto, planoAjustado, pacote));
    const estado = await estadoDoPlano(execucao);

    const criada = await repositorio.criarVersaoRascunho(execucao.organizationId, {
      planoId: execucao.planoId,
      conteudo: planoAjustado,
      schemaVersion: SCHEMA_VERSION,
      supersedesId: estado?.vigente?.id ?? null,
      autoria: autoria(execucao, AGENTE_DE_PLANO, chave, contexto),
      referencias,
      eventosIniciais: [
        { tipo: 'ajuste', payload: validado.data, autoria: autoria(execucao, AGENTE_DE_PLANO, `${execucao.id}:ajuste:${execucao.rodada}`, contexto) },
      ],
      requestId: requestIdDe(execucao, 'ajustar'),
    });
    if (!criada.ok && criada.error.codigo !== 'ja_feito') throw falhaDoBanco(criada.error);
    return { proximo: { etapa: 'gates' }, contagens: { versaoId: criada.ok ? criada.value.id : versao.id, respostas: respostas.length, chamadas: ajustado.chamadas } };
  }

  async function planosBaseParaRestaurar(execucao: Execucao, versao: Versao): Promise<Plano[]> {
    const ids = await idsDasBasesDoGate(execucao, versao, null);
    const lidos = await Promise.all(ids.map((id) => lerPlanoDaVersao(execucao, id)));
    return lidos.filter((plano): plano is Plano => plano !== null);
  }

  async function etapaCorrigir(execucao: Execucao, contexto: Contexto): Promise<Efeito> {
    if ((await versoesDaExecucao(execucao)).length > 0) return { proximo: { etapa: 'comite' }, contagens: { jaRedigido: 1 } };
    if (execucao.versaoBaseId === null) throw new FalhaDaEtapa('interno', false);
    const base = await repositorio.lerVersao(execucao.organizationId, execucao.versaoBaseId);
    if (!base || base.status !== 'rascunho') throw new FalhaDaEtapa('interno', false);
    const eventosDaBase = await repositorio.eventosDaVersao(execucao.organizationId, base.id);
    const falhas = falhasDoGate([...eventosDaBase].reverse().find((evento) => evento.tipo === 'gate')?.payload);
    if (falhas === null) throw new FalhaDaEtapa('interno', false);

    const pacote = await lerPacote(execucao, contexto, false);
    const codigos = codigosDoPacote(pacote);
    const planoBase = planoDe(base.conteudo);
    let planoCorrente = planoBase;
    let restantes = checagensCorrigiveis(falhas);

    let restauradas = 0;
    if (restantes.some((checagem) => checagem.chave === CHAVE_NAO_FAREMOS_PRESERVADO)) {
      const bases = await planosBaseParaRestaurar(execucao, base);
      const restaurado = restaurarNaoFaremos(planoBase, bases);
      if (restaurado.restauradas.length > 0 && restaurarNaoFaremos(restaurado.plano, bases).restauradas.length === 0) {
        planoCorrente = restaurado.plano;
        restauradas = restaurado.restauradas.length;
        restantes = restantes.filter((checagem) => checagem.chave !== CHAVE_NAO_FAREMOS_PRESERVADO);
      }
    }

    const pendencias = pendenciasDeFalhas(restantes, falhas.modelo);
    const ajustado =
      pendencias.length === 0
        ? { corrente: { ...planoCorrente } as Record<string, unknown>, chamadas: 0 }
        : await ajustarGrupos({
            execucao,
            contexto,
            plano: planoCorrente,
            pacote,
            codigos,
            pontosPorGrupo: distribuirPontos([], [], pendencias),
            tarefa: TAREFA_PARA_CORRIGIR_O_GATE,
            prefixoDaChave: 'corrigir',
          });

    const lido = lerPlano(ajustado.corrente);
    if (!lido.ok) throw falhaDeIA('saida_invalida', motivoDoPlano('plano_corrigido_fora_do_esquema', lido.error.problemas));
    const planoCorrigido = lido.value;
    if (!planoSemDadoPessoal(planoCorrigido, catalogos, planoBase.intencao.whatsapp).ok) throw falhaDeIA('saida_invalida', 'dado_pessoal_no_plano_corrigido');
    const referencias = referenciasConferidas(planoCorrigido, execucao, await pacoteComAsCitadas(execucao, contexto, planoCorrigido, pacote));
    const estado = await estadoDoPlano(execucao);
    const criada = await repositorio.criarVersaoRascunho(execucao.organizationId, {
      planoId: execucao.planoId,
      conteudo: planoCorrigido,
      schemaVersion: SCHEMA_VERSION,
      supersedesId: estado?.vigente?.id ?? null,
      autoria: autoria(execucao, AGENTE_DE_PLANO, `${execucao.id}:corrigir`, contexto),
      referencias,
      requestId: requestIdDe(execucao, 'corrigir'),
    });
    if (!criada.ok && criada.error.codigo !== 'ja_feito') throw falhaDoBanco(criada.error);
    return { proximo: { etapa: 'comite' }, contagens: { restauradas, pendencias: pendencias.length, chamadas: ajustado.chamadas } };
  }

  async function resultadoDoGateExistente(eventos: readonly EventoDaVersao[]): Promise<EventoDaVersao | null> {
    let indiceDoGate = -1;
    let indiceDaRevisao = -1;
    eventos.forEach((e, indice) => {
      if (e.tipo === 'gate') indiceDoGate = indice;
      if (e.tipo === 'parecer' || e.tipo === 'ajuste') indiceDaRevisao = indice;
    });
    return indiceDoGate > indiceDaRevisao ? (eventos[indiceDoGate] ?? null) : null;
  }

  async function lerPlanoDaVersao(execucao: Execucao, versaoId: string): Promise<Plano | null> {
    const versao = await repositorio.lerVersao(execucao.organizationId, versaoId);
    const lido = versao ? lerPlano(versao.conteudo) : null;
    return lido?.ok ? lido.value : null;
  }

  async function descartadaPorPessoa(execucao: Execucao, versao: VersaoResumo): Promise<boolean> {
    const evento = EVENTO_DE_DESCARTE[versao.status];
    if (evento === undefined) return false;
    const eventos = await repositorio.eventosDaVersao(execucao.organizationId, versao.id);
    return eventos.some((e) => e.tipo === evento && e.atorTipo === 'usuario');
  }

  async function idsDasBasesDoGate(execucao: Execucao, versao: Versao, ajusteRespondeA: string | null): Promise<string[]> {
    const historico = await repositorio.listarVersoes(execucao.organizationId, execucao.planoId, MAXIMO_DE_VERSOES_LIDAS);
    const anteriores = historico.slice(historico.findIndex((v) => v.id === versao.id) + 1);
    if (execucao.tipo === 'criar') {
      return anteriores.filter((anterior) => anterior.agentRunId === execucao.agentRunId).map((anterior) => anterior.id);
    }
    const ids = new Set<string>();
    if (execucao.versaoBaseId !== null) ids.add(execucao.versaoBaseId);
    if (ajusteRespondeA !== null) ids.add(ajusteRespondeA);
    let encerrouEmAutorPessoa = false;
    for (const anterior of anteriores) {
      const descartada = await descartadaPorPessoa(execucao, anterior);
      if (descartada && anterior.status === 'revogado') break;
      if (descartada) continue;
      ids.add(anterior.id);
      if (anterior.autorTipo === 'usuario') {
        encerrouEmAutorPessoa = true;
        break;
      }
      if (anterior.status === 'vigente') break;
    }
    if (!encerrouEmAutorPessoa) {
      const vigente = (await estadoDoPlano(execucao))?.vigente;
      if (vigente) ids.add(vigente.id);
    }
    return [...ids];
  }

  async function planosBaseDoGate(execucao: Execucao, versao: Versao, ajusteRespondeA: string | null) {
    if (versao.autorTipo !== 'agente') return { exigePlanoBase: false, planosBase: undefined };
    const ids = await idsDasBasesDoGate(execucao, versao, ajusteRespondeA);
    if (ids.length === 0) return { exigePlanoBase: false, planosBase: undefined };
    const bases = await Promise.all(ids.map((id) => lerPlanoDaVersao(execucao, id)));
    if (bases.some((base) => base === null)) return { exigePlanoBase: true, planosBase: undefined };
    return { exigePlanoBase: true, planosBase: bases as Plano[] };
  }

  async function avaliarGate(execucao: Execucao, versao: Versao, eventos: readonly EventoDaVersao[], contexto: Contexto) {
    const plano = planoDe(versao.conteudo);
    const pacote = await pacoteComAsCitadas(execucao, contexto, plano, await lerPacote(execucao, contexto, false));
    const cadeia = await carregarCadeia(repositorio, execucao.organizationId, versao.id, eventos);
    const raiz = versaoDaRaizDaCadeia(cadeia, versao.id, execucao.agentRunId);
    const pareceres = raiz === null ? [] : pareceresDe(cadeia.get(raiz) ?? []);
    const eventoDoAjuste = eventos.find((e) => e.tipo === 'ajuste');
    const ajusteLido = eventoDoAjuste ? esquemaAjuste.safeParse(eventoDoAjuste.payload) : null;
    const base = await planosBaseDoGate(execucao, versao, ajusteLido?.success ? ajusteLido.data.responde_a : null);

    const limites = await avaliadorDeLimites.avaliador(execucao.organizationId, execucao.clientId, plano);
    if (!limites.ok) throw new FalhaDaEtapa('interno', true);

    const doJuiz = raiz === null ? undefined : vereditosDoEvento((cadeia.get(raiz) ?? []).find((evento) => evento.tipo === 'veredito_juiz')?.payload);
    const convocados = await comitesConvocadosNaRaiz(execucao, raiz, pareceres);
    const veredito = rodarGates({
      plano,
      pacote,
      hoje: relogio.agora().toISOString().slice(0, 10),
      pareceres,
      comiteDaMesmaExecucao: raiz !== null,
      ...(convocados === undefined ? {} : { comitesConvocados: convocados }),
      ...(ajusteLido?.success ? { ajuste: ajusteLido.data } : {}),
      ...(doJuiz === undefined ? {} : { vereditosDoJuiz: doJuiz }),
      catalogosDeCampos: catalogos,
      avaliarLimite: limites.value,
      medidasComLimite: limites.value.medidasComLimite,
      exigePlanoBase: base.exigePlanoBase,
      ...(base.planosBase ? { planosBase: base.planosBase } : {}),
    });

    let modelo: SaidaDoGateDoModelo | null = null;
    if (veredito.resultado === 'aprovado') {
      const citadasPeloPlano = referenciasDoPlano(plano, { organizacaoId: execucao.organizationId, clienteId: execucao.clientId });
      const pacoteDoGate = pacoteParaEntrada(pacote, MAXIMO_DE_BYTES_DO_PACOTE_POR_CHAMADA.gate, {
        primeiras: new Set(citadasPeloPlano.ok ? citadasPeloPlano.value.map((referencia) => referencia.urn) : []),
        comCatalogo: false,
      });
      const chave = `${execucao.id}:gate-modelo:${execucao.rodada}`;
      const dadosDoGate = {
        plano: planoParaOGateDeModelo(plano),
        resumoDoPacote: resumoDoPacote(pacoteDoGate),
        limitesDeclaradosComoNaoAplicaveis: plano.riscos_e_regras.limites_nao_aplicaveis,
        naoFaremosSoDeTexto: plano.estrategia.nao_faremos.filter((item) => item.teste === undefined).map((item) => ({ id: item.id, texto: item.texto })),
        regrasEDecisoesDoCliente: pacoteDoGate.entradas
          .filter((e) => e.tipo === 'regra' || e.tipo === 'decisao')
          .map((e) => ({ urn: e.urn, tipo: e.tipo, titulo: e.titulo, resumo: e.resumo.slice(0, 600) })),
      };
      const doModelo = await executarIA(execucao, contexto, 'gate', INSTRUCAO_DO_GATE_POR_MODELO, dadosDoGate, esquemaDoGateDoModelo, chave);
      modelo = { ...doModelo, problemas: doModelo.problemas.map((p) => ({ ...p, trecho: PADRAO_DO_TRECHO.test(p.trecho) ? p.trecho : trechoDoGateDoModelo(p.trecho) })) };
      if (!problemasDoGateSemDadoPessoal(modelo.problemas).ok) throw falhaDeIA('saida_invalida', 'dado_pessoal_no_gate');
    }
    const resultado: 'aprovado' | 'reprovado' = veredito.resultado === 'aprovado' && (modelo === null || modeloAprova(modelo)) ? 'aprovado' : 'reprovado';
    const payload = truncarPayloadDoGate({ ...payloadDoGate(veredito), resultado }, modelo);
    return payload;
  }

  async function etapaGates(execucao: Execucao, contexto: Contexto): Promise<Efeito> {
    const versao = await versaoCorrente(execucao);
    let eventos = await repositorio.eventosDaVersao(execucao.organizationId, versao.id);
    let gate = await resultadoDoGateExistente(eventos);

    if (!gate) {
      const payload = await avaliarGate(execucao, versao, eventos, contexto);
      const chave = `${execucao.id}:gate:${execucao.rodada}`;
      const gravado = await repositorio.registrarEvento(execucao.organizationId, {
        versaoId: versao.id,
        tipo: 'gate',
        payload,
        autoria: autoria(execucao, AGENTE_DO_GATE, chave, contexto),
        requestId: requestIdDe(execucao, 'gate'),
      });
      if (!gravado.ok && gravado.error.codigo !== 'ja_feito') throw falhaDoBanco(gravado.error);
      eventos = await repositorio.eventosDaVersao(execucao.organizationId, versao.id);
      gate = await resultadoDoGateExistente(eventos);
    }
    const aprovado = gate?.payload.resultado === 'aprovado';
    const contagens = { versaoId: versao.id, gate: aprovado ? 'aprovado' : 'reprovado' };
    if (aprovado) return { proximo: { status: 'concluida', etapa: 'fim', erroCodigo: null, leaseAte: null }, contagens };
    if (execucao.rodada < maximoDeRodadas) return { proximo: { rodada: execucao.rodada + 1, etapa: 'ajustar' }, contagens };
    const erroCodigo = execucao.tipo === 'corrigir_gate' ? 'correcao_nao_convergiu' : 'gate_reprovado';
    return { proximo: { status: 'falhou', erroCodigo, leaseAte: null }, contagens };
  }

  async function executarEtapa(execucao: Execucao, contexto: Contexto): Promise<Efeito> {
    if (execucao.pedido.redigido === true) throw new FalhaDaEtapa('interno', false);
    switch (execucao.etapa) {
      case 'ler_brain':
        return etapaLerBrain(execucao, contexto);
      case 'redigir':
        return etapaRedigir(execucao, contexto);
      case 'comite':
        return etapaComite(execucao, contexto);
      case 'ajustar':
        return etapaAjustar(execucao, contexto);
      case 'gates':
        return etapaGates(execucao, contexto);
      case 'fim':
        return { proximo: { status: 'concluida', etapa: 'fim', erroCodigo: null, leaseAte: null } };
    }
  }

  async function auditar(execucao: Execucao, etapa: EtapaDaExecucao, status: string, extra: Record<string, unknown>) {
    await registrarSemFalhar(audit, {
      organizationId: execucao.organizationId,
      actorType: 'agent',
      actorId: AGENTE_DE_PLANO,
      action: 'strategy.run.step',
      targetType: 'strategy_plan_run',
      targetId: execucao.id,
      requestId: requestIdDe(execucao, `passo:${etapa}`),
      sourceIp: null,
      metadata: { clientId: execucao.clientId, planoId: execucao.planoId, kind: execucao.tipo, etapa, status, rodada: execucao.rodada, tentativas: execucao.tentativas, falhas: execucao.falhas, ...extra },
    });
  }

  async function aplicar(execucao: Execucao, mudanca: MudancaDaExecucao, ficha: number): Promise<ResultadoDoPasso | Execucao> {
    const atualizada = await repositorio.atualizarExecucao(execucao.organizationId, execucao.id, mudanca, ficha);
    if (atualizada.ok) return atualizada.value;
    const relida = await repositorio.lerExecucao(execucao.organizationId, execucao.id);
    if (atualizada.error.codigo === 'execucao_perdida') return { estado: 'perdida', execucao: relida };
    return { estado: 'final', execucao: relida };
  }

  type EstadoDaEtapa = { readonly repeticoes: number; readonly problemas: readonly ProblemaParaCorrigir[]; readonly truncada: boolean };

  async function estadoDaEtapa(execucao: Execucao): Promise<EstadoDaEtapa> {
    try {
      const linhas = await audit.search(execucao.organizationId, { action: 'strategy.run.step', targetId: execucao.id, limit: LIMITE_DE_LINHAS_DA_AUDITORIA_DA_EXECUCAO });
      return estadoDaEtapaNaAuditoria(linhas, execucao.etapa, execucao.rodada);
    } catch {
      return { repeticoes: 0, problemas: [], truncada: false };
    }
  }

  function telemetriaParaAuditar(contexto: Contexto): Record<string, unknown> {
    return {
      ...(contexto.telemetria !== undefined && contexto.telemetria.length > 0 ? { ia: contexto.telemetria } : {}),
      ...(contexto.uso !== undefined && contexto.uso.chamadas > 0 ? { uso: { ...contexto.uso } } : {}),
      ...(contexto.refsDescartados !== undefined && contexto.refsDescartados > 0 ? { refsDescartados: contexto.refsDescartados } : {}),
      ...(contexto.reparos !== undefined && contexto.reparos > 0 ? { reparosNaChamada: contexto.reparos } : {}),
      ...(contexto.refsMalformadas !== undefined && Object.keys(contexto.refsMalformadas).length > 0 ? { refsMalformadas: contexto.refsMalformadas } : {}),
      ...(contexto.camposRealocados !== undefined && contexto.camposRealocados > 0 ? { camposRealocados: contexto.camposRealocados } : {}),
      ...(contexto.recuperacoesDaSaida !== undefined && Object.keys(contexto.recuperacoesDaSaida).length > 0 ? { recuperacoesDaSaida: contexto.recuperacoesDaSaida } : {}),
      ...(contexto.valoresNormalizados !== undefined && contexto.valoresNormalizados > 0 ? { valoresNormalizados: contexto.valoresNormalizados } : {}),
      ...(contexto.camposPreservadosNaCorrecao !== undefined && contexto.camposPreservadosNaCorrecao > 0 ? { camposPreservadosNaCorrecao: contexto.camposPreservadosNaCorrecao } : {}),
    };
  }

  async function medirUso(execucao: Execucao, contexto: Contexto): Promise<void> {
    const uso = contexto.uso;
    if (uso === undefined || uso.chamadas === 0) return;
    await metricas
      .registrarUso({
        organizationId: execucao.organizationId,
        clientId: execucao.clientId,
        planoId: execucao.planoId,
        execucaoId: execucao.id,
        versaoId: null,
        uso: { chamadas: uso.chamadas, tokensEntrada: uso.tokensDeEntrada, tokensEntradaCache: uso.tokensDeEntradaEmCache, tokensSaida: uso.tokensDeSaida },
        msDeIa: uso.msDeIA,
      })
      .catch(() => undefined);
  }

  async function falhar(execucao: Execucao, falha: FalhaDaEtapa, ficha: number, contexto: Contexto): Promise<ResultadoDoPasso> {
    await medirUso(execucao, contexto);
    const reintentar = falha.transitoria && execucao.falhas + 1 < maximoDeFalhasTransitorias && (await estadoDaEtapa(execucao)).repeticoes < repeticoesPorEtapa;
    const mudanca: MudancaDaExecucao = reintentar
      ? { status: 'pendente', falhas: execucao.falhas + 1, leaseAte: null }
      : { status: 'falhou', falhas: execucao.falhas + 1, erroCodigo: falha.codigo, leaseAte: null };
    const resultado = await aplicar(execucao, mudanca, ficha);
    if ('estado' in resultado) return resultado;
    const diagnostico = diagnosticoDaFalha({ etapa: execucao.etapa, codigo: falha.codigo, motivo: falha.motivo, tarefa: falha.tarefa });
    const duracaoMs = contexto.iniciouEmMs === undefined ? undefined : relogio.agora().getTime() - contexto.iniciouEmMs;
    await auditar(execucao, execucao.etapa, reintentar ? 'adiada' : 'falhou', { codigo: falha.codigo, transitoria: falha.transitoria, diagnostico, ...(falha.chamada === null ? {} : { chamada: falha.chamada }), ...(duracaoMs === undefined ? {} : { duracaoMs }), ...(falha.motivo === null ? {} : { motivo: falha.motivo }), ...(falha.problemas.length === 0 ? {} : { problemas: falha.problemas }), ...(falha.truncada ? { truncada: true } : {}), ...telemetriaParaAuditar(contexto) });
    return { estado: reintentar ? 'adiado' : 'final', execucao: resultado };
  }

  async function perdida(organizationId: string, execucaoId: string): Promise<ResultadoDoPasso> {
    return { estado: 'perdida', execucao: await repositorio.lerExecucao(organizationId, execucaoId) };
  }

  async function passo(organizationId: string, execucaoId: string, contexto: Contexto): Promise<ResultadoDoPasso> {
    const execucao = await repositorio.lerExecucao(organizationId, execucaoId);
    if (!execucao) return { estado: 'inexistente', execucao: null };
    if (ESTADOS_FINAIS.includes(execucao.status)) return { estado: 'final', execucao };
    if (execucao.status === 'pendente') return { estado: 'nao_reservada', execucao };
    const ficha = contexto.ficha;
    if (execucao.tentativas !== ficha) return { estado: 'perdida', execucao };

    const anterior = execucao.falhas > 0 || execucao.tentativas > 1 ? await estadoDaEtapa(execucao) : null;
    contexto.corrigir = anterior?.problemas ?? [];
    contexto.truncada = anterior?.truncada ?? false;
    contexto.repeticoes = anterior?.repeticoes ?? 0;
    contexto.telemetria = [];
    contexto.iniciouEmMs = relogio.agora().getTime();
    contexto.refsDescartados = 0;
    contexto.reparos = 0;
    contexto.refsMalformadas = {};
    contexto.camposRealocados = 0;
    contexto.valoresNormalizados = 0;
    contexto.recuperacoesDaSaida = {};
    contexto.camposPreservadosNaCorrecao = 0;
    contexto.uso = usoZerado();
    let efeito: Efeito;
    try {
      efeito = await executarEtapa(execucao, contexto);
    } catch (erro) {
      if (!(erro instanceof FalhaDaEtapa)) {
        deps.avisar?.('strategy.motor.erro_inesperado', {
          execucaoId,
          etapa: execucao.etapa,
          classe: erro instanceof Error ? erro.name : typeof erro,
          codigo: typeof (erro as { code?: unknown } | null)?.code === 'string' ? String((erro as { code: string }).code).slice(0, 20) : undefined,
        });
      }
      const falha = erro instanceof FalhaDaEtapa ? erro : new FalhaDaEtapa('interno', true);
      if (falha.perdida) return perdida(organizationId, execucaoId);
      return falhar(execucao, falha, ficha, contexto);
    }
    await medirUso(execucao, contexto);
    const resultado = await aplicar(execucao, { leaseAte: novoLease(), ...efeito.proximo }, ficha);
    if ('estado' in resultado) return resultado;
    await auditar(execucao, execucao.etapa, resultado.status, { proximaEtapa: resultado.etapa, ...(efeito.contagens ?? {}), ...telemetriaParaAuditar(contexto) });
    return { estado: resultado.status === 'rodando' ? 'avancou' : 'final', execucao: resultado };
  }

  return {
    passo: (organizationId, execucaoId, ficha) => passo(organizationId, execucaoId, { ficha }),
    async avancarExecucao(organizationId, execucaoId, opcoes) {
      const limite = relogio.agora().getTime() + opcoes.orcamentoMs;
      const contexto: Contexto = { ficha: opcoes.ficha, limiteMs: limite };
      let ultimo: ResultadoDoPasso;
      let passos = 0;
      do {
        ultimo = await passo(organizationId, execucaoId, contexto);
        passos += 1;
      } while (ultimo.estado === 'avancou' && relogio.agora().getTime() < limite);
      if (ultimo.estado === 'avancou' && ultimo.execucao) {
        const liberada = await repositorio.atualizarExecucao(organizationId, execucaoId, { status: 'pendente', leaseAte: null }, contexto.ficha);
        if (liberada.ok) return { estado: 'adiado', passos, execucao: liberada.value };
      }
      return { estado: ultimo.estado, passos, execucao: ultimo.execucao };
    },
  };
}
