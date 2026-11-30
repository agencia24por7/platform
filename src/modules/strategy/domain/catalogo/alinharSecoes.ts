import { campoAceitaAConfirmar, campoAplicavel, objetivoDoValor, VALOR_A_CONFIRMAR, type CatalogoDeCampos } from './tipos.ts';

type CampoComChave = { readonly campo: string; readonly valor?: unknown };
type SecaoDaMidia<C extends CampoComChave> = { readonly secao: string; readonly campos: readonly C[] };
type PlataformaDaMidia<C extends CampoComChave, S extends SecaoDaMidia<C>> = { readonly plataforma: string; readonly secoes: readonly S[] };
export type MidiaComPlataformas<C extends CampoComChave, S extends SecaoDaMidia<C>, P extends PlataformaDaMidia<C, S>> = { readonly plataformas: readonly P[] };

export type MidiaAlinhada<M> = { readonly midia: M; readonly realocados: number; readonly valoresNormalizados: number; readonly aConfirmarOmitidos: number; readonly foraDoCatalogoRemovidos: number; readonly inaplicaveisRemovidos: number };

export function opcaoCanonica(valor: unknown, opcoes: readonly string[]): string | undefined {
  if (typeof valor !== 'string' && typeof valor !== 'number' && typeof valor !== 'boolean') return undefined;
  const texto = String(valor).trim().toLowerCase();
  return opcoes.find((opcao) => opcao.toLowerCase() === texto);
}

export function alinharSecoesAoCatalogo<C extends CampoComChave, P extends { readonly plataforma: string; readonly secoes: readonly SecaoDaMidia<C>[] }, M extends { readonly plataformas: readonly P[] }>(
  midia: M,
  catalogo: CatalogoDeCampos,
): MidiaAlinhada<M> {
  const secaoDaChave = new Map(catalogo.campos.map((campo) => [campo.chave, campo.secao]));
  const campoDoCatalogo = new Map(catalogo.campos.map((campo) => [campo.chave, campo]));
  const opcoesDaChave = new Map(catalogo.campos.filter((campo) => campo.tipoDoValor === 'escolha').map((campo) => [campo.chave, campo.opcoes ?? []]));
  let realocados = 0;
  let valoresNormalizados = 0;
  let aConfirmarOmitidos = 0;
  let foraDoCatalogoRemovidos = 0;
  let inaplicaveisRemovidos = 0;
  const plataformas = midia.plataformas.map((entrada) => {
    if (entrada.plataforma !== catalogo.plataforma) return entrada;
    const porSecao = new Map<string, C[]>();
    const declarado = objetivoDoValor(entrada.secoes.flatMap((secao) => secao.campos).find((campo) => campo.campo === catalogo.campoDoObjetivo)?.valor);
    const objetivo = declarado !== undefined && catalogo.objetivos.includes(declarado) ? declarado : undefined;
    for (const secao of entrada.secoes) {
      for (const campo of secao.campos) {
        const definicao = campoDoCatalogo.get(campo.campo);
        if (definicao === undefined) {
          foraDoCatalogoRemovidos += 1;
          continue;
        }
        if (objetivo !== undefined && !campoAplicavel(definicao, objetivo)) {
          inaplicaveisRemovidos += 1;
          continue;
        }
        if (campo.valor === VALOR_A_CONFIRMAR && !definicao.obrigatorio && !campoAceitaAConfirmar(definicao)) {
          aConfirmarOmitidos += 1;
          continue;
        }
        const destino = secaoDaChave.get(campo.campo) ?? secao.secao;
        if (destino !== secao.secao) realocados += 1;
        const lista = porSecao.get(destino) ?? [];
        const opcoes = opcoesDaChave.get(campo.campo);
        const canonica = opcoes === undefined ? undefined : opcaoCanonica(campo.valor, opcoes);
        if (canonica !== undefined && canonica !== campo.valor) {
          valoresNormalizados += 1;
          lista.push({ ...campo, valor: canonica });
        } else {
          lista.push(campo);
        }
        porSecao.set(destino, lista);
      }
    }
    return { ...entrada, secoes: [...porSecao.entries()].map(([secao, campos]) => ({ secao, campos })) };
  });
  return { midia: { ...midia, plataformas } as M, realocados, valoresNormalizados, aConfirmarOmitidos, foraDoCatalogoRemovidos, inaplicaveisRemovidos };
}
