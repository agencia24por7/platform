import { failure, type Failure } from '../../../shared/result/failure.ts';
import { err, ok, type Result } from '../../../shared/result/result.ts';

export type PlataformaDeMidia = 'google' | 'meta';

export type ContaDeMidia = {
  readonly id: string;
  readonly organizationId: string;
  readonly clienteId: string;
  readonly connectionId: string;
  readonly plataforma: PlataformaDeMidia;
  readonly externalId: string;
  readonly nome: string;
  readonly moeda: string;
  readonly fuso: string;
};

export type StatusDeMidia = 'ativa' | 'pausada' | 'removida' | 'outro';
export type StatusAlteravel = 'ativa' | 'pausada';
export type NivelDoAlvo = 'campanha' | 'grupo' | 'anuncio';

export type Campanha = {
  readonly id: string;
  readonly nome: string;
  readonly status: StatusDeMidia;
  readonly objetivo: string | null;
  readonly orcamentoDiario: number | null;
  readonly orcamentoCompartilhado: boolean;
  readonly inicio: string | null;
  readonly fim: string | null;
};

export type GrupoDeAnuncios = {
  readonly id: string;
  readonly campanhaId: string;
  readonly nome: string;
  readonly status: StatusDeMidia;
  readonly orcamentoDiario: number | null;
};

export type Anuncio = {
  readonly id: string;
  readonly grupoId: string;
  readonly nome: string;
  readonly status: StatusDeMidia;
  readonly tipo: string | null;
};

export type LinhaDeDesempenho = {
  readonly campanhaId: string;
  readonly campanhaNome: string;
  readonly impressoes: number;
  readonly cliques: number;
  readonly gasto: number;
  readonly conversoes: number;
  readonly valorDasConversoes: number | null;
};

export const TETO_DO_ORCAMENTO_DIARIO = 1_000_000;

const MOEDAS_SEM_CENTAVOS: readonly string[] = ['CLP', 'COP', 'CRC', 'HUF', 'ISK', 'IDR', 'JPY', 'KRW', 'PYG', 'TWD', 'VND'];
const MICROS_POR_UNIDADE = 1_000_000;

export function fatorDaMenorUnidade(moeda: string): number {
  return MOEDAS_SEM_CENTAVOS.includes(moeda.toUpperCase()) ? 1 : 100;
}

export function microsDe(valor: number): number {
  return Math.round(valor * MICROS_POR_UNIDADE);
}

export function valorDeMicros(micros: number | string): number {
  return Number(micros) / MICROS_POR_UNIDADE;
}

export function menorUnidadeDe(valor: number, moeda: string): number {
  return Math.round(valor * fatorDaMenorUnidade(moeda));
}

export function arredondarParaMoeda(valor: number, moeda: string): number {
  return menorUnidadeDe(valor, moeda) / fatorDaMenorUnidade(moeda);
}

export function valorDeMenorUnidade(menorUnidade: number | string, moeda: string): number {
  return Number(menorUnidade) / fatorDaMenorUnidade(moeda);
}

export function validarOrcamentoDiario(valor: number): Result<number, Failure> {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) {
    return err(failure('validation', 'O orçamento diário precisa ser um número.'));
  }
  if (valor <= 0) return err(failure('validation', 'O orçamento diário precisa ser maior que zero.'));
  if (Math.abs(valor * 100 - Math.round(valor * 100)) > 1e-6) {
    return err(failure('validation', 'O orçamento diário aceita no máximo duas casas decimais.'));
  }
  if (valor > TETO_DO_ORCAMENTO_DIARIO) {
    return err(failure('validation', `O orçamento diário não pode passar de ${TETO_DO_ORCAMENTO_DIARIO}.`));
  }
  return ok(valor);
}

export function variacaoPercentual(antes: number | null, depois: number): number | null {
  if (antes === null || antes <= 0) return null;
  return Math.round(((depois - antes) / antes) * 1000) / 10;
}

export function orcamentoComVariacao(antes: number, percentual: number): number {
  return Math.round(antes * (1 + percentual / 100) * 100) / 100;
}

export const OBJETIVOS_DE_CRIACAO = ['trafego', 'leads', 'vendas', 'reconhecimento'] as const;
export type ObjetivoDeCriacao = (typeof OBJETIVOS_DE_CRIACAO)[number];

export const OBJETIVO_NA_META: Readonly<Record<ObjetivoDeCriacao, string>> = {
  trafego: 'OUTCOME_TRAFFIC',
  leads: 'OUTCOME_LEADS',
  vendas: 'OUTCOME_SALES',
  reconhecimento: 'OUTCOME_AWARENESS',
};

export type EstrategiaDeLanceDoGoogle = 'targetSpend' | 'maximizeConversions';

export const ESTRATEGIA_NO_GOOGLE: Readonly<Record<ObjetivoDeCriacao, EstrategiaDeLanceDoGoogle>> = {
  trafego: 'targetSpend',
  leads: 'maximizeConversions',
  vendas: 'maximizeConversions',
  reconhecimento: 'targetSpend',
};

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

export function dataIsoValida(texto: string): boolean {
  if (!DATA_ISO.test(texto)) return false;
  const data = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(data.getTime()) && data.toISOString().startsWith(texto);
}

export function periodoValido(inicio: string, fim: string): boolean {
  return dataIsoValida(inicio) && dataIsoValida(fim) && inicio <= fim;
}

export const DIGITOS = /^\d{1,20}$/;
