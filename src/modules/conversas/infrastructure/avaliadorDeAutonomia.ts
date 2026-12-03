import type { RegrasService } from '@/modules/clients/application/regrasService';
import type { ConjuntoVigente } from '@/modules/clients/domain/regras/index';
import { valorEmCentavos } from '@/modules/clients/domain/regras/valor';
import { avaliarContraLimites } from '@/modules/strategy/infrastructure/avaliadorDeLimites';
import type { AvaliacaoDeGasto, AvaliadorDeAutonomia, Relogio } from '../application/portas.ts';

const DIAS_DO_MES_PROJETADO = 30;
const MOEDA_DOS_LIMITES = 'BRL';

const LIMITES_INDISPONIVEIS: AvaliacaoDeGasto = { veredito: 'bloqueada', motivo: 'as regras vigentes do cliente não puderam ser lidas' };

export function criarAvaliadorDeAutonomia(deps: { readonly regras: Pick<RegrasService, 'conjuntoParaAgente'>; readonly relogio?: Relogio }): AvaliadorDeAutonomia {
  const agora = deps.relogio ?? (() => new Date());

  return async ({ organizationId, clienteId, moeda, gastoPorDia }) => {
    if (moeda !== MOEDA_DOS_LIMITES) return { veredito: 'sem_limite', motivo: `a conta opera em ${moeda} e os limites do cliente são em reais` };
    if (!Number.isFinite(gastoPorDia) || gastoPorDia < 0) return { veredito: 'bloqueada', motivo: 'valor de gasto inválido' };

    const centavosNoMes = valorEmCentavos(Math.round(gastoPorDia * 100) * DIAS_DO_MES_PROJETADO);
    if (!centavosNoMes.ok) return { veredito: 'bloqueada', motivo: 'valor de gasto inválido' };

    let conjunto: Awaited<ReturnType<RegrasService['conjuntoParaAgente']>>;
    try {
      conjunto = await deps.regras.conjuntoParaAgente({ organizationId, clientId: clienteId });
    } catch {
      return LIMITES_INDISPONIVEIS;
    }
    if (!conjunto.ok) return LIMITES_INDISPONIVEIS;

    const vigentes: ConjuntoVigente = { decisoes: conjunto.value.decisoes, conflitos: conjunto.value.conflitos, porChaveEEscopo: new Map() };
    const avaliacao = avaliarContraLimites(
      'gasto',
      centavosNoMes.value,
      conjunto.value.decisoes,
      conjunto.value.definicoes,
      vigentes,
      { dias: DIAS_DO_MES_PROJETADO, meses: 1 },
      agora(),
    );
    if (avaliacao.veredito === 'bloqueia') return { veredito: 'bloqueada', motivo: avaliacao.motivo };
    if (avaliacao.veredito === 'sem_regra') return { veredito: 'sem_limite', motivo: avaliacao.motivo };
    return { veredito: 'dentro_do_limite', motivo: avaliacao.motivo };
  };
}
