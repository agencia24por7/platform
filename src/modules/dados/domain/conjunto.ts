export type TipoDeConjunto = 'diaria' | 'snapshot' | 'cadastro';

export type Agregacao = 'soma' | 'media';

export type MetricaDoConjunto = { readonly nome: string; readonly agregacao: Agregacao };

export type ContagemDoConjunto = { readonly nome: string; readonly expressao: string };

export type ConjuntoDeDados = {
  readonly nome: string;
  readonly view: string;
  readonly plataforma: string;
  readonly titulo: string;
  readonly tipo: TipoDeConjunto;
  readonly colunaDeData: string | null;
  readonly dimensoes: readonly string[];
  readonly metricas: readonly MetricaDoConjunto[];
  readonly contagens?: readonly ContagemDoConjunto[];
  readonly chaveDaFoto?: readonly string[];
  readonly semLinhaBruta?: boolean;
};
