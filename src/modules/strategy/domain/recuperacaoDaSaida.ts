import { esquemaSugestaoDaLacuna } from './plano.ts';

export type RecuperacoesDaSaida = { sugestoesDescartadas: number; hipotesesMarcadas: number; evidenciasExcedentes: number };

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

function recuperarLacuna(lacuna: unknown, contador: RecuperacoesDaSaida): unknown {
  if (!ehRegistro(lacuna) || lacuna['sugestao'] === undefined || lacuna['sugestao'] === null) return lacuna;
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
