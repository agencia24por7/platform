import { classeDaFonte, dominioDaUrl, dominioRegistravel, notaDaFonte, type ClasseDaFonte, type NotaDaFonte } from './confiancaDaFonte.ts';
import type { Lente } from './lentes.ts';

export type AchadoParaCorroborar = {
  readonly lente: Lente;
  readonly tipo: string;
  readonly entidade?: string | undefined;
  readonly titulo: string;
  readonly fonte_url: string;
  readonly publicado_em?: string | undefined;
};

export type AchadoComNota<T extends AchadoParaCorroborar> = {
  readonly achado: T;
  readonly dominio: string;
  readonly classe: ClasseDaFonte;
  readonly corroboracoes: number;
  readonly nota: NotaDaFonte;
};

export const normalizarParaComparar = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

function concordam(a: AchadoParaCorroborar, b: AchadoParaCorroborar): boolean {
  if (a.lente !== b.lente || a.tipo !== b.tipo) return false;
  const tituloA = normalizarParaComparar(a.titulo);
  if (tituloA === '' || tituloA !== normalizarParaComparar(b.titulo)) return false;
  const entidadeA = a.entidade ? normalizarParaComparar(a.entidade) : '';
  const entidadeB = b.entidade ? normalizarParaComparar(b.entidade) : '';
  return entidadeA === entidadeB;
}

export function corroborarAchados<T extends AchadoParaCorroborar>(aceitos: readonly T[]): readonly AchadoComNota<T>[] {
  const dominios = aceitos.map((achado) => dominioDaUrl(achado.fonte_url) ?? achado.fonte_url);
  return aceitos.map((achado, indice) => {
    const dominio = dominios[indice] as string;
    const distintos = new Set<string>([dominioRegistravel(dominio)]);
    aceitos.forEach((outro, posicao) => {
      if (posicao !== indice && concordam(achado, outro)) distintos.add(dominioRegistravel(dominios[posicao] as string));
    });
    const classe = classeDaFonte(dominio);
    const corroboracoes = distintos.size;
    const nota = notaDaFonte({ classe, temDataDePublicacao: achado.publicado_em !== undefined, corroboracoes });
    return { achado, dominio, classe, corroboracoes, nota };
  });
}
