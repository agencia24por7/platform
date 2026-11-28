import { z } from 'zod';

const FORMATO_DE_DATA = /^\d{4}-\d{2}-\d{2}$/;

export function dataIsoValida(texto: string): boolean {
  if (!FORMATO_DE_DATA.test(texto)) return false;
  const data = new Date(`${texto}T00:00:00.000Z`);
  return !Number.isNaN(data.getTime()) && data.toISOString().startsWith(texto);
}

const doisDigitos = (valor: string) => valor.padStart(2, '0');

export function normalizarData(valor: unknown): unknown {
  if (typeof valor !== 'string') return valor;
  const texto = valor.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(texto);
  if (iso) return `${iso[1]}-${doisDigitos(iso[2]!)}-${doisDigitos(iso[3]!)}`;
  const brasileira = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texto);
  if (brasileira) return `${brasileira[3]}-${doisDigitos(brasileira[2]!)}-${doisDigitos(brasileira[1]!)}`;
  return valor;
}

const esquemaDataEstrita = z.string().refine(dataIsoValida, 'Data ISO YYYY-MM-DD válida.');
export const esquemaData = z.preprocess(normalizarData, esquemaDataEstrita) as unknown as z.ZodType<string>;

export function venceu(validoAte: string | undefined, hoje: string): boolean {
  return validoAte !== undefined && validoAte < hoje;
}
