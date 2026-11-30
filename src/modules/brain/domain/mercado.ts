import type { NOTAS_DE_EVIDENCIA } from './entrada.ts';

export const LENTES_DE_MERCADO = ['cliente', 'audiencia', 'concorrencia', 'canais', 'setor', 'regulacao'] as const;
export type LenteDeMercado = (typeof LENTES_DE_MERCADO)[number];

export const TIPO_NO_CATALOGO_DE_MERCADO: Readonly<Record<LenteDeMercado, string>> = {
  cliente: 'market_cliente',
  audiencia: 'market_audiencia',
  concorrencia: 'market_concorrencia',
  canais: 'market_canais',
  setor: 'market_setor',
  regulacao: 'market_regulacao',
};

export const TIPOS_NO_CATALOGO_DE_MERCADO: readonly string[] = LENTES_DE_MERCADO.map((lente) => TIPO_NO_CATALOGO_DE_MERCADO[lente]);

export const LIMITE_DE_ACHADOS_LIDOS = 100;

export const MOTIVO_DOSSIE_AUSENTE = 'Dossiê de mercado ausente ou vencido';

export type AchadoDeMercado = {
  readonly id: string;
  readonly lente: LenteDeMercado;
  readonly nivel: 'micro' | 'meso' | 'macro';
  readonly tipo: string;
  readonly entidade: string | null;
  readonly titulo: string;
  readonly resumo: string;
  readonly fonteUrl: string;
  readonly fonteNome: string;
  readonly fonteDominio: string;
  readonly classeDaFonte: 'oficial' | 'institucional' | 'imprensa' | 'aberta';
  readonly publicadoEm: string | null;
  readonly observadoEm: string;
  readonly validoAte: string;
  readonly nota: (typeof NOTAS_DE_EVIDENCIA)[number];
  readonly criadoEm: Date;
};

export const achadoEstaVigente = (achado: Pick<AchadoDeMercado, 'validoAte'>, hoje: string): boolean => achado.validoAte >= hoje;

export const dossieSemAchadoVigente = (achados: readonly Pick<AchadoDeMercado, 'validoAte'>[], hoje: string): boolean =>
  !achados.some((achado) => achadoEstaVigente(achado, hoje));
