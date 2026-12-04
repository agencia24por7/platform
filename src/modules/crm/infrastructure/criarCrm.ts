import type { CofreDeTokens, FalhaDoCofre } from '@/modules/tokens/application/cofreDeTokens';
import type { DiscoveredAccountRepository } from '@/modules/connections/infrastructure/discoveredAccountRepository';
import type { AuditRecorder } from '@/modules/audit/application/auditRecorder';
import { failure } from '@/shared/result/failure';
import { err, ok } from '@/shared/result/result';
import { createCrmService } from '../application/crmService.ts';
import { criarRdCliente } from './rdCliente.ts';

const A_REAUTORIZAR: readonly FalhaDoCofre[] = ['sem_token', 'conexao_inexistente', 'segredo_invalido', 'reautorizar'];

export function criarCrm(dependencias: {
  readonly cofre: Pick<CofreDeTokens, 'obterAcesso'>;
  readonly contas: Pick<DiscoveredAccountRepository, 'listByClient'>;
  readonly audit: Pick<AuditRecorder, 'record'>;
}) {
  return createCrmService({
    audit: dependencias.audit,
    cliente: criarRdCliente(),
    contas: {
      async doCliente(organizationId, clienteId) {
        const contas = await dependencias.contas.listByClient(organizationId, clienteId);
        return contas
          .filter((conta) => conta.platform === 'rdstation')
          .map((conta) => ({ organizationId, clienteId, connectionId: conta.connectionId, externalId: conta.externalId }));
      },
    },
    async abrirCredencial(conta) {
      const acesso = await dependencias.cofre.obterAcesso({ organizationId: conta.organizationId, connectionId: conta.connectionId });
      if (acesso.ok && acesso.value.tipo !== 'query') return err(failure('forbidden', 'A conexão do RD Station por OAuth não serve ao CRM: ligue pela chave de API.'));
      if (acesso.ok) return ok({ token: acesso.value.token });
      return err(
        A_REAUTORIZAR.includes((acesso as { error: FalhaDoCofre }).error)
          ? failure('forbidden', 'A conexão do RD Station precisa ser reconectada.')
          : failure('unavailable', 'Não foi possível abrir a credencial do RD Station agora.'),
      );
    },
  });
}
