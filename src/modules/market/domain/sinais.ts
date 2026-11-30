import { mencionaPessoa, normalizarTexto } from '../../brain/domain/cultura.ts';
import { removerControle } from './achado.ts';
import { normalizarUrlDaFonte, limparUrlDaFonte } from './ancoragem.ts';
import { dominioDaUrl } from './confiancaDaFonte.ts';
import { dominioBloqueado, urlDeDominioBloqueado } from './dominiosBloqueados.ts';

export const ORIGENS_DE_SINAL = ['google_noticias', 'google_busca', 'social'] as const;
export type OrigemDoSinal = (typeof ORIGENS_DE_SINAL)[number];

export const LIMITES_DO_SINAL = { titulo: 200, trecho: 280, veiculo: 80, noBriefing: 40, porOrigemNoBriefing: 20 } as const;

export type Sinal = {
  readonly origem: OrigemDoSinal;
  readonly url: string;
  readonly titulo: string;
  readonly dominio: string;
  readonly veiculo?: string | undefined;
  readonly publicadoEm?: string | undefined;
  readonly trecho?: string | undefined;
};

export type SinalNoBriefing = {
  readonly data: string;
  readonly origem: OrigemDoSinal;
  readonly veiculo: string;
  readonly titulo: string;
  readonly trecho?: string;
  readonly url: string;
};

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

const FORMATADOR_DO_DIA = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });

export function dataDoSinal(bruta: unknown, hoje: string): string | undefined {
  if (typeof bruta !== 'string' && typeof bruta !== 'number') return undefined;
  const apenasData = typeof bruta === 'string' && DATA_ISO.test(bruta.trim());
  const instante = new Date(apenasData ? `${bruta.trim()}T12:00:00Z` : bruta);
  if (Number.isNaN(instante.getTime())) return undefined;
  const iso = FORMATADOR_DO_DIA.format(instante);
  return DATA_ISO.test(iso) && iso >= '2000-01-01' && iso <= hoje ? iso : undefined;
}

const HASHTAG_DE_PAGINA = /^\/explore\/tags\/[\p{L}\p{N}_]{2,60}\/?$/u;

export function ehPaginaDeHashtag(url: string): boolean {
  try {
    const analisada = new URL(url);
    return analisada.hostname.replace(/^www\./, '') === 'instagram.com' && HASHTAG_DE_PAGINA.test(analisada.pathname);
  } catch {
    return false;
  }
}

function urlPermitida(sinal: Sinal): boolean {
  if (sinal.origem === 'social') return ehPaginaDeHashtag(sinal.url);
  return !urlDeDominioBloqueado(sinal.url) && !dominioBloqueado(sinal.dominio);
}

const cortar = (valor: string, limite: number): string => normalizarTexto(removerControle(valor)).slice(0, limite);

export function sanearSinal(bruto: Sinal): Sinal | null {
  const titulo = cortar(bruto.titulo, LIMITES_DO_SINAL.titulo);
  const trecho = bruto.trecho === undefined ? undefined : cortar(bruto.trecho, LIMITES_DO_SINAL.trecho);
  const veiculo = bruto.veiculo === undefined ? undefined : cortar(bruto.veiculo, LIMITES_DO_SINAL.veiculo);
  if (titulo === '' || mencionaPessoa(titulo)) return null;
  if (trecho !== undefined && trecho !== '' && mencionaPessoa(trecho)) return null;
  if (veiculo !== undefined && mencionaPessoa(veiculo)) return null;
  const url = limparUrlDaFonte(bruto.url);
  const dominio = dominioDaUrl(`https://${bruto.dominio}`) ?? dominioDaUrl(bruto.url);
  if (url === null || dominio === null) return null;
  const sinal: Sinal = {
    origem: bruto.origem,
    url,
    titulo,
    dominio,
    ...(veiculo === undefined || veiculo === '' ? {} : { veiculo }),
    ...(bruto.publicadoEm !== undefined && DATA_ISO.test(bruto.publicadoEm) ? { publicadoEm: bruto.publicadoEm } : {}),
    ...(trecho === undefined || trecho === '' ? {} : { trecho }),
  };
  return urlPermitida(sinal) ? sinal : null;
}

const posicaoPorData = (sinal: Sinal): string => sinal.publicadoEm ?? '';

export function ordenarPorData(sinais: readonly Sinal[]): readonly Sinal[] {
  return [...sinais].sort((a, b) => {
    const [da, db] = [posicaoPorData(a), posicaoPorData(b)];
    if (da === db) return a.url < b.url ? -1 : a.url > b.url ? 1 : 0;
    if (da === '') return 1;
    if (db === '') return -1;
    return da < db ? -1 : 1;
  });
}

export function consolidarSinais(sinais: readonly Sinal[]): readonly Sinal[] {
  const vistos = new Map<string, Sinal>();
  for (const bruto of sinais) {
    const sinal = sanearSinal(bruto);
    if (sinal === null) continue;
    const chave = normalizarUrlDaFonte(sinal.url) ?? sinal.url;
    const anterior = vistos.get(chave);
    if (anterior === undefined || (anterior.publicadoEm === undefined && sinal.publicadoEm !== undefined)) vistos.set(chave, sinal);
  }
  return ordenarPorData([...vistos.values()]);
}

function maisRecentesPorOrigem(sinais: readonly Sinal[]): readonly Sinal[] {
  const contagem = new Map<OrigemDoSinal, number>();
  const recentesPrimeiro = [...sinais].reverse();
  const escolhidos = recentesPrimeiro.filter((sinal) => {
    const usados = contagem.get(sinal.origem) ?? 0;
    if (usados >= LIMITES_DO_SINAL.porOrigemNoBriefing) return false;
    contagem.set(sinal.origem, usados + 1);
    return true;
  });
  return escolhidos.slice(0, LIMITES_DO_SINAL.noBriefing);
}

export function sinaisParaOBriefing(sinais: readonly Sinal[]): readonly SinalNoBriefing[] {
  return ordenarPorData(maisRecentesPorOrigem(sinais)).map((sinal) => ({
    data: sinal.publicadoEm ?? 'sem data',
    origem: sinal.origem,
    veiculo: sinal.veiculo ?? sinal.dominio,
    titulo: sinal.titulo,
    ...(sinal.trecho === undefined ? {} : { trecho: sinal.trecho }),
    url: sinal.url,
  }));
}

export function dominioDoVeiculoPorUrl(sinais: readonly Sinal[]): ReadonlyMap<string, string> {
  const mapa = new Map<string, string>();
  for (const sinal of sinais) mapa.set(normalizarUrlDaFonte(sinal.url) ?? sinal.url, sinal.dominio);
  return mapa;
}

export function dataDoSinalPorUrl(sinais: readonly Sinal[]): ReadonlyMap<string, string> {
  const mapa = new Map<string, string>();
  for (const sinal of sinais) if (sinal.publicadoEm !== undefined) mapa.set(normalizarUrlDaFonte(sinal.url) ?? sinal.url, sinal.publicadoEm);
  return mapa;
}
