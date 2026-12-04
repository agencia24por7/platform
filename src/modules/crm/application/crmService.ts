import type { AuditRecorder } from '@/modules/audit/application/auditRecorder';
import { clienteNoEscopo, type EscopoDoAgente, type PreviaDaAcao } from '@/modules/ia/domain/ferramenta';
import { failure, type Failure } from '@/shared/result/failure';
import { err, ok, type Result } from '@/shared/result/result';
import { ID_DO_RD, TAMANHO_MAXIMO_DO_ASSUNTO, TAMANHO_MAXIMO_DO_TEXTO, textoValido, type ContaDoCrm, type EtapaDoFunil, type ResumoDaNegociacao, type SituacaoDaNegociacao, type TipoDeTarefa } from '../domain/crm.ts';
import type { AbridorDeCredencialDoCrm, ClienteDoCrm, CredencialDoCrm, LeitorDeContasDoCrm } from './portas.ts';

const SEM_CONTA = failure('not_found', 'Este cliente não tem conta do RD Station ligada.');
const VARIAS_CONTAS = failure('validation', 'Este cliente tem mais de uma conta do RD Station ligada; a escrita só roda com uma.');
const FORA_DO_ESCOPO = failure('forbidden', 'Cliente fora do alcance desta pessoa.');
const SEM_USUARIO = failure('forbidden', 'Esta ação só roda numa conversa com usuário identificado.');
const ESTADO_MUDOU = failure('validation', 'A negociação mudou desde a prévia que a pessoa aprovou. Nada foi aplicado; peça uma prévia nova.');
const ID_INVALIDO = failure('validation', 'Identificador do RD Station inválido.');
const NAO_CONFIRMADO = failure('unavailable', 'O RD Station respondeu, mas a leitura seguinte não confirmou a mudança. Confira a negociação no RD antes de repetir.');
const LIMITE_POR_MINUTO = 60;
const DIAS_MAXIMOS_DA_TAREFA = 366;

export class DesfechoDesconhecidoNoCrm extends Error {}

export type CrmServiceDeps = {
  readonly contas: LeitorDeContasDoCrm;
  readonly abrirCredencial: AbridorDeCredencialDoCrm;
  readonly cliente: ClienteDoCrm;
  readonly audit: Pick<AuditRecorder, 'record'>;
  readonly agora?: () => number;
};

type Contexto = { readonly conta: ContaDoCrm; readonly credencial: CredencialDoCrm };

export function createCrmService(deps: CrmServiceDeps) {
  const janelas = new Map<string, { inicio: number; usadas: number }>();
  const agora = deps.agora ?? Date.now;

  function dentroDoLimite(conexaoId: string): boolean {
    const t = agora();
    const janela = janelas.get(conexaoId);
    if (!janela || t - janela.inicio >= 60_000) {
      janelas.set(conexaoId, { inicio: t, usadas: 1 });
      return true;
    }
    janela.usadas += 1;
    return janela.usadas <= LIMITE_POR_MINUTO;
  }

  async function preparar(escopo: EscopoDoAgente, clienteId: string): Promise<Result<Contexto, Failure>> {
    if (!clienteNoEscopo(escopo, clienteId)) return err(FORA_DO_ESCOPO);
    const contas = (await deps.contas.doCliente(escopo.organizationId, clienteId)).filter((conta) => conta.organizationId === escopo.organizationId && conta.clienteId === clienteId);
    if (contas.length === 0) return err(SEM_CONTA);
    if (contas.length > 1) return err(VARIAS_CONTAS);
    const conta = contas[0]!;
    if (!dentroDoLimite(conta.connectionId)) return err(failure('rate_limited', 'Limite de chamadas ao RD Station por minuto atingido; aguarde.'));
    const credencial = await deps.abrirCredencial(conta);
    return credencial.ok ? ok({ conta, credencial: credencial.value }) : credencial;
  }

  async function registrar(escopo: EscopoDoAgente, contexto: Contexto, acao: string, metadata: Record<string, unknown>): Promise<boolean> {
    try {
      await deps.audit.record({
        organizationId: escopo.organizationId,
        actorType: 'user',
        actorId: escopo.ator?.userId ?? null,
        action: acao,
        targetType: 'client',
        targetId: contexto.conta.clienteId,
        requestId: escopo.requestId,
        sourceIp: escopo.sourceIp,
        metadata: { plataforma: 'rdstation', conversaId: escopo.ator?.conversaId ?? null, ...metadata },
      });
      return true;
    } catch {
      return false;
    }
  }

  function rotulo(negociacao: ResumoDaNegociacao): string {
    return `negociação ${negociacao.id}`;
  }

  async function lerNegociacao(contexto: Contexto, id: string): Promise<Result<ResumoDaNegociacao, Failure>> {
    if (!ID_DO_RD.test(id)) return err(ID_INVALIDO);
    return deps.cliente.negociacao(contexto.credencial, id);
  }

  function previaBase(clienteId: string, negociacao: ResumoDaNegociacao, titulo: string, mudancas: PreviaDaAcao['mudancas'], avisos: readonly string[] = []): PreviaDaAcao {
    return { clienteId, titulo, alvo: rotulo(negociacao), mudancas, impactoFinanceiro: null, avisos, validadaNaPlataforma: false, podeAumentarGasto: false };
  }

  async function etapaDoMesmoFunil(contexto: Contexto, negociacao: ResumoDaNegociacao, etapaId: string): Promise<Result<EtapaDoFunil, Failure>> {
    if (!ID_DO_RD.test(etapaId)) return err(ID_INVALIDO);
    const funis = await deps.cliente.funis(contexto.credencial);
    if (!funis.ok) return funis;
    const etapa = funis.value.find((candidata) => candidata.id === etapaId);
    if (!etapa) return err(failure('validation', 'Etapa não encontrada no RD Station. Use crm_listar_etapas.'));
    if (!negociacao.funilId) return err(failure('validation', 'Não foi possível confirmar o funil da negociação; nada foi aplicado.'));
    if (etapa.funilId !== negociacao.funilId) return err(failure('validation', 'A etapa é de outro funil que a da negociação.'));
    return ok(etapa);
  }

  return {
    async listarEtapas(escopo: EscopoDoAgente, entrada: { readonly clienteId: string }): Promise<Result<readonly EtapaDoFunil[], Failure>> {
      const contexto = await preparar(escopo, entrada.clienteId);
      return contexto.ok ? deps.cliente.funis(contexto.value.credencial) : contexto;
    },

    async listarNegociacoes(escopo: EscopoDoAgente, entrada: { readonly clienteId: string; readonly situacao?: SituacaoDaNegociacao; readonly etapaId?: string; readonly limite: number }): Promise<Result<{ readonly negociacoes: readonly ResumoDaNegociacao[] }, Failure>> {
      if (entrada.etapaId !== undefined && !ID_DO_RD.test(entrada.etapaId)) return err(ID_INVALIDO);
      const contexto = await preparar(escopo, entrada.clienteId);
      if (!contexto.ok) return contexto;
      const lidas = await deps.cliente.negociacoes(contexto.value.credencial, { situacao: entrada.situacao, etapaId: entrada.etapaId, limite: Math.min(entrada.limite, 50) });
      return lidas.ok ? ok({ negociacoes: lidas.value }) : lidas;
    },

    async preverTarefa(escopo: EscopoDoAgente, entrada: { readonly clienteId: string; readonly negociacaoId: string; readonly assunto: string; readonly tipo: TipoDeTarefa; readonly data: string; readonly hora: string; readonly notas?: string }): Promise<Result<PreviaDaAcao, Failure>> {
      const invalida = validarTarefa(entrada, agora());
      if (invalida) return err(invalida);
      const contexto = await preparar(escopo, entrada.clienteId);
      if (!contexto.ok) return contexto;
      const negociacao = await lerNegociacao(contexto.value, entrada.negociacaoId);
      if (!negociacao.ok) return negociacao;
      return ok(previaBase(entrada.clienteId, negociacao.value, 'Criar tarefa no RD Station', [
        { campo: 'tarefa', antes: null, depois: `${entrada.tipo}: ${entrada.assunto.trim()} em ${entrada.data} ${entrada.hora}` },
        ...(entrada.notas ? [{ campo: 'notas', antes: null, depois: entrada.notas.trim() }] : []),
      ]));
    },

    async aplicarTarefa(escopo: EscopoDoAgente, entrada: { readonly clienteId: string; readonly negociacaoId: string; readonly assunto: string; readonly tipo: TipoDeTarefa; readonly data: string; readonly hora: string; readonly notas?: string }): Promise<Result<{ readonly aplicado: true; readonly auditoriaRegistrada: boolean }, Failure>> {
      if (!escopo.ator) return err(SEM_USUARIO);
      const invalida = validarTarefa(entrada, agora());
      if (invalida) return err(invalida);
      const contexto = await preparar(escopo, entrada.clienteId);
      if (!contexto.ok) return contexto;
      const negociacao = await lerNegociacao(contexto.value, entrada.negociacaoId);
      if (!negociacao.ok) return negociacao;
      const usuario = await deps.cliente.usuarioDoToken(contexto.value.credencial);
      if (!usuario.ok) return usuario;
      const criada = concluida(await deps.cliente.criarTarefa(contexto.value.credencial, usuario.value, { negociacaoId: entrada.negociacaoId, assunto: entrada.assunto.trim(), tipo: entrada.tipo, data: entrada.data, hora: entrada.hora, notas: entrada.notas?.trim() }));
      if (!criada.ok) return criada;
      const auditoriaRegistrada = await registrar(escopo, contexto.value, 'crm.tarefa.criada', { negociacaoId: entrada.negociacaoId, tipo: entrada.tipo });
      return ok({ aplicado: true, auditoriaRegistrada });
    },

    async preverAnotacao(escopo: EscopoDoAgente, entrada: { readonly clienteId: string; readonly negociacaoId: string; readonly texto: string }): Promise<Result<PreviaDaAcao, Failure>> {
      if (!textoValido(entrada.texto, TAMANHO_MAXIMO_DO_TEXTO)) return err(failure('validation', `A anotação precisa ter de 1 a ${TAMANHO_MAXIMO_DO_TEXTO} caracteres, sem caracteres de controle.`));
      const contexto = await preparar(escopo, entrada.clienteId);
      if (!contexto.ok) return contexto;
      const negociacao = await lerNegociacao(contexto.value, entrada.negociacaoId);
      if (!negociacao.ok) return negociacao;
      return ok(previaBase(entrada.clienteId, negociacao.value, 'Registrar anotação no RD Station', [{ campo: 'anotação', antes: null, depois: entrada.texto.trim() }], ['Anotações no RD Station não podem ser editadas nem apagadas depois.']));
    },

    async aplicarAnotacao(escopo: EscopoDoAgente, entrada: { readonly clienteId: string; readonly negociacaoId: string; readonly texto: string }): Promise<Result<{ readonly aplicado: true; readonly auditoriaRegistrada: boolean }, Failure>> {
      if (!escopo.ator) return err(SEM_USUARIO);
      if (!textoValido(entrada.texto, TAMANHO_MAXIMO_DO_TEXTO)) return err(failure('validation', 'Texto da anotação inválido.'));
      const contexto = await preparar(escopo, entrada.clienteId);
      if (!contexto.ok) return contexto;
      const negociacao = await lerNegociacao(contexto.value, entrada.negociacaoId);
      if (!negociacao.ok) return negociacao;
      const usuario = await deps.cliente.usuarioDoToken(contexto.value.credencial);
      if (!usuario.ok) return usuario;
      const criada = concluida(await deps.cliente.criarAnotacao(contexto.value.credencial, usuario.value, entrada.negociacaoId, entrada.texto.trim()));
      if (!criada.ok) return criada;
      const auditoriaRegistrada = await registrar(escopo, contexto.value, 'crm.anotacao.criada', { negociacaoId: entrada.negociacaoId });
      return ok({ aplicado: true, auditoriaRegistrada });
    },

    async preverMudarEtapa(escopo: EscopoDoAgente, entrada: { readonly clienteId: string; readonly negociacaoId: string; readonly etapaId: string }): Promise<Result<PreviaDaAcao, Failure>> {
      const contexto = await preparar(escopo, entrada.clienteId);
      if (!contexto.ok) return contexto;
      const negociacao = await lerNegociacao(contexto.value, entrada.negociacaoId);
      if (!negociacao.ok) return negociacao;
      if (negociacao.value.situacao !== 'aberta') return err(failure('validation', 'A negociação já está ganha ou perdida; não se muda a etapa dela.'));
      const etapa = await etapaDoMesmoFunil(contexto.value, negociacao.value, entrada.etapaId);
      if (!etapa.ok) return etapa;
      if (negociacao.value.etapaId === etapa.value.id) return err(failure('validation', 'A negociação já está nesta etapa. Nada foi aplicado.'));
      return ok(previaBase(entrada.clienteId, negociacao.value, 'Mudar etapa no RD Station', [{ campo: 'etapa', antes: negociacao.value.etapa, depois: etapa.value.nome }], ['Mudar a etapa altera o funil e as métricas de conversão.']));
    },

    async aplicarMudarEtapa(escopo: EscopoDoAgente, entrada: { readonly clienteId: string; readonly negociacaoId: string; readonly etapaId: string }, previa?: PreviaDaAcao): Promise<Result<{ readonly aplicado: true; readonly auditoriaRegistrada: boolean; readonly etapa: string | null }, Failure>> {
      if (!escopo.ator) return err(SEM_USUARIO);
      const contexto = await preparar(escopo, entrada.clienteId);
      if (!contexto.ok) return contexto;
      const negociacao = await lerNegociacao(contexto.value, entrada.negociacaoId);
      if (!negociacao.ok) return negociacao;
      if (negociacao.value.situacao !== 'aberta') return err(failure('validation', 'A negociação já está ganha ou perdida.'));
      const etapa = await etapaDoMesmoFunil(contexto.value, negociacao.value, entrada.etapaId);
      if (!etapa.ok) return etapa;
      if (negociacao.value.etapaId === etapa.value.id) return err(failure('validation', 'A negociação já está nesta etapa. Nada foi aplicado.'));
      if (previa && previa.mudancas[0]?.antes !== negociacao.value.etapa) return err(ESTADO_MUDOU);
      const feita = concluida(await deps.cliente.mudarEtapa(contexto.value.credencial, entrada.negociacaoId, etapa.value.id));
      if (!feita.ok) return feita;
      const depois = await deps.cliente.negociacao(contexto.value.credencial, entrada.negociacaoId);
      if (!depois.ok || depois.value.etapaId !== etapa.value.id) {
        await registrar(escopo, contexto.value, 'crm.negociacao.etapa_nao_confirmada', { negociacaoId: entrada.negociacaoId });
        throw new DesfechoDesconhecidoNoCrm(NAO_CONFIRMADO.message);
      }
      const auditoriaRegistrada = await registrar(escopo, contexto.value, 'crm.negociacao.etapa_alterada', { negociacaoId: entrada.negociacaoId, etapaAntes: negociacao.value.etapa, etapaDepois: etapa.value.nome });
      return ok({ aplicado: true, auditoriaRegistrada, etapa: etapa.value.nome });
    },

    async preverResultado(escopo: EscopoDoAgente, entrada: { readonly clienteId: string; readonly negociacaoId: string; readonly resultado: 'ganha' | 'perdida'; readonly motivoDaPerdaId?: string }): Promise<Result<PreviaDaAcao, Failure>> {
      if (entrada.motivoDaPerdaId !== undefined && !ID_DO_RD.test(entrada.motivoDaPerdaId)) return err(ID_INVALIDO);
      if (entrada.resultado === 'ganha' && entrada.motivoDaPerdaId !== undefined) return err(failure('validation', 'Motivo de perda só vale para negociação perdida.'));
      const contexto = await preparar(escopo, entrada.clienteId);
      if (!contexto.ok) return contexto;
      const negociacao = await lerNegociacao(contexto.value, entrada.negociacaoId);
      if (!negociacao.ok) return negociacao;
      if (negociacao.value.situacao !== 'aberta') return err(failure('validation', 'A negociação já está ganha ou perdida. Nada foi aplicado.'));
      return ok(previaBase(entrada.clienteId, negociacao.value, entrada.resultado === 'ganha' ? 'Marcar venda ganha no RD Station' : 'Marcar negociação perdida no RD Station', [{ campo: 'situação', antes: negociacao.value.situacao, depois: entrada.resultado }], ['Marcar ganha ou perdida muda o funil, o CAC e os relatórios.']));
    },

    async aplicarResultado(escopo: EscopoDoAgente, entrada: { readonly clienteId: string; readonly negociacaoId: string; readonly resultado: 'ganha' | 'perdida'; readonly motivoDaPerdaId?: string }): Promise<Result<{ readonly aplicado: true; readonly auditoriaRegistrada: boolean; readonly situacao: SituacaoDaNegociacao }, Failure>> {
      if (!escopo.ator) return err(SEM_USUARIO);
      if (entrada.motivoDaPerdaId !== undefined && !ID_DO_RD.test(entrada.motivoDaPerdaId)) return err(ID_INVALIDO);
      const contexto = await preparar(escopo, entrada.clienteId);
      if (!contexto.ok) return contexto;
      const negociacao = await lerNegociacao(contexto.value, entrada.negociacaoId);
      if (!negociacao.ok) return negociacao;
      if (negociacao.value.situacao !== 'aberta') return err(failure('validation', 'A negociação já está ganha ou perdida. Nada foi aplicado.'));
      const feita = concluida(await deps.cliente.marcarResultado(contexto.value.credencial, entrada.negociacaoId, { ganha: entrada.resultado === 'ganha', motivoDaPerdaId: entrada.motivoDaPerdaId }));
      if (!feita.ok) return feita;
      const depois = await deps.cliente.negociacao(contexto.value.credencial, entrada.negociacaoId);
      if (!depois.ok || depois.value.situacao !== entrada.resultado) {
        await registrar(escopo, contexto.value, 'crm.negociacao.resultado_nao_confirmado', { negociacaoId: entrada.negociacaoId, resultado: entrada.resultado });
        throw new DesfechoDesconhecidoNoCrm(NAO_CONFIRMADO.message);
      }
      const auditoriaRegistrada = await registrar(escopo, contexto.value, 'crm.negociacao.resultado_marcado', { negociacaoId: entrada.negociacaoId, resultado: entrada.resultado });
      return ok({ aplicado: true, auditoriaRegistrada, situacao: depois.value.situacao });
    },
  };
}

function concluida<T>(resultado: Result<T, Failure>): Result<T, Failure> {
  if (!resultado.ok && resultado.error.code === 'unavailable') throw new DesfechoDesconhecidoNoCrm('o RD Station não confirmou a escrita');
  return resultado;
}

function validarTarefa(entrada: { readonly assunto: string; readonly data: string; readonly hora: string; readonly notas?: string }, agoraMs: number): Failure | null {
  if (!textoValido(entrada.assunto, TAMANHO_MAXIMO_DO_ASSUNTO)) return failure('validation', `O assunto precisa ter de 1 a ${TAMANHO_MAXIMO_DO_ASSUNTO} caracteres, sem caracteres de controle.`);
  if (entrada.notas !== undefined && !textoValido(entrada.notas, TAMANHO_MAXIMO_DO_TEXTO)) return failure('validation', 'Notas da tarefa inválidas.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entrada.data) || Number.isNaN(Date.parse(`${entrada.data}T00:00:00Z`))) return failure('validation', 'Data inválida: use AAAA-MM-DD.');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(entrada.hora)) return failure('validation', 'Hora inválida: use HH:MM.');
  const dias = (Date.parse(`${entrada.data}T00:00:00Z`) - agoraMs) / 86_400_000;
  if (dias < -1 || dias > DIAS_MAXIMOS_DA_TAREFA) return failure('validation', `A data da tarefa precisa ser de hoje até ${DIAS_MAXIMOS_DA_TAREFA} dias à frente.`);
  return null;
}
