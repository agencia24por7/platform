type Campo = { readonly campo: string };
type Secao<C extends Campo> = { readonly secao: string; readonly campos: readonly C[] };
type Plataforma<C extends Campo, S extends Secao<C>> = { readonly plataforma: string; readonly secoes: readonly S[] };

export type CorrecaoMesclada<P> = { readonly plataforma: P; readonly preservados: number; readonly citados: number };

export function chavesCitadas(problemas: readonly string[], chaves: Iterable<string>): Set<string> {
  const citadas = new Set<string>();
  for (const chave of chaves) {
    const padrao = new RegExp(`(?<![a-z0-9_])${chave.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9_])`);
    if (problemas.some((problema) => padrao.test(problema))) citadas.add(chave);
  }
  return citadas;
}

export function mesclarCorrecaoPorCampo<C extends Campo, S extends Secao<C>, P extends Plataforma<C, S>>(
  anterior: P,
  corrigida: P,
  problemas: readonly string[],
): CorrecaoMesclada<P> {
  const doAnterior = new Map<string, { campo: C; secao: string }>();
  for (const secao of anterior.secoes) for (const campo of secao.campos) doAnterior.set(campo.campo, { campo, secao: secao.secao });
  const doCorrigido = new Map<string, { campo: C; secao: string }>();
  for (const secao of corrigida.secoes) for (const campo of secao.campos) doCorrigido.set(campo.campo, { campo, secao: secao.secao });
  const citadas = chavesCitadas(problemas, new Set([...doAnterior.keys(), ...doCorrigido.keys()]));
  if (citadas.size === 0) return { plataforma: corrigida, preservados: 0, citados: 0 };

  const porSecao = new Map<string, C[]>();
  const colocar = (secao: string, campo: C) => porSecao.set(secao, [...(porSecao.get(secao) ?? []), campo]);
  let preservados = 0;
  for (const [chave, antigo] of doAnterior) {
    if (citadas.has(chave)) {
      const novo = doCorrigido.get(chave);
      if (novo !== undefined) colocar(novo.secao, novo.campo);
      continue;
    }
    colocar(antigo.secao, antigo.campo);
    if (!doCorrigido.has(chave) || JSON.stringify(doCorrigido.get(chave)!.campo) !== JSON.stringify(antigo.campo)) preservados += 1;
  }
  for (const [chave, novo] of doCorrigido) {
    if (!doAnterior.has(chave)) colocar(novo.secao, novo.campo);
  }
  const secoes = [...porSecao.entries()].map(([secao, campos]) => ({ secao, campos }));
  return { plataforma: { ...corrigida, secoes } as unknown as P, preservados, citados: citadas.size };
}
