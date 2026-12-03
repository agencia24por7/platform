import type { AuditRecorder } from '@/modules/audit/application/auditRecorder';
import type { Executor } from '@/modules/ia/application/execucao';
import type { ConnectionRepository } from '@/modules/connections/infrastructure/connectionRepository';
import type { CofreDeTokens } from '@/modules/tokens/application/cofreDeTokens';
import { logger } from '@/shared/logging/logger';
import { createPesquisadorService, type PesquisadorService } from '../application/pesquisadorService.ts';
import { criarColetorDeSinais } from './coletores/coletorDeSinais.ts';
import { criarRegistradorDeChamadasApify } from './registradorDeChamadasApify.ts';
import { createMercadoRepository } from './mercadoRepository.ts';
import { criarTokenDoApify } from './tokenDoApify.ts';

export type DependenciasDoMercado = {
  readonly audit: AuditRecorder;
  readonly executor: Pick<Executor, 'executar'>;
  readonly conexoes: Pick<ConnectionRepository, 'list'>;
  readonly cofre: Pick<CofreDeTokens, 'obterAcesso'>;
};

export function criarMercado({ audit, executor, conexoes, cofre }: DependenciasDoMercado): PesquisadorService {
  return createPesquisadorService({
    repositorio: createMercadoRepository(),
    executor,
    audit,
    coletor: criarColetorDeSinais({ obterTokenDoApify: criarTokenDoApify(conexoes, cofre), registrarChamadas: criarRegistradorDeChamadasApify() }),
    avisar: (evento, dados) => logger.warn(evento, dados),
  });
}
