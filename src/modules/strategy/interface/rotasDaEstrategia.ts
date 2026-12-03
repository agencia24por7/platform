const BASE = (clienteId: string) => `/clientes/${encodeURIComponent(clienteId)}/estrategia`;

export function rotaDaListaDePlanos(clienteId: string, busca: Readonly<Record<string, string | null | undefined>> = {}): string {
  const params = new URLSearchParams();
  for (const [chave, valor] of Object.entries(busca)) {
    if (valor) params.set(chave, valor);
  }
  const query = params.toString();
  return query ? `${BASE(clienteId)}?${query}` : BASE(clienteId);
}

export function rotaDoPlano(clienteId: string, planoId: string): string {
  return `${BASE(clienteId)}/${encodeURIComponent(planoId)}`;
}

export function rotaDaMemoriaDoPlano(clienteId: string, planoId: string): string {
  return `${rotaDoPlano(clienteId, planoId)}/memoria`;
}
