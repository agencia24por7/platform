export const NOTA_MINIMA = 0;
export const NOTA_MAXIMA = 10;
export const MINIMO_DE_PLANOS_PARA_MEDIANA = 3;
export const NOTA_NA_MEDIANA = 5;

export type UsoDoPlano = {
  readonly chamadas: number;
  readonly tokensEntrada: number;
  readonly tokensEntradaCache: number;
  readonly tokensSaida: number;
};

export const SEM_USO: UsoDoPlano = { chamadas: 0, tokensEntrada: 0, tokensEntradaCache: 0, tokensSaida: 0 };

export const tokensDoPlano = (uso: Pick<UsoDoPlano, 'tokensEntrada' | 'tokensSaida'>): number => uso.tokensEntrada + uso.tokensSaida;

export function somarUso(usos: readonly UsoDoPlano[]): UsoDoPlano {
  return usos.reduce(
    (total, uso) => ({
      chamadas: total.chamadas + uso.chamadas,
      tokensEntrada: total.tokensEntrada + uso.tokensEntrada,
      tokensEntradaCache: total.tokensEntradaCache + uso.tokensEntradaCache,
      tokensSaida: total.tokensSaida + uso.tokensSaida,
    }),
    SEM_USO,
  );
}

export function notaValida(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isFinite(valor) && valor >= NOTA_MINIMA && valor <= NOTA_MAXIMA;
}

export const arredondarNota = (valor: number): number => Math.round(valor * 10) / 10;

export function mediaDasNotas(notas: readonly number[]): number | null {
  const validas = notas.filter(notaValida);
  return validas.length === 0 ? null : arredondarNota(validas.reduce((soma, nota) => soma + nota, 0) / validas.length);
}

export function mediana(valores: readonly number[]): number | null {
  const ordenados = valores.filter((valor) => Number.isFinite(valor) && valor > 0).sort((a, b) => a - b);
  if (ordenados.length === 0) return null;
  const meio = Math.floor(ordenados.length / 2);
  return ordenados.length % 2 === 1 ? (ordenados[meio] as number) : ((ordenados[meio - 1] as number) + (ordenados[meio] as number)) / 2;
}

export function notaDeConsumo(tokens: number, medianaDosOutros: number | null, quantosOutros: number): number | null {
  if (medianaDosOutros === null || medianaDosOutros <= 0 || quantosOutros < MINIMO_DE_PLANOS_PARA_MEDIANA) return null;
  if (!Number.isFinite(tokens) || tokens < 0) return null;
  if (tokens === 0) return null;
  const nota = NOTA_NA_MEDIANA - NOTA_NA_MEDIANA * Math.log2(tokens / medianaDosOutros);
  return arredondarNota(Math.min(NOTA_MAXIMA, Math.max(NOTA_MINIMA, nota)));
}

export type ResumoDoPlano = {
  readonly notaMediaDoComite: number | null;
  readonly notasPorMembro: number;
  readonly tokens: number;
  readonly mediana: number | null;
  readonly planosNaBase: number;
  readonly notaDeConsumo: number | null;
};

export function resumirPlano(entrada: { readonly notas: readonly number[]; readonly uso: UsoDoPlano; readonly tokensDosOutrosPlanos: readonly number[] }): ResumoDoPlano {
  const tokens = tokensDoPlano(entrada.uso);
  const medianaDosOutros = mediana(entrada.tokensDosOutrosPlanos);
  return {
    notaMediaDoComite: mediaDasNotas(entrada.notas),
    notasPorMembro: entrada.notas.filter(notaValida).length,
    tokens,
    mediana: medianaDosOutros,
    planosNaBase: entrada.tokensDosOutrosPlanos.length,
    notaDeConsumo: notaDeConsumo(tokens, medianaDosOutros, entrada.tokensDosOutrosPlanos.length),
  };
}
