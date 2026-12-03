import { z } from 'zod';
import type { AuditRecorder } from '@/modules/audit/application/auditRecorder';
import { registrarSemFalhar } from '@/modules/audit/application/registrarSemFalhar';
import type { Ator } from '@/modules/audit/domain/actor';
import type { AuditEvent } from '@/modules/audit/domain/auditEvent';
import { canOperate, type MemberRole } from '@/modules/identity/domain/user';
import { SEM_MODELO_CONFIGURADO, type Executor, type FalhaDoModelo } from '@/modules/ia/application/execucao';
import { MENSAGEM_DO_BLOQUEIO } from '@/modules/ia/domain/modelos';
import { PESQUISA_DE_MERCADO } from '@/modules/ia/domain/tarefasInternas';
import { failure, type Failure } from '@/shared/result/failure';
import { err, ok, type Result } from '@/shared/result/result';
import type { IdentidadeDoWorker } from '@/modules/brain/application/portas';
import { SEM_COLETA, type ColetorDeSinais } from './coletor.ts';
import {
  DOMINIOS_BLOQUEADOS,
  LENTES,
  LIMITES_DO_ACHADO,
  ancorarAchados,
  classeDaFonte,
  corroborarAchados,
  dataDoSinalPorUrl,
  derivarConsultas,
  dominioDoVeiculoPorUrl,
  ehLente,
  ehPaginaDeHashtag,
  normalizarUrlDaFonte,
  notaDaFonte,
  sinaisParaOBriefing,
  consolidarSinais,
  montarBriefingPublico,
  nivelDaLente,
  urlDeDominioBloqueado,
  validarAchado,
  validoAte,
  type Achado,
  type Lente,
} from '../domain/index.ts';
import type {
  EscopoDeMercado,
  EstadoFinal,
  LenteProcessada,
  MercadoRepository,
  RecusaDaSolicitacao,
} from '../infrastructure/mercadoRepository.ts';
import type { AchadoDoDossie, ConfiguracaoDePesquisa, ExecucaoDePesquisa, NovoAchado } from '../infrastructure/mercadoSql.ts';

export const MAXIMO_DE_BUSCAS_POR_LENTE = 5;
export const LEASE_DA_PESQUISA_MS = 300_000;
export const ORCAMENTO_TOTAL_DO_AVANCO_MS = 240_000;
export const MARGEM_PARA_NOVA_LENTE_MS = 230_000;
export const MAXIMO_DE_PASSOS_POR_EXECUCAO = 6;
export const PRAZO_DA_COLETA_MS = 110_000;
export const LIMITE_PADRAO_DE_PESQUISAS = 5;
export const LIMITE_MAXIMO_DE_PESQUISAS = 20;
const FUSO_DO_PRODUTO = 'America/Sao_Paulo';
const MILISSEGUNDOS_POR_DIA = 86_400_000;
const CLASSES_DETERMINISTICAS = ['22', '23', '42'];

export const AvancarPesquisasSchema = z.strictObject({
  limite: z.number().int().min(1).max(LIMITE_MAXIMO_DE_PESQUISAS).default(LIMITE_PADRAO_DE_PESQUISAS),
  passosPorExecucao: z.number().int().min(1).max(MAXIMO_DE_PASSOS_POR_EXECUCAO).default(1),
});
export const MAXIMO_DE_PASSOS_NA_ROTA = 1;
export const AvancarPesquisasDaRotaSchema = z.strictObject({
  limite: z.number().int().min(1).max(LIMITE_MAXIMO_DE_PESQUISAS).default(LIMITE_PADRAO_DE_PESQUISAS),
  passosPorExecucao: z.number().int().min(1).max(MAXIMO_DE_PASSOS_NA_ROTA).default(1),
});
export type EntradaDeAvancarPesquisas = z.input<typeof AvancarPesquisasSchema>;

export type ComandoDeMercado = EscopoDeMercado & { readonly papelDeQuemAge: MemberRole };

export type ResumoDoAvanco = {
  readonly encontradas: number;
  readonly reivindicadas: number;
  readonly passos: number;
  readonly concluidas: number;
  readonly parciais: number;
  readonly falhas: number;
  readonly perdidas: number;
  readonly codigos: Readonly<Record<string, number>>;
};

export type DossieDoCliente = {
  readonly achados: readonly AchadoDoDossie[];
  readonly ultimaExecucao: ExecucaoDePesquisa | null;
  readonly pesquisaLigada: boolean;
};

export type PesquisadorService = {
  solicitarPesquisa(comando: ComandoDeMercado & { readonly lentes?: unknown }, ator: Ator): Promise<Result<ExecucaoDePesquisa, Failure>>;
  avancarPesquisa(entrada: EntradaDeAvancarPesquisas, worker: IdentidadeDoWorker): Promise<Result<ResumoDoAvanco, Failure>>;
  listarAchados(escopo: EscopoDeMercado): Promise<Result<DossieDoCliente, Failure>>;
  arquivarAchado(comando: ComandoDeMercado & { readonly achadoId: unknown }, ator: Ator): Promise<Result<AchadoDoDossie, Failure>>;
};

export type DependenciasDoPesquisador = {
  readonly repositorio: MercadoRepository;
  readonly executor: Pick<Executor, 'executar'>;
  readonly coletor?: ColetorDeSinais;
  readonly audit: AuditRecorder;
  readonly relogio?: () => Date;
  readonly avisar?: (evento: string, dados: Record<string, unknown>) => void;
  readonly orcamentoTotalMs?: number;
  readonly leaseMs?: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const semPermissao = (): Failure => failure('forbidden', 'Seu papel não permite pesquisar nem arquivar achados de mercado deste cliente.');

const RECUSAS_DA_SOLICITACAO: Readonly<Record<RecusaDaSolicitacao, Failure>> = {
  cliente_inexistente: failure('not_found', 'Cliente não encontrado.'),
  desligada: failure('forbidden', 'A pesquisa de mercado está desligada para esta organização. O owner ou admin pode ligá-la na área de IA. Quem tem acesso restrito a alguns clientes não enxerga essa configuração e vê a pesquisa como desligada.'),
  ja_em_andamento: failure('conflict', 'Já há uma pesquisa de mercado pendente ou em andamento para este cliente.'),
  teto_do_dia: failure('rate_limited', 'A organização atingiu o teto diário de dossiês de mercado.'),
};

function validarEscopo(escopo: EscopoDeMercado): Failure | null {
  if (typeof escopo.organizationId !== 'string' || !UUID.test(escopo.organizationId)) return failure('validation', 'Organização inválida.');
  if (typeof escopo.clientId !== 'string' || !UUID.test(escopo.clientId)) return failure('validation', 'Cliente inválido.');
  return null;
}

function escolherLentes(bruto: unknown): Result<readonly Lente[], Failure> {
  if (bruto === undefined) return ok(LENTES);
  if (!Array.isArray(bruto) || bruto.length === 0 || bruto.length > LENTES.length) return err(failure('validation', 'Escolha de uma a seis lentes de pesquisa.'));
  const lentes: Lente[] = [];
  for (const item of bruto) {
    if (!ehLente(item)) return err(failure('validation', 'Lente de pesquisa inválida.'));
    if (!lentes.includes(item)) lentes.push(item);
  }
  return ok(LENTES.filter((lente) => lentes.includes(lente)));
}

function codigosDoErro(erro: unknown, profundidade = 0): string[] {
  if (typeof erro !== 'object' || erro === null || profundidade > 4) return [];
  const { code, cause } = erro as { code?: unknown; cause?: unknown };
  return [...(typeof code === 'string' ? [code] : []), ...codigosDoErro(cause, profundidade + 1)];
}

const erroDeterministico = (erro: unknown): boolean =>
  codigosDoErro(erro).some((codigo) => /^[0-9A-Z]{5}$/.test(codigo) && CLASSES_DETERMINISTICAS.includes(codigo.slice(0, 2)));

const classeDoErro = (erro: unknown): string => (erro instanceof Error ? erro.constructor.name : typeof erro);

const MENSAGENS_DE_TETO_DE_IA: readonly string[] = [MENSAGEM_DO_BLOQUEIO.teto_de_chamadas, MENSAGEM_DO_BLOQUEIO.teto_de_tokens];
const SAIDA_FORA_DO_FORMATO = /^O modelo devolveu uma resposta fora do formato esperado/;
const SEM_BUSCA_NO_FORNECEDOR = /não suporta busca na web/;
const SAIDA_TRUNCADA = /\[saida:truncada\]/;
const TEMPO_ESGOTADO = /passou do tempo máximo/;

export type FalhaClassificada = { readonly codigo: string; readonly daExecucao: boolean };

export function classificarFalhaDoExecutor(falha: Failure): FalhaClassificada {
  if (falha.code === 'unavailable' && falha.message === SEM_MODELO_CONFIGURADO.message) return { codigo: 'sem_modelo', daExecucao: true };
  if (falha.code === 'unavailable' && SEM_BUSCA_NO_FORNECEDOR.test(falha.message)) return { codigo: 'busca_nao_suportada', daExecucao: true };
  if (falha.code === 'forbidden') {
    return { codigo: falha.message === MENSAGEM_DO_BLOQUEIO.desligada ? 'ia_desligada' : 'fornecedor_desligado', daExecucao: true };
  }
  if (falha.code === 'rate_limited' && MENSAGENS_DE_TETO_DE_IA.includes(falha.message)) return { codigo: 'teto_diario_de_ia', daExecucao: true };
  if (falha.code === 'unauthorized' || falha.code === 'not_found') return { codigo: 'chave_ou_modelo_recusado', daExecucao: true };
  if (falha.code === 'validation') {
    if (!SAIDA_FORA_DO_FORMATO.test(falha.message)) return { codigo: 'pedido_invalido', daExecucao: true };
    return { codigo: SAIDA_TRUNCADA.test(falha.message) ? 'saida_truncada' : CODIGO_SAIDA_INVALIDA, daExecucao: false };
  }
  if (falha.code === 'unavailable' && TEMPO_ESGOTADO.test(falha.message)) return { codigo: 'tempo_esgotado', daExecucao: false };
  if (falha.code === 'rate_limited') return { codigo: 'fornecedor_limitou', daExecucao: false };
  return { codigo: 'falha_do_fornecedor', daExecucao: false };
}

function diaDoProduto(instante: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO_DO_PRODUTO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instante);
}

const dataIso = (instante: Date): string => instante.toISOString().slice(0, 10);

function motivoDeParada(execucao: ExecucaoDePesquisa, configuracao: ConfiguracaoDePesquisa): string | null {
  if (!configuracao.ligada) return 'pesquisa_desligada';
  if (execucao.buscas >= configuracao.maxBuscasPorDossie) return 'teto_de_buscas';
  if (execucao.tokensEntrada + execucao.tokensSaida >= configuracao.maxTokensPorDossie) return 'teto_de_tokens';
  return null;
}

const lentesRestantes = (execucao: ExecucaoDePesquisa): readonly Lente[] =>
  execucao.lentes.filter((lente) => !execucao.lentesConcluidas.includes(lente) && !execucao.lentesComFalha.includes(lente));

function desfechoDeTermino(execucao: ExecucaoDePesquisa): { readonly estado: EstadoFinal; readonly erro: string | null } {
  if (execucao.lentesComFalha.length === 0) return { estado: 'concluida', erro: null };
  return { estado: execucao.lentesConcluidas.length === 0 ? 'falhou' : 'parcial', erro: execucao.erroDeLente ?? 'lente_falhou' };
}

const CODIGO_DA_RECUSA_DA_REIVINDICACAO = {
  desligada: 'pesquisa_desligada',
  teto_do_dia: 'teto_de_dossies_do_dia',
  tentativas_esgotadas: 'tentativas_esgotadas',
} as const;

type UsoDaLente = { readonly buscas: number; readonly tokensEntrada: number; readonly tokensSaida: number };

export const CODIGO_SEM_FONTE_VERIFICAVEL = 'sem_fonte_verificavel';
export const CODIGO_SEM_BUSCA_REALIZADA = 'sem_busca_realizada';
const CODIGO_SAIDA_INVALIDA = 'saida_invalida';

const SEM_USO_NA_LENTE: UsoDaLente = { buscas: 0, tokensEntrada: 0, tokensSaida: 0 };

function usoDaFalha(falha: FalhaDoModelo): UsoDaLente {
  const uso = falha.uso;
  if (uso === undefined) return SEM_USO_NA_LENTE;
  return { buscas: uso.buscas ?? 0, tokensEntrada: uso.tokensDeEntrada, tokensSaida: uso.tokensDeSaida };
}

const usoDaLenteProcessada = (lente: LenteProcessada): UsoDaLente => ({ buscas: lente.buscas, tokensEntrada: lente.tokensEntrada, tokensSaida: lente.tokensSaida });

type ResultadoDaLente =
  | { readonly tipo: 'gravar'; readonly lente: LenteProcessada }
  | { readonly tipo: 'parar'; readonly codigo: string; readonly uso: UsoDaLente };

export function createPesquisadorService(dependencias: DependenciasDoPesquisador): PesquisadorService {
  const { repositorio, executor, audit } = dependencias;
  const coletor = dependencias.coletor;
  const relogio = dependencias.relogio ?? (() => new Date());
  const avisar = dependencias.avisar ?? (() => undefined);
  const orcamentoTotalMs = dependencias.orcamentoTotalMs ?? ORCAMENTO_TOTAL_DO_AVANCO_MS;
  const leaseMs = dependencias.leaseMs ?? LEASE_DA_PESQUISA_MS;
  const auditar = (evento: AuditEvent) => registrarSemFalhar(audit, { targetType: 'market_research_run', ...evento });

  function barrar(comando: ComandoDeMercado): Failure | null {
    const invalido = validarEscopo(comando);
    if (invalido) return invalido;
    return canOperate(comando.papelDeQuemAge) ? null : semPermissao();
  }

  function paraNovoAchado(entrada: { readonly achado: Achado; readonly dominio: string; readonly classe: NovoAchado['classeDaFonte']; readonly nota: NovoAchado['nota'] }, lente: Lente, observadoEm: string, validade: string): NovoAchado {
    const { achado } = entrada;
    return {
      lente,
      nivel: nivelDaLente(lente),
      tipo: achado.tipo,
      entidade: achado.entidade,
      titulo: achado.titulo,
      resumo: achado.resumo,
      trecho: achado.trecho,
      fonteUrl: achado.fonte_url,
      fonteNome: achado.fonte_nome,
      fonteDominio: entrada.dominio,
      classeDaFonte: entrada.classe,
      publicadoEm: achado.publicado_em,
      observadoEm,
      validoAte: validade,
      nota: entrada.nota,
    };
  }

  async function pesquisarLente(execucao: ExecucaoDePesquisa, lente: Lente, configuracao: ConfiguracaoDePesquisa): Promise<ResultadoDaLente> {
    const cliente = await repositorio.lerClientePublico({ organizationId: execucao.organizationId, clientId: execucao.clientId });
    if (cliente === null) return { tipo: 'parar', codigo: 'cliente_indisponivel', uso: SEM_USO_NA_LENTE };

    const agoraDaColeta = relogio();
    const hojeDaColeta = diaDoProduto(agoraDaColeta);
    const consultas = derivarConsultas(montarBriefingPublico(cliente, lente).dados, lente, agoraDaColeta);
    const coleta = coletor === undefined ? SEM_COLETA : await coletor.coletar({ organizationId: execucao.organizationId, clientId: execucao.clientId, execucaoId: execucao.id, lente, consultas, hoje: hojeDaColeta, sinal: AbortSignal.timeout(PRAZO_DA_COLETA_MS) }).catch(() => ({ ...SEM_COLETA, falhas: ['coletor:erro'] }));
    const sinais = consolidarSinais(coleta.sinais);
    if (coleta.falhas.length > 0 || coleta.corridasPagas > 0) {
      avisar('market.pesquisa.coleta', { execucaoId: execucao.id, lente, sinais: sinais.length, corridasPagas: coleta.corridasPagas, falhas: coleta.falhas });
    }
    const briefing = montarBriefingPublico(cliente, lente, sinaisParaOBriefing(sinais));
    const restante = configuracao.maxBuscasPorDossie - execucao.buscas;
    const resposta = await executor.executar({
      organizationId: execucao.organizationId,
      tarefa: PESQUISA_DE_MERCADO,
      dados: briefing.dados,
      instrucaoFinal: briefing.sistema,
      requestId: `pesquisa:${execucao.id}:${lente}`,
      buscaNaWeb: {
        maxBuscas: Math.max(1, Math.min(restante, MAXIMO_DE_BUSCAS_POR_LENTE)),
        dominiosBloqueados: DOMINIOS_BLOQUEADOS,
        fontesDeApoio: sinaisParaOBriefing(sinais).map((sinal) => ({ url: sinal.url, titulo: sinal.titulo })),
      },
    });

    const comFalha = (uso: UsoDaLente, codigoDaFalha?: string): ResultadoDaLente => ({
      tipo: 'gravar',
      lente: { lente, achados: [], descartadosSemFonte: 0, descartadosPessoa: 0, descartadosInvalidos: 0, falhou: true, ...(codigoDaFalha === undefined ? {} : { codigoDaFalha }), ...uso },
    });
    if (!resposta.ok) {
      const classificada = classificarFalhaDoExecutor(resposta.error);
      avisar('market.pesquisa.lente_falhou', { execucaoId: execucao.id, lente, codigo: classificada.codigo });
      const usoParcial = usoDaFalha(resposta.error);
      return classificada.daExecucao ? { tipo: 'parar', codigo: classificada.codigo, uso: usoParcial } : comFalha(usoParcial, classificada.codigo);
    }

    const { saida, uso, fontes } = resposta.value;
    const medidos = { buscas: uso.buscas ?? 0, tokensEntrada: uso.tokensDeEntrada, tokensSaida: uso.tokensDeSaida };
    const brutos: unknown = (saida as Record<string, unknown>)['achados'];
    const semAchadoNenhum = Array.isArray(brutos) && brutos.length === 0;
    if (medidos.buscas === 0 && (sinais.length === 0 || semAchadoNenhum)) {
      avisar('market.pesquisa.lente_falhou', { execucaoId: execucao.id, lente, codigo: CODIGO_SEM_BUSCA_REALIZADA });
      return comFalha(medidos, CODIGO_SEM_BUSCA_REALIZADA);
    }
    if (!Array.isArray(brutos)) return comFalha(medidos, CODIGO_SAIDA_INVALIDA);
    if ((fontes ?? []).length === 0 && sinais.length === 0) {
      avisar('market.pesquisa.lente_falhou', { execucaoId: execucao.id, lente, codigo: CODIGO_SEM_FONTE_VERIFICAVEL });
      return comFalha(medidos, CODIGO_SEM_FONTE_VERIFICAVEL);
    }

    const agora = relogio();
    const observadoEm = diaDoProduto(agora);
    const validade = dataIso(validoAte(new Date(`${observadoEm}T00:00:00Z`), configuracao.ttlDias));

    const validos: Achado[] = [];
    let descartadosPessoa = 0;
    let descartadosInvalidos = 0;
    for (const bruto of brutos.slice(0, LIMITES_DO_ACHADO.achadosPorLente)) {
      const validacao = validarAchado(bruto, lente, { hoje: observadoEm });
      if (validacao.ok) validos.push(validacao.value);
      else if (Object.values(validacao.error.details ?? {}).some((mensagem) => /pessoa/.test(mensagem))) descartadosPessoa += 1;
      else descartadosInvalidos += 1;
    }

    const permitidos = validos.filter((achado) => ehPaginaDeHashtag(achado.fonte_url) || !urlDeDominioBloqueado(achado.fonte_url));
    const bloqueados = validos.length - permitidos.length;
    const { aceitos, descartadosSemFonte, descartadosInvalidos: invalidosNaFonte } = ancorarAchados({
      achados: permitidos,
      fontesConsultadas: [...(fontes ?? []).map((fonte) => fonte.url), ...sinais.map((sinal) => sinal.url)],
    });
    const fontesDoFornecedor = new Set((fontes ?? []).map((fonte) => normalizarUrlDaFonte(fonte.url) ?? fonte.url));
    const dominioDoVeiculo = dominioDoVeiculoPorUrl(sinais);
    const dataDaColeta = dataDoSinalPorUrl(sinais);

    const comDataDaColeta = aceitos.map((achado) => {
      const dataColetada = dataDaColeta.get(normalizarUrlDaFonte(achado.fonte_url) ?? achado.fonte_url);
      return { ...achado, lente, ...(dataColetada === undefined ? {} : { publicado_em: dataColetada }) };
    });
    const achados = corroborarAchados(comDataDaColeta).map((item) => {
      const dominioColetado = dominioDoVeiculo.get(normalizarUrlDaFonte(item.achado.fonte_url) ?? item.achado.fonte_url);
      const dominio = dominioColetado ?? item.dominio;
      const classe = dominioColetado === undefined ? item.classe : classeDaFonte(dominioColetado);
      const notaBase = dominioColetado === undefined ? item.nota : notaDaFonte({ classe, temDataDePublicacao: item.achado.publicado_em !== undefined, corroboracoes: item.corroboracoes });
      const soNoSinal = !fontesDoFornecedor.has(normalizarUrlDaFonte(item.achado.fonte_url) ?? item.achado.fonte_url);
      const nota = soNoSinal && (notaBase === 'A' || notaBase === 'B') ? 'C' : notaBase;
      return paraNovoAchado({ achado: item.achado, dominio, classe, nota }, lente, observadoEm, validade);
    });
    return {
      tipo: 'gravar',
      lente: { lente, achados, descartadosSemFonte: descartadosSemFonte.length + bloqueados, descartadosPessoa, descartadosInvalidos: descartadosInvalidos + invalidosNaFonte.length, falhou: false, ...medidos },
    };
  }

  async function encerrar(execucao: ExecucaoDePesquisa, estado: EstadoFinal, erro: string | null, worker: IdentidadeDoWorker, uso?: UsoDaLente): Promise<ExecucaoDePesquisa | null> {
    const encerrada = await repositorio.encerrar(execucao.organizationId, execucao.id, estado, erro, uso);
    if (encerrada === null) return null;
    await auditar({
      organizationId: execucao.organizationId,
      actorType: 'worker',
      actorId: worker.callerFingerprint,
      action: 'market.pesquisa.avancar',
      targetId: execucao.id,
      requestId: worker.requestId,
      sourceIp: worker.sourceIp,
      metadata: {
        clientId: execucao.clientId,
        etapa: 'encerrada',
        estado,
        erro,
        lentesConcluidas: encerrada.lentesConcluidas.length,
        lentesComFalha: encerrada.lentesComFalha.length,
        buscas: encerrada.buscas,
        achados: encerrada.achados,
        descartadosSemFonte: encerrada.descartadosSemFonte,
        descartadosPessoa: encerrada.descartadosPessoa,
        descartadosInvalidos: encerrada.descartadosInvalidos,
      },
    });
    return encerrada;
  }

  function terminoPorParada(execucao: ExecucaoDePesquisa, codigo: string): { readonly estado: EstadoFinal; readonly erro: string } {
    const comProgresso = execucao.lentesConcluidas.length > 0 || codigo === 'teto_de_buscas' || codigo === 'teto_de_tokens';
    return { estado: comProgresso ? 'parcial' : 'falhou', erro: codigo };
  }

  async function processar(pendente: { readonly organizationId: string; readonly id: string }, passosMaximos: number, worker: IdentidadeDoWorker, inicio: number, resumo: Contadores, medicao: { uso: UsoDaLente }): Promise<void> {
    const reivindicada = await repositorio.reivindicar(pendente.organizationId, pendente.id, { leaseMs });
    if (reivindicada === null) {
      resumo.perdidas += 1;
      return;
    }
    if (reivindicada.tipo === 'recusada') {
      resumo.reivindicadas += 1;
      resumo.falhas += 1;
      somar(resumo.codigos, CODIGO_DA_RECUSA_DA_REIVINDICACAO[reivindicada.motivo]);
      return;
    }
    resumo.reivindicadas += 1;
    let execucao = reivindicada.execucao;

    for (let passo = 0; passo < passosMaximos; passo += 1) {
      if (passo > 0 && orcamentoTotalMs - (relogio().getTime() - inicio) < MARGEM_PARA_NOVA_LENTE_MS) break;
      const restantes = lentesRestantes(execucao);
      const proxima = restantes[0];
      if (proxima === undefined) {
        const termino = desfechoDeTermino(execucao);
        await encerrar(execucao, termino.estado, termino.erro, worker);
        contarTermino(resumo, termino.estado, termino.erro);
        return;
      }

      const configuracao = await repositorio.lerConfiguracao(execucao.organizationId);
      const parada = motivoDeParada(execucao, configuracao);
      if (parada !== null) {
        const termino = terminoPorParada(execucao, parada);
        await encerrar(execucao, termino.estado, termino.erro, worker);
        contarTermino(resumo, termino.estado, termino.erro);
        return;
      }

      const resultado = await pesquisarLente(execucao, proxima, configuracao);
      if (resultado.tipo === 'parar') {
        const termino = terminoPorParada(execucao, resultado.codigo);
        await encerrar(execucao, termino.estado, termino.erro, worker, resultado.uso);
        contarTermino(resumo, termino.estado, termino.erro);
        return;
      }

      medicao.uso = usoDaLenteProcessada(resultado.lente);
      const gravado = await repositorio.gravarLente(execucao.organizationId, execucao.id, resultado.lente, { leaseMs });
      if (gravado === null) return;
      medicao.uso = SEM_USO_NA_LENTE;
      resumo.passos += 1;
      execucao = gravado.execucao;
      await auditar({
        organizationId: execucao.organizationId,
        actorType: 'worker',
        actorId: worker.callerFingerprint,
        action: 'market.pesquisa.avancar',
        targetId: execucao.id,
        requestId: worker.requestId,
        sourceIp: worker.sourceIp,
        metadata: {
          clientId: execucao.clientId,
          etapa: 'lente',
          lente: resultado.lente.lente,
          falhou: resultado.lente.falhou,
          criados: gravado.criados,
          repetidos: gravado.repetidos,
          recusadosPeloBanco: gravado.recusadosPeloBanco,
          descartadosSemFonte: resultado.lente.descartadosSemFonte,
          descartadosPessoa: resultado.lente.descartadosPessoa,
          descartadosInvalidos: resultado.lente.descartadosInvalidos + gravado.recusadosPeloBanco,
          ...(resultado.lente.codigoDaFalha === undefined ? {} : { codigoDaFalha: resultado.lente.codigoDaFalha }),
          buscas: resultado.lente.buscas,
          tokensEntrada: resultado.lente.tokensEntrada,
          tokensSaida: resultado.lente.tokensSaida,
        },
      });

      if (lentesRestantes(execucao).length === 0) {
        const termino = desfechoDeTermino(execucao);
        await encerrar(execucao, termino.estado, termino.erro, worker);
        contarTermino(resumo, termino.estado, termino.erro);
        return;
      }
    }
    await repositorio.liberarTrava(execucao.organizationId, execucao.id);
  }

  return {
    async solicitarPesquisa(comando, ator) {
      const barreira = barrar(comando);
      if (barreira) return err(barreira);
      const lentes = escolherLentes(comando.lentes);
      if (!lentes.ok) return lentes;
      const solicitada = await repositorio.solicitar(comando, lentes.value);
      if (!solicitada.ok) return err(RECUSAS_DA_SOLICITACAO[solicitada.motivo]);
      await auditar({
        organizationId: comando.organizationId,
        actorType: 'user',
        actorId: ator.userId,
        action: 'market.pesquisa.solicitar',
        targetId: solicitada.execucao.id,
        requestId: ator.requestId,
        sourceIp: ator.sourceIp,
        metadata: { clientId: comando.clientId, versao: solicitada.execucao.versao, lentes: lentes.value.length },
      });
      return ok(solicitada.execucao);
    },

    async avancarPesquisa(entrada, worker) {
      const inicio = relogio().getTime();
      const passosMaximos = Math.min(Math.max(entrada.passosPorExecucao ?? 1, 1), MAXIMO_DE_PASSOS_POR_EXECUCAO);
      let pendentes;
      try {
        pendentes = await repositorio.descobrirPendentes(entrada.limite ?? LIMITE_PADRAO_DE_PESQUISAS);
      } catch (erro) {
        avisar('market.pesquisa.descoberta_falhou', { erro: classeDoErro(erro) });
        return err(failure('unavailable', 'Não foi possível listar as pesquisas de mercado pendentes.'));
      }
      const resumo: Contadores = { reivindicadas: 0, passos: 0, concluidas: 0, parciais: 0, falhas: 0, perdidas: 0, codigos: {} };
      for (const pendente of pendentes) {
        const restanteDoOrcamento = orcamentoTotalMs - (relogio().getTime() - inicio);
        if (restanteDoOrcamento <= 0) break;
        if (resumo.reivindicadas > 0 && restanteDoOrcamento < MARGEM_PARA_NOVA_LENTE_MS) break;
        const medicao = { uso: SEM_USO_NA_LENTE };
        try {
          await processar(pendente, passosMaximos, worker, inicio, resumo, medicao);
        } catch (erro) {
          resumo.falhas += 1;
          somar(resumo.codigos, 'excecao');
          avisar('market.pesquisa.excecao', { erro: classeDoErro(erro), organizationId: pendente.organizationId, execucaoId: pendente.id });
          if (erroDeterministico(erro)) {
            await repositorio.encerrar(pendente.organizationId, pendente.id, 'falhou', 'interno', medicao.uso).catch(() => null);
          }
        }
      }
      return ok({ encontradas: pendentes.length, ...resumo });
    },

    async listarAchados(escopo) {
      const invalido = validarEscopo(escopo);
      if (invalido) return err(invalido);
      const [achados, ultimaExecucao, configuracao] = await Promise.all([
        repositorio.listarAchados(escopo),
        repositorio.ultimaExecucao(escopo),
        repositorio.lerConfiguracao(escopo.organizationId),
      ]);
      return ok({ achados, ultimaExecucao, pesquisaLigada: configuracao.ligada });
    },

    async arquivarAchado(comando, ator) {
      const barreira = barrar(comando);
      if (barreira) return err(barreira);
      if (typeof comando.achadoId !== 'string' || !UUID.test(comando.achadoId)) return err(failure('validation', 'Achado inválido.'));
      const arquivado = await repositorio.arquivarAchado(comando, comando.achadoId);
      if (!arquivado) return err(failure('not_found', 'Achado não encontrado ou já arquivado.'));
      await auditar({
        organizationId: comando.organizationId,
        actorType: 'user',
        actorId: ator.userId,
        action: 'market.achado.arquivar',
        targetType: 'client_market_finding',
        targetId: arquivado.id,
        requestId: ator.requestId,
        sourceIp: ator.sourceIp,
        metadata: { clientId: comando.clientId },
      });
      return ok(arquivado);
    },
  };
}

type Contadores = {
  reivindicadas: number;
  passos: number;
  concluidas: number;
  parciais: number;
  falhas: number;
  perdidas: number;
  codigos: Record<string, number>;
};

function somar(codigos: Record<string, number>, codigo: string): void {
  codigos[codigo] = (codigos[codigo] ?? 0) + 1;
}

function contarTermino(resumo: Contadores, estado: EstadoFinal, erro: string | null): void {
  if (estado === 'concluida') resumo.concluidas += 1;
  else if (estado === 'parcial') resumo.parciais += 1;
  else resumo.falhas += 1;
  if (erro !== null) somar(resumo.codigos, erro);
}
