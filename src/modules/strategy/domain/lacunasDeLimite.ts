import { MEDIDAS, type Medida } from '../../clients/domain/regras/medida.ts';
import type { Plano } from './plano.ts';

type Lacuna = Plano['lacunas']['itens'][number];

const PADRAO_DO_LIMITE_AUSENTE = /limite de ([a-z_]+) ausente e não declarado/;
const MAXIMO_DE_LACUNAS = 30;

export function medidasDeLimiteNaoDeclaradas(trechos: readonly string[]): Medida[] {
  const medidas = trechos.flatMap((trecho) => {
    const achada = PADRAO_DO_LIMITE_AUSENTE.exec(trecho)?.[1];
    return achada !== undefined && (MEDIDAS as readonly string[]).includes(achada) ? [achada as Medida] : [];
  });
  return [...new Set(medidas)];
}

export function lacunaDeLimiteAusente(medida: Medida): Lacuna {
  return {
    id: `lim_${medida}`,
    tipo: 'limite_ausente',
    medida,
    descricao: `O cliente não tem limite de ${medida} cadastrado nas regras e limites.`,
    impacto: `O plano não pôde ser conferido contra um teto de ${medida}.`,
    como_preencher: `Cadastre o limite de ${medida} do cliente em regras e limites.`,
  };
}

export function declararLimitesAusentes(plano: Plano, medidas: readonly Medida[]): { readonly plano: Plano; readonly declaradas: readonly Medida[] } {
  const jaDeclaradas = new Set(plano.lacunas.itens.filter((lacuna) => lacuna.tipo === 'limite_ausente').map((lacuna) => lacuna.medida));
  const ids = new Set(plano.lacunas.itens.map((lacuna) => lacuna.id));
  const novas = medidas.filter((medida) => !jaDeclaradas.has(medida) && !ids.has(`lim_${medida}`));
  if (novas.length === 0 || plano.lacunas.itens.length + novas.length > MAXIMO_DE_LACUNAS) return { plano, declaradas: [] };
  return { plano: { ...plano, lacunas: { ...plano.lacunas, itens: [...plano.lacunas.itens, ...novas.map(lacunaDeLimiteAusente)] } }, declaradas: novas };
}
