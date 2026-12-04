import type { ClasseDeFerramenta, PreviaDaAcao } from '@/modules/ia/domain/ferramenta';
import type { Acao, Conversa, EstadoDaAcao, FerramentaUsada, Mensagem, PapelGravado } from '../domain/conversa.ts';

export type NovaMensagem = {
  readonly organizationId: string;
  readonly conversaId: string;
  readonly papel: PapelGravado;
  readonly texto: string;
  readonly ferramentas: readonly FerramentaUsada[];
  readonly requestId: string;
};

export type NovaAcao = {
  readonly organizationId: string;
  readonly conversaId: string;
  readonly clienteId: string;
  readonly ferramenta: string;
  readonly classe: Exclude<ClasseDeFerramenta, 'leitura'>;
  readonly entrada: Record<string, unknown>;
  readonly previa: PreviaDaAcao;
  readonly automatica: boolean;
  readonly solicitadaPor: string;
  readonly requestId: string;
};

export type AumentosRecentes = { readonly cliente: number; readonly campanha: number };

export type VerificacaoDeAumento = (recentes: AumentosRecentes) => Promise<boolean>;

export type ConversasRepository = {
  criar(input: { readonly organizationId: string; readonly donoId: string; readonly titulo: string; readonly clienteIds: readonly string[] }): Promise<Conversa | null>;
  listar(organizationId: string, limite: number): Promise<readonly Conversa[]>;
  obter(organizationId: string, conversaId: string): Promise<Conversa | null>;
  renomear(organizationId: string, conversaId: string, titulo: string): Promise<boolean>;
  apagar(organizationId: string, conversaId: string): Promise<boolean>;
  definirClientes(organizationId: string, conversaId: string, clienteIds: readonly string[]): Promise<boolean>;
  mensagens(organizationId: string, conversaId: string, limite: number): Promise<readonly Mensagem[]>;
  gravarMensagem(mensagem: NovaMensagem): Promise<Mensagem>;
  acoes(organizationId: string, conversaId: string): Promise<readonly Acao[]>;
  acao(organizationId: string, acaoId: string): Promise<Acao | null>;
  proporAcao(acao: NovaAcao, verificarAumentoAutomatico?: VerificacaoDeAumento): Promise<Acao>;
  mudarEstadoDaAcao(organizationId: string, acaoId: string, de: EstadoDaAcao, para: EstadoDaAcao, desfecho: string | null): Promise<Acao | null>;
};

export type ConfiguracaoDoAgente = { readonly modoAutomatico: boolean };

export type ConfiguracaoRepository = {
  ler(organizationId: string): Promise<ConfiguracaoDoAgente>;
  gravar(organizationId: string, modoAutomatico: boolean, userId: string): Promise<void>;
  avisoAceito(organizationId: string, userId: string, versao: number): Promise<boolean>;
  aceitarAviso(organizationId: string, userId: string, versao: number): Promise<void>;
};

export type VereditoDeGasto = 'dentro_do_limite' | 'sem_limite' | 'bloqueada';

export type AvaliacaoDeGasto = { readonly veredito: VereditoDeGasto; readonly motivo: string };

export type AvaliadorDeAutonomia = (pedido: {
  readonly organizationId: string;
  readonly clienteId: string;
  readonly moeda: string;
  readonly gastoPorDia: number;
}) => Promise<AvaliacaoDeGasto>;

export type BaseDeGasto = (pedido: { readonly organizationId: string; readonly clienteId: string; readonly moeda: string }) => Promise<number | null>;

export type Relogio = () => Date;
