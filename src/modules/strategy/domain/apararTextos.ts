import { z } from 'zod';

type Definicao = { type: string; [chave: string]: unknown };
type Esquema = { _zod: { def: Definicao } };

const PROFUNDIDADE_MAXIMA = 24;
const FRACAO_MINIMA_APROVEITADA = 0.5;
const FIM_DE_FRASE = /[.!?;…]["')\]]?(?=\s|$)/g;
const RETICENCIAS = '…';

export type ContadorDeAparas = { textosAparados: number };

function definicaoDe(esquema: unknown): Definicao | null {
  const definicao = (esquema as Esquema | null | undefined)?._zod?.def;
  return definicao === undefined ? null : definicao;
}

function padraoDoCheck(check: unknown): string | null {
  const definicao = (check as { _zod?: { def?: { pattern?: unknown } } })?._zod?.def;
  const padrao = definicao?.pattern;
  if (padrao instanceof RegExp) return padrao.source;
  return typeof padrao === 'string' ? padrao : null;
}

function limiteAparavel(definicao: Definicao): number | null {
  const checks = (definicao['checks'] as unknown[] | undefined) ?? [];
  let maximo: number | null = null;
  for (const check of checks) {
    const interno = (check as { _zod?: { def?: { check?: string; maximum?: number; format?: string } } })._zod?.def;
    if (interno?.check === 'max_length' && typeof interno.maximum === 'number') maximo = interno.maximum;
    else if (interno?.check === 'min_length') continue;
    else if (interno?.check === 'string_format' && interno.format === 'regex' && padraoDoCheck(check) === '\\S') continue;
    else return null;
  }
  return maximo;
}

function limiteDeItens(definicao: Definicao): number | null {
  for (const check of (definicao['checks'] as unknown[] | undefined) ?? []) {
    const interno = (check as { _zod?: { def?: { check?: string; maximum?: number } } })._zod?.def;
    if (interno?.check === 'max_length' && typeof interno.maximum === 'number') return interno.maximum;
  }
  return null;
}

export function cortarNaUltimaFrase(texto: string, maximo: number): string | null {
  if (texto.length <= maximo) return texto;
  const piso = Math.floor(maximo * FRACAO_MINIMA_APROVEITADA);
  let ultimoFim = -1;
  for (const achado of texto.slice(0, maximo).matchAll(FIM_DE_FRASE)) ultimoFim = achado.index + achado[0].length;
  return ultimoFim >= piso ? texto.slice(0, ultimoFim).trimEnd() : null;
}

export function cortarNoLimite(texto: string, maximo: number): string {
  if (texto.length <= maximo) return texto;
  const janela = texto.slice(0, maximo);
  const piso = Math.floor(maximo * FRACAO_MINIMA_APROVEITADA);
  let ultimoFim = -1;
  for (const achado of janela.matchAll(FIM_DE_FRASE)) ultimoFim = achado.index + achado[0].length;
  if (ultimoFim >= piso) return janela.slice(0, ultimoFim).trimEnd();
  const reduzida = texto.slice(0, Math.max(1, maximo - RETICENCIAS.length));
  const ultimoEspaco = reduzida.search(/\s\S*$/);
  const base = ultimoEspaco >= piso ? reduzida.slice(0, ultimoEspaco) : reduzida;
  const semPontuacao = base.replace(/[\s,;:\-–—(]+$/u, '');
  return `${semPontuacao.length > 0 ? semPontuacao : base}${RETICENCIAS}`;
}

function aparar(esquema: unknown, valor: unknown, contador: ContadorDeAparas, profundidade: number): unknown {
  const definicao = definicaoDe(esquema);
  if (definicao === null || profundidade > PROFUNDIDADE_MAXIMA || valor === undefined || valor === null) return valor;
  switch (definicao.type) {
    case 'string': {
      const maximo = typeof valor === 'string' ? limiteAparavel(definicao) : null;
      if (maximo === null || typeof valor !== 'string' || valor.length <= maximo) return valor;
      contador.textosAparados += 1;
      return cortarNoLimite(valor, maximo);
    }
    case 'object': {
      if (typeof valor !== 'object' || Array.isArray(valor)) return valor;
      const forma = (definicao['shape'] ?? {}) as Record<string, unknown>;
      const saida: Record<string, unknown> = { ...(valor as Record<string, unknown>) };
      for (const [chave, filho] of Object.entries(forma)) {
        if (chave in saida) saida[chave] = aparar(filho, saida[chave], contador, profundidade + 1);
      }
      return saida;
    }
    case 'array': {
      if (!Array.isArray(valor)) return valor;
      const itens = valor.map((item) => aparar(definicao['element'], item, contador, profundidade + 1));
      const maximo = limiteDeItens(definicao);
      if (maximo === null || itens.length <= maximo || definicaoDe(definicao['element'])?.type !== 'string') return itens;
      contador.textosAparados += itens.length - maximo;
      return itens.slice(0, maximo);
    }
    case 'optional':
    case 'nullable':
    case 'default':
    case 'prefault':
    case 'readonly':
    case 'nonoptional':
      return aparar(definicao['innerType'], valor, contador, profundidade + 1);
    case 'pipe': {
      const entrada = definicaoDe(definicao['in']);
      return aparar(entrada?.type === 'transform' ? definicao['out'] : definicao['in'], valor, contador, profundidade + 1);
    }
    case 'record':
      if (typeof valor !== 'object' || Array.isArray(valor)) return valor;
      return Object.fromEntries(Object.entries(valor as Record<string, unknown>).map(([chave, item]) => [chave, aparar(definicao['valueType'], item, contador, profundidade + 1)]));
    case 'union': {
      const opcoes = (definicao['options'] as unknown[] | undefined) ?? [];
      const compativeis = opcoes.filter((opcao) => (opcao as z.ZodType).safeParse(valor).success);
      if (compativeis.length > 0) return valor;
      const candidatas = opcoes.map((opcao) => {
        const parcial: ContadorDeAparas = { textosAparados: 0 };
        const aparado = aparar(opcao, valor, parcial, profundidade + 1);
        return { aparado, parcial, valido: (opcao as z.ZodType).safeParse(aparado).success };
      });
      const escolhida = candidatas.find((candidata) => candidata.valido);
      if (escolhida === undefined) return valor;
      contador.textosAparados += escolhida.parcial.textosAparados;
      return escolhida.aparado;
    }
    default:
      return valor;
  }
}

export function apararTextosAoEsquema(esquema: unknown, valor: unknown, contador: ContadorDeAparas): unknown {
  return aparar(esquema, valor, contador, 0);
}

export function esquemaQueApara<T>(base: z.ZodType<T>, destino: z.ZodType<T>, aoAparar?: (quantidade: number) => void): z.ZodType<T> {
  return z.preprocess((valor) => {
    const contador: ContadorDeAparas = { textosAparados: 0 };
    const aparado = apararTextosAoEsquema(base, valor, contador);
    if (contador.textosAparados > 0) aoAparar?.(contador.textosAparados);
    return aparado;
  }, destino) as unknown as z.ZodType<T>;
}
