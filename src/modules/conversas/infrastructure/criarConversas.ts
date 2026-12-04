import type { AuditRecorder } from '@/modules/audit/application/auditRecorder';
import type { RegrasService } from '@/modules/clients/application/regrasService';
import type { Executor } from '@/modules/ia/application/execucao';
import { criarRegistroInterno, type FerramentaRegistrada, type RegistroDeFerramentas } from '@/modules/ia/domain/ferramenta';
import { logger } from '@/shared/logging/logger';
import { createAgenteDaConversa, type AgenteDaConversa } from '../application/agenteDaConversa.ts';
import { createConversaService, type ConversaService } from '../application/conversaService.ts';
import type { BaseDeGasto } from '../application/portas.ts';
import { createPortaoDeAcoes } from '../application/portaoDeAcoes.ts';
import { catalogoNaTela, type CatalogoNaTela } from '../interface/catalogoDeFerramentas.ts';
import { criarAvaliadorDeAutonomia } from './avaliadorDeAutonomia.ts';
import { createConfiguracaoRepository, createConversasRepository } from './conversasRepository.ts';

export type ModuloDeConversas = {
  readonly service: ConversaService;
  readonly agente: AgenteDaConversa;
  readonly registro: RegistroDeFerramentas;
  catalogo(): CatalogoNaTela;
};

export function criarConversas(deps: {
  readonly audit: AuditRecorder;
  readonly executor: Pick<Executor, 'conversar'>;
  readonly regras: Pick<RegrasService, 'conjuntoParaAgente'>;
  readonly ferramentas: readonly FerramentaRegistrada[];
  readonly baseDeGasto?: BaseDeGasto;
}): ModuloDeConversas {
  const repositorio = createConversasRepository();
  const configuracao = createConfiguracaoRepository();
  const registro = criarRegistroInterno(deps.ferramentas);
  const portao = createPortaoDeAcoes({
    repositorio,
    registro,
    avaliarAutonomia: criarAvaliadorDeAutonomia({ regras: deps.regras }),
    ...(deps.baseDeGasto ? { baseDeGasto: deps.baseDeGasto } : {}),
    audit: deps.audit,
  });

  return {
    registro,
    service: createConversaService({ repositorio, configuracao, portao, audit: deps.audit }),
    agente: createAgenteDaConversa({
      repositorio,
      configuracao,
      registro,
      portao,
      executor: deps.executor,
      avisar: (evento, dados) => logger.warn(evento, dados),
    }),
    catalogo: () => catalogoNaTela(registro.todas()),
  };
}
