import { cortarNaUltimaFrase } from './apararTextos.ts';
import { LIMITES_DE_LISTA } from './gate/dependenciasDoGoogle.ts';
import { esquemaSugestaoDaLacuna } from './plano.ts';

export type RecuperacoesDaSaida = {
  sugestoesDescartadas: number;
  hipotesesMarcadas: number;
  evidenciasExcedentes: number;
  medidasDescartadas: number;
  itensDeAnuncioDescartados: number;
  itensDeAnuncioEncurtados: number;
  camposIncoerentesRemovidos: number;
  paisDeMetaNormalizados: number;
};

export const recuperacoesZeradas = (): RecuperacoesDaSaida => ({
  sugestoesDescartadas: 0,
  hipotesesMarcadas: 0,
  evidenciasExcedentes: 0,
  medidasDescartadas: 0,
  itensDeAnuncioDescartados: 0,
  itensDeAnuncioEncurtados: 0,
  camposIncoerentesRemovidos: 0,
  paisDeMetaNormalizados: 0,
});

export const houveRecuperacao = (recuperacoes: RecuperacoesDaSaida): boolean => Object.values(recuperacoes).some((quantidade) => quantidade > 0);

const LIMITES_DE_LISTA_POR_CAMPO = new Map(LIMITES_DE_LISTA);
const IDADE_MAXIMA_PADRAO = 65;

const MAXIMO_DE_EVIDENCIAS_DO_CAMPO_DE_MIDIA = 3;
const MAXIMO_DE_EVIDENCIAS_DA_SUGESTAO = 5;

const PROFUNDIDADE_MAXIMA = 12;

function ehRegistro(valor: unknown): valor is Record<string, unknown> {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor);
}

function sugestaoCoerente(lacuna: Record<string, unknown>): boolean {
  const regra = lacuna['regra'];
  if (!ehRegistro(regra)) return false;
  if (!esquemaSugestaoDaLacuna.safeParse(lacuna['sugestao']).success) return false;
  const valor = (lacuna['sugestao'] as Record<string, unknown>)['valor'];
  if (!ehRegistro(valor)) return true;
  return regra['natureza'] === 'regra';
}

function descartarMedidaForaDeLugar(lacuna: Record<string, unknown>, contador: RecuperacoesDaSaida): Record<string, unknown> {
  if (lacuna['medida'] === undefined || lacuna['tipo'] === 'limite_ausente') return lacuna;
  contador.medidasDescartadas += 1;
  const { medida: _descartada, ...resto } = lacuna;
  return resto;
}

function recuperarLacuna(candidata: unknown, contador: RecuperacoesDaSaida): unknown {
  if (!ehRegistro(candidata)) return candidata;
  const lacuna = descartarMedidaForaDeLugar(candidata, contador);
  if (lacuna['sugestao'] === undefined || lacuna['sugestao'] === null) return lacuna;
  if (sugestaoCoerente(lacuna)) return lacuna;
  contador.sugestoesDescartadas += 1;
  const { sugestao: _descartada, ...resto } = lacuna;
  return resto;
}

function recuperarListaDeLacunas(secao: Record<string, unknown>, contador: RecuperacoesDaSaida): Record<string, unknown> {
  const itens = secao['itens'];
  if (!Array.isArray(itens)) return secao;
  return { ...secao, itens: itens.map((lacuna) => recuperarLacuna(lacuna, contador)) };
}

function percorrer(valor: unknown, aoVisitar: (registro: Record<string, unknown>) => Record<string, unknown>, profundidade = 0): unknown {
  if (profundidade > PROFUNDIDADE_MAXIMA) return valor;
  if (Array.isArray(valor)) return valor.map((item) => percorrer(item, aoVisitar, profundidade + 1));
  if (!ehRegistro(valor)) return valor;
  const filhos: Record<string, unknown> = {};
  for (const [chave, conteudo] of Object.entries(valor)) filhos[chave] = percorrer(conteudo, aoVisitar, profundidade + 1);
  return aoVisitar(filhos);
}

export function marcarHipotesesSemEvidencia(valor: unknown, contador: RecuperacoesDaSaida): unknown {
  return percorrer(valor, (registro) => {
    if (!Array.isArray(registro['evidencias']) || registro['evidencias'].length > 0 || registro['hipotese'] !== false) return registro;
    contador.hipotesesMarcadas += 1;
    return { ...registro, hipotese: true };
  });
}

export function descartarSugestoesIncoerentes(valor: unknown, contador: RecuperacoesDaSaida): unknown {
  return percorrer(valor, (registro) => {
    const lacunas = registro['lacunas'];
    return ehRegistro(lacunas) ? { ...registro, lacunas: recuperarListaDeLacunas(lacunas, contador) } : registro;
  });
}

function maximoDeEvidencias(registro: Record<string, unknown>): number | null {
  if ('campo' in registro && 'valor' in registro && 'justificativa' in registro) return MAXIMO_DE_EVIDENCIAS_DO_CAMPO_DE_MIDIA;
  if ('origem' in registro && 'valor' in registro && 'justificativa' in registro) return MAXIMO_DE_EVIDENCIAS_DA_SUGESTAO;
  return null;
}

function contra(evidencia: unknown): boolean {
  return ehRegistro(evidencia) && evidencia['papel'] === 'contra';
}

export function limitarEvidenciasExcedentes(valor: unknown, contador: RecuperacoesDaSaida): unknown {
  return percorrer(valor, (registro) => {
    const evidencias = registro['evidencias'];
    const maximo = maximoDeEvidencias(registro);
    if (!Array.isArray(evidencias) || maximo === null || evidencias.length <= maximo) return registro;
    contador.evidenciasExcedentes += evidencias.length - maximo;
    const mantidas = [...evidencias.filter(contra), ...evidencias.filter((evidencia) => !contra(evidencia))].slice(0, maximo);
    return { ...registro, evidencias: mantidas };
  });
}

function ehCampoDeMidia(registro: Record<string, unknown>): boolean {
  return typeof registro['campo'] === 'string' && 'valor' in registro && 'justificativa' in registro;
}

function descartarItensLongosDaLista(registro: Record<string, unknown>, contador: RecuperacoesDaSaida): Record<string, unknown> {
  if (!ehCampoDeMidia(registro) || !Array.isArray(registro['valor'])) return registro;
  const limite = LIMITES_DE_LISTA_POR_CAMPO.get(registro['campo'] as string);
  if (limite?.caracteres === undefined) return registro;
  const itens = registro['valor'] as unknown[];
  const limiteDeCaracteres = limite.caracteres;
  const acima = (item: unknown) => typeof item === 'string' && item.length > limiteDeCaracteres;
  const mantidos = itens.filter((item) => !acima(item));
  if (mantidos.length === itens.length) return registro;
  if (mantidos.length >= limite.minimo) {
    contador.itensDeAnuncioDescartados += itens.length - mantidos.length;
    return { ...registro, valor: mantidos };
  }
  const encurtados = itens.map((item) => (acima(item) ? cortarNaUltimaFrase(item as string, limiteDeCaracteres) : item));
  if (encurtados.some((item) => item === null)) return registro;
  contador.itensDeAnuncioEncurtados += itens.filter(acima).length;
  return { ...registro, valor: encurtados };
}

export function descartarItensDeAnuncioAcimaDoLimite(valor: unknown, contador: RecuperacoesDaSaida): unknown {
  return percorrer(valor, (registro) => descartarItensLongosDaLista(registro, contador));
}

function camposDaPlataforma(registro: Record<string, unknown>): Record<string, unknown>[] {
  const secoes = registro['secoes'];
  if (!Array.isArray(secoes)) return [];
  return secoes.flatMap((secao) => (ehRegistro(secao) && Array.isArray(secao['campos']) ? (secao['campos'] as unknown[]).filter(ehRegistro) : []));
}

function idadeMaximaIncoerente(campo: Record<string, unknown>): boolean {
  return campo['campo'] === 'tg_age_max' && typeof campo['valor'] === 'number' && campo['valor'] < IDADE_MAXIMA_PADRAO;
}

function automacaoDeAudienciaLigada(campos: readonly Record<string, unknown>[]): boolean {
  return campos.some((campo) => campo['campo'] === 'adset_targeting_automation' && campo['valor'] === true);
}

export function removerIdadeMaximaComAudienciaAutomatica(valor: unknown, contador: RecuperacoesDaSaida): unknown {
  return percorrer(valor, (registro) => {
    const campos = camposDaPlataforma(registro);
    if (campos.length === 0 || !automacaoDeAudienciaLigada(campos) || !campos.some(idadeMaximaIncoerente)) return registro;
    const secoes = (registro['secoes'] as unknown[]).map((secao) => {
      if (!ehRegistro(secao) || !Array.isArray(secao['campos'])) return secao;
      const mantidos = (secao['campos'] as unknown[]).filter((campo) => !(ehRegistro(campo) && idadeMaximaIncoerente(campo)));
      contador.camposIncoerentesRemovidos += (secao['campos'] as unknown[]).length - mantidos.length;
      return { ...secao, campos: mantidos };
    });
    return { ...registro, secoes };
  });
}

export function normalizarPaiDeMetaDeNegocio(valor: unknown, contador: RecuperacoesDaSaida): unknown {
  return percorrer(valor, (registro) => {
    if (registro['nivel'] !== 'negocio' || registro['pai_id'] === null || registro['pai_id'] === undefined || !('metrica' in registro)) return registro;
    contador.paisDeMetaNormalizados += 1;
    return { ...registro, pai_id: null };
  });
}
