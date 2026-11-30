export type NormalizacaoDeSegmentos = {
  readonly secoes: Record<string, unknown>;
  readonly campanhasReatribuidas: number;
  readonly testesDePublicoRemovidos: number;
};

function ehRegistro(valor: unknown): valor is Record<string, unknown> {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor);
}

function idsDosSegmentos(secoes: Record<string, unknown>): string[] | null {
  const publico = secoes['publico_alvo'];
  if (!ehRegistro(publico) || !Array.isArray(publico['segmentos'])) return null;
  const ids = publico['segmentos'].map((segmento) => (ehRegistro(segmento) ? segmento['id'] : undefined));
  return ids.every((id): id is string => typeof id === 'string') ? ids : null;
}

function reatribuirCampanhas(secoes: Record<string, unknown>, unico: string): { secoes: Record<string, unknown>; quantidade: number } {
  const campanhas = secoes['campanhas'];
  if (!ehRegistro(campanhas) || !Array.isArray(campanhas['campanhas'])) return { secoes, quantidade: 0 };
  let quantidade = 0;
  const lista = campanhas['campanhas'].map((campanha) => {
    if (!ehRegistro(campanha) || typeof campanha['segmento_id'] !== 'string' || campanha['segmento_id'] === unico) return campanha;
    quantidade += 1;
    return { ...campanha, segmento_id: unico };
  });
  return quantidade === 0 ? { secoes, quantidade } : { secoes: { ...secoes, campanhas: { ...campanhas, campanhas: lista } }, quantidade };
}

function removerTestesDePublicoDesconhecido(secoes: Record<string, unknown>, ids: ReadonlySet<string>): { secoes: Record<string, unknown>; quantidade: number } {
  const estrategia = secoes['estrategia'];
  if (!ehRegistro(estrategia) || !Array.isArray(estrategia['nao_faremos'])) return { secoes, quantidade: 0 };
  let quantidade = 0;
  const lista = estrategia['nao_faremos'].map((item) => {
    const teste = ehRegistro(item) ? item['teste'] : undefined;
    if (!ehRegistro(item) || !ehRegistro(teste) || teste['tipo'] !== 'publico_proibido' || ids.has(String(teste['valor']))) return item;
    quantidade += 1;
    const { teste: _removido, ...semTeste } = item;
    return semTeste;
  });
  return quantidade === 0 ? { secoes, quantidade } : { secoes: { ...secoes, estrategia: { ...estrategia, nao_faremos: lista } }, quantidade };
}

export function normalizarReferenciasDeSegmento(secoes: Record<string, unknown>): NormalizacaoDeSegmentos {
  const ids = idsDosSegmentos(secoes);
  if (ids === null || ids.length === 0) return { secoes, campanhasReatribuidas: 0, testesDePublicoRemovidos: 0 };
  const campanhas = ids.length === 1 ? reatribuirCampanhas(secoes, ids[0]!) : { secoes, quantidade: 0 };
  const testes = removerTestesDePublicoDesconhecido(campanhas.secoes, new Set(ids));
  return { secoes: testes.secoes, campanhasReatribuidas: campanhas.quantidade, testesDePublicoRemovidos: testes.quantidade };
}
