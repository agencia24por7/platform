export const DOMINIOS_BLOQUEADOS: readonly string[] = [
  'facebook.com',
  'instagram.com',
  'threads.net',
  'linkedin.com',
  'x.com',
  'twitter.com',
  'tiktok.com',
  'pinterest.com',
  'quora.com',
  'whatsapp.com',
  't.me',
  'discord.com',
  'jusbrasil.com.br',
  'escavador.com',
  'reclameaqui.com.br',
  'glassdoor.com',
  'glassdoor.com.br',
  'trustpilot.com',
  'tripadvisor.com',
  'tripadvisor.com.br',
  'maps.google.com',
];

export function dominioBloqueado(dominio: string): boolean {
  const host = dominio.trim().toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
  return host !== '' && DOMINIOS_BLOQUEADOS.some((bloqueado) => host === bloqueado || host.endsWith(`.${bloqueado}`));
}

export function urlDeDominioBloqueado(url: string): boolean {
  let analisada: URL;
  try {
    analisada = new URL(url.trim());
  } catch {
    return false;
  }
  if (dominioBloqueado(analisada.hostname)) return true;
  const host = analisada.hostname.toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
  return host === 'google.com' && /^\/maps(\/|$)/i.test(analisada.pathname);
}
