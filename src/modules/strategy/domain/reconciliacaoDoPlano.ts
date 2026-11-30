import { dinheiroDeCentavos, somaDeCentavos } from './dinheiro.ts';
import type { Plano } from './plano.ts';

export type Reconciliacao = { readonly plano: Plano; readonly orcamentoPorCanalRecalculado: boolean; readonly testesDePublicoRemovidos: number };

const chaveDoCanal = (canal: string, plataforma: string | undefined) => `${canal}/${plataforma ?? ''}`;

function porCanalDasCampanhas(plano: Plano): Plano['orcamento']['por_canal'] | null {
  const { por_canal: porCanal } = plano.orcamento;
  if (porCanal.length === 0) return null;
  const canaisPorChave = new Map<string, string[]>();
  for (const canal of plano.canais_e_plataformas.canais) {
    const chave = chaveDoCanal(canal.canal, canal.plataforma);
    canaisPorChave.set(chave, [...(canaisPorChave.get(chave) ?? []), canal.id]);
  }
  const verbasPorCanal = new Map<string, Plano['campanhas']['campanhas'][number]['verba'][]>();
  for (const campanha of plano.campanhas.campanhas) {
    const ids = canaisPorChave.get(chaveDoCanal(campanha.canal, campanha.plataforma));
    if (ids === undefined || ids.length !== 1) return null;
    verbasPorCanal.set(ids[0]!, [...(verbasPorCanal.get(ids[0]!) ?? []), campanha.verba]);
  }
  const ordem = [...new Set([...porCanal.map((item) => item.canal_id), ...verbasPorCanal.keys()])];
  const recalculado = ordem
    .filter((canalId) => verbasPorCanal.has(canalId))
    .map((canalId) => ({ canal_id: canalId, valor: dinheiroDeCentavos(somaDeCentavos(verbasPorCanal.get(canalId)!)) }));
  return recalculado.length > 12 ? null : recalculado;
}

export function reconciliarOrcamentoPorCanal(plano: Plano): { readonly plano: Plano; readonly recalculado: boolean } {
  const total = plano.orcamento.total.centavos;
  if (somaDeCentavos(plano.campanhas.campanhas.map((campanha) => campanha.verba)).toString() !== total) return { plano, recalculado: false };
  if (somaDeCentavos(plano.orcamento.por_canal.map((item) => item.valor)).toString() === total) return { plano, recalculado: false };
  const recalculado = porCanalDasCampanhas(plano);
  if (recalculado === null || somaDeCentavos(recalculado.map((item) => item.valor)).toString() !== total) return { plano, recalculado: false };
  return { plano: { ...plano, orcamento: { ...plano.orcamento, por_canal: recalculado } }, recalculado: true };
}

export function removerTestesDePublicoQueContradizemCampanhas(plano: Plano): { readonly plano: Plano; readonly removidos: number } {
  const usados = new Set(plano.campanhas.campanhas.map((campanha) => campanha.segmento_id));
  let removidos = 0;
  const naoFaremos = plano.estrategia.nao_faremos.map((item) => {
    if (item.teste?.tipo !== 'publico_proibido' || !usados.has(item.teste.valor)) return item;
    removidos += 1;
    const { teste: _removido, ...semTeste } = item;
    return semTeste;
  });
  if (removidos === 0) return { plano, removidos };
  return { plano: { ...plano, estrategia: { ...plano.estrategia, nao_faremos: naoFaremos } }, removidos };
}

export function reconciliarRascunho(plano: Plano): Reconciliacao {
  const orcamento = reconciliarOrcamentoPorCanal(plano);
  const testes = removerTestesDePublicoQueContradizemCampanhas(orcamento.plano);
  return { plano: testes.plano, orcamentoPorCanalRecalculado: orcamento.recalculado, testesDePublicoRemovidos: testes.removidos };
}
