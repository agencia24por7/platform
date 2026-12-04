import type { AuditRecorder } from '@/modules/audit/application/auditRecorder';
import {
  alteraConta,
  aplicarAcao,
  clienteNoEscopo,
  preverAcao,
  type EscopoDoAgente,
  type FerramentaRegistrada,
  type PreviaDaAcao,
  type RegistroDeFerramentas,
} from '@/modules/ia/domain/ferramenta';
import { failure, type Failure } from '@/shared/result/failure';
import { err, ok, type Result } from '@/shared/result/result';
import { acaoVencida, type Acao } from '../domain/conversa.ts';
import type { AvaliadorDeAutonomia, BaseDeGasto, ConversasRepository, Relogio, VerificacaoDeAumento } from './portas.ts';

export type ResultadoDaSubmissao =
  | { readonly estado: 'aguardando_confirmacao'; readonly acao: Acao; readonly motivoDaConfirmacao: string }
  | { readonly estado: 'aplicada'; readonly acao: Acao; readonly resultado: unknown };

export type PortaoDeAcoes = {
  submeter(ferramenta: FerramentaRegistrada, entrada: unknown, escopo: EscopoDoAgente, modoAutomatico: boolean, permiteAumentoAutomatico?: boolean): Promise<Result<ResultadoDaSubmissao, Failure>>;
  confirmar(acaoId: string, escopo: EscopoDoAgente): Promise<Result<Acao, Failure>>;
  recusar(acaoId: string, escopo: EscopoDoAgente): Promise<Result<Acao, Failure>>;
};

const SEM_ATOR = failure('forbidden', 'Ação que altera conta só nasce dentro de uma conversa, com a pessoa identificada.');
const ACAO_NAO_ENCONTRADA = failure('not_found', 'Ação não encontrada nesta conversa.');
const ACAO_JA_DECIDIDA = failure('conflict', 'Esta ação já foi decidida.');
const ACAO_VENCIDA = failure('conflict', 'A prévia desta ação venceu. Peça de novo ao agente para ver o estado atual.');
const FERRAMENTA_FORA_DO_REGISTRO = failure('unavailable', 'A ferramenta desta ação não existe mais.');
const DESFECHO_DESCONHECIDO = 'A plataforma não confirmou o resultado. Confira na conta antes de pedir de novo.';
const DESFECHO_MAXIMO = 2_000;

const MOTIVO_SEM_MODO_AUTOMATICO = 'A organização pede confirmação para toda ação que altera conta.';
const MOTIVO_DO_AUMENTO_COM_TERCEIROS = 'Neste turno o agente leu dados de terceiros (Brain, dados das plataformas ou especialista); aumento de gasto precisa da sua confirmação.';
const MOTIVO_DO_AUMENTO_SEM_BASE = 'Aumento de gasto precisa de confirmação: não foi possível somar o gasto real recente do cliente ao aumento.';
const MOTIVO_DO_AUMENTO_GRANDE = 'Aumento de gasto acima de 30% do valor atual sempre pede confirmação.';
const MOTIVO_DO_AUMENTO_SEM_REFERENCIA = 'Aumento de gasto sem valor anterior conhecido, retomada e campanha nova sempre pedem confirmação.';
const MOTIVO_DO_AUMENTO_ACIMA_DO_TETO = 'Somado ao gasto real recente e aos aumentos das últimas 72 horas (da campanha e do cliente), este aumento passaria do teto do cliente ou de 30% sobre o valor de partida da campanha.';
const AUMENTO_AUTOMATICO_MAXIMO = 0.3;
const MOTIVO_SEM_VALIDACAO = 'A plataforma não validou a mudança antes; confirme olhando a prévia.';

function sobeOGasto(previa: PreviaDaAcao): number | null {
  const impacto = previa.impactoFinanceiro;
  if (!impacto || impacto.depoisPorDia === null) return null;
  return impacto.antesPorDia === null || impacto.depoisPorDia > impacto.antesPorDia ? impacto.depoisPorDia : null;
}

function resumo(valor: unknown): string {
  const texto = typeof valor === 'string' ? valor : JSON.stringify(valor ?? null);
  return texto.length <= DESFECHO_MAXIMO ? texto : `${texto.slice(0, DESFECHO_MAXIMO - 3)}...`;
}

export function createPortaoDeAcoes(deps: {
  readonly repositorio: Pick<ConversasRepository, 'proporAcao' | 'acao' | 'mudarEstadoDaAcao'>;
  readonly registro: Pick<RegistroDeFerramentas, 'porNome'>;
  readonly avaliarAutonomia: AvaliadorDeAutonomia;
  readonly baseDeGasto?: BaseDeGasto;
  readonly audit: AuditRecorder;
  readonly relogio?: Relogio;
}): PortaoDeAcoes {
  const agora = deps.relogio ?? (() => new Date());

  async function auditar(acao: Acao, escopo: EscopoDoAgente, evento: string, extra: Record<string, unknown> = {}): Promise<void> {
    await deps.audit.record({
      organizationId: acao.organizationId,
      actorType: 'user',
      actorId: escopo.ator?.userId ?? null,
      action: evento,
      targetType: 'agent_action',
      targetId: acao.id,
      requestId: escopo.requestId,
      sourceIp: escopo.sourceIp,
      metadata: { ferramenta: acao.ferramenta, classe: acao.classe, clienteId: acao.clienteId, conversaId: acao.conversaId, automatica: acao.automatica, ...extra },
    });
  }

  type DecisaoDeConfirmacao = { readonly motivo: string | null; readonly verificarAumento?: VerificacaoDeAumento };

  async function aumentoDentroDoTeto(previa: PreviaDaAcao, escopo: EscopoDoAgente, gasto: number | null, permiteAumentoAutomatico: boolean): Promise<Result<DecisaoDeConfirmacao, Failure>> {
    const impacto = previa.impactoFinanceiro;
    if (!deps.baseDeGasto || gasto === null || !impacto || impacto.antesPorDia === null || impacto.antesPorDia <= 0) return ok({ motivo: MOTIVO_DO_AUMENTO_SEM_REFERENCIA });
    if (!previa.validadaNaPlataforma) return ok({ motivo: MOTIVO_SEM_VALIDACAO });
    if (!permiteAumentoAutomatico) return ok({ motivo: MOTIVO_DO_AUMENTO_COM_TERCEIROS });
    const incremento = gasto - impacto.antesPorDia;
    if (incremento <= 0 || incremento / impacto.antesPorDia > AUMENTO_AUTOMATICO_MAXIMO) return ok({ motivo: MOTIVO_DO_AUMENTO_GRANDE });
    const base = await deps.baseDeGasto({ organizationId: escopo.organizationId, clienteId: previa.clienteId, moeda: impacto.moeda });
    if (base === null || !Number.isFinite(base)) return ok({ motivo: MOTIVO_DO_AUMENTO_SEM_BASE });
    return ok({
      motivo: null,
      verificarAumento: async (recentes) => {
        const original = impacto.antesPorDia! - recentes.campanha;
        if (original <= 0 || (recentes.campanha + incremento) / original > AUMENTO_AUTOMATICO_MAXIMO) return false;
        const projetado = await deps.avaliarAutonomia({
          organizationId: escopo.organizationId,
          clienteId: previa.clienteId,
          moeda: impacto.moeda,
          gastoPorDia: base + recentes.cliente + incremento,
        });
        return projetado.veredito === 'dentro_do_limite';
      },
    });
  }

  async function motivoParaConfirmar(previa: PreviaDaAcao, escopo: EscopoDoAgente, modoAutomatico: boolean, permiteAumentoAutomatico: boolean): Promise<Result<DecisaoDeConfirmacao, Failure>> {
    const gasto = sobeOGasto(previa);
    if (gasto !== null) {
      const avaliacao = await deps.avaliarAutonomia({
        organizationId: escopo.organizationId,
        clienteId: previa.clienteId,
        moeda: previa.impactoFinanceiro!.moeda,
        gastoPorDia: gasto,
      });
      if (avaliacao.veredito === 'bloqueada') return err(failure('forbidden', `Ação bloqueada pelos limites do cliente: ${avaliacao.motivo}.`));
      if (avaliacao.veredito === 'sem_limite') return ok({ motivo: `O cliente não tem limite de gasto vigente para comparar (${avaliacao.motivo}).` });
    }
    if (!modoAutomatico) return ok({ motivo: MOTIVO_SEM_MODO_AUTOMATICO });
    if (previa.podeAumentarGasto || gasto !== null) return aumentoDentroDoTeto(previa, escopo, gasto, permiteAumentoAutomatico);
    if (!previa.validadaNaPlataforma) return ok({ motivo: MOTIVO_SEM_VALIDACAO });
    return ok({ motivo: null });
  }

  async function aplicar(acao: Acao, ferramenta: FerramentaRegistrada, escopo: EscopoDoAgente): Promise<Result<{ acao: Acao; resultado: unknown }, Failure>> {
    const reservada = await deps.repositorio.mudarEstadoDaAcao(acao.organizationId, acao.id, 'pendente', 'executando', null);
    if (!reservada) return err(ACAO_JA_DECIDIDA);

    let aplicada: Result<unknown, Failure>;
    try {
      aplicada = await aplicarAcao(ferramenta, acao.entrada, escopo, acao.previa);
    } catch {
      await auditar(reservada, escopo, 'agente.acao.desfecho_desconhecido');
      return err(failure('unavailable', DESFECHO_DESCONHECIDO, { desfecho: 'desconhecido' }));
    }

    if (!aplicada.ok) {
      const falhou = await deps.repositorio.mudarEstadoDaAcao(acao.organizationId, acao.id, 'executando', 'falhou', resumo(aplicada.error.message));
      await auditar(falhou ?? reservada, escopo, 'agente.acao.falhou', { codigo: aplicada.error.code });
      return err(aplicada.error);
    }
    const executada = await deps.repositorio.mudarEstadoDaAcao(acao.organizationId, acao.id, 'executando', 'executada', resumo(aplicada.value));
    await auditar(executada ?? reservada, escopo, 'agente.acao.executada');
    return ok({ acao: executada ?? reservada, resultado: aplicada.value });
  }

  return {
    async submeter(ferramenta, entrada, escopo, modoAutomatico, permiteAumentoAutomatico = false) {
      if (!escopo.ator) return err(SEM_ATOR);
      if (!alteraConta(ferramenta)) return err(failure('validation', 'Ferramenta de leitura não passa pelo portão.'));

      const previa = await preverAcao(ferramenta, entrada, escopo);
      if (!previa.ok) return previa;
      if (!clienteNoEscopo(escopo, previa.value.clienteId)) return err(ACAO_NAO_ENCONTRADA);

      const decisao = await motivoParaConfirmar(previa.value, escopo, modoAutomatico, permiteAumentoAutomatico);
      if (!decisao.ok) return decisao;

      const acao = await deps.repositorio.proporAcao({
        organizationId: escopo.organizationId,
        conversaId: escopo.ator.conversaId,
        clienteId: previa.value.clienteId,
        ferramenta: ferramenta.nome,
        classe: ferramenta.classe as Acao['classe'],
        entrada: { ...(previa.value.entradaParaAplicar ?? (entrada as Record<string, unknown>)) },
        previa: previa.value,
        automatica: decisao.value.motivo === null,
        solicitadaPor: escopo.ator.userId,
        requestId: escopo.requestId,
      }, decisao.value.verificarAumento);
      await auditar(acao, escopo, 'agente.acao.proposta');

      if (!acao.automatica) return ok({ estado: 'aguardando_confirmacao', acao, motivoDaConfirmacao: decisao.value.motivo ?? MOTIVO_DO_AUMENTO_ACIMA_DO_TETO });

      const aplicada = await aplicar(acao, ferramenta, escopo);
      if (!aplicada.ok) return aplicada;
      return ok({ estado: 'aplicada', acao: aplicada.value.acao, resultado: aplicada.value.resultado });
    },

    async confirmar(acaoId, escopo) {
      if (!escopo.ator) return err(SEM_ATOR);
      const acao = await deps.repositorio.acao(escopo.organizationId, acaoId);
      if (!acao || acao.conversaId !== escopo.ator.conversaId || !clienteNoEscopo(escopo, acao.clienteId)) return err(ACAO_NAO_ENCONTRADA);
      if (acao.estado !== 'pendente') return err(ACAO_JA_DECIDIDA);
      if (acaoVencida(acao, agora())) {
        await deps.repositorio.mudarEstadoDaAcao(acao.organizationId, acao.id, 'pendente', 'expirada', null);
        return err(ACAO_VENCIDA);
      }
      const ferramenta = deps.registro.porNome(acao.ferramenta);
      if (!ferramenta || !alteraConta(ferramenta)) return err(FERRAMENTA_FORA_DO_REGISTRO);

      const gasto = sobeOGasto(acao.previa);
      if (gasto !== null) {
        const avaliacao = await deps.avaliarAutonomia({
          organizationId: acao.organizationId,
          clienteId: acao.clienteId,
          moeda: acao.previa.impactoFinanceiro!.moeda,
          gastoPorDia: gasto,
        });
        if (avaliacao.veredito === 'bloqueada') {
          await deps.repositorio.mudarEstadoDaAcao(acao.organizationId, acao.id, 'pendente', 'recusada', resumo(`Bloqueada pelos limites do cliente: ${avaliacao.motivo}.`));
          return err(failure('forbidden', `Ação bloqueada pelos limites do cliente: ${avaliacao.motivo}.`));
        }
      }

      const aplicada = await aplicar(acao, ferramenta, escopo);
      return aplicada.ok ? ok(aplicada.value.acao) : aplicada;
    },

    async recusar(acaoId, escopo) {
      if (!escopo.ator) return err(SEM_ATOR);
      const acao = await deps.repositorio.acao(escopo.organizationId, acaoId);
      if (!acao || acao.conversaId !== escopo.ator.conversaId) return err(ACAO_NAO_ENCONTRADA);
      const recusada = await deps.repositorio.mudarEstadoDaAcao(acao.organizationId, acao.id, 'pendente', 'recusada', null);
      if (!recusada) return err(ACAO_JA_DECIDIDA);
      await auditar(recusada, escopo, 'agente.acao.recusada');
      return ok(recusada);
    },
  };
}
