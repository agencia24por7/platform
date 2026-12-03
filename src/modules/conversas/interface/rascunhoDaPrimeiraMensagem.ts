const CHAVE = 'orla.chat.primeira-mensagem';
const VALIDADE_MS = 120_000;
const TAMANHO_MAXIMO = 2_000;

type Guarda = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function guardarRascunho(guarda: Guarda, texto: string, agora: number): void {
  const limpo = texto.trim().slice(0, TAMANHO_MAXIMO);
  try {
    if (limpo.length === 0) guarda.removeItem(CHAVE);
    else guarda.setItem(CHAVE, JSON.stringify({ texto: limpo, em: agora }));
  } catch {
    return;
  }
}

export function consumirRascunho(guarda: Guarda, agora: number): string | null {
  try {
    const bruto = guarda.getItem(CHAVE);
    guarda.removeItem(CHAVE);
    if (!bruto) return null;
    const lido = JSON.parse(bruto) as { texto?: unknown; em?: unknown };
    if (typeof lido.texto !== 'string' || typeof lido.em !== 'number') return null;
    if (agora - lido.em > VALIDADE_MS || agora < lido.em) return null;
    const texto = lido.texto.trim().slice(0, TAMANHO_MAXIMO);
    return texto.length > 0 ? texto : null;
  } catch {
    return null;
  }
}
