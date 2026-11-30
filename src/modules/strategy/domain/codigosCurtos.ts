import { z } from 'zod';
import { lerUrn } from '../../brain/domain/urn.ts';
import type { PacoteDeLeitura } from './pacote.ts';
import {
  descartarItensDeAnuncioAcimaDoLimite,
  descartarSugestoesIncoerentes,
  houveRecuperacao,
  limitarEvidenciasExcedentes,
  marcarHipotesesSemEvidencia,
  normalizarPaiDeMetaDeNegocio,
  recuperacoesZeradas,
  removerIdadeMaximaComAudienciaAutomatica,
  type RecuperacoesDaSaida,
} from './recuperacaoDaSaida.ts';

export const PADRAO_DO_CODIGO_CURTO = /^e[1-9][0-9]{0,4}$/;

const CHAVES_COM_URN = new Set(['urn']);
const CHAVES_COM_LISTA_DE_URN = new Set(['fontes', 'prova']);
const PROFUNDIDADE_MAXIMA = 24;
const DESCARTAR = Symbol('descartar');

export type CodigosDoPacote = {
  readonly urnDoCodigo: ReadonlyMap<string, string>;
  readonly codigoDaUrn: ReadonlyMap<string, string>;
};

export function codigosDoPacote(pacote: Pick<PacoteDeLeitura, 'entradas' | 'catalogo'>): CodigosDoPacote {
  const ordem: string[] = [];
  const vistas = new Set<string>();
  for (const urn of [...(pacote.catalogo ?? []).map((item) => item.urn), ...pacote.entradas.map((entrada) => entrada.urn)]) {
    if (vistas.has(urn)) continue;
    vistas.add(urn);
    ordem.push(urn);
  }
  const urnDoCodigo = new Map<string, string>();
  const codigoDaUrn = new Map<string, string>();
  ordem.forEach((urn, indice) => {
    const codigo = `e${indice + 1}`;
    urnDoCodigo.set(codigo, urn);
    codigoDaUrn.set(urn, codigo);
  });
  return { urnDoCodigo, codigoDaUrn };
}

function trocar(valor: unknown, troca: (texto: string, emLista: boolean) => string | typeof DESCARTAR, profundidade: number): unknown {
  if (profundidade > PROFUNDIDADE_MAXIMA) return valor;
  if (Array.isArray(valor)) return valor.map((item) => trocar(item, troca, profundidade + 1));
  if (valor === null || typeof valor !== 'object') return valor;
  const saida: Record<string, unknown> = {};
  for (const [chave, conteudo] of Object.entries(valor)) {
    if (CHAVES_COM_URN.has(chave) && typeof conteudo === 'string') {
      const trocado = troca(conteudo, false);
      saida[chave] = trocado === DESCARTAR ? conteudo : trocado;
    } else if (CHAVES_COM_LISTA_DE_URN.has(chave) && Array.isArray(conteudo)) saida[chave] = conteudo.map((item) => (typeof item === 'string' ? troca(item, true) : item)).filter((item) => item !== DESCARTAR);
    else saida[chave] = trocar(conteudo, troca, profundidade + 1);
  }
  return saida;
}

export function traduzirCodigosParaUrn(valor: unknown, codigos: CodigosDoPacote): unknown {
  return trocar(
    valor,
    (texto, emLista) => {
      if (!PADRAO_DO_CODIGO_CURTO.test(texto)) return texto;
      return codigos.urnDoCodigo.get(texto) ?? (emLista ? DESCARTAR : texto);
    },
    0,
  );
}

export function abreviarUrnsParaCodigos(valor: unknown, codigos: CodigosDoPacote): unknown {
  return trocar(valor, (texto) => codigos.codigoDaUrn.get(texto) ?? texto, 0);
}

export type AoDescartarRefs = (quantidade: number) => void;
export type AoObservarRefsMalformadas = (formas: Readonly<Record<string, number>>) => void;

export type FormaDaRefMalformada = 'varios_refs_no_mesmo_campo' | 'ref_em_formato_diferente' | 'vazia' | 'outra';

export function formaDaRefMalformada(texto: string): FormaDaRefMalformada {
  if (texto.trim() === '') return 'vazia';
  if ((texto.match(/[eE][1-9][0-9]{0,4}/g)?.length ?? 0) >= 2) return 'varios_refs_no_mesmo_campo';
  if (/^[\s\W]*[eE][ _-]?[0-9]+[\s\W]*$/.test(texto)) return 'ref_em_formato_diferente';
  return 'outra';
}

const pareceRefMalformada = (texto: string) => !PADRAO_DO_CODIGO_CURTO.test(texto) && lerUrn(texto) === null;

const ehCodigoDesconhecido = (texto: string, codigos: CodigosDoPacote) => PADRAO_DO_CODIGO_CURTO.test(texto) && !codigos.urnDoCodigo.has(texto);

type ContadorDeRefs = { descartados: number; malformadas: Record<string, number> };

function observarMalformada(texto: unknown, contador: ContadorDeRefs): void {
  if (typeof texto !== 'string' || !pareceRefMalformada(texto)) return;
  const forma = formaDaRefMalformada(texto);
  contador.malformadas[forma] = (contador.malformadas[forma] ?? 0) + 1;
}

const CHAVE_DA_LISTA_DE_EVIDENCIAS = 'evidencias';

export function codigosCitadosNoTexto(texto: string): string[] {
  const semUrn = texto.replace(/orla:\S*/gi, ' ');
  const achados = [...semUrn.matchAll(/(?<![A-Za-z0-9_:-])[eE]([1-9][0-9]{0,4})(?![A-Za-z0-9_-])/g)].map((achado) => `e${achado[1]}`);
  return [...new Set(achados)];
}

function refsDoCampo(texto: string, codigos: CodigosDoPacote, contador: ContadorDeRefs): string[] {
  if (!pareceRefMalformada(texto)) {
    const desconhecido = ehCodigoDesconhecido(texto, codigos);
    if (desconhecido) contador.descartados += 1;
    return desconhecido ? [] : [texto];
  }
  observarMalformada(texto, contador);
  const citados = codigosCitadosNoTexto(texto);
  const conhecidos = citados.filter((codigo) => codigos.urnDoCodigo.has(codigo));
  contador.descartados += citados.length === 0 ? 1 : citados.length - conhecidos.length;
  return conhecidos;
}

function descartarRefsDesconhecidos(valor: unknown, codigos: CodigosDoPacote, contador: ContadorDeRefs, profundidade: number): unknown {
  if (profundidade > PROFUNDIDADE_MAXIMA) return valor;
  if (Array.isArray(valor)) return valor.map((item) => descartarRefsDesconhecidos(item, codigos, contador, profundidade + 1));
  if (valor === null || typeof valor !== 'object') return valor;
  const saida: Record<string, unknown> = {};
  for (const [chave, conteudo] of Object.entries(valor)) {
    if (chave === CHAVE_DA_LISTA_DE_EVIDENCIAS && Array.isArray(conteudo)) {
      saida[chave] = conteudo.flatMap((item) => {
        const registro = item !== null && typeof item === 'object' && !Array.isArray(item) ? (item as Record<string, unknown>) : null;
        const urn = registro?.['urn'];
        if (registro === null || typeof urn !== 'string') return [descartarRefsDesconhecidos(item, codigos, contador, profundidade + 1)];
        return refsDoCampo(urn, codigos, contador).map((ref) => descartarRefsDesconhecidos({ ...registro, urn: ref }, codigos, contador, profundidade + 1));
      });
    } else if (CHAVES_COM_LISTA_DE_URN.has(chave) && Array.isArray(conteudo)) {
      saida[chave] = conteudo.flatMap((item) => (typeof item === 'string' ? refsDoCampo(item, codigos, contador) : [item]));
    } else {
      saida[chave] = descartarRefsDesconhecidos(conteudo, codigos, contador, profundidade + 1);
    }
  }
  return saida;
}

export function esquemaQueAceitaCodigos<T>(esquema: z.ZodType<T>, codigos: CodigosDoPacote, aoDescartar?: AoDescartarRefs, aoObservar?: AoObservarRefsMalformadas, aoRecuperar?: (recuperacoes: RecuperacoesDaSaida) => void): z.ZodType<T> {
  return z.preprocess((valor) => {
    const contador: ContadorDeRefs = { descartados: 0, malformadas: {} };
    const recuperacoes = recuperacoesZeradas();
    const verificado = descartarRefsDesconhecidos(marcarHipotesesSemEvidencia(valor, recuperacoes), codigos, contador, 0);
    if (contador.descartados > 0) aoDescartar?.(contador.descartados);
    if (Object.keys(contador.malformadas).length > 0) aoObservar?.(contador.malformadas);
    const traduzido = traduzirCodigosParaUrn(verificado, codigos);
    const comListasEnxutas = descartarItensDeAnuncioAcimaDoLimite(limitarEvidenciasExcedentes(descartarSugestoesIncoerentes(traduzido, recuperacoes), recuperacoes), recuperacoes);
    const recuperado = removerIdadeMaximaComAudienciaAutomatica(normalizarPaiDeMetaDeNegocio(comListasEnxutas, recuperacoes), recuperacoes);
    if (houveRecuperacao(recuperacoes)) aoRecuperar?.(recuperacoes);
    return recuperado;
  }, esquema) as unknown as z.ZodType<T>;
}
