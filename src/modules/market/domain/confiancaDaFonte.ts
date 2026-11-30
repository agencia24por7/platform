export const CLASSES_DA_FONTE = ['oficial', 'institucional', 'imprensa', 'aberta'] as const;
export type ClasseDaFonte = (typeof CLASSES_DA_FONTE)[number];

export const NOTAS_DA_FONTE = ['A', 'B', 'C', 'D'] as const;
export type NotaDaFonte = (typeof NOTAS_DA_FONTE)[number];

const SEMPRE_ABERTA: readonly string[] = [
  'facebook.com',
  'instagram.com',
  'threads.net',
  'tiktok.com',
  'kwai.com',
  'x.com',
  'twitter.com',
  'linkedin.com',
  'pinterest.com',
  'youtube.com',
  'youtu.be',
  'twitch.tv',
  'reddit.com',
  'quora.com',
  'medium.com',
  'substack.com',
  'wordpress.com',
  'blogspot.com',
  'tumblr.com',
  'wixsite.com',
  'github.io',
  't.me',
  'telegram.org',
  'whatsapp.com',
  'discord.com',
  'news.google.com',
  'msn.com',
  'flipboard.com',
  'feedly.com',
  'news.ycombinator.com',
  'reclameaqui.com.br',
  'tripadvisor.com',
  'trustpilot.com',
  'wikipedia.org',
];

const OFICIAL: readonly string[] = [
  'gov.br',
  'gov',
  'jus.br',
  'leg.br',
  'mil.br',
  'mp.br',
  'edu.br',
  'edu',
  'bcb.gov.br',
  'ibge.gov.br',
  'ipea.gov.br',
  'oecd.org',
  'worldbank.org',
  'imf.org',
  'un.org',
  'wto.org',
  'who.int',
  'europa.eu',
];

const INSTITUCIONAL: readonly string[] = [
  'sebrae.com.br',
  'cni.org.br',
  'cnc.org.br',
  'fgv.br',
  'conar.org.br',
  'febraban.org.br',
  'ipsos.com',
  'kantar.com',
  'nielsen.com',
];

const IMPRENSA: readonly string[] = [
  'g1.globo.com',
  'oglobo.globo.com',
  'valor.globo.com',
  'folha.uol.com.br',
  'estadao.com.br',
  'valor.com.br',
  'valoreconomico.com.br',
  'exame.com',
  'infomoney.com.br',
  'cnnbrasil.com.br',
  'meioemensagem.com.br',
  'propmark.com.br',
  'reuters.com',
  'bloomberg.com',
  'bbc.com',
  'ft.com',
  'wsj.com',
  'nytimes.com',
  'economist.com',
  'theguardian.com',
];

const pertence = (dominio: string, lista: readonly string[]): boolean =>
  lista.some((item) => dominio === item || dominio.endsWith(`.${item}`));

export function dominioDaUrl(url: string): string | null {
  let analisada: URL;
  try {
    analisada = new URL(url.trim());
  } catch {
    return null;
  }
  const host = analisada.hostname.toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
  return host === '' ? null : host;
}

const SUFIXOS_COMPOSTOS: readonly string[] = [
  'com.br', 'org.br', 'net.br', 'gov.br', 'edu.br', 'mil.br', 'jus.br', 'leg.br', 'mp.br', 'ind.br', 'art.br',
  'blog.br', 'eco.br', 'adv.br', 'app.br', 'dev.br', 'co.uk', 'org.uk', 'com.au', 'com.ar', 'com.pt',
];

export function dominioRegistravel(dominio: string): string {
  const host = dominio.trim().toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
  const rotulos = host.split('.');
  if (rotulos.length <= 2) return host;
  const ultimosDois = rotulos.slice(-2).join('.');
  const quantos = SUFIXOS_COMPOSTOS.includes(ultimosDois) ? 3 : 2;
  return rotulos.slice(-quantos).join('.');
}

export function classeDaFonte(dominio: string): ClasseDaFonte {
  const host = dominio.trim().toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
  if (host === '' || pertence(host, SEMPRE_ABERTA)) return 'aberta';
  if (pertence(host, OFICIAL)) return 'oficial';
  if (pertence(host, INSTITUCIONAL)) return 'institucional';
  if (pertence(host, IMPRENSA)) return 'imprensa';
  return 'aberta';
}

const NOTA_BASE: Readonly<Record<ClasseDaFonte, NotaDaFonte>> = {
  oficial: 'A',
  institucional: 'B',
  imprensa: 'B',
  aberta: 'C',
};

const POSICAO = (nota: NotaDaFonte): number => NOTAS_DA_FONTE.indexOf(nota);
const melhorDe = (nota: NotaDaFonte, teto: NotaDaFonte): NotaDaFonte => (POSICAO(nota) < POSICAO(teto) ? teto : nota);

export type EntradaDaNota = {
  readonly classe: ClasseDaFonte;
  readonly temDataDePublicacao: boolean;
  readonly corroboracoes: number;
};

export function notaDaFonte({ classe, temDataDePublicacao, corroboracoes }: EntradaDaNota): NotaDaFonte {
  if (!temDataDePublicacao && classe === 'aberta') return corroboracoes >= 2 ? 'C' : 'D';
  const nota = NOTA_BASE[classe];
  return temDataDePublicacao ? nota : melhorDe(nota, 'C');
}
