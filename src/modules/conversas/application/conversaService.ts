import type { AuditRecorder } from '@/modules/audit/application/auditRecorder';
import type { Ator } from '@/modules/audit/domain/actor';
import type { EscopoDoAgente } from '@/modules/ia/domain/ferramenta';
import { canAdminister, canOperate, type MemberRole } from '@/modules/identity/domain/user';
import { failure, type Failure } from '@/shared/result/failure';
import { err, ok, type Result } from '@/shared/result/result';
import {
  CLIENTES_POR_CONVERSA,
  CONVERSAS_NA_LISTA,
  tituloDaPrimeiraMensagem,
  tituloValido,
  type Acao,
  type Conversa,
  type Mensagem,
} from '../domain/conversa.ts';
import { VERSAO_DO_AVISO_DE_ESCRITA } from '../domain/avisoDeEscrita.ts';
import type { PortaoDeAcoes } from './portaoDeAcoes.ts';
import type { ConfiguracaoDoAgente, ConfiguracaoRepository, ConversasRepository } from './portas.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MENSAGENS_NA_TELA = 200;

export type Quem = { readonly organizationId: string; readonly userId: string };

export type ConversaAberta = {
  readonly conversa: Conversa;
  readonly mensagens: readonly Mensagem[];
  readonly acoes: readonly Acao[];
};

export type ConversaService = {
  criar(quem: Quem, input: { readonly primeiraMensagem?: string; readonly clienteIds: readonly string[] }): Promise<Result<Conversa, Failure>>;
  listar(quem: Quem): Promise<readonly Conversa[]>;
  abrir(quem: Quem, conversaId: string): Promise<Result<ConversaAberta, Failure>>;
  renomear(quem: Quem, conversaId: string, titulo: string): Promise<Result<true, Failure>>;
  apagar(quem: Quem, conversaId: string, ator: Ator): Promise<Result<true, Failure>>;
  definirClientes(quem: Quem, conversaId: string, clienteIds: readonly string[]): Promise<Result<Conversa, Failure>>;
  decidirAcao(conversaId: string, acaoId: string, decisao: 'confirmar' | 'recusar', escopo: EscopoDoAgente): Promise<Result<{ readonly acao: Acao; readonly registro: Mensagem }, Failure>>;
  configuracao(organizationId: string): Promise<ConfiguracaoDoAgente>;
  definirModoAutomatico(quem: Quem & { readonly papel: MemberRole }, ligado: boolean, ator: Ator): Promise<Result<ConfiguracaoDoAgente, Failure>>;
  avisoDeEscritaAceito(quem: Quem): Promise<boolean>;
  aceitarAvisoDeEscrita(quem: Quem & { readonly papel: MemberRole }, ator: Ator): Promise<Result<true, Failure>>;
};

const NAO_ENCONTRADA = failure('not_found', 'Conversa não encontrada.');
const TITULO_INVALIDO = failure('validation', 'O título precisa ter entre 1 e 120 caracteres.');
const CLIENTES_INVALIDOS = failure('validation', `Escolha até ${CLIENTES_POR_CONVERSA} clientes que você alcança nesta organização.`);
const SO_OPERADOR_ACEITA = failure('forbidden', 'Só quem opera contas de anúncio (operador, administrador ou dono) aceita o aviso de escrita.');
const AVISO_PENDENTE = failure('forbidden', 'Aceite o aviso de escrita na tela do agente antes de confirmar alterações em contas de anúncio ou no RD Station.');
const SO_ADMIN = failure('forbidden', 'Só administrador ou dono da organização liga ou desliga o modo automático.');

function idsValidos(ids: readonly string[]): readonly string[] | null {
  const unicos = [...new Set(ids)];
  return unicos.length <= CLIENTES_POR_CONVERSA && unicos.every((id) => UUID.test(id)) ? unicos : null;
}

function textoDoRegistro(acao: Acao, decisao: 'confirmar' | 'recusar', falha: Failure | null): string {
  const qual = `"${acao.previa.titulo}" (ação ${acao.id.slice(0, 8)})`;
  if (decisao === 'recusar') return `A pessoa recusou a ação ${qual}. Nada foi alterado.`;
  if (falha?.details?.desfecho === 'desconhecido') {
    return `A pessoa confirmou a ação ${qual}, mas a plataforma não confirmou o resultado: ela pode ou não ter sido aplicada. Não proponha de novo sem pedir à pessoa que confira na conta.`;
  }
  if (falha) return `A pessoa confirmou a ação ${qual}, mas ela não foi aplicada: ${falha.message}`;
  return `A pessoa confirmou e a ação ${qual} foi aplicada na plataforma.`;
}

export function createConversaService(deps: {
  readonly repositorio: ConversasRepository;
  readonly configuracao: ConfiguracaoRepository;
  readonly portao: Pick<PortaoDeAcoes, 'confirmar' | 'recusar'>;
  readonly audit: AuditRecorder;
}): ConversaService {
  const { repositorio } = deps;

  return {
    async criar(quem, input) {
      const clienteIds = idsValidos(input.clienteIds);
      if (!clienteIds) return err(CLIENTES_INVALIDOS);
      const criada = await repositorio.criar({
        organizationId: quem.organizationId,
        donoId: quem.userId,
        titulo: tituloDaPrimeiraMensagem(input.primeiraMensagem ?? ''),
        clienteIds,
      });
      return criada ? ok(criada) : err(CLIENTES_INVALIDOS);
    },

    listar(quem) {
      return repositorio.listar(quem.organizationId, CONVERSAS_NA_LISTA);
    },

    async abrir(quem, conversaId) {
      if (!UUID.test(conversaId)) return err(NAO_ENCONTRADA);
      const conversa = await repositorio.obter(quem.organizationId, conversaId);
      if (!conversa || conversa.donoId !== quem.userId) return err(NAO_ENCONTRADA);
      const [mensagens, acoes] = await Promise.all([
        repositorio.mensagens(quem.organizationId, conversaId, MENSAGENS_NA_TELA),
        repositorio.acoes(quem.organizationId, conversaId),
      ]);
      return ok({ conversa, mensagens, acoes });
    },

    async renomear(quem, conversaId, titulo) {
      const limpo = tituloValido(titulo);
      if (!limpo) return err(TITULO_INVALIDO);
      if (!UUID.test(conversaId)) return err(NAO_ENCONTRADA);
      return (await repositorio.renomear(quem.organizationId, conversaId, limpo)) ? ok(true) : err(NAO_ENCONTRADA);
    },

    async apagar(quem, conversaId, ator) {
      if (!UUID.test(conversaId)) return err(NAO_ENCONTRADA);
      if (!(await repositorio.apagar(quem.organizationId, conversaId))) return err(NAO_ENCONTRADA);
      await deps.audit.record({
        organizationId: quem.organizationId,
        actorType: 'user',
        actorId: quem.userId,
        action: 'agente.conversa.apagada',
        targetType: 'agent_conversation',
        targetId: conversaId,
        requestId: ator.requestId,
        sourceIp: ator.sourceIp,
        metadata: {},
      });
      return ok(true);
    },

    async definirClientes(quem, conversaId, ids) {
      const clienteIds = idsValidos(ids);
      if (!clienteIds) return err(CLIENTES_INVALIDOS);
      if (!UUID.test(conversaId)) return err(NAO_ENCONTRADA);
      if (!(await repositorio.definirClientes(quem.organizationId, conversaId, clienteIds))) return err(CLIENTES_INVALIDOS);
      const conversa = await repositorio.obter(quem.organizationId, conversaId);
      return conversa ? ok(conversa) : err(NAO_ENCONTRADA);
    },

    async decidirAcao(conversaId, acaoId, decisao, escopo) {
      const ator = escopo.ator;
      if (!UUID.test(conversaId) || !UUID.test(acaoId) || !ator || ator.conversaId !== conversaId) return err(NAO_ENCONTRADA);
      if (decisao === 'confirmar' && !(await deps.configuracao.avisoAceito(escopo.organizationId, ator.userId, VERSAO_DO_AVISO_DE_ESCRITA))) {
        return err(AVISO_PENDENTE);
      }
      const antes = await repositorio.acao(escopo.organizationId, acaoId);
      if (!antes || antes.conversaId !== conversaId) return err(NAO_ENCONTRADA);

      const decidida = decisao === 'confirmar' ? await deps.portao.confirmar(acaoId, escopo) : await deps.portao.recusar(acaoId, escopo);
      if (!decidida.ok && decidida.error.code === 'conflict') {
        const atual = await repositorio.acao(escopo.organizationId, acaoId);
        if (antes.estado === 'pendente' && atual?.estado === 'expirada') {
          await repositorio.gravarMensagem({
            organizationId: escopo.organizationId,
            conversaId,
            papel: 'registro',
            texto: `A ação "${atual.previa.titulo}" (ação ${atual.id.slice(0, 8)}) venceu antes da decisão da pessoa e não foi aplicada. Se ainda for desejada, proponha de novo com uma prévia nova.`,
            ferramentas: [],
            requestId: escopo.requestId,
          });
        }
        return decidida;
      }
      if (!decidida.ok && decidida.error.code === 'not_found') return decidida;

      const depois = (await repositorio.acao(escopo.organizationId, acaoId)) ?? antes;
      const registro = await repositorio.gravarMensagem({
        organizationId: escopo.organizationId,
        conversaId,
        papel: 'registro',
        texto: textoDoRegistro(depois, decisao, decidida.ok ? null : decidida.error),
        ferramentas: [],
        requestId: escopo.requestId,
      });
      return ok({ acao: depois, registro });
    },

    configuracao(organizationId) {
      return deps.configuracao.ler(organizationId);
    },

    avisoDeEscritaAceito(quem) {
      return deps.configuracao.avisoAceito(quem.organizationId, quem.userId, VERSAO_DO_AVISO_DE_ESCRITA);
    },

    async aceitarAvisoDeEscrita(quem, ator) {
      if (!canOperate(quem.papel)) return err(SO_OPERADOR_ACEITA);
      await deps.configuracao.aceitarAviso(quem.organizationId, quem.userId, VERSAO_DO_AVISO_DE_ESCRITA);
      await deps.audit.record({
        organizationId: quem.organizationId,
        actorType: 'user',
        actorId: quem.userId,
        action: 'agente.aviso_de_escrita.aceito',
        targetType: 'organization',
        targetId: quem.organizationId,
        requestId: ator.requestId,
        sourceIp: ator.sourceIp,
        metadata: { versao: VERSAO_DO_AVISO_DE_ESCRITA },
      });
      return ok(true);
    },

    async definirModoAutomatico(quem, ligado, ator) {
      if (!canAdminister(quem.papel)) return err(SO_ADMIN);
      await deps.configuracao.gravar(quem.organizationId, ligado, quem.userId);
      await deps.audit.record({
        organizationId: quem.organizationId,
        actorType: 'user',
        actorId: quem.userId,
        action: ligado ? 'agente.modo_automatico.ligado' : 'agente.modo_automatico.desligado',
        targetType: 'organization',
        targetId: quem.organizationId,
        requestId: ator.requestId,
        sourceIp: ator.sourceIp,
        metadata: {},
      });
      return ok({ modoAutomatico: ligado });
    },
  };
}
