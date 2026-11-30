import type { ConsultasDaLente, Lente, Sinal } from '../domain/index.ts';

export type PedidoDeColeta = {
  readonly organizationId: string;
  readonly clientId: string;
  readonly execucaoId: string;
  readonly lente: Lente;
  readonly consultas: ConsultasDaLente;
  readonly hoje: string;
  readonly sinal?: AbortSignal;
};

export type ResultadoDaColeta = {
  readonly sinais: readonly Sinal[];
  readonly falhas: readonly string[];
  readonly corridasPagas: number;
};

export type ChamadaApify = {
  readonly organizationId: string;
  readonly clientId: string;
  readonly execucaoId: string;
  readonly lente: Lente;
  readonly tipo: 'busca_google' | 'hashtag_instagram';
  readonly consultas: number;
  readonly sinais: number;
  readonly status: 'ok' | 'falha';
  readonly falha?: string;
  readonly duracaoMs: number;
  readonly custoEstimadoUsd: number;
  readonly chamadoEm: string;
};

export type RegistroDeChamadasApify = (chamadas: readonly ChamadaApify[]) => Promise<void>;

export type ColetorDeSinais = {
  coletar(pedido: PedidoDeColeta): Promise<ResultadoDaColeta>;
};

export const SEM_COLETA: ResultadoDaColeta = { sinais: [], falhas: [], corridasPagas: 0 };
