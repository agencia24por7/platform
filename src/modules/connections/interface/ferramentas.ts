import { z } from 'zod';
import { clienteNoEscopo, definirFerramenta, type FerramentaRegistrada } from '@/modules/ia/domain/ferramenta';
import { failure } from '@/shared/result/failure';
import { err, ok } from '@/shared/result/result';
import type { CapacidadesService } from '../application/capacidadesService.ts';

const entrada = z.object({ clienteId: z.uuid().describe('Id do cliente, como devolvido por clientes_listar.') }).strict();

export function ferramentasDeCapacidades(capacidades: CapacidadesService): readonly FerramentaRegistrada[] {
  return [
    definirFerramenta({
      nome: 'plataformas_capacidades',
      titulo: 'Ver o que as conexões do cliente permitem',
      grupo: 'clientes',
      descricao:
        'Para um cliente que a pessoa alcança, lista cada plataforma conectada, se a conexão permite ler e escrever, quais ferramentas você tem para ela e o que falta (reautorizar, aprovar permissão, ferramenta ainda inexistente). Somente leitura. Chame antes de dizer que não consegue algo numa plataforma.',
      classe: 'leitura',
      entrada,
      async executar(pedido, escopo) {
        if (!clienteNoEscopo(escopo, pedido.clienteId)) return err(failure('forbidden', 'Cliente fora do alcance desta pessoa.'));
        return ok(await capacidades.doCliente(escopo.organizationId, pedido.clienteId));
      },
    }),
  ];
}
