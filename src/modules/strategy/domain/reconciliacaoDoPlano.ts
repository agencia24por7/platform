import { dinheiroDeCentavos, somaDeCentavos } from './dinheiro.ts';
import type { Plano } from './plano.ts';

export type Reconciliacao = { readonly plano: Plano; readonly orcamentoPorCanalRecalculado: boolean; readonly testesDePublicoRemovidos: number };

const chaveDoCanal = (canal: string, plataforma: string | undefined) => `${canal}/${plataforma ?? ''}`;

function porCanalDasCampanhas(plano: Plano): Plano['orcamento']['por_canal'] | null {
  const { por_canal: porCanal } = plano.orcamento;
  if (porCanal.length === 0) return null;
  const canais = new Map(plano.canais_e_plataformas.canais.map((canal) => [canal.id, chaveDoCanal(canal.canal, canal.plataforma)]));
  const chaves = porCanal.map((item) => canais.get(item.canal_id));
  if (chaves.some((chave) => chave === undefined) || new Set(chaves).size !== chaves.length) return null;
  const somas = new Map<string, Plano['campanhas']['campanhas']>();
  for (const campanha of plano.campanhas.campanhas) {
    const chave = chaveDoCanal(campanha.canal, campanha.plataforma);
    if (!chaves.includes(chave)) return null;
    somas.set(chave, [...(somas.get(chave) ?? []), campanha]);
  }
  return porCanal.map((item, indice) => ({ ...item, valor: dinheiroDeCentavos(somaDeCentavos((somas.get(chaves[indice]!) ?? []).map((campanha) => campanha.verba))) }));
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
