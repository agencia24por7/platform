import type { CatalogoDeCampos, CampoDoCatalogo } from './tipos.ts';
import { LIMITES_DE_LISTA, LIMITES_DE_TEXTO } from '../gate/dependenciasDoGoogle.ts';
import { campoAceitaAConfirmar } from './tipos.ts';

const LIMITES_DE_LISTA_POR_CHAVE = new Map(LIMITES_DE_LISTA);
const LIMITES_DE_TEXTO_POR_CHAVE = new Map(LIMITES_DE_TEXTO);

function limiteDoCampo(campo: CampoDoCatalogo): string {
  const lista = LIMITES_DE_LISTA_POR_CHAVE.get(campo.chave);
  if (lista !== undefined) {
    const itens = `${lista.minimo}-${lista.maximo}`;
    return lista.caracteres === undefined ? `{${itens}}` : `{${itens}x${lista.caracteres}}`;
  }
  const texto = LIMITES_DE_TEXTO_POR_CHAVE.get(campo.chave);
  return texto === undefined ? '' : `{x${texto}}`;
}

export type CatalogoCompacto = {
  readonly plataforma: string;
  readonly objetivos: readonly string[];
  readonly campoDoObjetivo: string;
  readonly secoes: Readonly<Record<string, readonly string[]>>;
};

function linhaDoCampo(campo: CampoDoCatalogo): string {
  const obrigatorio = campo.obrigatorio ? '!' : '';
  const aplicavel = campo.aplicavelA === undefined ? '' : `@${campo.aplicavelA.join(',')}`;
  const naoVerificado = campoAceitaAConfirmar(campo) ? '~' : '';
  const papel = campo.papel === undefined ? '' : `#${campo.papel}`;
  const opcoes = campo.opcoes === undefined ? '' : `(${campo.opcoes.join('/')})`;
  return `${campo.chave}:${campo.tipoDoValor}${limiteDoCampo(campo)}${obrigatorio}${aplicavel}${naoVerificado}${papel}${opcoes}`;
}

export function catalogoParaModelo(catalogo: CatalogoDeCampos): CatalogoCompacto {
  const secoes: Record<string, string[]> = {};
  for (const campo of catalogo.campos) (secoes[campo.secao] ??= []).push(linhaDoCampo(campo));
  return { plataforma: catalogo.plataforma, objetivos: catalogo.objetivos, campoDoObjetivo: catalogo.campoDoObjetivo, secoes };
}
