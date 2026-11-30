import type { UsoDoPlano } from '../domain/metricas.ts';

export type AlvoDaMetrica = {
  readonly organizationId: string;
  readonly clientId: string;
  readonly planoId: string;
  readonly execucaoId: string;
};

export type NotaDeMembro = AlvoDaMetrica & {
  readonly versaoId: string;
  readonly comite: string;
  readonly membro: string;
  readonly nota: number;
};

export type UsoDoPasso = AlvoDaMetrica & {
  readonly versaoId: string | null;
  readonly uso: UsoDoPlano;
  readonly msDeIa: number;
};

export type RegistroDeMetricas = {
  registrarNota(nota: NotaDeMembro): Promise<void>;
  registrarUso(uso: UsoDoPasso): Promise<void>;
};

export const SEM_REGISTRO_DE_METRICAS: RegistroDeMetricas = {
  async registrarNota() {},
  async registrarUso() {},
};
