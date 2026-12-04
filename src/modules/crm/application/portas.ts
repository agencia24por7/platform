import type { Failure } from '@/shared/result/failure';
import type { Result } from '@/shared/result/result';
import type { ContaDoCrm, EtapaDoFunil, ResumoDaNegociacao, SituacaoDaNegociacao, TipoDeTarefa } from '../domain/crm.ts';

export type CredencialDoCrm = { readonly token: string };

export type LeitorDeContasDoCrm = {
  doCliente(organizationId: string, clienteId: string): Promise<readonly ContaDoCrm[]>;
};

export type AbridorDeCredencialDoCrm = (conta: ContaDoCrm) => Promise<Result<CredencialDoCrm, Failure>>;

export type NovaTarefa = {
  readonly negociacaoId: string;
  readonly assunto: string;
  readonly tipo: TipoDeTarefa;
  readonly data: string;
  readonly hora: string;
  readonly notas?: string;
};

export type ClienteDoCrm = {
  funis(credencial: CredencialDoCrm): Promise<Result<readonly EtapaDoFunil[], Failure>>;
  negociacoes(credencial: CredencialDoCrm, filtro: { readonly situacao?: SituacaoDaNegociacao; readonly etapaId?: string; readonly limite: number }): Promise<Result<readonly ResumoDaNegociacao[], Failure>>;
  negociacao(credencial: CredencialDoCrm, id: string): Promise<Result<ResumoDaNegociacao, Failure>>;
  usuarioDoToken(credencial: CredencialDoCrm): Promise<Result<string, Failure>>;
  criarTarefa(credencial: CredencialDoCrm, usuarioId: string, tarefa: NovaTarefa): Promise<Result<true, Failure>>;
  criarAnotacao(credencial: CredencialDoCrm, usuarioId: string, negociacaoId: string, texto: string): Promise<Result<true, Failure>>;
  mudarEtapa(credencial: CredencialDoCrm, negociacaoId: string, etapaId: string): Promise<Result<true, Failure>>;
  marcarResultado(credencial: CredencialDoCrm, negociacaoId: string, resultado: { readonly ganha: boolean; readonly motivoDaPerdaId?: string }): Promise<Result<true, Failure>>;
};
