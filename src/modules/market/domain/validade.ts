export const LIMITES_DA_VALIDADE = { minimoEmDias: 1, maximoEmDias: 90, padraoEmDias: 30 } as const;

const MILISSEGUNDOS_POR_DIA = 86_400_000;

export function ttlEmDiasValido(ttlDias: number): number {
  if (!Number.isFinite(ttlDias)) return LIMITES_DA_VALIDADE.padraoEmDias;
  return Math.min(LIMITES_DA_VALIDADE.maximoEmDias, Math.max(LIMITES_DA_VALIDADE.minimoEmDias, Math.trunc(ttlDias)));
}

export function validoAte(observadoEm: Date, ttlDias: number): Date {
  if (Number.isNaN(observadoEm.getTime())) throw new RangeError('Data de observação inválida.');
  return new Date(observadoEm.getTime() + ttlEmDiasValido(ttlDias) * MILISSEGUNDOS_POR_DIA);
}
