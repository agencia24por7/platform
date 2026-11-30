import { normalizarTexto } from '../../brain/domain/cultura.ts';
import type { DadosPublicos } from './briefingPublico.ts';
import type { Lente } from './lentes.ts';

export const LIMITES_DAS_CONSULTAS = { noticias: 2, busca: 1, hashtags: 2, palavrasDaDescricao: 6, tamanho: 120 } as const;
export const JANELA_DE_NOTICIAS_EM_DIAS = 90;

export type ConsultasDaLente = {
  readonly noticias: readonly string[];
  readonly busca: readonly string[];
  readonly hashtags: readonly string[];
};

export const SEM_CONSULTAS: ConsultasDaLente = { noticias: [], busca: [], hashtags: [] };

const LENTES_COM_SOCIAL: readonly Lente[] = ['audiencia', 'canais'];

const entreAspas = (termo: string): string => `"${termo.replace(/"/g, '')}"`;

function termoBase(dados: DadosPublicos): string | undefined {
  if (dados.setor !== undefined) return dados.setor.replace(/"/g, '');
  const produto = dados.produtos?.[0];
  if (produto !== undefined) return produto.replace(/"/g, '');
  const palavras = (dados.descricao_do_negocio ?? '').split(/\s+/).filter((palavra) => palavra.length > 2);
  return palavras.length === 0 ? undefined : palavras.slice(0, LIMITES_DAS_CONSULTAS.palavrasDaDescricao).join(' ');
}

const juntar = (...partes: readonly (string | undefined)[]): string =>
  normalizarTexto(partes.filter((parte): parte is string => parte !== undefined).join(' ')).slice(0, LIMITES_DAS_CONSULTAS.tamanho);

const unicas = (consultas: readonly string[]): readonly string[] => [...new Set(consultas.filter((consulta) => consulta !== ''))];

export function hashtagDe(texto: string): string | null {
  const limpa = texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
  return limpa.length >= 4 && limpa.length <= 40 ? limpa : null;
}

function consultasDaLente(lente: Lente, base: string, dados: DadosPublicos, ano: number): { noticias: string[]; busca: string[] } {
  const praca = dados.praca;
  switch (lente) {
    case 'cliente':
      return { noticias: [juntar(base, 'preços oferta lançamentos')], busca: [juntar(entreAspas(base), 'posicionamento oferta', praca)] };
    case 'audiencia':
      return {
        noticias: [juntar('comportamento do consumidor', base), juntar(base, 'tendências consumo')],
        busca: [juntar('comportamento do consumidor', base, 'tendências', String(ano))],
      };
    case 'concorrencia': {
      const nomeados = dados.concorrentes ?? [];
      if (nomeados.length > 0) return { noticias: nomeados.slice(0, 2).map((nome) => juntar(nome)), busca: [juntar(nomeados[0], 'campanha preço posicionamento')] };
      return { noticias: [juntar(base, 'empresas lançamentos campanhas', praca)], busca: [juntar(base, 'principais empresas', praca)] };
    }
    case 'canais':
      return { noticias: [juntar(base, 'marketing digital redes sociais')], busca: [juntar(base, 'canais de aquisição publicidade', String(ano))] };
    case 'setor':
      return { noticias: [juntar(base, 'mercado crescimento'), juntar(base, 'setor desafios')], busca: [juntar(base, 'mercado tendências', String(ano))] };
    case 'regulacao':
      return { noticias: [juntar(base, 'regulamentação lei norma')], busca: [juntar(base, 'regulamentação legislação')] };
  }
}

export function derivarConsultas(dados: DadosPublicos, lente: Lente, hoje: Date): ConsultasDaLente {
  const base = termoBase(dados);
  if (base === undefined) return SEM_CONSULTAS;
  const { noticias, busca } = consultasDaLente(lente, base, dados, hoje.getUTCFullYear());
  const candidatas = LENTES_COM_SOCIAL.includes(lente) ? [dados.setor] : [];
  const hashtags = candidatas.flatMap((texto) => (texto === undefined ? [] : [hashtagDe(texto)])).filter((tag): tag is string => tag !== null);
  return {
    noticias: unicas(noticias).slice(0, LIMITES_DAS_CONSULTAS.noticias),
    busca: unicas(busca).slice(0, LIMITES_DAS_CONSULTAS.busca),
    hashtags: unicas(hashtags).slice(0, LIMITES_DAS_CONSULTAS.hashtags),
  };
}
