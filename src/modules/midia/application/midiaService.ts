import type { AuditRecorder } from '@/modules/audit/application/auditRecorder';
import type { GuardaDeApi } from './guardaDeApi.ts';
import { DIAS_MAXIMOS_DO_RELATORIO, DIAS_PADRAO_DO_RELATORIO, LINHAS_MAXIMAS_DO_RELATORIO, LINHAS_PADRAO_DO_RELATORIO, relatoriosDaPlataforma, type AgregacaoDeEventos, type NivelDeInsights, type RecorteDaMeta } from '../domain/relatorios.ts';
import {
  clienteNoEscopo, type EscopoDoAgente, type PreviaDaAcao } from '@/modules/ia/domain/ferramenta';
import { failure, type Failure } from '@/shared/result/failure';
import { err, ok, type Result } from '@/shared/result/result';
import {
  arredondarParaMoeda,
  OBJETIVOS_DE_CRIACAO,
  orcamentoComVariacao,
  periodoValido,
  validarOrcamentoDiario,
  variacaoPercentual,
  type Anuncio,
  type Campanha,
  type ContaDeMidia,
  type GrupoDeAnuncios,
  type LinhaDeDesempenho,
  type NivelDoAlvo,
  type ObjetivoDeCriacao,
  type PlataformaDeMidia,
  type StatusAlteravel,
  type StatusDeMidia,
} from '../domain/midia.ts';
import type {
  AbridorDeCredencial,
  RelatorioAoVivo,
  AvaliadorDeGasto,
  ClienteDeMidia,
  ClientesDeMidia,
  CredencialDeMidia,
  LeitorDeContas,
  LeitorDeDatasets,
  PedidoDeAvaliacaoDeGasto,
} from './portas.ts';

const CONTA_NAO_ENCONTRADA = failure('not_found', 'Conta de anúncio não encontrada.');
const ALVO_NAO_ENCONTRADO = failure('not_found', 'Item não encontrado nesta conta de anúncio.');
export class DesfechoDesconhecido extends Error {}

function escritaConcluida<T>(resultado: Result<T, Failure>): Result<T, Failure> {
  if (!resultado.ok && resultado.error.code === 'unavailable') throw new DesfechoDesconhecido('a plataforma não confirmou a escrita');
  return resultado;
}

const ESTADO_MUDOU = failure('validation', 'A conta mudou desde a prévia que a pessoa aprovou. Nada foi aplicado; peça uma prévia nova.');
const SEM_MUDANCA = failure('validation', 'O item já está nesse estado. Nada foi aplicado.');
const SEM_USUARIO = failure('forbidden', 'Esta ação só roda numa conversa com usuário identificado.');
const LIMITE_PADRAO = 25;
const LIMITE_MAXIMO = 200;
const DIAS_MAXIMOS_DO_PERIODO = 400;
const TAMANHO_MAXIMO_DO_NOME = 120;
const CARACTERE_DE_CONTROLE = /[\u0000-\u001f\u007f]/;

const ROTULO_DO_STATUS: Readonly<Record<StatusDeMidia, string>> = { ativa: 'ativa', pausada: 'pausada', removida: 'removida', outro: 'outro' };
const ROTULO_DO_NIVEL: Readonly<Record<NivelDoAlvo, string>> = { campanha: 'campanha', grupo: 'grupo de anúncios', anuncio: 'anúncio' };

type Escopo = EscopoDoAgente;
type AlvoLido = {
  readonly id: string;
  readonly nome: string;
  readonly status: StatusDeMidia;
  readonly orcamentoDiario: number | null;
  readonly orcamentoCompartilhado: boolean;
};
type Preparo = { readonly conta: ContaDeMidia; readonly credencial: CredencialDeMidia; readonly cliente: ClienteDeMidia };

export type DependenciasDoMidiaService = {
  readonly contas: LeitorDeContas;
  readonly abrirCredencial: AbridorDeCredencial;
  readonly clientes: ClientesDeMidia;
  readonly audit: Pick<AuditRecorder, 'record'>;
  readonly avaliarGasto: AvaliadorDeGasto;
  readonly guarda?: GuardaDeApi;
  readonly datasetsDoCliente?: LeitorDeDatasets;
  readonly relogio?: () => Date;
};

export type ResumoDeConta = {
  readonly id: string;
  readonly clienteId: string;
  readonly plataforma: PlataformaDeMidia;
  readonly nome: string;
  readonly externalId: string;
  readonly moeda: string;
};

export type EntradaDeStatus = { readonly contaId: string; readonly nivel: NivelDoAlvo; readonly id: string; readonly status: StatusAlteravel };
export type EntradaDeOrcamento = {
  readonly contaId: string;
  readonly campanhaId: string;
  readonly valor?: number;
  readonly variacaoPercentual?: number;
};
export type EntradaDeCriacao = {
  readonly contaId: string;
  readonly nome: string;
  readonly objetivo: ObjetivoDeCriacao;
  readonly orcamentoDiario: number;
};

export type ResultadoAplicado = { readonly aplicado: true; readonly auditoriaRegistrada: boolean; readonly [campo: string]: unknown };

export type MidiaService = ReturnType<typeof createMidiaService>;

const dinheiro = (moeda: string, valor: number): string => `${moeda} ${valor.toFixed(2)}`;

function limiteSeguro(limite: number | undefined): number {
  return Math.min(Math.max(Math.trunc(limite ?? LIMITE_PADRAO) || LIMITE_PADRAO, 1), LIMITE_MAXIMO);
}

function diasEntre(inicio: string, fim: string): number {
  return (Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)) / 86_400_000;
}

export function createMidiaService(deps: DependenciasDoMidiaService) {
  async function escopoDaConta(escopo: Escopo, contaId: string): Promise<Result<{ readonly conta: ContaDeMidia; readonly cliente: ClienteDeMidia }, Failure>> {
    const conta = await deps.contas.porId(escopo.organizationId, contaId);
    if (conta === null || conta.organizationId !== escopo.organizationId || !clienteNoEscopo(escopo, conta.clienteId)) return err(CONTA_NAO_ENCONTRADA);
    const cliente = deps.clientes[conta.plataforma];
    if (!cliente) return err(CONTA_NAO_ENCONTRADA);
    return ok({ conta, cliente });
  }

  async function preparar(escopo: Escopo, contaId: string): Promise<Result<Preparo, Failure>> {
    const daConta = await escopoDaConta(escopo, contaId);
    if (!daConta.ok) return daConta;
    const credencial = await deps.abrirCredencial(daConta.value.conta);
    if (!credencial.ok) return credencial;
    return ok({ ...daConta.value, credencial: credencial.value });
  }

  async function lerAlvo(preparo: Preparo, nivel: NivelDoAlvo, id: string): Promise<Result<AlvoLido, Failure>> {
    const { conta, credencial, cliente } = preparo;
    if (nivel === 'campanha') {
      const lidas = await cliente.listarCampanhas(conta, credencial, { campanhaId: id, limite: 1 });
      if (!lidas.ok) return lidas;
      const campanha = lidas.value.find((item) => item.id === id);
      return campanha ? ok(campanha) : err(ALVO_NAO_ENCONTRADO);
    }
    if (nivel === 'grupo') {
      const lidos = await cliente.listarGrupos(conta, credencial, { grupoId: id, limite: 1 });
      if (!lidos.ok) return lidos;
      const grupo = lidos.value.find((item) => item.id === id);
      return grupo ? ok({ ...grupo, orcamentoCompartilhado: false }) : err(ALVO_NAO_ENCONTRADO);
    }
    const lidos = await cliente.listarAnuncios(conta, credencial, { anuncioId: id, limite: 1 });
    if (!lidos.ok) return lidos;
    const anuncio = lidos.value.find((item) => item.id === id);
    return anuncio ? ok({ ...anuncio, orcamentoDiario: null, orcamentoCompartilhado: false }) : err(ALVO_NAO_ENCONTRADO);
  }

  async function avaliar(escopo: Escopo, conta: ContaDeMidia, antes: number | null, depois: number): Promise<Result<readonly string[], Failure>> {
    const pedido: PedidoDeAvaliacaoDeGasto = {
      organizationId: escopo.organizationId,
      clienteId: conta.clienteId,
      plataforma: conta.plataforma,
      moeda: conta.moeda,
      orcamentoDiarioAntes: antes,
      orcamentoDiarioDepois: depois,
    };
    const avaliacao = await deps.avaliarGasto(pedido);
    if (avaliacao.bloqueada) return err(failure('forbidden', avaliacao.motivo ?? 'O teto de gasto do cliente não permite esta mudança.'));
    return ok(avaliacao.avisos);
  }

  async function registrar(escopo: Escopo, conta: ContaDeMidia, acao: string, metadata: Record<string, unknown>): Promise<boolean> {
    try {
      await deps.audit.record({
        organizationId: escopo.organizationId,
        actorType: 'user',
        actorId: escopo.ator?.userId ?? null,
        action: acao,
        targetType: 'ad_account',
        targetId: conta.id,
        requestId: escopo.requestId,
        sourceIp: escopo.sourceIp,
        metadata: { plataforma: conta.plataforma, contaId: conta.id, conversaId: escopo.ator?.conversaId ?? null, ...metadata },
      });
      return true;
    } catch {
      return false;
    }
  }

  async function lerComConta<T>(
    escopo: Escopo,
    contaId: string,
    chaveDoCache: string | null,
    consulta: (preparo: Preparo) => Promise<Result<T, Failure>>,
    validar?: (conta: ContaDeMidia) => Failure | null,
  ): Promise<Result<{ readonly contaId: string; readonly moeda: string; readonly dados: T; readonly doCache?: boolean }, Failure>> {
    const daConta = await escopoDaConta(escopo, contaId);
    if (!daConta.ok) return daConta;
    const { conta, cliente } = daConta.value;
    const invalida = validar?.(conta);
    if (invalida) return err(invalida);
    const executar = async (): Promise<Result<T, Failure>> => {
      const credencial = await deps.abrirCredencial(conta);
      if (!credencial.ok) return credencial;
      return consulta({ conta, credencial: credencial.value, cliente });
    };
    const dados = deps.guarda
      ? await deps.guarda.executar({ organizacao: escopo.organizationId, plataforma: conta.plataforma, contaExterna: conta.externalId, turno: escopo.requestId }, chaveDoCache, executar)
      : await executar();
    if (!dados.ok) return dados;
    const doCache = (dados as { doCache?: boolean }).doCache === true;
    return ok({ contaId: conta.id, moeda: conta.moeda, dados: dados.value, ...(doCache ? { doCache: true } : {}) });
  }

  function gastoNovoPorStatus(alvo: AlvoLido, status: StatusAlteravel, nivel: NivelDoAlvo): number | null {
    if (status !== 'ativa' || alvo.status === 'ativa' || nivel === 'anuncio') return null;
    return alvo.orcamentoDiario;
  }

  async function planejarStatus(escopo: Escopo, entrada: EntradaDeStatus) {
    const preparo = await preparar(escopo, entrada.contaId);
    if (!preparo.ok) return preparo;
    const alvo = await lerAlvo(preparo.value, entrada.nivel, entrada.id);
    if (!alvo.ok) return alvo;
    const gastoNovo = gastoNovoPorStatus(alvo.value, entrada.status, entrada.nivel);
    const avisos: string[] = [];
    if (alvo.value.status === entrada.status) avisos.push(`O item já está ${ROTULO_DO_STATUS[entrada.status]}.`);
    if (entrada.status === 'ativa' && alvo.value.status !== 'ativa' && gastoNovo === null) {
      avisos.push('O orçamento diário deste item não é conhecido, então o teto de gasto não pôde ser avaliado.');
    }
    if (gastoNovo !== null) {
      const avaliacao = await avaliar(escopo, preparo.value.conta, null, gastoNovo);
      if (!avaliacao.ok) return avaliacao;
      avisos.push(...avaliacao.value);
    }
    return ok({ preparo: preparo.value, alvo: alvo.value, gastoNovo, avisos });
  }

  async function planejarOrcamento(escopo: Escopo, entrada: EntradaDeOrcamento) {
    const temValor = entrada.valor !== undefined;
    const temVariacao = entrada.variacaoPercentual !== undefined;
    if (temValor === temVariacao) return err(failure('validation', 'Informe o valor absoluto ou a variação percentual, apenas um dos dois.'));
    const preparo = await preparar(escopo, entrada.contaId);
    if (!preparo.ok) return preparo;
    const alvo = await lerAlvo(preparo.value, 'campanha', entrada.campanhaId);
    if (!alvo.ok) return alvo;
    if (alvo.value.orcamentoCompartilhado) {
      return err(failure('validation', 'Esta campanha usa um orçamento compartilhado com outras campanhas; mudar o valor afetaria todas elas.'));
    }
    const antes = alvo.value.orcamentoDiario;
    if (antes === null) {
      return err(failure('validation', 'Esta campanha não tem orçamento diário próprio (o orçamento fica nos grupos ou é vitalício).'));
    }
    const bruto = temValor ? entrada.valor! : orcamentoComVariacao(antes, entrada.variacaoPercentual!);
    const valido = validarOrcamentoDiario(bruto);
    if (!valido.ok) return valido;
    const novo = arredondarParaMoeda(bruto, preparo.value.conta.moeda);
    if (novo === antes) return err(failure('validation', 'O orçamento diário já é esse valor.'));
    const avisos: string[] = [];
    if (novo > antes) {
      const avaliacao = await avaliar(escopo, preparo.value.conta, antes, novo);
      if (!avaliacao.ok) return avaliacao;
      avisos.push(...avaliacao.value);
    }
    return ok({ preparo: preparo.value, alvo: alvo.value, antes, novo, avisos });
  }

  async function planejarCriacao(escopo: Escopo, entrada: EntradaDeCriacao) {
    const nome = entrada.nome.trim();
    if (nome.length === 0 || nome.length > TAMANHO_MAXIMO_DO_NOME || CARACTERE_DE_CONTROLE.test(nome)) {
      return err(failure('validation', `O nome da campanha precisa ter de 1 a ${TAMANHO_MAXIMO_DO_NOME} caracteres, sem quebras de linha.`));
    }
    if (!OBJETIVOS_DE_CRIACAO.includes(entrada.objetivo)) return err(failure('validation', 'Objetivo de campanha não suportado.'));
    const valido = validarOrcamentoDiario(entrada.orcamentoDiario);
    if (!valido.ok) return valido;
    const preparo = await preparar(escopo, entrada.contaId);
    if (!preparo.ok) return preparo;
    const avaliacao = await avaliar(escopo, preparo.value.conta, null, entrada.orcamentoDiario);
    if (!avaliacao.ok) return avaliacao;
    return ok({ preparo: preparo.value, nome, avisos: avaliacao.value });
  }

  return {
    async listarContas(escopo: Escopo, filtro: { readonly clienteId?: string }): Promise<Result<readonly ResumoDeConta[], Failure>> {
      const todas = await deps.contas.daOrganizacao(escopo.organizationId);
      const visiveis = todas.filter(
        (conta) =>
          conta.organizationId === escopo.organizationId &&
          clienteNoEscopo(escopo, conta.clienteId) &&
          (filtro.clienteId === undefined || conta.clienteId === filtro.clienteId),
      );
      return ok(
        visiveis.map((conta) => ({
          id: conta.id,
          clienteId: conta.clienteId,
          plataforma: conta.plataforma,
          nome: conta.nome,
          externalId: conta.externalId,
          moeda: conta.moeda,
        })),
      );
    },

    listarCampanhas(escopo: Escopo, entrada: { readonly contaId: string; readonly status?: StatusDeMidia; readonly limite?: number }) {
      return lerComConta<readonly Campanha[]>(escopo, entrada.contaId, `campanhas:${entrada.status ?? ''}:${limiteSeguro(entrada.limite)}`, ({ conta, credencial, cliente }) =>
        cliente.listarCampanhas(conta, credencial, { status: entrada.status, limite: limiteSeguro(entrada.limite) }),
      );
    },

    listarGrupos(escopo: Escopo, entrada: { readonly contaId: string; readonly campanhaId?: string; readonly limite?: number }) {
      return lerComConta<readonly GrupoDeAnuncios[]>(escopo, entrada.contaId, `grupos:${entrada.campanhaId ?? ''}:${limiteSeguro(entrada.limite)}`, ({ conta, credencial, cliente }) =>
        cliente.listarGrupos(conta, credencial, { campanhaId: entrada.campanhaId, limite: limiteSeguro(entrada.limite) }),
      );
    },

    listarAnuncios(escopo: Escopo, entrada: { readonly contaId: string; readonly campanhaId?: string; readonly grupoId?: string; readonly limite?: number }) {
      return lerComConta<readonly Anuncio[]>(escopo, entrada.contaId, `anuncios:${entrada.campanhaId ?? ''}:${entrada.grupoId ?? ''}:${limiteSeguro(entrada.limite)}`, ({ conta, credencial, cliente }) =>
        cliente.listarAnuncios(conta, credencial, { campanhaId: entrada.campanhaId, grupoId: entrada.grupoId, limite: limiteSeguro(entrada.limite) }),
      );
    },

    desempenho(escopo: Escopo, entrada: { readonly contaId: string; readonly inicio: string; readonly fim: string }) {
      return lerComConta<readonly LinhaDeDesempenho[]>(
        escopo,
        entrada.contaId,
        `desempenho:${entrada.inicio}:${entrada.fim}`,
        ({ conta, credencial, cliente }) => cliente.desempenho(conta, credencial, { inicio: entrada.inicio, fim: entrada.fim }),
        () =>
          !periodoValido(entrada.inicio, entrada.fim) || diasEntre(entrada.inicio, entrada.fim) > DIAS_MAXIMOS_DO_PERIODO
            ? failure('validation', `Período inválido: use datas AAAA-MM-DD, início antes do fim e no máximo ${DIAS_MAXIMOS_DO_PERIODO} dias.`)
            : null,
      );
    },

    relatorio(
      escopo: Escopo,
      entrada: {
        readonly contaId: string;
        readonly relatorio: string;
        readonly inicio?: string;
        readonly fim?: string;
        readonly campanhaId?: string;
        readonly nivel?: NivelDeInsights;
        readonly recorte?: RecorteDaMeta;
        readonly agregacao?: AgregacaoDeEventos;
        readonly limite?: number;
      },
    ) {
      const ontem = new Date((deps.relogio ?? (() => new Date()))().getTime() - 86_400_000);
      const fim = entrada.fim ?? ontem.toISOString().slice(0, 10);
      const inicio = entrada.inicio ?? new Date(Date.parse(`${fim}T00:00:00Z`) - (DIAS_PADRAO_DO_RELATORIO - 1) * 86_400_000).toISOString().slice(0, 10);
      const limite = Math.min(Math.max(Math.trunc(entrada.limite ?? LINHAS_PADRAO_DO_RELATORIO) || LINHAS_PADRAO_DO_RELATORIO, 1), LINHAS_MAXIMAS_DO_RELATORIO);
      const chave = `relatorio:${entrada.relatorio}:${inicio}:${fim}:${entrada.campanhaId ?? ''}:${entrada.nivel ?? ''}:${entrada.recorte ?? ''}:${entrada.agregacao ?? ''}:${limite}`;
      const periodoDoPedido = { inicio, fim };
      const validar = (conta: ContaDeMidia): Failure | null => {
        const disponiveis = relatoriosDaPlataforma(conta.plataforma);
        const definicao = disponiveis.find((candidato) => candidato.nome === entrada.relatorio);
        if (!definicao) return failure('validation', `O relatório "${entrada.relatorio}" não existe para ${conta.plataforma === 'google' ? 'Google Ads' : 'Meta Ads'}. Disponíveis: ${disponiveis.map((item) => item.nome).join(', ')}.`);
        if (entrada.recorte !== undefined && entrada.relatorio !== 'insights_por_recorte') return failure('validation', 'recorte só vale para insights_por_recorte.');
        if (entrada.nivel !== undefined && entrada.relatorio !== 'insights_por_recorte' && entrada.relatorio !== 'acoes_por_tipo') return failure('validation', 'nivel só vale para insights_por_recorte e acoes_por_tipo.');
        if (entrada.agregacao !== undefined && entrada.relatorio !== 'eventos_do_dataset') return failure('validation', 'agregacao só vale para eventos_do_dataset.');
        if (entrada.campanhaId !== undefined && entrada.relatorio === 'eventos_do_dataset') return failure('validation', 'eventos_do_dataset não filtra por campanha.');
        if (definicao.usaPeriodo && (!periodoValido(inicio, fim) || diasEntre(inicio, fim) + 1 > DIAS_MAXIMOS_DO_RELATORIO)) {
          return failure('validation', `Período inválido: use datas AAAA-MM-DD, início antes do fim e no máximo ${DIAS_MAXIMOS_DO_RELATORIO} dias nas leituras ao vivo; para períodos longos use dados_consultar.`);
        }
        return null;
      };
      return lerComConta<RelatorioAoVivo & { readonly relatorio: string; readonly periodo: { readonly inicio: string; readonly fim: string } | null }>(
        escopo,
        entrada.contaId,
        chave,
        async ({ conta, credencial, cliente }) => {
          const usaPeriodo = relatoriosDaPlataforma(conta.plataforma).find((candidato) => candidato.nome === entrada.relatorio)?.usaPeriodo ?? false;
          const periodo = usaPeriodo ? periodoDoPedido : null;
          const datasetsPermitidos = entrada.relatorio === 'eventos_do_dataset' && deps.datasetsDoCliente ? await deps.datasetsDoCliente(conta.organizationId, conta.clienteId) : [];
          const lido = await cliente.relatorio(conta, credencial, { relatorio: entrada.relatorio, periodo, campanhaId: entrada.campanhaId, nivel: entrada.nivel, recorte: entrada.recorte, agregacao: entrada.agregacao, datasetsPermitidos, limite });
          return lido.ok ? ok({ ...lido.value, relatorio: entrada.relatorio, periodo }) : lido;
        },
        validar,
      );
    },

    async preverMudarStatus(escopo: Escopo, entrada: EntradaDeStatus): Promise<Result<PreviaDaAcao, Failure>> {
      const plano = await planejarStatus(escopo, entrada);
      if (!plano.ok) return plano;
      const { preparo, alvo, avisos } = plano.value;
      const { conta, credencial, cliente } = preparo;
      const validada = await cliente.mudarStatus(conta, credencial, { nivel: entrada.nivel, id: entrada.id, status: entrada.status }, { validarSomente: true });
      if (!validada.ok) return validada;
      const orcamento = alvo.orcamentoDiario;
      const comBudget = entrada.nivel !== 'anuncio' && orcamento !== null;
      return ok({
        clienteId: conta.clienteId,
        titulo: entrada.status === 'ativa' ? `Retomar ${ROTULO_DO_NIVEL[entrada.nivel]}` : `Pausar ${ROTULO_DO_NIVEL[entrada.nivel]}`,
        alvo: `${ROTULO_DO_NIVEL[entrada.nivel]} "${alvo.nome}" (${conta.plataforma}, ${conta.nome})`,
        mudancas: [{ campo: 'status', antes: ROTULO_DO_STATUS[alvo.status], depois: ROTULO_DO_STATUS[entrada.status] }],
        impactoFinanceiro: comBudget
          ? { moeda: conta.moeda, antesPorDia: alvo.status === 'ativa' ? orcamento : 0, depoisPorDia: entrada.status === 'ativa' ? orcamento : 0 }
          : null,
        avisos,
        validadaNaPlataforma: true,
        podeAumentarGasto: entrada.status === 'ativa' && alvo.status !== 'ativa',
      });
    },

    async aplicarMudarStatus(escopo: Escopo, entrada: EntradaDeStatus, previa?: PreviaDaAcao): Promise<Result<ResultadoAplicado, Failure>> {
      if (!escopo.ator) return err(SEM_USUARIO);
      const plano = await planejarStatus(escopo, entrada);
      if (!plano.ok) return plano;
      const { preparo, alvo } = plano.value;
      const { conta, credencial, cliente } = preparo;
      if (alvo.status === entrada.status) return err(SEM_MUDANCA);
      if (previa && previa.mudancas[0]?.antes !== ROTULO_DO_STATUS[alvo.status]) return err(ESTADO_MUDOU);
      const aplicada = escritaConcluida(await cliente.mudarStatus(conta, credencial, { nivel: entrada.nivel, id: entrada.id, status: entrada.status }, { validarSomente: false }));
      if (!aplicada.ok) return aplicada;
      const auditoriaRegistrada = await registrar(escopo, conta, 'midia.campanha.status_alterado', {
        nivel: entrada.nivel,
        alvoId: entrada.id,
        statusAntes: alvo.status,
        statusDepois: entrada.status,
      });
      return ok({ aplicado: true, auditoriaRegistrada, nivel: entrada.nivel, id: entrada.id, statusAntes: alvo.status, statusDepois: entrada.status });
    },

    async preverMudarOrcamentoDiario(escopo: Escopo, entrada: EntradaDeOrcamento): Promise<Result<PreviaDaAcao, Failure>> {
      const plano = await planejarOrcamento(escopo, entrada);
      if (!plano.ok) return plano;
      const { preparo, alvo, antes, novo, avisos } = plano.value;
      const { conta, credencial, cliente } = preparo;
      const validada = await cliente.mudarOrcamentoDiario(conta, credencial, { campanhaId: entrada.campanhaId, valor: novo }, { validarSomente: true });
      if (!validada.ok) return validada;
      return ok({
        clienteId: conta.clienteId,
        titulo: 'Mudar orçamento diário',
        alvo: `campanha "${alvo.nome}" (${conta.plataforma}, ${conta.nome})`,
        mudancas: [{ campo: 'orçamento diário', antes: dinheiro(conta.moeda, antes), depois: dinheiro(conta.moeda, novo) }],
        impactoFinanceiro: { moeda: conta.moeda, antesPorDia: antes, depoisPorDia: novo },
        avisos: variacaoPercentual(antes, novo) === null ? avisos : [...avisos, `Variação de ${variacaoPercentual(antes, novo)}% no orçamento diário.`],
        validadaNaPlataforma: true,
        podeAumentarGasto: novo > antes,
      });
    },

    async aplicarMudarOrcamentoDiario(escopo: Escopo, entrada: EntradaDeOrcamento, previa?: PreviaDaAcao): Promise<Result<ResultadoAplicado, Failure>> {
      if (!escopo.ator) return err(SEM_USUARIO);
      const plano = await planejarOrcamento(escopo, entrada);
      if (!plano.ok) return plano;
      const { preparo, antes, novo } = plano.value;
      const { conta, credencial, cliente } = preparo;
      if (antes === novo) return err(SEM_MUDANCA);
      if (previa && previa.mudancas[0]?.antes !== dinheiro(conta.moeda, antes)) return err(ESTADO_MUDOU);
      const aplicada = escritaConcluida(await cliente.mudarOrcamentoDiario(conta, credencial, { campanhaId: entrada.campanhaId, valor: novo }, { validarSomente: false }));
      if (!aplicada.ok) return aplicada;
      const auditoriaRegistrada = await registrar(escopo, conta, 'midia.campanha.orcamento_alterado', {
        campanhaId: entrada.campanhaId,
        orcamentoAntes: antes,
        orcamentoDepois: novo,
        moeda: conta.moeda,
      });
      return ok({ aplicado: true, auditoriaRegistrada, campanhaId: entrada.campanhaId, orcamentoAntes: antes, orcamentoDepois: novo, moeda: conta.moeda });
    },

    async preverCriarCampanha(escopo: Escopo, entrada: EntradaDeCriacao): Promise<Result<PreviaDaAcao, Failure>> {
      const plano = await planejarCriacao(escopo, entrada);
      if (!plano.ok) return plano;
      const { preparo, nome, avisos } = plano.value;
      const { conta, credencial, cliente } = preparo;
      const validada = await cliente.criarCampanha(conta, credencial, { nome, objetivo: entrada.objetivo, orcamentoDiario: entrada.orcamentoDiario }, { validarSomente: true });
      if (!validada.ok) return validada;
      return ok({
        clienteId: conta.clienteId,
        titulo: 'Criar campanha pausada',
        alvo: `nova campanha em ${conta.plataforma} (${conta.nome})`,
        mudancas: [
          { campo: 'nome', antes: null, depois: nome },
          { campo: 'objetivo', antes: null, depois: entrada.objetivo },
          { campo: 'orçamento diário', antes: null, depois: dinheiro(conta.moeda, entrada.orcamentoDiario) },
          { campo: 'status', antes: null, depois: 'pausada' },
        ],
        impactoFinanceiro: { moeda: conta.moeda, antesPorDia: null, depoisPorDia: entrada.orcamentoDiario },
        avisos: ['A campanha nasce pausada e só gasta depois de ser ativada.', ...avisos],
        validadaNaPlataforma: true,
        podeAumentarGasto: true,
      });
    },

    async aplicarCriarCampanha(escopo: Escopo, entrada: EntradaDeCriacao): Promise<Result<ResultadoAplicado, Failure>> {
      if (!escopo.ator) return err(SEM_USUARIO);
      const plano = await planejarCriacao(escopo, entrada);
      if (!plano.ok) return plano;
      const { preparo, nome } = plano.value;
      const { conta, credencial, cliente } = preparo;
      const criada = escritaConcluida(await cliente.criarCampanha(conta, credencial, { nome, objetivo: entrada.objetivo, orcamentoDiario: entrada.orcamentoDiario }, { validarSomente: false }));
      if (!criada.ok) return criada;
      const auditoriaRegistrada = await registrar(escopo, conta, 'midia.campanha.criada', {
        campanhaId: criada.value.id,
        objetivo: entrada.objetivo,
        orcamentoDiario: entrada.orcamentoDiario,
        moeda: conta.moeda,
        status: 'pausada',
      });
      return ok({ aplicado: true, auditoriaRegistrada, campanhaId: criada.value.id, status: 'pausada' });
    },
  };
}
