import type { Failure } from '@/shared/result/failure';
import type { Result } from '@/shared/result/result';
import type {
  Anuncio,
  Campanha,
  ContaDeMidia,
  GrupoDeAnuncios,
  LinhaDeDesempenho,
  NivelDoAlvo,
  ObjetivoDeCriacao,
  PlataformaDeMidia,
  StatusAlteravel,
  StatusDeMidia,
} from '../domain/midia.ts';
import type { AgregacaoDeEventos, NivelDeInsights, RecorteDaMeta } from '../domain/relatorios.ts';

export type CredencialDeMidia = {
  readonly token: string;
  readonly cabecalhos: Readonly<Record<string, string>>;
  readonly provaDoSegredo: string | null;
};

export type OpcoesDeEscrita = { readonly validarSomente: boolean };

export type ConsultaDeCampanhas = { readonly status?: StatusDeMidia; readonly campanhaId?: string; readonly limite: number };
export type ConsultaDeGrupos = { readonly campanhaId?: string; readonly grupoId?: string; readonly limite: number };
export type ConsultaDeAnuncios = {
  readonly campanhaId?: string;
  readonly grupoId?: string;
  readonly anuncioId?: string;
  readonly limite: number;
};
export type PeriodoDeDesempenho = { readonly inicio: string; readonly fim: string };
export type PedidoDeStatus = { readonly nivel: NivelDoAlvo; readonly id: string; readonly status: StatusAlteravel };
export type PedidoDeOrcamento = { readonly campanhaId: string; readonly valor: number };
export type PedidoDeCampanha = { readonly nome: string; readonly objetivo: ObjetivoDeCriacao; readonly orcamentoDiario: number };

export type PedidoDeRelatorio = {
  readonly relatorio: string;
  readonly periodo: PeriodoDeDesempenho | null;
  readonly campanhaId?: string;
  readonly nivel?: NivelDeInsights;
  readonly recorte?: RecorteDaMeta;
  readonly agregacao?: AgregacaoDeEventos;
  readonly datasetsPermitidos?: readonly string[];
  readonly limite: number;
};

export type LinhaDeRelatorio = Readonly<Record<string, string | number | null>>;
export type RelatorioAoVivo = { readonly colunas: readonly string[]; readonly linhas: readonly LinhaDeRelatorio[]; readonly truncado: boolean };

export type ClienteDeMidia = {
  relatorio(conta: ContaDeMidia, credencial: CredencialDeMidia, pedido: PedidoDeRelatorio): Promise<Result<RelatorioAoVivo, Failure>>;
  listarCampanhas(conta: ContaDeMidia, credencial: CredencialDeMidia, consulta: ConsultaDeCampanhas): Promise<Result<readonly Campanha[], Failure>>;
  listarGrupos(conta: ContaDeMidia, credencial: CredencialDeMidia, consulta: ConsultaDeGrupos): Promise<Result<readonly GrupoDeAnuncios[], Failure>>;
  listarAnuncios(conta: ContaDeMidia, credencial: CredencialDeMidia, consulta: ConsultaDeAnuncios): Promise<Result<readonly Anuncio[], Failure>>;
  desempenho(conta: ContaDeMidia, credencial: CredencialDeMidia, periodo: PeriodoDeDesempenho): Promise<Result<readonly LinhaDeDesempenho[], Failure>>;
  mudarStatus(conta: ContaDeMidia, credencial: CredencialDeMidia, pedido: PedidoDeStatus, opcoes: OpcoesDeEscrita): Promise<Result<void, Failure>>;
  mudarOrcamentoDiario(conta: ContaDeMidia, credencial: CredencialDeMidia, pedido: PedidoDeOrcamento, opcoes: OpcoesDeEscrita): Promise<Result<void, Failure>>;
  criarCampanha(conta: ContaDeMidia, credencial: CredencialDeMidia, pedido: PedidoDeCampanha, opcoes: OpcoesDeEscrita): Promise<Result<{ readonly id: string | null }, Failure>>;
};

export type ClientesDeMidia = Readonly<Record<PlataformaDeMidia, ClienteDeMidia>>;

export type AbridorDeCredencial = (conta: ContaDeMidia) => Promise<Result<CredencialDeMidia, Failure>>;

export type LeitorDeDatasets = (organizationId: string, clienteId: string) => Promise<readonly string[]>;

export type LeitorDeContas = {
  porId(organizationId: string, contaId: string): Promise<ContaDeMidia | null>;
  daOrganizacao(organizationId: string): Promise<readonly ContaDeMidia[]>;
};

export type PedidoDeAvaliacaoDeGasto = {
  readonly organizationId: string;
  readonly clienteId: string;
  readonly plataforma: PlataformaDeMidia;
  readonly moeda: string;
  readonly orcamentoDiarioAntes: number | null;
  readonly orcamentoDiarioDepois: number;
};

export type AvaliadorDeGasto = (pedido: PedidoDeAvaliacaoDeGasto) => Promise<{
  readonly bloqueada: boolean;
  readonly motivo: string | null;
  readonly avisos: readonly string[];
}>;
