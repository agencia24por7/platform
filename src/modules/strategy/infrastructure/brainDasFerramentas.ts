import type { BrainService } from '@/modules/brain/application/brainService';
import type { ComandoDeEstrategia } from '../application/estrategiaService.ts';
import type { BrainParaFerramentas } from '../interface/ferramentas.ts';

export function criarBrainDasFerramentas(brain: Pick<BrainService, 'montarNaOrganizacao'>) {
  return async (comando: ComandoDeEstrategia, clienteId: string): Promise<BrainParaFerramentas> => {
    try {
      const montado = await brain.montarNaOrganizacao(comando.organizationId, clienteId, comando.papelDeQuemAge);
      if (!montado.ok) return { entradas: new Map(), snapshot: 'indisponivel' };
      return {
        entradas: new Map(montado.value.entradas.map((entrada) => [entrada.urn, {
          titulo: entrada.titulo,
          nota: entrada.evidencia?.nota ?? null,
          ...(entrada.evidencia ? { categoria: entrada.evidencia.categoria } : {}),
          ...(entrada.evidencia?.validoAte ? { validoAte: entrada.evidencia.validoAte } : {}),
          ...(entrada.evidencia?.verificadoEm ? { verificadoEm: entrada.evidencia.verificadoEm } : {}),
        }])),
        snapshot: montado.value,
      };
    } catch {
      return { entradas: new Map(), snapshot: 'indisponivel' };
    }
  };
}
