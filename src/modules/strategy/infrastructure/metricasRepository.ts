import { withTenant } from '@/shared/db/tenant';
import type { NotaDeMembro, RegistroDeMetricas } from '@/modules/strategy/application/metricas';

const VIOLACAO_DE_UNICIDADE = '23505';

const jaRegistrada = (falha: unknown): boolean => typeof falha === 'object' && falha !== null && (falha as { code?: string }).code === VIOLACAO_DE_UNICIDADE;

async function gravarNota(entrada: NotaDeMembro): Promise<void> {
  await withTenant(entrada.organizationId, async (tx) => {
    await tx`
      INSERT INTO core.strategy_plan_metricas (organization_id, client_id, plan_id, version_id, execution_id, tipo, comite, membro, nota)
      SELECT v.organization_id, v.client_id, v.plan_id, v.id, ${entrada.execucaoId}::uuid, 'nota_de_membro', ${entrada.comite}::text, ${entrada.membro}::text, ${entrada.nota}::numeric
        FROM core.strategy_plan_versions v
       WHERE v.id = ${entrada.versaoId} AND v.organization_id = ${entrada.organizationId} AND v.plan_id = ${entrada.planoId}
    `;
  });
}

export function createMetricasRepository(): RegistroDeMetricas {
  return {
    async registrarNota(entrada) {
      try {
        await gravarNota(entrada);
      } catch (falha) {
        if (!jaRegistrada(falha)) throw falha;
      }
    },

    async registrarUso(entrada) {
      await withTenant(entrada.organizationId, async (tx) => {
        await tx`
          INSERT INTO core.strategy_plan_metricas
            (organization_id, client_id, plan_id, version_id, execution_id, tipo, chamadas, tokens_entrada, tokens_entrada_cache, tokens_saida, ms_ia)
          SELECT p.organization_id, p.client_id, p.id, ${entrada.versaoId}::uuid, ${entrada.execucaoId}::uuid, 'uso_do_passo',
                 ${entrada.uso.chamadas}::int, ${entrada.uso.tokensEntrada}::bigint, ${entrada.uso.tokensEntradaCache}::bigint, ${entrada.uso.tokensSaida}::bigint, ${Math.round(entrada.msDeIa)}::bigint
            FROM core.strategy_plans p
           WHERE p.id = ${entrada.planoId} AND p.organization_id = ${entrada.organizationId} AND p.client_id = ${entrada.clientId}
        `;
      });
    },
  };
}
