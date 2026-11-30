import type { Plano } from './plano.ts';

type Plataformas = Plano['plano_de_midia']['plataformas'];
type CampoDaMidia = Plataformas[number]['secoes'][number]['campos'][number];

const MICROS_POR_CENTAVO = 10_000n;
const TOLERANCIA_EM_PERCENTUAL = 1n;
const UM_DIA_MS = 86_400_000;
const CAMPOS_DIARIOS_DA_META = ['campaign_daily_budget', 'adset_daily_budget'];
const CAMPOS_VITALICIOS_DA_META = ['campaign_lifetime_budget', 'adset_lifetime_budget'];

function dias(inicio: string, fim: string): bigint {
  const total = Math.round((Date.parse(`${fim}T00:00:00.000Z`) - Date.parse(`${inicio}T00:00:00.000Z`)) / UM_DIA_MS) + 1;
  return BigInt(Math.max(1, total));
}

function divisaoArredondada(numerador: bigint, divisor: bigint): bigint {
  return (numerador + divisor / 2n) / divisor;
}

function inteiroDe(valor: CampoDaMidia['valor'] | undefined): bigint | null {
  return typeof valor === 'number' && Number.isSafeInteger(valor) ? BigInt(valor) : null;
}

function foraDaTolerancia(atual: bigint, esperado: bigint, totalEsperado: bigint, multiplicador: bigint): boolean {
  const diferenca = atual * multiplicador > totalEsperado ? atual * multiplicador - totalEsperado : totalEsperado - atual * multiplicador;
  return diferenca * 100n > totalEsperado * TOLERANCIA_EM_PERCENTUAL && atual !== esperado;
}

type Esperados = { readonly verba: bigint; readonly dias: bigint; readonly diaria: bigint };

function novoValorGoogle(campos: ReadonlyMap<string, CampoDaMidia['valor']>, esperados: Esperados): bigint | null {
  const atual = inteiroDe(campos.get('budget_amount_micros'));
  if (atual === null) return null;
  const periodo = campos.get('budget_period');
  const total = periodo === 'CUSTOM_PERIOD';
  const esperadoEmMicros = (total ? esperados.verba : esperados.diaria) * MICROS_POR_CENTAVO;
  const verbaEmMicros = esperados.verba * MICROS_POR_CENTAVO;
  const multiplicador = total ? 1n : esperados.dias;
  return foraDaTolerancia(atual, esperadoEmMicros, verbaEmMicros, multiplicador) ? esperadoEmMicros : null;
}

function novoValorDaMeta(chave: string, valor: CampoDaMidia['valor'], esperados: Esperados): bigint | null {
  const atual = inteiroDe(valor);
  if (atual === null) return null;
  if (CAMPOS_DIARIOS_DA_META.includes(chave)) return foraDaTolerancia(atual, esperados.diaria, esperados.verba, esperados.dias) ? esperados.diaria : null;
  if (CAMPOS_VITALICIOS_DA_META.includes(chave)) return foraDaTolerancia(atual, esperados.verba, esperados.verba, 1n) ? esperados.verba : null;
  return null;
}

export type OrcamentoDaMidiaReconciliado = { readonly plano: Plano; readonly camposRecalculados: number };

export function reconciliarOrcamentoDaMidia(plano: Plano): OrcamentoDaMidiaReconciliado {
  let camposRecalculados = 0;
  const plataformas = plano.plano_de_midia.plataformas.map((entrada) => {
    const campanhas = plano.campanhas.campanhas.filter((campanha) => campanha.plataforma === entrada.plataforma);
    if (campanhas.length !== 1) return entrada;
    const campanha = campanhas[0]!;
    const verba = BigInt(campanha.verba.centavos);
    const periodo = dias(campanha.periodo.inicio, campanha.periodo.fim);
    const esperados: Esperados = { verba, dias: periodo, diaria: divisaoArredondada(verba, periodo) };
    const valores = new Map(entrada.secoes.flatMap((secao) => secao.campos.map((campo) => [campo.campo, campo.valor] as const)));
    const secoes = entrada.secoes.map((secao) => ({
      ...secao,
      campos: secao.campos.map((campo) => {
        const novo =
          entrada.plataforma === 'google' && campo.campo === 'budget_amount_micros'
            ? novoValorGoogle(valores, esperados)
            : entrada.plataforma === 'meta'
              ? novoValorDaMeta(campo.campo, campo.valor, esperados)
              : null;
        if (novo === null || novo <= 0n || novo > BigInt(Number.MAX_SAFE_INTEGER)) return campo;
        camposRecalculados += 1;
        return { ...campo, valor: Number(novo) };
      }),
    }));
    return { ...entrada, secoes };
  });
  if (camposRecalculados === 0) return { plano, camposRecalculados };
  return { plano: { ...plano, plano_de_midia: { ...plano.plano_de_midia, plataformas } }, camposRecalculados };
}
