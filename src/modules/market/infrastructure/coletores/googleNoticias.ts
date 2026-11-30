import { JANELA_DE_NOTICIAS_EM_DIAS, dataDoSinal, type Sinal } from '../../domain/index.ts';

export const PRAZO_DO_FEED_MS = 8_000;
export const MAXIMO_DE_BYTES_DO_FEED = 1_500_000;
export const ITENS_POR_CONSULTA = 15;
const ENDERECO_DO_FEED = 'https://news.google.com/rss/search';

const ENTIDADES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

const MAXIMO_DE_PONTO_DE_CODIGO = 0x10ffff;

function pontoDeCodigo(codigo: number, original: string): string {
  return Number.isInteger(codigo) && codigo > 0 && codigo <= MAXIMO_DE_PONTO_DE_CODIGO ? String.fromCodePoint(codigo) : original;
}

function decodificar(texto: string): string {
  return texto
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (inteiro, nome: string) => {
      if (nome.startsWith('#x')) return pontoDeCodigo(Number.parseInt(nome.slice(2), 16), inteiro);
      if (nome.startsWith('#')) return pontoDeCodigo(Number.parseInt(nome.slice(1), 10), inteiro);
      return ENTIDADES[nome.toLowerCase()] ?? inteiro;
    });
}

const campo = (bloco: string, tag: string): string | undefined => {
  const achado = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i').exec(bloco);
  return achado?.[1] === undefined ? undefined : decodificar(achado[1]).trim();
};

const urlDoVeiculo = (bloco: string): string | undefined => {
  const achado = /<source\s+url="([^"]+)"/i.exec(bloco);
  return achado?.[1] === undefined ? undefined : decodificar(achado[1]);
};

function hostDe(url: string | undefined): string | null {
  if (url === undefined) return null;
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

function separarItens(xml: string): string[] {
  const itens: string[] = [];
  let posicao = 0;
  while (itens.length < ITENS_POR_CONSULTA) {
    const inicio = xml.indexOf('<item>', posicao);
    if (inicio === -1) break;
    const fim = xml.indexOf('</item>', inicio);
    if (fim === -1) break;
    itens.push(xml.slice(inicio, fim + '</item>'.length));
    posicao = fim + '</item>'.length;
  }
  return itens;
}

export function lerFeedDeNoticias(xml: string, hoje: string): readonly Sinal[] {
  const itens = separarItens(xml);
  const sinais: Sinal[] = [];
  for (const bloco of itens) {
    const tituloBruto = campo(bloco, 'title');
    const link = campo(bloco, 'link');
    const veiculo = campo(bloco, 'source');
    const dominio = hostDe(urlDoVeiculo(bloco));
    if (tituloBruto === undefined || link === undefined || dominio === null) continue;
    const sufixo = veiculo === undefined ? '' : ` - ${veiculo}`;
    const titulo = sufixo !== '' && tituloBruto.endsWith(sufixo) ? tituloBruto.slice(0, -sufixo.length) : tituloBruto;
    const publicadoEm = dataDoSinal(campo(bloco, 'pubDate'), hoje);
    sinais.push({ origem: 'google_noticias', url: link, titulo, dominio, ...(veiculo === undefined ? {} : { veiculo }), ...(publicadoEm === undefined ? {} : { publicadoEm }) });
  }
  return sinais;
}

export function enderecoDoFeed(consulta: string): string {
  const parametros = new URLSearchParams({ q: `${consulta} when:${JANELA_DE_NOTICIAS_EM_DIAS}d`, hl: 'pt-BR', gl: 'BR', ceid: 'BR:pt-419' });
  return `${ENDERECO_DO_FEED}?${parametros.toString()}`;
}

export type BuscaDeNoticias = (consulta: string, hoje: string, sinal?: AbortSignal) => Promise<readonly Sinal[]>;

export function criarBuscaDeNoticias(buscar: typeof fetch = fetch): BuscaDeNoticias {
  return async (consulta, hoje, sinalDoPedido) => {
    const sinal = sinalDoPedido === undefined ? AbortSignal.timeout(PRAZO_DO_FEED_MS) : AbortSignal.any([AbortSignal.timeout(PRAZO_DO_FEED_MS), sinalDoPedido]);
    const resposta = await buscar(enderecoDoFeed(consulta), { signal: sinal, redirect: 'error', headers: { Accept: 'application/rss+xml, application/xml' } });
    if (!resposta.ok) throw new Error(`feed_de_noticias_status_${resposta.status}`);
    if (Number(resposta.headers.get('content-length') ?? 0) > MAXIMO_DE_BYTES_DO_FEED) throw new Error('feed_de_noticias_grande_demais');
    const texto = await resposta.text();
    if (texto.length > MAXIMO_DE_BYTES_DO_FEED) throw new Error('feed_de_noticias_grande_demais');
    return lerFeedDeNoticias(texto, hoje);
  };
}
