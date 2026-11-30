import { z } from 'zod';

export type ConfiguracaoDeRetomadaDeIa = {
  readonly ligada: boolean;
  readonly validadeEmDias: number;
};

export const RETOMADA_PADRAO: ConfiguracaoDeRetomadaDeIa = { ligada: true, validadeEmDias: 10 };

export const FAIXA_DA_VALIDADE_DA_RETOMADA = { min: 1, max: 90 } as const;

export const configuracaoDeRetomada = z
  .object({
    ligada: z.boolean(),
    validadeEmDias: z.number().int().min(FAIXA_DA_VALIDADE_DA_RETOMADA.min).max(FAIXA_DA_VALIDADE_DA_RETOMADA.max),
  })
  .strict();
