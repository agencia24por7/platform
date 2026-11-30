export const MARGEM_DO_PRAZO_TOTAL_MS = 5_000;

export async function comPrazoTotal<T>(tempoMs: number, executar: (sinal: AbortSignal) => Promise<T>, margemMs = MARGEM_DO_PRAZO_TOTAL_MS): Promise<T> {
  const controle = new AbortController();
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  const prazo = new Promise<never>((_, rejeitar) => {
    temporizador = setTimeout(() => {
      const erro = new Error('prazo total da chamada esgotado');
      erro.name = 'TimeoutError';
      controle.abort(erro);
      rejeitar(erro);
    }, tempoMs + margemMs);
  });
  try {
    const execucao = executar(AbortSignal.any([controle.signal, AbortSignal.timeout(tempoMs)]));
    execucao.catch(() => undefined);
    return await Promise.race([execucao, prazo]);
  } finally {
    clearTimeout(temporizador);
  }
}
