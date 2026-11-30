import { z } from 'zod';

export type ConfiguracaoDePesquisaDeIa = {
  readonly ligada: boolean;
  readonly maxBuscasPorDossie: number;
  readonly maxTokensPorDossie: number;
  readonly maxDossiesPorDia: number;
  readonly ttlDias: number;
};

export const PESQUISA_PADRAO: ConfiguracaoDePesquisaDeIa = {
  ligada: false,
  maxBuscasPorDossie: 30,
  maxTokensPorDossie: 300_000,
  maxDossiesPorDia: 5,
  ttlDias: 30,
};

export type TetosDePesquisa = Omit<ConfiguracaoDePesquisaDeIa, 'ligada'>;

export const FAIXAS_DA_PESQUISA: Readonly<Record<keyof TetosDePesquisa, { readonly min: number; readonly max: number }>> = {
  maxBuscasPorDossie: { min: 1, max: 200 },
  maxTokensPorDossie: { min: 10_000, max: 2_000_000 },
  maxDossiesPorDia: { min: 1, max: 50 },
  ttlDias: { min: 1, max: 90 },
};

const inteiroNaFaixa = (campo: keyof TetosDePesquisa) => z.number().int().min(FAIXAS_DA_PESQUISA[campo].min).max(FAIXAS_DA_PESQUISA[campo].max);

export const tetosDePesquisa = z
  .object({
    maxBuscasPorDossie: inteiroNaFaixa('maxBuscasPorDossie'),
    maxTokensPorDossie: inteiroNaFaixa('maxTokensPorDossie'),
    maxDossiesPorDia: inteiroNaFaixa('maxDossiesPorDia'),
    ttlDias: inteiroNaFaixa('ttlDias'),
  })
  .strict();
