import { capacidadesDaConexao, type CapacidadeDaConexao } from '../domain/capacidades.ts';
import type { AdAccountRepository } from '../infrastructure/adAccountRepository.ts';
import type { ConnectionRepository } from '../infrastructure/connectionRepository.ts';
import type { DiscoveredAccountRepository } from '../infrastructure/discoveredAccountRepository.ts';

export type CapacidadesDoCliente = {
  readonly clienteId: string;
  readonly plataformas: readonly (CapacidadeDaConexao & { readonly contas: number })[];
};

export type CapacidadesService = {
  doCliente(organizationId: string, clienteId: string): Promise<CapacidadesDoCliente>;
};

export function createCapacidadesService(deps: {
  readonly conexoes: Pick<ConnectionRepository, 'list'>;
  readonly contas: Pick<DiscoveredAccountRepository, 'listByClient'>;
  readonly contasDeAnuncio: Pick<AdAccountRepository, 'listByOrganization'>;
}): CapacidadesService {
  return {
    async doCliente(organizationId, clienteId) {
      const [descobertas, anuncios, conexoes] = await Promise.all([deps.contas.listByClient(organizationId, clienteId), deps.contasDeAnuncio.listByOrganization(organizationId), deps.conexoes.list(organizationId)]);
      const contas = [
        ...descobertas,
        ...anuncios.filter((conta) => conta.clientId === clienteId && conta.status !== 'unlinked'),
      ];
      const porId = new Map(conexoes.map((conexao) => [conexao.id, conexao]));
      const agrupadas = new Map<string, { conexao: (typeof conexoes)[number]; contas: number }>();
      for (const conta of contas) {
        const conexao = porId.get(conta.connectionId);
        if (!conexao) continue;
        const atual = agrupadas.get(conexao.id);
        agrupadas.set(conexao.id, { conexao, contas: (atual?.contas ?? 0) + 1 });
      }
      return { clienteId, plataformas: [...agrupadas.values()].map(({ conexao, contas: quantidade }) => ({ ...capacidadesDaConexao(conexao), contas: quantidade })) };
    },
  };
}
