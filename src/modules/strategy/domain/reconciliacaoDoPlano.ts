import { dinheiroDeCentavos, somaDeCentavos } from './dinheiro.ts';
import { usosDoPlano, violaTeste } from './gate/naoFaremos.ts';
import type { Plano } from './plano.ts';

export type Reconciliacao = { readonly plano: Plano; readonly orcamentoPorCanalRecalculado: boolean; readonly campanhasEscaladas: boolean; readonly testesContraditoriosRemovidos: number };

export const TOLERANCIA_DO_TOTAL_EM_PERCENTUAL = 5n;

const chaveDoCanal = (canal: string, plataforma: string | undefined) => `${canal}/${plataforma ?? ''}`;

function repartir(total: bigint, pesos: readonly bigint[]): bigint[] | null {
  const somaDosPesos = pesos.reduce((acumulado, peso) => acumulado + peso, 0n);
  if (somaDosPesos === 0n) return null;
  const partes = pesos.map((peso) => (peso * total) / somaDosPesos);
  let resto = total - partes.reduce((acumulado, parte) => acumulado + parte, 0n);
  const porPeso = pesos.map((_, indice) => indice).sort((a, b) => Number(pesos[b]! - pesos[a]!));
  for (const indice of porPeso) {
    if (resto === 0n) break;
    partes[indice] = partes[indice]! + 1n;
    resto -= 1n;
  }
  return partes;
}

function porCanalDasCampanhas(plano: Plano): Plano['orcamento']['por_canal'] | null {
  const { por_canal: porCanal } = plano.orcamento;
  if (porCanal.length === 0) return null;
  const canaisPorChave = new Map<string, string[]>();
  for (const canal of plano.canais_e_plataformas.canais) {
    const chave = chaveDoCanal(canal.canal, canal.plataforma);
    canaisPorChave.set(chave, [...(canaisPorChave.get(chave) ?? []), canal.id]);
  }
  const totalPorChave = new Map<string, bigint>();
  for (const campanha of plano.campanhas.campanhas) {
    const chave = chaveDoCanal(campanha.canal, campanha.plataforma);
    if (!canaisPorChave.has(chave)) return null;
    totalPorChave.set(chave, (totalPorChave.get(chave) ?? 0n) + BigInt(campanha.verba.centavos));
  }
  const declarado = new Map(porCanal.map((item) => [item.canal_id, BigInt(item.valor.centavos)]));
  const valorPorCanal = new Map<string, bigint>();
  for (const [chave, totalDaChave] of totalPorChave) {
    const ids = canaisPorChave.get(chave)!;
    const partes = ids.length === 1 ? [totalDaChave] : repartir(totalDaChave, ids.map((id) => declarado.get(id) ?? 0n));
    if (partes === null) return null;
    ids.forEach((id, indice) => valorPorCanal.set(id, partes[indice]!));
  }
  const ordem = [...new Set([...porCanal.map((item) => item.canal_id), ...valorPorCanal.keys()])];
  const recalculado = ordem
    .filter((canalId) => (valorPorCanal.get(canalId) ?? 0n) > 0n)
    .map((canalId) => ({ canal_id: canalId, valor: dinheiroDeCentavos(valorPorCanal.get(canalId)!) }));
  return recalculado.length > 12 ? null : recalculado;
}

export function escalarCampanhasAoTotal(plano: Plano): { readonly plano: Plano; readonly escalado: boolean } {
  const campanhas = plano.campanhas.campanhas;
  const total = BigInt(plano.orcamento.total.centavos);
  const soma = somaDeCentavos(campanhas.map((campanha) => campanha.verba));
  if (campanhas.length === 0 || soma === 0n || soma === total) return { plano, escalado: false };
  const diferenca = soma > total ? soma - total : total - soma;
  if (diferenca * 100n > total * TOLERANCIA_DO_TOTAL_EM_PERCENTUAL) return { plano, escalado: false };
  const proporcionais = repartir(total, campanhas.map((campanha) => BigInt(campanha.verba.centavos)))!;
  const escaladas = campanhas.map((campanha, indice) => ({ ...campanha, verba: dinheiroDeCentavos(proporcionais[indice]!) }));
  return { plano: { ...plano, campanhas: { ...plano.campanhas, campanhas: escaladas } }, escalado: true };
}

export function reconciliarOrcamento(plano: Plano): { readonly plano: Plano; readonly campanhasEscaladas: boolean; readonly orcamentoPorCanalRecalculado: boolean } {
  const escalado = escalarCampanhasAoTotal(plano);
  const porCanal = reconciliarOrcamentoPorCanal(escalado.plano);
  return { plano: porCanal.plano, campanhasEscaladas: escalado.escalado, orcamentoPorCanalRecalculado: porCanal.recalculado };
}

export function reconciliarOrcamentoPorCanal(plano: Plano): { readonly plano: Plano; readonly recalculado: boolean } {
  const total = plano.orcamento.total.centavos;
  if (somaDeCentavos(plano.campanhas.campanhas.map((campanha) => campanha.verba)).toString() !== total) return { plano, recalculado: false };
  if (somaDeCentavos(plano.orcamento.por_canal.map((item) => item.valor)).toString() === total) return { plano, recalculado: false };
  const recalculado = porCanalDasCampanhas(plano);
  if (recalculado === null || somaDeCentavos(recalculado.map((item) => item.valor)).toString() !== total) return { plano, recalculado: false };
  return { plano: { ...plano, orcamento: { ...plano.orcamento, por_canal: recalculado } }, recalculado: true };
}

type NaoFaremosDoPlano = Plano['estrategia']['nao_faremos'][number];
export type PodeRemoverTeste = (item: NaoFaremosDoPlano) => boolean;
const qualquer: PodeRemoverTeste = () => true;

export function removerTestesDePublicoQueContradizemCampanhas(plano: Plano, podeRemover: PodeRemoverTeste = qualquer): { readonly plano: Plano; readonly removidos: number } {
  const usados = new Set(plano.campanhas.campanhas.map((campanha) => campanha.segmento_id));
  let removidos = 0;
  const naoFaremos = plano.estrategia.nao_faremos.map((item) => {
    if (item.teste?.tipo !== 'publico_proibido' || !usados.has(item.teste.valor) || !podeRemover(item)) return item;
    removidos += 1;
    const { teste: _removido, ...semTeste } = item;
    return semTeste;
  });
  if (removidos === 0) return { plano, removidos };
  return { plano: { ...plano, estrategia: { ...plano.estrategia, nao_faremos: naoFaremos } }, removidos };
}

export function removerTestesQueProibemPlataformaDoPedido(plano: Plano, podeRemover: PodeRemoverTeste = qualquer): { readonly plano: Plano; readonly removidos: number } {
  const pedidas = new Set<string>(plano.intencao.plataformas ?? []);
  let removidos = 0;
  const naoFaremos = plano.estrategia.nao_faremos.map((item) => {
    if (item.teste?.tipo !== 'plataforma_proibida' || !pedidas.has(item.teste.valor) || !podeRemover(item)) return item;
    removidos += 1;
    const { teste: _removido, ...semTeste } = item;
    return semTeste;
  });
  if (removidos === 0) return { plano, removidos };
  return { plano: { ...plano, estrategia: { ...plano.estrategia, nao_faremos: naoFaremos } }, removidos };
}

export function removerTestesQueOPlanoViola(plano: Plano, podeRemover: PodeRemoverTeste = qualquer): { readonly plano: Plano; readonly removidos: number } {
  const usos = usosDoPlano(plano);
  let removidos = 0;
  const naoFaremos = plano.estrategia.nao_faremos.map((item) => {
    const teste = item.teste;
    if (teste === undefined || !usos.some((uso) => violaTeste(teste, uso)) || !podeRemover(item)) return item;
    removidos += 1;
    const { teste: _removido, ...semTeste } = item;
    return semTeste;
  });
  if (removidos === 0) return { plano, removidos };
  return { plano: { ...plano, estrategia: { ...plano.estrategia, nao_faremos: naoFaremos } }, removidos };
}

export function reconciliarRascunho(plano: Plano): Reconciliacao {
  const orcamento = reconciliarOrcamento(plano);
  const testes = removerTestesQueOPlanoViola(orcamento.plano);
  return { plano: testes.plano, orcamentoPorCanalRecalculado: orcamento.orcamentoPorCanalRecalculado, campanhasEscaladas: orcamento.campanhasEscaladas, testesContraditoriosRemovidos: testes.removidos };
}

export function reconciliarTestesDoAjuste(ajustado: Plano, anterior: Plano): { readonly plano: Plano; readonly removidos: number } {
  const doAnterior = new Map(anterior.estrategia.nao_faremos.map((item) => [item.id, JSON.stringify(item.teste ?? null)]));
  const novoOuAlterado: PodeRemoverTeste = (item) => doAnterior.get(item.id) !== JSON.stringify(item.teste ?? null);
  return removerTestesQueOPlanoViola(ajustado, novoOuAlterado);
}
