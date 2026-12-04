import type { Executor, FerramentaDoPedido } from '@/modules/ia/application/execucao';
import { alteraConta, executarFerramenta, type EscopoDoAgente, type FerramentaRegistrada, type RegistroDeFerramentas } from '@/modules/ia/domain/ferramenta';
import { failure, type Failure } from '@/shared/result/failure';
import { err, ok, type Result } from '@/shared/result/result';
import {
  FERRAMENTAS_POR_MENSAGEM,
  MENSAGEM_MAXIMA,
  MENSAGENS_NO_HISTORICO,
  RESPOSTA_MAXIMA,
  historicoParaOModelo,
  saidaParaOModelo,
  semNotaDeFerramentas,
  type Acao,
  type Conversa,
  type FerramentaUsada,
  type Mensagem,
} from '../domain/conversa.ts';
import { INSTRUCAO_DO_AGENTE, mensagemComContexto } from '../domain/instrucao.ts';
import type { PortaoDeAcoes } from './portaoDeAcoes.ts';
import type { ConfiguracaoRepository, ConversasRepository, Relogio } from './portas.ts';

export type EventoDoTurno =
  | { readonly tipo: 'mensagem_do_usuario'; readonly mensagem: Mensagem }
  | { readonly tipo: 'ferramenta_iniciada'; readonly nome: string; readonly titulo: string }
  | { readonly tipo: 'ferramenta_concluida'; readonly nome: string; readonly desfecho: FerramentaUsada['desfecho'] }
  | { readonly tipo: 'acao'; readonly acao: Acao }
  | { readonly tipo: 'resposta'; readonly mensagem: Mensagem }
  | { readonly tipo: 'erro'; readonly mensagem: string };

export type PedidoDeTurno = {
  readonly conversa: Conversa;
  readonly texto: string;
  readonly escopo: EscopoDoAgente;
  readonly organizacao: string;
  readonly podeAlterarContas: boolean;
  readonly sinal?: AbortSignal;
  emitir(evento: EventoDoTurno): void;
};

export type AgenteDaConversa = {
  responder(pedido: PedidoDeTurno): Promise<Result<Mensagem, Failure>>;
};

const MENSAGEM_INVALIDA = failure('validation', `A mensagem precisa ter entre 1 e ${MENSAGEM_MAXIMA} caracteres.`);
const FALHA_GENERICA_DE_FERRAMENTA = { erro: 'A ferramenta não pôde ser executada agora.' } as const;
const LIMITE_DE_FERRAMENTAS = { erro: 'Limite de chamadas de ferramenta deste turno atingido: responda com o que já foi lido.' } as const;
export const ACOES_AUTOMATICAS_POR_TURNO = 5;
const GRUPOS_SEM_DADOS_DE_TERCEIROS: readonly string[] = ['clientes', 'midia'];
const PREFIXOS_DE_FERRAMENTA_DE_TERCEIROS = /^(dados_|crm_|web_|brain_|especialista_|estrategia_|midia_relatorio_ao_vivo$)/;
const FERRAMENTAS_DE_MIDIA_COM_TERCEIROS: readonly string[] = ['midia_relatorio_ao_vivo'];
const SEM_PERMISSAO_DE_ESCRITA = {
  erro: 'Esta pessoa ainda não pode alterar contas de anúncio nem o RD Station: falta o papel de operador ou o aceite do aviso de escrita na tela do agente. Diga isso a ela.',
} as const;

const dataDeHoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });

function tituloDe(ferramenta: FerramentaRegistrada): string {
  return ferramenta.titulo ?? ferramenta.nome;
}

const ESPERA_MAXIMA_DAS_FERRAMENTAS_MS = 90_000;

async function aguardarEmAndamento(emAndamento: ReadonlySet<Promise<unknown>>): Promise<void> {
  if (emAndamento.size === 0) return;
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<void>((resolver) => {
    temporizador = setTimeout(resolver, ESPERA_MAXIMA_DAS_FERRAMENTAS_MS);
  });
  try {
    await Promise.race([Promise.allSettled([...emAndamento]), limite]);
  } finally {
    clearTimeout(temporizador);
  }
}

function leuTerceirosNoHistorico(anteriores: readonly Mensagem[]): boolean {
  return anteriores.some((mensagem) => mensagem.ferramentas.some((usada) => PREFIXOS_DE_FERRAMENTA_DE_TERCEIROS.test(usada.nome)));
}

export function createAgenteDaConversa(deps: {
  readonly repositorio: Pick<ConversasRepository, 'mensagens' | 'gravarMensagem'>;
  readonly configuracao: Pick<ConfiguracaoRepository, 'ler'>;
  readonly registro: Pick<RegistroDeFerramentas, 'todas'>;
  readonly portao: Pick<PortaoDeAcoes, 'submeter'>;
  readonly executor: Pick<Executor, 'conversar'>;
  readonly avisar?: (evento: string, dados: Record<string, unknown>) => void;
  readonly relogio?: Relogio;
}): AgenteDaConversa {
  const avisar = deps.avisar ?? (() => undefined);
  const agora = deps.relogio ?? (() => new Date());

  function ferramentasDoTurno(pedido: PedidoDeTurno, modoAutomatico: boolean, usadas: FerramentaUsada[], emAndamento: Set<Promise<unknown>>, terceirosNoHistorico: boolean): readonly FerramentaDoPedido[] {
    let chamadas = 0;
    let aplicadasSozinhas = 0;
    let leuDadosDeTerceiros = terceirosNoHistorico;

    async function chamar(ferramenta: FerramentaRegistrada, entrada: unknown): Promise<{ readonly saida: unknown; readonly usada: FerramentaUsada }> {
      const base = { nome: ferramenta.nome, titulo: tituloDe(ferramenta) };
      if (!alteraConta(ferramenta)) {
        const lido = await executarFerramenta(ferramenta, entrada, pedido.escopo);
        return lido.ok ? { saida: lido.value, usada: { ...base, desfecho: 'ok' } } : { saida: { erro: lido.error.message }, usada: { ...base, desfecho: 'falhou' } };
      }
      if (!pedido.podeAlterarContas) return { saida: SEM_PERMISSAO_DE_ESCRITA, usada: { ...base, desfecho: 'falhou' } };

      const reservouVaga = modoAutomatico && aplicadasSozinhas < ACOES_AUTOMATICAS_POR_TURNO;
      if (reservouVaga) aplicadasSozinhas += 1;
      const submetida = await deps.portao.submeter(ferramenta, entrada, pedido.escopo, reservouVaga, !leuDadosDeTerceiros);
      if (!submetida.ok) {
        const desconhecido = submetida.error.details?.desfecho === 'desconhecido';
        if (reservouVaga && !desconhecido) aplicadasSozinhas -= 1;
        return {
          saida: { estado: desconhecido ? 'desfecho_desconhecido' : 'recusada', motivo: submetida.error.message },
          usada: { ...base, desfecho: 'falhou' },
        };
      }
      pedido.emitir({ tipo: 'acao', acao: submetida.value.acao });
      if (reservouVaga && submetida.value.estado !== 'aplicada') aplicadasSozinhas -= 1;
      if (submetida.value.estado === 'aplicada') {
        return {
          saida: { estado: 'aplicada', acaoId: submetida.value.acao.id, previa: submetida.value.acao.previa, resultado: submetida.value.resultado },
          usada: { ...base, desfecho: 'aplicada', acaoId: submetida.value.acao.id },
        };
      }
      return {
        saida: { estado: 'aguardando_confirmacao', acaoId: submetida.value.acao.id, motivo: submetida.value.motivoDaConfirmacao, previa: submetida.value.acao.previa },
        usada: { ...base, desfecho: 'aguardando_confirmacao', acaoId: submetida.value.acao.id },
      };
    }

    const lista: readonly FerramentaDoPedido[] = deps.registro.todas().map((ferramenta) => ({
      nome: ferramenta.nome,
      descricao: ferramenta.descricao,
      entrada: ferramenta.entrada as FerramentaDoPedido['entrada'],
      executar(entrada: unknown) {
        chamadas += 1;
        if (chamadas > FERRAMENTAS_POR_MENSAGEM) return Promise.resolve(LIMITE_DE_FERRAMENTAS);
        const execucao = executarUma(ferramenta, entrada);
        emAndamento.add(execucao);
        void execucao.finally(() => emAndamento.delete(execucao));
        return execucao;
      },
    }));

    async function executarUma(ferramenta: FerramentaRegistrada, entrada: unknown): Promise<unknown> {
        if (ferramenta.grupo === 'crm' || (!alteraConta(ferramenta) && (!GRUPOS_SEM_DADOS_DE_TERCEIROS.includes(ferramenta.grupo as string) || FERRAMENTAS_DE_MIDIA_COM_TERCEIROS.includes(ferramenta.nome)))) leuDadosDeTerceiros = true;
        pedido.emitir({ tipo: 'ferramenta_iniciada', nome: ferramenta.nome, titulo: tituloDe(ferramenta) });
        try {
          const { saida, usada } = await chamar(ferramenta, entrada);
          usadas.push(usada);
          pedido.emitir({ tipo: 'ferramenta_concluida', nome: ferramenta.nome, desfecho: usada.desfecho });
          return saidaParaOModelo(saida);
        } catch (erro) {
          avisar('agente.ferramenta_falhou', { ferramenta: ferramenta.nome, requestId: pedido.escopo.requestId, erro: erro instanceof Error ? erro.name : 'desconhecido' });
          usadas.push({ nome: ferramenta.nome, titulo: tituloDe(ferramenta), desfecho: 'falhou' });
          pedido.emitir({ tipo: 'ferramenta_concluida', nome: ferramenta.nome, desfecho: 'falhou' });
          return FALHA_GENERICA_DE_FERRAMENTA;
        }
    }
    return lista;
  }

  return {
    async responder(pedido) {
      const texto = pedido.texto.trim();
      if (texto.length === 0 || texto.length > MENSAGEM_MAXIMA) return err(MENSAGEM_INVALIDA);
      const { conversa, escopo } = pedido;

      const [anteriores, configuracao] = await Promise.all([
        deps.repositorio.mensagens(conversa.organizationId, conversa.id, MENSAGENS_NO_HISTORICO),
        deps.configuracao.ler(conversa.organizationId),
      ]);
      const doUsuario = await deps.repositorio.gravarMensagem({
        organizationId: conversa.organizationId,
        conversaId: conversa.id,
        papel: 'usuario',
        texto,
        ferramentas: [],
        requestId: escopo.requestId,
      });
      pedido.emitir({ tipo: 'mensagem_do_usuario', mensagem: doUsuario });

      const historico = historicoParaOModelo(anteriores);
      const comContexto = mensagemComContexto(
        {
          hoje: dataDeHoje.format(agora()),
          organizacao: pedido.organizacao,
          modoAutomatico: configuracao.modoAutomatico,
          clientesEmFoco: conversa.clientes,
          podeAlterarContas: pedido.podeAlterarContas,
        },
        texto,
      );
      const ultima = historico.at(-1);
      const mensagens =
        ultima?.papel === 'usuario'
          ? [...historico.slice(0, -1), { papel: 'usuario' as const, texto: `${ultima.texto}\n\n${comContexto}` }]
          : [...historico, { papel: 'usuario' as const, texto: comContexto }];

      const usadas: FerramentaUsada[] = [];
      const emAndamento = new Set<Promise<unknown>>();
      const resposta = await deps.executor.conversar({
        organizationId: conversa.organizationId,
        requestId: escopo.requestId,
        instrucao: INSTRUCAO_DO_AGENTE,
        mensagens,
        ferramentas: ferramentasDoTurno(pedido, configuracao.modoAutomatico, usadas, emAndamento, leuTerceirosNoHistorico(anteriores)),
        ...(pedido.sinal === undefined ? {} : { sinal: pedido.sinal }),
      });

      await aguardarEmAndamento(emAndamento);

      if (!resposta.ok) {
        const registro = await deps.repositorio.gravarMensagem({
          organizationId: conversa.organizationId,
          conversaId: conversa.id,
          papel: 'registro',
          texto: `O agente não conseguiu responder: ${resposta.error.message}`,
          ferramentas: usadas.slice(0, FERRAMENTAS_POR_MENSAGEM),
          requestId: escopo.requestId,
        });
        pedido.emitir({ tipo: 'resposta', mensagem: registro });
        return err(resposta.error);
      }

      const doAgente = await deps.repositorio.gravarMensagem({
        organizationId: conversa.organizationId,
        conversaId: conversa.id,
        papel: 'assistente',
        texto: semNotaDeFerramentas(resposta.value.texto).slice(0, RESPOSTA_MAXIMA) || resposta.value.texto.slice(0, RESPOSTA_MAXIMA),
        ferramentas: usadas.slice(0, FERRAMENTAS_POR_MENSAGEM),
        requestId: escopo.requestId,
      });
      pedido.emitir({ tipo: 'resposta', mensagem: doAgente });
      return ok(doAgente);
    },
  };
}
