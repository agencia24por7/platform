import type { CatalogoDeCampos } from './tipos.ts';

type CampoComChave = { readonly campo: string };
type SecaoDaMidia<C extends CampoComChave> = { readonly secao: string; readonly campos: readonly C[] };
type PlataformaDaMidia<C extends CampoComChave, S extends SecaoDaMidia<C>> = { readonly plataforma: string; readonly secoes: readonly S[] };
export type MidiaComPlataformas<C extends CampoComChave, S extends SecaoDaMidia<C>, P extends PlataformaDaMidia<C, S>> = { readonly plataformas: readonly P[] };

export type MidiaAlinhada<M> = { readonly midia: M; readonly realocados: number };

export function alinharSecoesAoCatalogo<C extends CampoComChave, P extends { readonly plataforma: string; readonly secoes: readonly SecaoDaMidia<C>[] }, M extends { readonly plataformas: readonly P[] }>(
  midia: M,
  catalogo: CatalogoDeCampos,
): MidiaAlinhada<M> {
  const secaoDaChave = new Map(catalogo.campos.map((campo) => [campo.chave, campo.secao]));
  let realocados = 0;
  const plataformas = midia.plataformas.map((entrada) => {
    if (entrada.plataforma !== catalogo.plataforma) return entrada;
    const porSecao = new Map<string, C[]>();
    for (const secao of entrada.secoes) {
      for (const campo of secao.campos) {
        const destino = secaoDaChave.get(campo.campo) ?? secao.secao;
        if (destino !== secao.secao) realocados += 1;
        const lista = porSecao.get(destino) ?? [];
        lista.push(campo);
        porSecao.set(destino, lista);
      }
    }
    return { ...entrada, secoes: [...porSecao.entries()].map(([secao, campos]) => ({ secao, campos })) };
  });
  return { midia: { ...midia, plataformas } as M, realocados };
}
