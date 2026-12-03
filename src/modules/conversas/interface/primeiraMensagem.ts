export const COOKIE_DA_PRIMEIRA_MENSAGEM = 'orla_chat_primeira';
export const VALIDADE_DA_PRIMEIRA_MENSAGEM_S = 600;
export const TAMANHO_DA_PRIMEIRA_MENSAGEM = 1_500;

export function empacotarPrimeiraMensagem(conversaId: string, texto: string): string | null {
  const limpo = texto.trim().slice(0, TAMANHO_DA_PRIMEIRA_MENSAGEM);
  return limpo.length === 0 ? null : encodeURIComponent(JSON.stringify({ c: conversaId, t: limpo }));
}

export function primeiraMensagemDaConversa(bruto: string | undefined, conversaId: string): string | null {
  if (!bruto) return null;
  try {
    const lido = JSON.parse(decodeURIComponent(bruto)) as { c?: unknown; t?: unknown };
    if (lido.c !== conversaId || typeof lido.t !== 'string') return null;
    const texto = lido.t.trim().slice(0, TAMANHO_DA_PRIMEIRA_MENSAGEM);
    return texto.length > 0 ? texto : null;
  } catch {
    return null;
  }
}
