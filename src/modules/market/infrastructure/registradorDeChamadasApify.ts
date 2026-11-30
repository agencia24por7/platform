import { BigQuery } from '@google-cloud/bigquery';
import { env } from '@/shared/config/env';
import { logger } from '@/shared/logging/logger';
import type { ChamadaApify, RegistroDeChamadasApify } from '../application/coletor.ts';

const TABELA = 'gov_apify_chamadas';

export function criarRegistradorDeChamadasApify(): RegistroDeChamadasApify {
  const config = env();
  if (!config.BQ_PROJECT_ID) return async () => undefined;
  const bigquery = new BigQuery({ projectId: config.BQ_PROJECT_ID });
  const destino = `\`${config.BQ_PROJECT_ID}.${config.BQ_DATASET}.${TABELA}\``;
  const maximumBytesBilled = String(config.BQ_MAXIMO_BYTES_FATURADOS);

  const gravar = async (chamada: ChamadaApify): Promise<void> => {
    const [job] = await bigquery.createQueryJob({
      query: `INSERT INTO ${destino}
        (organization_id, client_id, execucao_id, lente, tipo, consultas, sinais, status, falha, duracao_ms, custo_estimado_usd, chamado_em)
        VALUES (@organizationId, @clientId, @execucaoId, @lente, @tipo, @consultas, @sinais, @status, @falha, @duracaoMs, CAST(@custo AS NUMERIC), TIMESTAMP(@chamadoEm))`,
      maximumBytesBilled,
      params: {
        organizationId: chamada.organizationId,
        clientId: chamada.clientId,
        execucaoId: chamada.execucaoId,
        lente: chamada.lente,
        tipo: chamada.tipo,
        consultas: chamada.consultas,
        sinais: chamada.sinais,
        status: chamada.status,
        falha: chamada.falha ?? null,
        duracaoMs: chamada.duracaoMs,
        custo: chamada.custoEstimadoUsd.toFixed(6),
        chamadoEm: chamada.chamadoEm,
      },
      types: { falha: 'STRING', consultas: 'INT64', sinais: 'INT64', duracaoMs: 'INT64', custo: 'STRING' },
    });
    await job.getQueryResults();
  };

  return async (chamadas) => {
    const resultados = await Promise.allSettled(chamadas.map(gravar));
    const falhas = resultados.filter((resultado) => resultado.status === 'rejected').length;
    if (falhas > 0) logger.warn('market.pesquisa.registro_apify_falhou', { falhas, total: chamadas.length });
  };
}
