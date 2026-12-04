import { BigQuery } from '@google-cloud/bigquery';
import { logger } from '@/shared/logging/logger';
import { failure } from '@/shared/result/failure';
import { err, ok } from '@/shared/result/result';
import type { LinhaDeDados, PortaDeDados } from '../application/portas.ts';

const TEMPO_MAXIMO_MS = 30_000;
const BYTES_MAXIMOS_PADRAO = 1_000_000_000;

const INDISPONIVEL = failure('unavailable', 'O warehouse de dados não respondeu agora. Tente de novo em instantes.');
const INVALIDA = failure('unavailable', 'Esta consulta não pôde ser executada neste conjunto. Não repita a mesma chamada; use dados_catalogo para conferir as colunas.');
const MUITO_GRANDE = failure('validation', 'A consulta lê dados demais. Reduza o período ou filtre por uma coluna.');

function valorSimples(valor: unknown): string | number | boolean | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === 'string' || typeof valor === 'number' || typeof valor === 'boolean') return valor;
  if (typeof valor === 'bigint') return Number(valor);
  if (typeof valor === 'object' && 'value' in valor && typeof (valor as { value: unknown }).value === 'string') return (valor as { value: string }).value;
  return Number(String(valor));
}

export function criarBigQueryDeLeitura(config: { readonly projectId: string; readonly maximoDeBytes?: number }): PortaDeDados {
  const bigquery = new BigQuery({ projectId: config.projectId });
  const maximumBytesBilled = String(Math.min(config.maximoDeBytes ?? BYTES_MAXIMOS_PADRAO, BYTES_MAXIMOS_PADRAO));

  return {
    async consultar(consulta) {
      const tipos = Object.fromEntries(Object.entries(consulta.parametros).filter(([, valor]) => Array.isArray(valor)).map(([nome]) => [nome, ['STRING']]));
      try {
        const [linhas] = await bigquery.query({
          query: consulta.sql,
          params: { ...consulta.parametros },
          types: tipos,
          maximumBytesBilled,
          jobTimeoutMs: TEMPO_MAXIMO_MS,
          labels: { origem: 'agente_dados' },
        });
        const normalizadas: LinhaDeDados[] = (linhas as Record<string, unknown>[]).map((linha) =>
          Object.fromEntries(Object.entries(linha).map(([coluna, valor]) => [coluna, valorSimples(valor)])),
        );
        return ok(normalizadas);
      } catch (erro) {
        const mensagem = erro instanceof Error ? erro.message : '';
        const motivo = (erro as { errors?: { reason?: string }[] }).errors?.[0]?.reason ?? 'desconhecido';
        logger.warn('dados.consulta_falhou', { motivo, conjunto: consulta.conjunto.nome });
        if (/bytes billed|maximum bytes/i.test(mensagem)) return err(MUITO_GRANDE);
        return err(motivo === 'invalidQuery' || motivo === 'accessDenied' ? INVALIDA : INDISPONIVEL);
      }
    },
  };
}
