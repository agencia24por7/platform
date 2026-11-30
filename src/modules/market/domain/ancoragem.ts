import { mencionaPessoa } from '../../brain/domain/cultura.ts';
import { validarUrlDeDestino } from '../../clients/domain/destino/urlDeDestino.ts';

const RASTREADORES = new Set(['ref', 'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'igshid']);

const ehRastreador = (chave: string): boolean => {
  const minuscula = chave.toLowerCase();
  return minuscula.startsWith('utm_') || RASTREADORES.has(minuscula);
};

function decodificar(url: string): string {
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
}

function analisarHttp(url: string): URL | null {
  let analisada: URL;
  try {
    analisada = new URL(url.trim());
  } catch {
    return null;
  }
  return analisada.protocol === 'https:' || analisada.protocol === 'http:' ? analisada : null;
}

function consultaLimpa(analisada: URL, ordenar: boolean): string {
  const mantidos = [...analisada.searchParams.entries()].filter(([chave]) => !ehRastreador(chave));
  if (ordenar) mantidos.sort(([chaveA, valorA], [chaveB, valorB]) => (chaveA === chaveB ? (valorA < valorB ? -1 : valorA > valorB ? 1 : 0) : chaveA < chaveB ? -1 : 1));
  return mantidos.length > 0 ? `?${new URLSearchParams(mantidos).toString()}` : '';
}

export function normalizarUrlDaFonte(url: string): string | null {
  const analisada = analisarHttp(url);
  if (analisada === null) return null;
  const host = analisada.host.toLowerCase().replace(/^www\./, '');
  const caminho = analisada.pathname.replace(/\/+$/, '');
  return `https://${host}${caminho}${consultaLimpa(analisada, true)}`;
}

export function limparUrlDaFonte(url: string): string | null {
  const analisada = analisarHttp(url);
  if (analisada === null) return null;
  analisada.hash = '';
  const consulta = consultaLimpa(analisada, false);
  analisada.search = consulta;
  const validada = validarUrlDeDestino(analisada.toString());
  if (!validada.ok) return null;
  return mencionaPessoa(decodificar(validada.value)) ? null : validada.value;
}

export type ResultadoDaAncoragem<T> = {
  readonly aceitos: readonly T[];
  readonly descartadosSemFonte: readonly T[];
  readonly descartadosInvalidos: readonly T[];
};

export function ancorarAchados<T extends { readonly fonte_url: string }>(entrada: {
  readonly achados: readonly T[];
  readonly fontesConsultadas: readonly string[];
}): ResultadoDaAncoragem<T> {
  const consultadas = new Map<string, string>();
  for (const original of entrada.fontesConsultadas) {
    const normalizada = normalizarUrlDaFonte(original);
    if (normalizada !== null && !consultadas.has(normalizada)) consultadas.set(normalizada, original);
  }
  const aceitos: T[] = [];
  const descartadosSemFonte: T[] = [];
  const descartadosInvalidos: T[] = [];
  for (const achado of entrada.achados) {
    const url = normalizarUrlDaFonte(achado.fonte_url);
    const consultada = url === null ? undefined : consultadas.get(url);
    if (consultada === undefined) {
      descartadosSemFonte.push(achado);
      continue;
    }
    const limpa = limparUrlDaFonte(consultada);
    if (limpa === null) descartadosInvalidos.push(achado);
    else aceitos.push({ ...achado, fonte_url: limpa });
  }
  return { aceitos, descartadosSemFonte, descartadosInvalidos };
}
