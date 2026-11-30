import { dataDoSinal, type Sinal } from '../../domain/index.ts';

export const PRAZO_DA_CORRIDA_MS = 100_000;
export const MAXIMO_DE_ITENS_DA_RESPOSTA = 200;
export const POSTS_POR_HASHTAG = 20;
export const HASHTAGS_RELACIONADAS_NO_SINAL = 8;
export const MINIMO_DE_POSTS_PARA_HASHTAG_RELACIONADA = 3;
export const MAXIMO_DE_BYTES_DA_RESPOSTA = 5_000_000;
const ENDERECO_DA_API = 'https://api.apify.com/v2/acts';
const ATOR_DA_BUSCA = 'apify~google-search-scraper';
const ATOR_DE_HASHTAG = 'apify~instagram-hashtag-scraper';
const HASHTAG_NO_TEXTO = /#([\p{L}\p{N}_]{3,40})/gu;

type Registro = Readonly<Record<string, unknown>>;

const ehRegistro = (valor: unknown): valor is Registro => typeof valor === 'object' && valor !== null && !Array.isArray(valor);
const texto = (valor: unknown): string | undefined => (typeof valor === 'string' && valor.trim() !== '' ? valor : undefined);

async function correr(ator: string, entrada: Registro, token: string, buscar: typeof fetch, sinalDoPedido?: AbortSignal): Promise<readonly Registro[]> {
  const segundos = Math.floor(PRAZO_DA_CORRIDA_MS / 1000);
  const sinal = sinalDoPedido === undefined ? AbortSignal.timeout(PRAZO_DA_CORRIDA_MS + 10_000) : AbortSignal.any([AbortSignal.timeout(PRAZO_DA_CORRIDA_MS + 10_000), sinalDoPedido]);
  const resposta = await buscar(`${ENDERECO_DA_API}/${ator}/run-sync-get-dataset-items?timeout=${segundos}&memory=1024`, {
    method: 'POST',
    signal: sinal,
    redirect: 'error',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(entrada),
  });
  if (!resposta.ok) throw new Error(`apify_status_${resposta.status}`);
  const tamanho = Number(resposta.headers.get('content-length') ?? 0);
  if (tamanho > MAXIMO_DE_BYTES_DA_RESPOSTA) throw new Error('apify_resposta_grande_demais');
  const texto = await resposta.text();
  if (texto.length > MAXIMO_DE_BYTES_DA_RESPOSTA) throw new Error('apify_resposta_grande_demais');
  let corpo: unknown;
  try {
    corpo = JSON.parse(texto);
  } catch {
    throw new Error('apify_resposta_invalida');
  }
  if (!Array.isArray(corpo)) throw new Error('apify_resposta_invalida');
  return corpo.slice(0, MAXIMO_DE_ITENS_DA_RESPOSTA).filter(ehRegistro);
}

export function sinaisDaBuscaDoGoogle(paginas: readonly Registro[], hoje: string): readonly Sinal[] {
  const sinais: Sinal[] = [];
  for (const pagina of paginas) {
    const organicos = Array.isArray(pagina['organicResults']) ? pagina['organicResults'] : [];
    for (const item of organicos) {
      if (!ehRegistro(item)) continue;
      const url = texto(item['url']);
      const titulo = texto(item['title']);
      if (url === undefined || titulo === undefined) continue;
      let dominio: string;
      try {
        dominio = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
      } catch {
        continue;
      }
      const publicadoEm = dataDoSinal(item['date'], hoje);
      const trecho = texto(item['description']);
      sinais.push({ origem: 'google_busca', url, titulo, dominio, ...(publicadoEm === undefined ? {} : { publicadoEm }), ...(trecho === undefined ? {} : { trecho }) });
    }
  }
  return sinais;
}

type PostAgregado = { readonly curtidas: number; readonly data?: string; readonly hashtags: readonly string[] };

function postAgregado(post: Registro, hoje: string): PostAgregado {
  const legenda = texto(post['caption']) ?? '';
  const hashtags = [...legenda.matchAll(HASHTAG_NO_TEXTO)].map((achado) => (achado[1] as string).toLowerCase());
  const curtidas = typeof post['likesCount'] === 'number' && post['likesCount'] >= 0 ? post['likesCount'] : 0;
  const data = dataDoSinal(post['timestamp'], hoje);
  return { curtidas, hashtags, ...(data === undefined ? {} : { data }) };
}

export function sinalAgregadoDeHashtag(hashtag: string, posts: readonly Registro[], hoje: string): Sinal | null {
  if (posts.length === 0) return null;
  const agregados = posts.map((post) => postAgregado(post, hoje));
  const frequencia = new Map<string, number>();
  for (const agregado of agregados) {
    for (const tag of new Set(agregado.hashtags)) if (tag !== hashtag) frequencia.set(tag, (frequencia.get(tag) ?? 0) + 1);
  }
  const relacionadas = [...frequencia.entries()]
    .filter(([, posts]) => posts >= MINIMO_DE_POSTS_PARA_HASHTAG_RELACIONADA)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, HASHTAGS_RELACIONADAS_NO_SINAL)
    .map(([tag]) => `#${tag}`);
  const mediaDeCurtidas = Math.round(agregados.reduce((soma, item) => soma + item.curtidas, 0) / agregados.length);
  const datas = agregados.flatMap((item) => (item.data === undefined ? [] : [item.data])).sort();
  const maisRecente = datas.at(-1);
  const trecho = relacionadas.length === 0 ? undefined : `Assuntos que aparecem junto: ${relacionadas.join(' ')}`;
  return {
    origem: 'social',
    url: `https://www.instagram.com/explore/tags/${hashtag}`,
    titulo: `Instagram #${hashtag}: ${agregados.length} posts recentes, média de ${mediaDeCurtidas} curtidas`,
    dominio: 'instagram.com',
    veiculo: 'Instagram (agregado)',
    ...(maisRecente === undefined ? {} : { publicadoEm: maisRecente }),
    ...(trecho === undefined ? {} : { trecho }),
  };
}

export type CorridasDoApify = {
  buscarNoGoogle(consulta: string, token: string, hoje: string, sinal?: AbortSignal): Promise<readonly Sinal[]>;
  lerHashtags(hashtags: readonly string[], token: string, hoje: string, sinal?: AbortSignal): Promise<readonly Sinal[]>;
};

export function criarCorridasDoApify(buscar: typeof fetch = fetch): CorridasDoApify {
  return {
    async buscarNoGoogle(consulta, token, hoje, sinal) {
      const paginas = await correr(ATOR_DA_BUSCA, { queries: consulta, countryCode: 'br', maxPagesPerQuery: 1, resultsPerPage: 10, mobileResults: false }, token, buscar, sinal);
      return sinaisDaBuscaDoGoogle(paginas, hoje);
    },
    async lerHashtags(hashtags, token, hoje, sinal) {
      const posts = await correr(ATOR_DE_HASHTAG, { hashtags, resultsType: 'posts', resultsLimit: POSTS_POR_HASHTAG }, token, buscar, sinal);
      return hashtags.flatMap((hashtag) => {
        const marcados = posts.filter((post) => (texto(post['caption']) ?? '').toLowerCase().includes(`#${hashtag}`));
        const sinal = sinalAgregadoDeHashtag(hashtag, marcados.length > 0 ? marcados : hashtags.length === 1 ? posts : [], hoje);
        return sinal === null ? [] : [sinal];
      });
    },
  };
}
