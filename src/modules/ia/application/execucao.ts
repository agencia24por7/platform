import type { z } from 'zod';
import { failure, type Failure } from '@/shared/result/failure';
import { err, type Result } from '@/shared/result/result';
import { executarFerramenta, type EscopoDoAgente, type RegistroDeFerramentas } from '../domain/ferramenta.ts';
import { createHash } from 'node:crypto';
import { AGENTE_CONVERSACIONAL, type MensagemDaConversa } from '../domain/conversa.ts';
import { RESERVA_DE_SAIDA_POR_PASSO, entradaDoUsuario, ferramentasValemParaOFornecedor, instrucaoDoSistema, prefixoEstavelDaEntrada, type Fornecedor, type Orcamento, type Raciocinio, type Tarefa } from '../domain/tarefa.ts';

export type ModeloResolvido = {
  readonly fornecedor: Fornecedor;
  readonly modelo: string;
  readonly chave: string;
};

export type ModeloEscolhido = {
  readonly fornecedor: Fornecedor;
  readonly modelo: string;
  abrirChave(): Promise<Result<string, Failure>>;
};

export type ResolvedorDeModelo = (organizationId: string, tarefa: string) => Promise<Result<ModeloEscolhido, Failure>>;

export type Uso = {
  readonly tokensDeEntrada: number;
  readonly tokensDeEntradaEmCache: number;
  readonly tokensDeSaida: number;
  readonly passos: number;
  readonly buscas?: number;
};

export type BuscaNaWeb = {
  readonly maxBuscas: number;
  readonly dominiosBloqueados?: readonly string[];
  readonly fontesDeApoio?: readonly FonteConsultada[];
};

export type FonteConsultada = { readonly url: string; readonly titulo?: string };

export type FerramentaDoPedido = {
  readonly nome: string;
  readonly descricao: string;
  readonly entrada: z.ZodType<unknown>;
  executar(entrada: unknown): Promise<unknown>;
};

export type PedidoAoModelo<S> = {
  readonly modelo: ModeloResolvido;
  readonly sistema: string;
  readonly dados: string;
  readonly saida: z.ZodType<S>;
  readonly orcamento: Orcamento;
  readonly ferramentas: readonly FerramentaDoPedido[];
  readonly raciocinio?: Raciocinio;
  readonly prefixoEstavel?: number;
  readonly chaveDeCache?: string;
  readonly buscaNaWeb?: BuscaNaWeb;
};

export type TelemetriaDaChamada = {
  readonly caminho: 'estruturado' | 'estruturado_relaxado' | 'json_livre' | 'busca_na_web';
  readonly finishReason: string;
  readonly tokensDeSaida: number;
  readonly recusaDoEsquema?: 'schema' | 'constraint' | 'too many states';
  readonly statusHttp?: number;
  readonly tipoDoErro?: 'APICallError' | 'NoOutputGeneratedError' | 'RetryError' | 'TimeoutError' | 'AbortError' | 'desconhecido';
};

export type FalhaDoModelo = Failure & { readonly uso?: Uso };

export type RespostaDoModelo<S> = { readonly saida: S; readonly uso: Uso; readonly telemetria?: TelemetriaDaChamada; readonly fontes?: readonly FonteConsultada[] };

export type PortaDeModelo = {
  gerar<S>(pedido: PedidoAoModelo<S>): Promise<Result<RespostaDoModelo<S>, FalhaDoModelo>>;
};

export type PedidoDeConversaAoModelo = {
  readonly modelo: ModeloResolvido;
  readonly sistema: string;
  readonly mensagens: readonly MensagemDaConversa[];
  readonly ferramentas: readonly FerramentaDoPedido[];
  readonly orcamento: Orcamento;
  readonly raciocinio?: Raciocinio;
  readonly sinal?: AbortSignal;
};

export type RespostaDaConversa = { readonly texto: string; readonly uso: Uso; readonly encerradaPor: string };

export type PortaDeConversa = {
  conversar(pedido: PedidoDeConversaAoModelo): Promise<Result<RespostaDaConversa, FalhaDoModelo>>;
};

export type PedidoDeConversa = {
  readonly organizationId: string;
  readonly requestId: string;
  readonly instrucao: string;
  readonly mensagens: readonly MensagemDaConversa[];
  readonly ferramentas: readonly FerramentaDoPedido[];
  readonly sinal?: AbortSignal;
};

export type Reserva = {
  readonly organizationId: string;
  readonly tarefa: string;
  readonly fornecedor: Fornecedor;
  readonly modelo: string;
  readonly tokensReservados: number;
  readonly requestId: string;
};

export type Desfecho = {
  readonly resultado: 'ok' | Failure['code'];
  readonly uso: Uso;
  readonly duracaoMs: number;
};

export type LivroDeUso = {
  reservar(reserva: Reserva): Promise<Result<string, Failure>>;
  concluir(organizationId: string, reservaId: string, desfecho: Desfecho): Promise<void>;
};

export type PedidoDeExecucao<S> = {
  readonly organizationId: string;
  readonly tarefa: Tarefa<S>;
  readonly dados: unknown;
  readonly requestId: string;
  readonly agente?: EscopoDoAgente;
  readonly instrucaoFinal?: string;
  readonly prefixoEstavelDosDados?: number;
  readonly buscaNaWeb?: BuscaNaWeb;
};

export type DependenciasDaExecucao = {
  readonly resolver: ResolvedorDeModelo;
  readonly porta: PortaDeModelo & Partial<PortaDeConversa>;
  readonly registro: RegistroDeFerramentas;
  readonly fornecedores: readonly Fornecedor[];
  readonly livro: LivroDeUso;
  readonly avisar?: (evento: string, dados: Record<string, unknown>) => void;
  readonly relogio?: () => number;
};

export type Executor = {
  executar<S>(pedido: PedidoDeExecucao<S>): Promise<Result<RespostaDoModelo<S>, FalhaDoModelo>>;
  conversar(pedido: PedidoDeConversa): Promise<Result<RespostaDaConversa, FalhaDoModelo>>;
};

const CONVERSA_INDISPONIVEL = failure('unavailable', 'Esta instalação não tem o modo conversa da camada de IA.');
const CONVERSA_VAZIA = failure('validation', 'A conversa precisa terminar com uma mensagem do usuário.');

const SEM_USO: Uso = { tokensDeEntrada: 0, tokensDeEntradaEmCache: 0, tokensDeSaida: 0, passos: 0 };
const FORNECEDOR_DESLIGADO = failure('forbidden', 'O fornecedor de modelo desta tarefa não está habilitado na plataforma.');
const CHAVE_NAO_ABRIU = failure('unavailable', 'A chave do fornecedor não pôde ser aberta agora.');
const BUSCA_NAO_PERMITIDA = failure('validation', 'Esta tarefa de IA não tem permissão para buscar na web.');
const BUSCA_INVALIDA = failure('validation', 'A busca na web pede maxBuscas inteiro de 1 a 20, dominiosBloqueados em texto e uma tarefa com ao menos 2 passos.');
export const MAXIMO_DE_BUSCAS_POR_PEDIDO = 20;
const ESCOPO_DE_OUTRA_ORGANIZACAO = failure('forbidden', 'O escopo do agente não pertence a esta organização.');

export const SEM_MODELO_CONFIGURADO = failure(
  'unavailable',
  'Esta tarefa de IA ainda não tem fornecedor e modelo configurados para a organização.',
);

export const FALHA_GENERICA_DE_FERRAMENTA = { erro: 'A ferramenta não pôde ser executada agora.' } as const;

type Aviso = NonNullable<DependenciasDaExecucao['avisar']>;

export function chaveDeCacheDoPedido(organizationId: string, sistema: string): string {
  return createHash('sha256').update(`${organizationId}|${sistema}`).digest('hex').slice(0, 32);
}

function usoDaFalha(erro: Failure): Uso {
  const medido = Number(erro.details?.['tokensDeSaida']);
  return Number.isFinite(medido) && medido > 0 ? { ...SEM_USO, tokensDeSaida: Math.floor(medido) } : SEM_USO;
}

export function tokensReservados(orcamento: Orcamento): number {
  return RESERVA_DE_SAIDA_POR_PASSO * orcamento.passos;
}

export const LIMITE_DE_CHAMADAS_DE_FERRAMENTA_POR_PEDIDO = 10;
const LIMITE_DE_FERRAMENTA_ATINGIDO = { erro: 'Limite de consultas deste pedido atingido: responda com o que já foi lido e declare a falta.' };

function ferramentasDoPedido(
  tarefa: Tarefa<unknown>,
  agente: EscopoDoAgente | undefined,
  registro: RegistroDeFerramentas,
  avisar: Aviso,
): readonly FerramentaDoPedido[] {
  if (!agente || tarefa.ferramentas.length === 0) return [];
  const permitidas = agente.ferramentas.filter((nome) => tarefa.ferramentas.includes(nome));
  let chamadas = 0;
  return registro.permitidas({ ferramentas: permitidas }).map((ferramenta) => ({
    nome: ferramenta.nome,
    descricao: ferramenta.descricao,
    entrada: ferramenta.entrada as z.ZodType<unknown>,
    async executar(entrada) {
      chamadas += 1;
      if (chamadas > LIMITE_DE_CHAMADAS_DE_FERRAMENTA_POR_PEDIDO) return LIMITE_DE_FERRAMENTA_ATINGIDO;
      try {
        const resultado = await executarFerramenta(ferramenta, entrada, agente);
        return resultado.ok ? resultado.value : { erro: resultado.error.message };
      } catch (erro) {
        avisar('ia.execucao.ferramenta_falhou', {
          ferramenta: ferramenta.nome,
          requestId: agente.requestId,
          erro: erro instanceof Error ? erro.name : 'desconhecido',
        });
        return FALHA_GENERICA_DE_FERRAMENTA;
      }
    },
  }));
}

const MAXIMO_DE_FONTES_DE_APOIO = 60;

function buscaInvalida(busca: BuscaNaWeb, orcamento: Orcamento): boolean {
  const dominios = busca.dominiosBloqueados;
  return (
    !Number.isInteger(busca.maxBuscas) ||
    busca.maxBuscas < 1 ||
    busca.maxBuscas > MAXIMO_DE_BUSCAS_POR_PEDIDO ||
    orcamento.passos < 2 ||
    (busca.fontesDeApoio !== undefined && (!Array.isArray(busca.fontesDeApoio) || busca.fontesDeApoio.length > MAXIMO_DE_FONTES_DE_APOIO)) ||
    (dominios !== undefined && (!Array.isArray(dominios) || dominios.length > 100 || dominios.some((dominio) => typeof dominio !== 'string' || dominio.trim().length === 0)))
  );
}

export function createExecutor(deps: DependenciasDaExecucao): Executor {
  const agora = deps.relogio ?? (() => Date.now());
  const avisar: Aviso = deps.avisar ?? (() => undefined);

  async function concluir(organizationId: string, reservaId: string, desfecho: Desfecho, requestId: string): Promise<void> {
    try {
      await deps.livro.concluir(organizationId, reservaId, desfecho);
    } catch (erro) {
      avisar('ia.execucao.uso_nao_registrado', { requestId, erro: erro instanceof Error ? erro.name : 'desconhecido' });
    }
  }

  return {
    async executar<S>(pedido: PedidoDeExecucao<S>) {
      const inicio = agora();
      if (pedido.agente && pedido.agente.organizationId !== pedido.organizationId) return err(ESCOPO_DE_OUTRA_ORGANIZACAO);
      if (pedido.buscaNaWeb !== undefined) {
        if (pedido.tarefa.permiteBuscaNaWeb !== true) return err(BUSCA_NAO_PERMITIDA);
        if (buscaInvalida(pedido.buscaNaWeb, pedido.tarefa.orcamento)) return err(BUSCA_INVALIDA);
      }

      const escolhido = await deps.resolver(pedido.organizationId, pedido.tarefa.chave);
      if (!escolhido.ok) return escolhido;
      const { fornecedor, modelo } = escolhido.value;
      if (!deps.fornecedores.includes(fornecedor)) return err(FORNECEDOR_DESLIGADO);

      const dados = entradaDoUsuario(pedido.dados, pedido.instrucaoFinal);
      const reserva = await deps.livro.reservar({
        organizationId: pedido.organizationId,
        tarefa: pedido.tarefa.chave,
        fornecedor,
        modelo,
        tokensReservados: tokensReservados(pedido.tarefa.orcamento),
        requestId: pedido.requestId,
      });
      if (!reserva.ok) return reserva;
      const fechar = (resultado: Desfecho['resultado'], uso: Uso) =>
        concluir(pedido.organizationId, reserva.value, { resultado, uso, duracaoMs: agora() - inicio }, pedido.requestId);

      const chave = await escolhido.value.abrirChave().catch((erro: unknown): Result<string, Failure> => {
        avisar('ia.execucao.chave_nao_abriu', { requestId: pedido.requestId, erro: erro instanceof Error ? erro.name : 'desconhecido' });
        return err(CHAVE_NAO_ABRIU);
      });
      if (!chave.ok) {
        await fechar(chave.error.code, SEM_USO);
        return chave;
      }

      const sistema = instrucaoDoSistema(pedido.tarefa);
      const prefixoEstavel = prefixoEstavelDaEntrada(dados, pedido.prefixoEstavelDosDados);
      const resposta = await deps.porta.gerar<S>({
        modelo: { fornecedor, modelo, chave: chave.value },
        sistema,
        dados,
        ...(prefixoEstavel === 0 ? {} : { prefixoEstavel, chaveDeCache: chaveDeCacheDoPedido(pedido.organizationId, sistema) }),
        saida: pedido.tarefa.saida,
        orcamento: pedido.tarefa.orcamento,
        raciocinio: pedido.tarefa.raciocinio,
        ...(pedido.buscaNaWeb === undefined ? {} : { buscaNaWeb: pedido.buscaNaWeb }),
        ferramentas: ferramentasValemParaOFornecedor(fornecedor) ? ferramentasDoPedido(pedido.tarefa as Tarefa<unknown>, pedido.agente, deps.registro, avisar) : [],
      });
      await fechar(resposta.ok ? 'ok' : resposta.error.code, resposta.ok ? resposta.value.uso : (resposta.error.uso ?? usoDaFalha(resposta.error)));
      return resposta;
    },

    async conversar(pedido) {
      const inicio = agora();
      const conversar = deps.porta.conversar?.bind(deps.porta);
      if (!conversar) return err(CONVERSA_INDISPONIVEL);
      if (pedido.mensagens.at(-1)?.papel !== 'usuario') return err(CONVERSA_VAZIA);

      const escolhido = await deps.resolver(pedido.organizationId, AGENTE_CONVERSACIONAL.chave);
      if (!escolhido.ok) return escolhido;
      const { fornecedor, modelo } = escolhido.value;
      if (!deps.fornecedores.includes(fornecedor)) return err(FORNECEDOR_DESLIGADO);

      const reserva = await deps.livro.reservar({
        organizationId: pedido.organizationId,
        tarefa: AGENTE_CONVERSACIONAL.chave,
        fornecedor,
        modelo,
        tokensReservados: tokensReservados(AGENTE_CONVERSACIONAL.orcamento),
        requestId: pedido.requestId,
      });
      if (!reserva.ok) return reserva;
      const fechar = (resultado: Desfecho['resultado'], uso: Uso) =>
        concluir(pedido.organizationId, reserva.value, { resultado, uso, duracaoMs: agora() - inicio }, pedido.requestId);

      const chave = await escolhido.value.abrirChave().catch((erro: unknown): Result<string, Failure> => {
        avisar('ia.execucao.chave_nao_abriu', { requestId: pedido.requestId, erro: erro instanceof Error ? erro.name : 'desconhecido' });
        return err(CHAVE_NAO_ABRIU);
      });
      if (!chave.ok) {
        await fechar(chave.error.code, SEM_USO);
        return chave;
      }

      const resposta = await conversar({
        modelo: { fornecedor, modelo, chave: chave.value },
        sistema: instrucaoDoSistema({ instrucao: pedido.instrucao }),
        mensagens: pedido.mensagens,
        ferramentas: pedido.ferramentas,
        orcamento: AGENTE_CONVERSACIONAL.orcamento,
        raciocinio: AGENTE_CONVERSACIONAL.raciocinio,
        ...(pedido.sinal === undefined ? {} : { sinal: pedido.sinal }),
      });
      await fechar(resposta.ok ? 'ok' : resposta.error.code, resposta.ok ? resposta.value.uso : (resposta.error.uso ?? usoDaFalha(resposta.error)));
      return resposta;
    },
  };
}
