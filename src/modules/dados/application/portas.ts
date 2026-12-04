import type { Failure } from '@/shared/result/failure';
import type { Result } from '@/shared/result/result';
import type { ConsultaMontada } from '../domain/consulta.ts';

export type LinhaDeDados = Readonly<Record<string, string | number | boolean | null>>;

export interface PortaDeDados {
  consultar(consulta: ConsultaMontada): Promise<Result<readonly LinhaDeDados[], Failure>>;
}
